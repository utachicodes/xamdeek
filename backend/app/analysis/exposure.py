"""Exposure run: intersect a flood depth grid with real urban geometry.

This is *not* a hydrological simulation. It answers "given this depth field,
which buildings, road metres and facilities are under at least N metres of
water?" using the actual footprints and road centrelines. If the depth field
is the synthetic demonstration sample, the run output says so in
``labels``/``caveats`` and the summary keeps ``synthetic: true``.

Interventions that would require a hydrological model (clear/block a canal,
add a basin or a pump) are deliberately not computable here: the API refuses
them with an explicit "engine unavailable" error instead of inventing water.
"""

from __future__ import annotations

import hashlib
import math
from typing import Any, Dict, List, Optional, Tuple

from ..geo import feature_outer_ring, line_coordinates, ring_area_m2, utm_distance_m
from ..repository import Repository
from .flood import DepthGrid

MODEL_VERSION = "exposure-v1"
DEFAULT_DEPTH_THRESHOLD_M = 0.2
MAX_DETAIL_ITEMS = 5000
ROAD_SAMPLE_STEP_M = 5.0


def _sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _file_sha256(repository: Repository, url: str) -> str:
    return _sha256_bytes(repository.resolve_asset_path(url).read_bytes())


def _parse_threshold(parameters: Dict[str, Any]) -> float:
    value = parameters.get("depth_threshold_m", DEFAULT_DEPTH_THRESHOLD_M)
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError("depth_threshold_m: nombre attendu")
    threshold = float(value)
    if not math.isfinite(threshold) or threshold < 0 or threshold > 10:
        raise ValueError("depth_threshold_m: valeur attendue entre 0 et 10 m")
    return threshold


def _build_inputs(repository: Repository, grid: DepthGrid, threshold: float) -> Dict[str, Any]:
    buildings_meta = repository.layer_meta("buildings") or {}
    combined = hashlib.sha256()
    tiles = buildings_meta.get("tiles") or []
    for tile in sorted(tiles, key=lambda item: str(item.get("id"))):
        combined.update(str(tile.get("url")).encode("utf-8"))
        combined.update(repository.resolve_asset_path(str(tile["url"])).read_bytes())
    roads_meta = repository.layer_meta("roads") or {}
    facilities_meta = repository.layer_meta("facilities") or {}
    return {
        "manifestGeneratedAt": repository.manifest.get("generatedAt"),
        "floodSample": {
            "sourceId": grid.meta.get("sourceId"),
            "url": grid.meta.get("url"),
            "sha256": _file_sha256(repository, str(grid.meta["url"])),
            "width": grid.width,
            "height": grid.height,
            "depthScale": grid.meta.get("depthScale"),
            "bounds": list(grid.bounds),
            "synthetic": grid.synthetic,
        },
        "buildings": {
            "sourceId": buildings_meta.get("sourceId"),
            "count": buildings_meta.get("count"),
            "tiles": len(tiles),
            "sha256": combined.hexdigest(),
        },
        "roads": {
            "sourceId": roads_meta.get("sourceId"),
            "url": roads_meta.get("url"),
            "sha256": _file_sha256(repository, str(roads_meta["url"])) if roads_meta.get("url") else None,
        },
        "facilities": {
            "sourceId": facilities_meta.get("sourceId"),
            "url": facilities_meta.get("url"),
            "sha256": _file_sha256(repository, str(facilities_meta["url"]))
            if facilities_meta.get("url")
            else None,
        },
        "thresholds": {"depthThresholdM": threshold},
    }


def _flooded_road_metres(grid: DepthGrid, roads: List[Dict[str, Any]], threshold: float) -> Tuple[float, float]:
    flooded = 0.0
    total = 0.0
    for feature in roads:
        for part in line_coordinates(feature.get("geometry") or {}):
            for (lng1, lat1), (lng2, lat2) in zip(part, part[1:]):
                length = utm_distance_m(lng1, lat1, lng2, lat2)
                if length <= 0:
                    continue
                total += length
                steps = max(1, math.ceil(length / ROAD_SAMPLE_STEP_M))
                for index in range(steps):
                    fraction = (index + 0.5) / steps
                    depth = grid.depth_at(lng1 + (lng2 - lng1) * fraction, lat1 + (lat2 - lat1) * fraction)
                    if depth >= threshold:
                        flooded += length / steps
    return flooded, total


