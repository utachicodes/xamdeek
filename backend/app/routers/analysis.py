"""Accessibility and engine-capability endpoints.

Capabilities are reported truthfully: what is computed here (walking network
distance, exposure intersection) is separated from what needs an engine that
this deployment does not have (LISFLOOD-FP hydrology, r5py transit).
"""

from __future__ import annotations

from typing import Any, Dict

from fastapi import APIRouter, Depends, HTTPException, Query, Request

from ..access import WalkNetwork, walking_access, OriginNotNearNetwork
from ..deps import get_repository
from ..models import AccessMode, AccessResult
from ..repository import Repository

router = APIRouter(tags=["analysis"])

HYDROLOGY_REQUIREMENTS = [
    "Modèle hydrologique LISFLOOD-FP configuré (non installé)",
    "MNT hydrologiquement préparé (GDAL / WhiteboxTools)",
    "Scénario de pluie ou de crue documenté",
]
TRANSIT_REQUIREMENTS = [
    "Flux GTFS officiel du réseau de Dakar (non présent)",
    "Moteur r5py installé (non configuré)",
]


def _walk_network(request: Request, repository: Repository) -> WalkNetwork:
    network = request.app.state.walk_network
    if network is None:
        network = WalkNetwork.from_roads(repository.layer_features("roads"))
        request.app.state.walk_network = network
    return network


def _sources(repository: Repository) -> list:
    labels = []
    for layer_id in ("roads", "facilities"):
        meta = repository.layer_meta(layer_id) or {}
        source = repository.source(meta.get("sourceId"))
        if source:
            labels.append(f"{source.get('name')} ({source.get('licence')})")
    return labels


@router.get("/engines")
def list_engines() -> Dict[str, Any]:
    return {
        "engines": [
            {
                "id": "exposure",
                "status": "available",
                "description": "Intersection d’une grille de profondeur avec bâtiments, voirie et équipements.",
            },
            {
                "id": "walk-accessibility",
                "status": "available",
                "description": "Plus court chemin réseau (Dijkstra) sur la voirie OSM, vitesse de marche supposée 5 km/h.",
            },
            {"id": "hydrology", "status": "unavailable", "requires": HYDROLOGY_REQUIREMENTS},
            {"id": "transit-accessibility", "status": "unavailable", "requires": TRANSIT_REQUIREMENTS},
            {
                "id": "postgis",
                "status": "not-configured",
                "description": "Dépôt fichier GeoJSON actif; schéma PostGIS cible dans backend/sql/schema.sql.",
            },
        ]
    }


@router.get("/access", response_model=AccessResult)
def get_access(
    request: Request,
    lon: float = Query(ge=-180, le=180),
    lat: float = Query(ge=-90, le=90),
    mode: AccessMode = Query(default="walk"),
    minutes: int = Query(default=15, ge=1, le=120),
    repository: Repository = Depends(get_repository),
) -> AccessResult:
    if mode == "transit":
        raise HTTPException(
            status_code=503,
            detail={
                "code": "engine_unavailable",
                "message": "Accessibilité en transport en commun non calculable sur ce déploiement.",
                "requirements": TRANSIT_REQUIREMENTS,
            },
        )
    network = _walk_network(request, repository)
    try:
        result = walking_access(network, repository.layer_features("facilities"), lon, lat, minutes)
    except OriginNotNearNetwork as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    result["sources"] = _sources(repository)
    return AccessResult(**result)
