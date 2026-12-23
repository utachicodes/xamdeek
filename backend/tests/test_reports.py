"""Citizen reports validation, filtering and persistence."""

from __future__ import annotations

from fastapi.testclient import TestClient

VALID = {
    "category": "flood",
    "lon": -17.3925,
    "lat": 14.7675,
    "description": "Eau au carrefour, passage impossible",
    "depth_class": "medium",
}


def test_create_report(client: TestClient):
    response = client.post("/reports", json=VALID)
    assert response.status_code == 201
    body = response.json()
    assert body["id"].startswith("rep_")
    assert body["status"] == "received"
    assert body["channel"] == "web"
    assert body["inside_pilot"] is True
    assert body["depth_class"] == "medium"


def test_report_outside_pilot_is_kept_but_flagged(client: TestClient):
    body = client.post("/reports", json={**VALID, "lat": 0.0, "lon": 0.0}).json()
    assert body["inside_pilot"] is False


def test_report_channels_are_future_ready(client: TestClient):
    body = client.post("/reports", json={**VALID, "channel": "sms"}).json()
    assert body["channel"] == "sms"


def test_report_validation(client: TestClient):
    for payload in [
        {**VALID, "category": "meteor"},
        {**VALID, "lat": 100},
        {**VALID, "lon": -200},
        {**VALID, "description": ""},
        {**VALID, "depth_class": "huge"},
        {**VALID, "channel": "fax"},
    ]:
        assert client.post("/reports", json=payload).status_code == 422, payload


def test_list_reports_filters_and_pages(client: TestClient):
    flood = client.post("/reports", json=VALID).json()
    client.post("/reports", json={**VALID, "category": "waste", "description": "Déchets"})
    client.post("/reports", json={**VALID, "lat": 0.0, "lon": 0.0, "description": "Hors zone"})

    assert client.get("/reports").json()["total"] == 3
    assert client.get("/reports?category=flood").json()["total"] == 2
    assert client.get("/reports?category=waste").json()["total"] == 1
    assert client.get("/reports?status=received").json()["total"] == 3
    inside = client.get("/reports?bbox=-17.4,14.76,-17.38,14.78").json()
    assert inside["total"] == 2
    page = client.get("/reports?limit=1&offset=1").json()
    assert page["total"] == 3
    assert page["next"] == 2
    assert client.get("/reports?bbox=1,2").status_code == 422

    fetched = client.get(f"/reports/{flood['id']}").json()
    assert fetched["id"] == flood["id"]
    assert client.get("/reports/rep_unknown").status_code == 404
