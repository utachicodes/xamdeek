"""Shared fixtures: a tiny, deterministic geospatial dataset.

Tests never hit the network and never depend on the generated pilot data.
The fixture mirrors the real manifest contract (schemaVersion 1, 4x4 tile
scheme, int16 depth grid, row 0 = north for rasters / row 0 = south for tiles)
with known values so geometric assertions are exact.
"""

from __future__ import annotations

import json
import struct
import sys
from pathlib import Path
from typing import Any, Dict, Iterator

import pytest

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from fastapi.testclient import TestClient  # noqa: E402

from app.config import Settings  # noqa: E402
from app.main import create_app  # noqa: E402
from app.repository import Repository  # noqa: E402

PILOT_BBOX = [-17.400, 14.760, -17.380, 14.780]
# Cell (col=1, row=2) of the 4x4 depth grid is the only wet cell (1.00 m).
WET_BUILDING = {
    "type": "Feature",
    "geometry": {
        "type": "Polygon",
        "coordinates": [
            [
                [-17.3927, 14.7673],
                [-17.3923, 14.7673],
                [-17.3923, 14.7677],
                [-17.3927, 14.7677],
                [-17.3927, 14.7673],
            ]
        ],
    },
    "properties": {"id": "bld-wet", "sourceId": "osm-fixture", "building": "yes"},
}
DRY_BUILDING = {
    "type": "Feature",
    "geometry": {
        "type": "Polygon",
        "coordinates": [
            [
                [-17.3952, 14.7623],
                [-17.3948, 14.7623],
                [-17.3948, 14.7627],
                [-17.3952, 14.7627],
                [-17.3952, 14.7623],
            ]
        ],
    },
    "properties": {"id": "bld-dry", "sourceId": "osm-fixture", "building": "yes"},
}
ROADS = {
    "type": "FeatureCollection",
    "features": [
        {
            "type": "Feature",
            "geometry": {
                "type": "LineString",
                "coordinates": [[-17.3930, 14.7675], [-17.3920, 14.7675]],
            },
            "properties": {
                "id": "road-wet",
                "kind": "road",
                "highway": "residential",
                "lengthM": 107.0,
            },
        },
        {
            "type": "Feature",
            "geometry": {
                "type": "LineString",
                "coordinates": [[-17.3990, 14.7610], [-17.3980, 14.7610]],
            },
            "properties": {
                "id": "road-dry",
                "kind": "road",
                "highway": "tertiary",
                "lengthM": 107.0,
            },
        },
        {
            "type": "Feature",
            "geometry": {
                "type": "LineString",
                "coordinates": [[-17.3995, 14.7790], [-17.3985, 14.7790]],
            },
            "properties": {"id": "rail-1", "kind": "railway"},
        },
    ],
}
FACILITIES = {
    "type": "FeatureCollection",
    "features": [
        {
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [-17.3925, 14.7675]},
            "properties": {"id": "fac-school", "category": "school", "name": "École test"},
        },
        {
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [-17.3985, 14.7610]},
            "properties": {"id": "fac-clinic", "category": "clinic", "name": "Poste de santé test"},
        },
        {
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [-17.3810, 14.7790]},
            "properties": {"id": "fac-far", "category": "pharmacy", "name": "Pharmacie lointaine"},
        },
    ],
}


