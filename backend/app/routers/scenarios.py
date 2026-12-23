"""Scenario and model-run lifecycle.

Runs are stored with everything needed to reproduce them (parameters, input
provenance with hashes, model version, timestamps). The exposure model runs
synchronously for the pilot size; a worker queue can execute the same function
later without changing the API contract. Intervention runs that need
LISFLOOD-FP are refused explicitly instead of producing invented water.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query

from ..analysis.exposure import MODEL_VERSION, intervention_requirements, run_exposure
from ..deps import get_repository, get_storage
from ..models import CompareOut, RunCreate, RunOut, ScenarioCreate, ScenarioOut
from ..repository import Repository
from ..storage import Storage

router = APIRouter(tags=["scenarios"])


def _run_out(run: Dict[str, Any]) -> RunOut:
    return RunOut(**run)


@router.post("/scenarios", response_model=ScenarioOut, status_code=201)
def create_scenario(
    payload: ScenarioCreate,
    repository: Repository = Depends(get_repository),
    storage: Storage = Depends(get_storage),
) -> ScenarioOut:
    if payload.commune_id is not None and repository.commune(payload.commune_id) is None:
        raise HTTPException(status_code=404, detail=f"Commune inconnue: {payload.commune_id}")
    scenario = storage.create_scenario(
        name=payload.name,
        description=payload.description,
        commune_id=payload.commune_id,
        parameters=payload.parameters,
    )
    return ScenarioOut(**scenario)


@router.get("/scenarios", response_model=List[ScenarioOut])
def list_scenarios(storage: Storage = Depends(get_storage)) -> List[ScenarioOut]:
    return [ScenarioOut(**scenario) for scenario in storage.list_scenarios()]


@router.get("/scenarios/{scenario_id}", response_model=ScenarioOut)
def get_scenario(scenario_id: str, storage: Storage = Depends(get_storage)) -> ScenarioOut:
    scenario = storage.get_scenario(scenario_id)
    if scenario is None:
        raise HTTPException(status_code=404, detail=f"Scénario inconnu: {scenario_id}")
    return ScenarioOut(**scenario)


@router.post("/scenarios/{scenario_id}/runs", response_model=RunOut, status_code=201)
def create_run(
    scenario_id: str,
    payload: RunCreate,
    repository: Repository = Depends(get_repository),
    storage: Storage = Depends(get_storage),
) -> RunOut:
    if storage.get_scenario(scenario_id) is None:
        raise HTTPException(status_code=404, detail=f"Scénario inconnu: {scenario_id}")

    if payload.run_type != "exposure":
        requirements = intervention_requirements(payload.run_type)
        if requirements:
            raise HTTPException(
                status_code=409,
                detail={
                    "code": "engine_unavailable",
                    "message": "Ce scénario exige un moteur hydrologique non configuré sur ce déploiement.",
                    "requirements": requirements,
                    "honestAlternative": "Utilisez un run de type « exposure » avec une grille de profondeur existante.",
                },
            )
        raise HTTPException(
            status_code=422,
            detail={
                "code": "unknown_run_type",
                "message": f"Type de run inconnu: {payload.run_type}",
                "supported": ["exposure"],
            },
        )

    run = storage.create_run(
        scenario_id=scenario_id,
        run_type="exposure",
        model_version=MODEL_VERSION,
        parameters=payload.parameters,
        inputs={},
    )
    storage.mark_run_started(run["id"])
    try:
        inputs, outputs = run_exposure(repository, payload.parameters)
    except ValueError as error:
        storage.finish_run(run["id"], "failed", None, str(error))
        raise HTTPException(status_code=422, detail=str(error)) from error
    except Exception as error:  # keep a trace of failed runs, then surface the error
        storage.finish_run(run["id"], "failed", None, f"{type(error).__name__}: {error}")
        raise
    storage.finish_run(run["id"], "succeeded", outputs, None, inputs=inputs)
    finished = storage.get_run(run["id"])
    assert finished is not None
    return _run_out(finished)


@router.get("/runs/{run_id}", response_model=RunOut)
def get_run(run_id: str, storage: Storage = Depends(get_storage)) -> RunOut:
    run = storage.get_run(run_id)
    if run is None:
        raise HTTPException(status_code=404, detail=f"Run inconnu: {run_id}")
    return _run_out(run)


@router.get("/scenarios/{scenario_id}/runs", response_model=List[RunOut])
def list_scenario_runs(scenario_id: str, storage: Storage = Depends(get_storage)) -> List[RunOut]:
    if storage.get_scenario(scenario_id) is None:
        raise HTTPException(status_code=404, detail=f"Scénario inconnu: {scenario_id}")
    return [_run_out(run) for run in storage.list_runs(scenario_id)]


@router.get("/compare", response_model=CompareOut)
def compare_runs(
    a: str = Query(description="run de référence (baseline)"),
    b: str = Query(description="run comparé (scénario)"),
    storage: Storage = Depends(get_storage),
) -> CompareOut:
    if a == b:
        raise HTTPException(status_code=422, detail="Comparez deux runs différents.")
    run_a = storage.get_run(a)
    run_b = storage.get_run(b)
    if run_a is None:
        raise HTTPException(status_code=404, detail=f"Run inconnu: {a}")
    if run_b is None:
        raise HTTPException(status_code=404, detail=f"Run inconnu: {b}")

    reason: Optional[str] = None
    deltas: Dict[str, Any] = {}
    if run_a["status"] != "succeeded" or run_b["status"] != "succeeded":
        reason = "Les deux runs doivent être terminés avec succès."
    elif run_a["run_type"] != run_b["run_type"]:
        reason = "Types de runs différents: comparaison impossible."
    else:
        summary_a = (run_a["outputs"] or {}).get("summary") or {}
        summary_b = (run_b["outputs"] or {}).get("summary") or {}
        thresholds_a = (run_a["outputs"] or {}).get("thresholds")
        thresholds_b = (run_b["outputs"] or {}).get("thresholds")
        metrics: Dict[str, Any] = {}
        for key in sorted(set(summary_a) & set(summary_b)):
            value_a, value_b = summary_a[key], summary_b[key]
            if isinstance(value_a, bool) or isinstance(value_b, bool):
                continue
            if isinstance(value_a, (int, float)) and isinstance(value_b, (int, float)):
                metrics[key] = {
                    "a": value_a,
                    "b": value_b,
                    "delta": round(value_b - value_a, 6),
                }
        deltas = {
            "baseline": a,
            "scenario": b,
            "metrics": metrics,
            "thresholdsEqual": thresholds_a == thresholds_b,
            "synthetic": bool(summary_a.get("synthetic") or summary_b.get("synthetic")),
        }
        if thresholds_a != thresholds_b:
            reason = "Seuils différents: les deltas ne sont pas directement comparables."
    return CompareOut(a=_run_out(run_a), b=_run_out(run_b), comparable=reason is None, reason=reason, deltas=deltas)
