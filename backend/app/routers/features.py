"""Geographic features: buildings, infrastructure, facilities, vector tiles."""

from __future__ import annotations

from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query

from ..deps import get_repository
from ..models import PageOut
from ..repository import Repository
from ._common import bounds_or_422

router = APIRouter(tags=["features"])


def _page(items: List[Dict[str, Any]], total: int, limit: int, offset: int) -> PageOut:
    return PageOut(
        items=items,
        total=total,
        limit=limit,
        offset=offset,
        next=offset + limit if offset + limit < total else None,
    )


@router.get("/buildings", response_model=PageOut)
def list_buildings(
    bbox: Optional[str] = Query(default=None, description="ouest,sud,est,nord (EPSG:4326)"),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    repository: Repository = Depends(get_repository),
) -> PageOut:
    """Paginated building footprints; never the whole commune in one response."""
    bounds = bounds_or_422(bbox)
    features = repository.filter_features(repository.buildings(), bounds)
    page, _ = repository.paginate(features, limit, offset)
    items = []
    for feature in page:
        summary = repository.feature_summary(feature, "buildings")
        summary["footprintAreaM2"] = round(repository.building_footprint_area_m2(feature), 1)
        items.append(summary)
    return _page(items, len(features), limit, offset)


@router.get("/buildings/{building_id}")
def get_building(building_id: str, repository: Repository = Depends(get_repository)) -> Dict[str, Any]:
    feature = repository.building_index().get(building_id)
    if feature is None:
        raise HTTPException(status_code=404, detail=f"Bâtiment inconnu: {building_id}")
    summary = repository.feature_summary(feature, "buildings")
    summary["footprintAreaM2"] = round(repository.building_footprint_area_m2(feature), 1)
    return summary


@router.get("/infrastructure", response_model=PageOut)
def list_infrastructure(
    kind: Optional[str] = Query(default=None, description="road, railway, drainage…"),
    bbox: Optional[str] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    repository: Repository = Depends(get_repository),
) -> PageOut:
    bounds = bounds_or_422(bbox)
    combined: List[Dict[str, Any]] = []
    for layer_id in ("roads", "drainage"):
        for feature in repository.filter_features(repository.layer_features(layer_id), bounds):
            properties = feature.get("properties") or {}
            if kind and properties.get("kind") != kind:
                continue
            combined.append(repository.feature_summary(feature, layer_id))
    page, _ = repository.paginate(combined, limit, offset)
    return _page(page, len(combined), limit, offset)


@router.get("/facilities", response_model=PageOut)
def list_facilities(
    category: Optional[str] = Query(default=None),
    bbox: Optional[str] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    repository: Repository = Depends(get_repository),
) -> PageOut:
    bounds = bounds_or_422(bbox)
    features = repository.filter_features(repository.layer_features("facilities"), bounds)
    if category:
        features = [
            feature
            for feature in features
            if (feature.get("properties") or {}).get("category") == category
        ]
    page, _ = repository.paginate(features, limit, offset)
    items = [repository.feature_summary(feature, "facilities") for feature in page]
    return _page(items, len(features), limit, offset)


@router.get("/tiles/{layer}/{z}/{x}/{y}")
def get_tile(
    layer: str,
    z: int,
    x: int,
    y: int,
    repository: Repository = Depends(get_repository),
) -> Dict[str, Any]:
    """Vector tile at z=0 on the pilot 4x4 grid (row 0 = south).

    Filters are bounding-box based; geometries are not clipped at tile edges.
    """
    return repository.tile(layer, z, x, y)
