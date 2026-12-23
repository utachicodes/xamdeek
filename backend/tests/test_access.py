"""Walking accessibility: real graph distance, honest limits."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.access import WalkNetwork
from app.repository import Repository


def test_walk_network_excludes_rail(repository: Repository):
    network = WalkNetwork.from_roads(repository.layer_features("roads"))
    assert network.road_features == 2
    assert network.excluded_features == 1
    assert network.total_length_m > 0


def test_walk_access_from_wet_road(client: TestClient):
    response = client.get("/access?lon=-17.3925&lat=14.7675&mode=walk&minutes=15")
    assert response.status_code == 200
    body = response.json()
    assert body["mode"] == "walk"
    assert body["speed_kmh"] == 5.0
    assert body["engine"]["scheduleBased"] is False
    assert body["engine"]["realTimeTraffic"] is False
    assert body["population"] is None
    assert body["reachable"]["nodes"] >= 2
    assert [facility["id"] for facility in body["facilities"]] == ["fac-school"]
    assert body["facilities_by_category"] == {"school": 1}
    assert body["sources"]
    assert body["snapped"]["distance_m"] < 500


def test_walk_access_short_budget(client: TestClient):
    # 1 minute at 5 km/h = 83 m: the school is ~54 m away, the far facility is not.
    body = client.get("/access?lon=-17.3925&lat=14.7675&minutes=1").json()
    assert [facility["id"] for facility in body["facilities"]] == ["fac-school"]
    assert body["facilities"][0]["travel_minutes"] <= 1


def test_access_validation(client: TestClient):
    assert client.get("/access?lon=-17.39&lat=14.76&minutes=0").status_code == 422
    assert client.get("/access?lon=-17.39&lat=14.76&minutes=121").status_code == 422
    assert client.get("/access?lon=-17.39&lat=200").status_code == 422
    assert client.get("/access?lon=-17.39&lat=14.76&mode=car").status_code == 422


def test_origin_far_from_network(client: TestClient):
    response = client.get("/access?lon=0&lat=0")
    assert response.status_code == 422
    assert "réseau" in response.json()["detail"]


def test_transit_is_explicitly_unavailable(client: TestClient):
    response = client.get("/access?lon=-17.39&lat=14.76&mode=transit")
    assert response.status_code == 503
    detail = response.json()["detail"]
    assert detail["code"] == "engine_unavailable"
    assert any("GTFS" in requirement for requirement in detail["requirements"])


def test_engine_capabilities_are_truthful(client: TestClient):
    engines = {engine["id"]: engine for engine in client.get("/engines").json()["engines"]}
    assert engines["exposure"]["status"] == "available"
    assert engines["walk-accessibility"]["status"] == "available"
    assert engines["hydrology"]["status"] == "unavailable"
    assert engines["transit-accessibility"]["status"] == "unavailable"
    assert engines["postgis"]["status"] == "not-configured"
