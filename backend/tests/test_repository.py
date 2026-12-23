"""Repository contract over the immutable processed dataset."""

from __future__ import annotations

from pathlib import Path

import pytest

from app.repository import AssetNotFound, Repository, UnknownLayer


def test_manifest_and_pilot(repository: Repository):
    manifest = repository.manifest
    assert manifest["schemaVersion"] == 1
    assert repository.pilot()["id"] == "pikine-test"
    assert repository.pilot_bounds() == (-17.400, 14.760, -17.380, 14.780)
    assert repository.commune("pikine-test") is not None
    assert repository.commune("unknown") is None
    assert [source["id"] for source in repository.sources()] == [
        "terrain-source",
        "osm-fixture",
        "flood-source",
    ]
    assert repository.source("osm-fixture")["licence"] == "ODbL 1.0"
    assert repository.source(None) is None


def test_layer_catalogue_flags_synthetic_grid(repository: Repository):
    layers = {layer["id"]: layer for layer in repository.layers()}
    assert layers["buildings"]["tiled"] is True
    assert layers["buildings"]["count"] == 2
    assert layers["floodSample"]["synthetic"] is True
    assert layers["floodSample"]["kind"] == "grid"
    assert layers["roads"]["installed"] is True


def test_building_index(repository: Repository):
    index = repository.building_index()
    assert set(index) == {"bld-wet", "bld-dry"}
    assert index["bld-wet"]["properties"]["tileId"] == "b-1-1"


def test_resolve_asset_path_rejects_traversal_and_missing(repository: Repository, data_dir: Path):
    assert repository.resolve_asset_path("/data/terrain/test.bin").is_file()
    for bad in [
        "/data/../manifest.json",
        "/data/../../etc/passwd",
        "/data/missing.bin",
        "manifest.json",
        "/etc/passwd",
    ]:
        with pytest.raises(AssetNotFound):
            repository.resolve_asset_path(bad)
    # The manifest itself stays reachable through the documented path only.
    assert repository.resolve_asset_path("/data/manifest.json") == (data_dir / "manifest.json").resolve()


def test_tile_scheme_row_zero_is_south(repository: Repository):
    assert repository.tile_bounds(0, 0) == (-17.400, 14.760, -17.395, 14.765)
    north_east = repository.tile_bounds(3, 3)
    for actual, expected in zip(north_east, (-17.385, 14.775, -17.380, 14.780)):
        assert actual == pytest.approx(expected, abs=1e-12)
    wet = repository.tile("buildings", 0, 1, 1)
    assert [feature["properties"]["id"] for feature in wet["features"]] == ["bld-wet"]
    south_west = repository.tile("roads", 0, 0, 0)
    assert [feature["properties"]["id"] for feature in south_west["features"]] == ["road-dry"]
    with pytest.raises(UnknownLayer):
        repository.tile("buildings", 1, 0, 0)
    with pytest.raises(UnknownLayer):
        repository.tile("roads", 0, 4, 0)
    with pytest.raises(UnknownLayer):
        repository.tile("nope", 0, 0, 0)


def test_pagination(repository: Repository):
    page, next_offset = repository.paginate(list(range(10)), limit=4, offset=0)
    assert page == [0, 1, 2, 3]
    assert next_offset == 4
    page, next_offset = repository.paginate(list(range(10)), limit=4, offset=8)
    assert page == [8, 9]
    assert next_offset is None