def run_exposure(repository: Repository, parameters: Dict[str, Any]) -> Tuple[Dict[str, Any], Dict[str, Any]]:
    """Execute the exposure model synchronously; returns (inputs, outputs)."""
    threshold = _parse_threshold(parameters)
    grid = DepthGrid.load(repository)
    inputs = _build_inputs(repository, grid, threshold)

    exposed_buildings: List[Dict[str, Any]] = []
    all_buildings = repository.buildings()
    for feature in all_buildings:
        properties = feature.get("properties") or {}
        ring = feature_outer_ring(feature.get("geometry") or {})
        if not ring:
            continue
        maximum = grid.max_over_ring(ring)
        if maximum >= threshold:
            exposed_buildings.append(
                {
                    "id": properties.get("id"),
                    "tile": properties.get("tileId"),
                    "maxDepthM": round(maximum, 3),
                    "areaM2": round(ring_area_m2(ring), 1),
                }
            )

    flooded_road_m, total_road_m = _flooded_road_metres(
        grid, repository.layer_features("roads"), threshold
    )

    affected_facilities: List[Dict[str, Any]] = []
    facilities = repository.layer_features("facilities")
    for feature in facilities:
        geometry = feature.get("geometry") or {}
        if geometry.get("type") != "Point":
            continue
        lng, lat = geometry["coordinates"][0], geometry["coordinates"][1]
        depth = grid.depth_at(float(lng), float(lat))
        if depth >= threshold:
            properties = feature.get("properties") or {}
            affected_facilities.append(
                {
                    "id": properties.get("id"),
                    "name": properties.get("name"),
                    "category": properties.get("category"),
                    "depthM": round(depth, 3),
                }
            )

    grid_stats = grid.stats()
    exposed_buildings.sort(key=lambda item: item["maxDepthM"], reverse=True)
    outputs = {
        "model": {
            "name": "exposure",
            "version": MODEL_VERSION,
            "kind": "raster-geometry intersection",
            "hydrologicalModel": False,
        },
        "labels": [
            {
                "sourceId": grid.meta.get("sourceId"),
                "synthetic": grid.synthetic,
                "label": grid.meta.get("label"),
            }
        ],
        "thresholds": {"depthThresholdM": threshold},
        "summary": {
            "synthetic": grid.synthetic,
            "exposedBuildings": len(exposed_buildings),
            "totalBuildings": len(all_buildings),
            "floodedRoadKm": round(flooded_road_m / 1000, 3),
            "totalRoadKm": round(total_road_m / 1000, 3),
            "affectedFacilities": len(affected_facilities),
            "totalFacilities": len(facilities),
            "wetCells": grid_stats["wetCells"],
            "maxDepthM": grid_stats["maxDepthM"],
        },
        "exposedBuildings": exposed_buildings[:MAX_DETAIL_ITEMS],
        "exposedBuildingsTruncated": len(exposed_buildings) > MAX_DETAIL_ITEMS,
        "affectedFacilities": affected_facilities[:MAX_DETAIL_ITEMS],
        "caveats": [
            "Analyse d’exposition uniquement: aucune simulation hydrologique n’est exécutée.",
            "La profondeur est interpolée bilinéairement depuis la grille fournie; elle n’est pas une mesure de terrain.",
            "Les emprises bâties et la voirie proviennent d’OSM: leur complétude varie selon le quartier.",
            "Les bâtiments exposés le sont si le maximum sur l’emprise dépasse le seuil, pas si le bâti est structurellement endommagé.",
        ]
        + (
            [
                "ENTRÉE SYNTHÉTIQUE: le champ de profondeur est une démonstration d’interface, pas une sortie LISFLOOD-FP. Ces chiffres ne doivent pas guider une décision.",
            ]
            if grid.synthetic
            else []
        ),
    }
    return inputs, outputs


def intervention_requirements(run_type: str) -> Optional[List[str]]:
    """Engine requirements for intervention runs, or None if not an intervention."""
    if run_type in ("flood_intervention", "drainage_intervention", "pump_intervention"):
        return [
            "Modèle hydrologique LISFLOOD-FP configuré (non installé)",
            "MNT hydrologiquement préparé (GDAL / WhiteboxTools)",
            "Scénario de pluie ou de crue documenté",
        ]
    return None
