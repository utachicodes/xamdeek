"""HTTP contract: catalogue, features, tiles and asset serving."""

from __future__ import annotations

from fastapi.testclient import TestClient


def test_healthz(client: TestClient):
    response = client.get("/healthz")
    assert response.status_code == 200
    assert response.json()["data"]["manifest"] is True


def test_layers_and_communes(client: TestClient):
    layers = client.get("/layers").json()
    assert {layer["id"] for layer in layers} == {
        "buildings",
        "roads",
        "drainage",
        "facilities",
        "floodSample",
    }
    communes = client.get("/communes").json()
    assert [commune["id"] for commune in communes] == ["pikine-test"]
    assert client.get("/communes/pikine-test").json()["workingCrs"] == "EPSG:32628"
    assert client.get("/communes/unknown").status_code == 404


def test_assets_are_listed_with_provenance(client: TestClient):
    assets = client.get("/3d/assets").json()
    by_id = {asset["id"]: asset for asset in assets}
    assert "terrain-z0" in by_id
    assert by_id["terrain-z0"]["bytes"] == 8
    assert by_id["buildings-b-0-0"]["lod"] == 1
    assert by_id["flood-sample"]["synthetic"] is True
    assert by_id["flood-sample"]["kind"] == "raster-depth"


def test_asset_serving_and_traversal_rejection(client: TestClient):
    response = client.get("/3d/tiles/terrain/test.bin")
    assert response.status_code == 200
    assert len(response.content) == 8
    assert response.headers["content-type"].startswith("application/octet-stream")
    for bad in [
        "/3d/tiles/%2e%2e%2f%2e%2e%2fmanifest.json",
        "/3d/tiles/nope.bin",
    ]:
        assert client.get(bad).status_code == 404, bad


def test_buildings_pagination_and_filtering(client: TestClient):
    first = client.get("/buildings?limit=1").json()
    assert first["total"] == 2
    assert first["next"] == 1
    assert len(first["items"]) == 1
    second = client.get("/buildings?limit=1&offset=1").json()
    assert second["items"][0]["id"] != first["items"][0]["id"]
    filtered = client.get("/buildings?bbox=-17.393,14.767,-17.392,14.768").json()
    assert [item["id"] for item in filtered["items"]] == ["bld-wet"]
    assert client.get("/buildings?bbox=1,2,3").status_code == 422
    assert client.get("/buildings?limit=500").status_code == 422
    assert client.get("/buildings?offset=-1").status_code == 422


def test_single_building(client: TestClient):
    response = client.get("/buildings/bld-wet")
    assert response.status_code == 200
    body = response.json()
    assert body["id"] == "bld-wet"
    assert body["footprintAreaM2"] > 0
    assert body["geometry"]["type"] == "Polygon"
    assert client.get("/buildings/unknown").status_code == 404


def test_infrastructure_kind_filter(client: TestClient):
    railways = client.get("/infrastructure?kind=railway").json()
    assert railways["total"] == 1
    assert railways["items"][0]["properties"]["id"] == "rail-1"
    roads = client.get("/infrastructure?kind=road").json()
    assert roads["total"] == 2


def test_facilities_category_filter(client: TestClient):
    clinics = client.get("/facilities?category=clinic").json()
    assert clinics["total"] == 1
    assert clinics["items"][0]["properties"]["name"] == "Poste de santé test"
    assert client.get("/facilities").json()["total"] == 3


def test_vector_tiles(client: TestClient):
    buildings = client.get("/tiles/buildings/0/0/0").json()
    assert [feature["properties"]["id"] for feature in buildings["features"]] == ["bld-dry"]
    roads = client.get("/tiles/roads/0/1/1").json()
    assert [feature["properties"]["id"] for feature in roads["features"]] == ["road-wet"]
    empty = client.get("/tiles/roads/0/1/3").json()
    assert empty["features"] == []
    assert client.get("/tiles/buildings/1/0/0").status_code == 404
    assert client.get("/tiles/unknown/0/0/0").status_code == 404
