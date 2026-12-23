"""Scenario and run lifecycle, exposure model, comparison."""

from __future__ import annotations

from fastapi.testclient import TestClient


def _scenario(client: TestClient) -> str:
    response = client.post(
        "/scenarios",
        json={"name": "Baseline Pikine", "description": "Établi pour les tests", "commune_id": "pikine-test"},
    )
    assert response.status_code == 201
    return response.json()["id"]


def _run(client: TestClient, scenario_id: str, threshold: float):
    return client.post(
        f"/scenarios/{scenario_id}/runs",
        json={"run_type": "exposure", "parameters": {"depth_threshold_m": threshold}},
    )


def test_scenario_crud(client: TestClient):
    scenario_id = _scenario(client)
    assert scenario_id.startswith("scn_")
    listed = client.get("/scenarios").json()
    assert [scenario["id"] for scenario in listed] == [scenario_id]
    assert client.get(f"/scenarios/{scenario_id}").json()["name"] == "Baseline Pikine"
    assert client.get("/scenarios/scn_unknown").status_code == 404
    bad = client.post("/scenarios", json={"name": "x", "commune_id": "unknown"})
    assert bad.status_code == 404
    empty_name = client.post("/scenarios", json={"name": ""})
    assert empty_name.status_code == 422


def test_exposure_run_is_reproducible_and_labelled(client: TestClient):
    scenario_id = _scenario(client)
    response = _run(client, scenario_id, 0.2)
    assert response.status_code == 201
    run = response.json()
    assert run["status"] == "succeeded"
    assert run["model_version"] == "exposure-v1"
    assert run["started_at"] is not None and run["finished_at"] is not None

    summary = run["outputs"]["summary"]
    assert summary["synthetic"] is True
    assert summary["exposedBuildings"] == 1
    assert summary["totalBuildings"] == 2
    assert 0 < summary["floodedRoadKm"] < summary["totalRoadKm"]
    assert summary["affectedFacilities"] == 1
    assert run["outputs"]["model"]["hydrologicalModel"] is False
    assert run["outputs"]["labels"][0]["synthetic"] is True
    assert any("SYNTHÉTIQUE" in caveat for caveat in run["outputs"]["caveats"])

    inputs = run["inputs"]
    assert inputs["floodSample"]["synthetic"] is True
    assert len(inputs["floodSample"]["sha256"]) == 64
    assert len(inputs["buildings"]["sha256"]) == 64

    again = _run(client, scenario_id, 0.2).json()
    assert again["outputs"]["summary"] == run["outputs"]["summary"]


def test_exposure_threshold_changes_exposure(client: TestClient):
    scenario_id = _scenario(client)
    high = _run(client, scenario_id, 2.0).json()
    assert high["outputs"]["summary"]["exposedBuildings"] == 0
    assert high["outputs"]["summary"]["floodedRoadKm"] == 0


def test_invalid_threshold_is_rejected_and_recorded_as_failed(client: TestClient):
    scenario_id = _scenario(client)
    response = _run(client, scenario_id, 42.0)
    assert response.status_code == 422
    runs = client.get(f"/scenarios/{scenario_id}/runs").json()
    assert len(runs) == 1
    assert runs[0]["status"] == "failed"
    assert runs[0]["error"]


def test_intervention_needs_the_hydrological_engine(client: TestClient):
    scenario_id = _scenario(client)
    response = client.post(
        f"/scenarios/{scenario_id}/runs",
        json={"run_type": "flood_intervention", "parameters": {"action": "clear_canal"}},
    )
    assert response.status_code == 409
    detail = response.json()["detail"]
    assert detail["code"] == "engine_unavailable"
    assert detail["requirements"]
    # Nothing is invented: no run is created for an uncomputable scenario.
    assert client.get(f"/scenarios/{scenario_id}/runs").json() == []


def test_unknown_run_type(client: TestClient):
    scenario_id = _scenario(client)
    response = client.post(f"/scenarios/{scenario_id}/runs", json={"run_type": "magic"})
    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "unknown_run_type"
    assert client.post("/scenarios/scn_nope/runs", json={"run_type": "exposure"}).status_code == 404


def test_compare_runs(client: TestClient):
    scenario_id = _scenario(client)
    first = _run(client, scenario_id, 0.2).json()
    same = _run(client, scenario_id, 0.2).json()
    other = _run(client, scenario_id, 2.0).json()

    comparable = client.get(f"/compare?a={first['id']}&b={same['id']}").json()
    assert comparable["comparable"] is True
    assert comparable["deltas"]["thresholdsEqual"] is True
    assert comparable["deltas"]["metrics"]["exposedBuildings"]["delta"] == 0

    different = client.get(f"/compare?a={first['id']}&b={other['id']}").json()
    assert different["comparable"] is False
    assert "Seuils différents" in different["reason"]

    assert client.get(f"/compare?a={first['id']}&b={first['id']}").status_code == 422
    assert client.get(f"/compare?a={first['id']}&b=run_unknown").status_code == 404


def test_run_lookup(client: TestClient):
    scenario_id = _scenario(client)
    run = _run(client, scenario_id, 0.2).json()
    assert client.get(f"/runs/{run['id']}").json()["id"] == run["id"]
    assert client.get("/runs/run_unknown").status_code == 404


def test_state_persists_across_app_instances(settings):
    from app.main import create_app

    with TestClient(create_app(settings)) as first:
        scenario_id = _scenario(first)
        report = first.post(
            "/reports",
            json={"category": "waste", "lon": -17.39, "lat": 14.77, "description": "Dépôt sauvage"},
        )
        assert report.status_code == 201

    with TestClient(create_app(settings)) as second:
        assert second.get(f"/scenarios/{scenario_id}").status_code == 200
        assert second.get("/reports").json()["total"] == 1