def _write(path: Path, payload: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    if isinstance(payload, (dict, list)):
        path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    else:
        path.write_bytes(payload)


@pytest.fixture()
def data_dir(tmp_path: Path) -> Path:
    root = tmp_path / "data"
    terrain = struct.pack("<4h", 10, 20, 30, 40)
    _write(root / "terrain" / "test.bin", terrain)

    depth = [0] * 16
    depth[2 * 4 + 1] = 100  # row 2, col 1 => 1.00 m with depthScale 0.01
    _write(root / "flood" / "test-depth.bin", struct.pack("<16h", *depth))

    _write(
        root / "buildings" / "b-0-0.geojson",
        {"type": "FeatureCollection", "features": [DRY_BUILDING]},
    )
    _write(
        root / "buildings" / "b-1-1.geojson",
        {"type": "FeatureCollection", "features": [WET_BUILDING]},
    )
    _write(root / "infrastructure" / "roads.geojson", ROADS)
    _write(root / "infrastructure" / "facilities.geojson", FACILITIES)
    _write(root / "infrastructure" / "drainage.geojson", {"type": "FeatureCollection", "features": []})

    manifest: Dict[str, Any] = {
        "schemaVersion": 1,
        "generatedAt": "2026-12-23T00:00:00.000Z",
        "pilot": {
            "id": "pikine-test",
            "name": "Pikine test",
            "commune": "Pikine",
            "bbox": PILOT_BBOX,
            "center": [-17.390, 14.770],
            "displayCrs": "EPSG:4326",
            "workingCrs": "EPSG:32628",
        },
        "sources": [
            {
                "id": "terrain-source",
                "name": "MNT test",
                "provider": "fixture",
                "licence": "test",
                "confidence": 0.5,
                "crs": "EPSG:4326",
                "verticalDatum": "non documenté",
            },
            {
                "id": "osm-fixture",
                "name": "OSM test",
                "provider": "© OpenStreetMap contributors",
                "licence": "ODbL 1.0",
                "confidence": 0.7,
                "crs": "EPSG:4326",
            },
            {
                "id": "flood-source",
                "name": "Inondation test",
                "provider": "xamdeek",
                "licence": "Données synthétiques – test",
                "confidence": 0.0,
                "description": "Grille synthétique de test.",
            },
        ],
        "terrain": {
            "sourceId": "terrain-source",
            "encoding": "int16le",
            "heightScale": 0.1,
            "heightOffset": 0,
            "rows": "north-to-south",
            "nativeResolutionM": 30,
            "pixelResolutionM": 10,
            "tiles": [
                {
                    "id": "z0",
                    "bounds": PILOT_BBOX,
                    "width": 2,
                    "height": 2,
                    "url": "/data/terrain/test.bin",
                    "minElevation": 1.0,
                    "maxElevation": 4.0,
                    "pilotStats": {"minElevation": 1.0, "maxElevation": 4.0, "meanElevation": 2.5},
                }
            ],
        },
        "layers": {
            "buildings": {
                "sourceId": "osm-fixture",
                "count": 2,
                "tileScheme": "4x4 geographic grid, row 0 = south",
                "rejected": {"unclosedBuildingRings": 0, "shortBuildingRings": 0, "shortRoadLines": 0},
                "tiles": [
                    {
                        "id": "b-0-0",
                        "bounds": [-17.400, 14.760, -17.390, 14.770],
                        "count": 1,
                        "url": "/data/buildings/b-0-0.geojson",
                    },
                    {
                        "id": "b-1-1",
                        "bounds": [-17.390, 14.770, -17.380, 14.780],
                        "count": 1,
                        "url": "/data/buildings/b-1-1.geojson",
                    },
                ],
            },
            "roads": {
                "sourceId": "osm-fixture",
                "count": 3,
                "url": "/data/infrastructure/roads.geojson",
            },
            "drainage": {
                "sourceId": "osm-fixture",
                "count": 0,
                "url": "/data/infrastructure/drainage.geojson",
            },
            "facilities": {
                "sourceId": "osm-fixture",
                "count": 3,
                "url": "/data/infrastructure/facilities.geojson",
            },
            "floodSample": {
                "sourceId": "flood-source",
                "synthetic": True,
                "label": "Démonstration synthétique – test",
                "depthEncoding": "int16le",
                "depthScale": 0.01,
                "url": "/data/flood/test-depth.bin",
                "bounds": PILOT_BBOX,
                "width": 4,
                "height": 4,
                "maxDepthM": 1.0,
            },
        },
    }
    _write(root / "manifest.json", manifest)
    return root


@pytest.fixture()
def repository(data_dir: Path) -> Repository:
    return Repository(data_dir)


@pytest.fixture()
def settings(tmp_path: Path, data_dir: Path) -> Settings:
    var = tmp_path / "var"
    return Settings(
        data_dir=data_dir,
        var_dir=var,
        database_path=var / "test.sqlite3",
        cors_origins=(),
    )


@pytest.fixture()
def client(settings: Settings) -> Iterator[TestClient]:
    app = create_app(settings)
    with TestClient(app) as test_client:
        yield test_client
