"""Depth-grid decoding and bilinear sampling."""

from __future__ import annotations

import json
import struct
from pathlib import Path

import pytest

from app.analysis.flood import DepthGrid
from app.repository import Repository


def test_depth_grid_samples_cell_centres(repository: Repository):
    grid = DepthGrid.load(repository)
    assert grid.width == 4 and grid.height == 4
    assert grid.synthetic is True
    # Cell (row 2, col 1) is 1.00 m; its centre is the wet building centre.
    assert grid.depth_at(-17.3925, 14.7675) == pytest.approx(1.0, abs=1e-6)
    # Dry cell.
    assert grid.depth_at(-17.395, 14.7625) == pytest.approx(0.0, abs=1e-6)
    # Outside the grid is dry, never negative.
    assert grid.depth_at(-17.5, 14.7) == 0.0


def test_depth_grid_bilinear_interpolates_between_centres(repository: Repository):
    grid = DepthGrid.load(repository)
    # Halfway between wet centre (col 1) and dry centre (col 2) => 0.5 m.
    assert grid.depth_at(-17.390, 14.7675) == pytest.approx(0.5, abs=1e-6)


def test_depth_grid_stats_and_ring(repository: Repository):
    grid = DepthGrid.load(repository)
    stats = grid.stats()
    assert stats["wetCells"] == 1
    assert stats["maxDepthM"] == pytest.approx(1.0, abs=1e-6)
    ring = [(-17.3927, 14.7673), (-17.3923, 14.7673), (-17.3923, 14.7677), (-17.3927, 14.7677)]
    assert grid.max_over_ring(ring) == pytest.approx(1.0, abs=1e-6)
    assert grid.max_over_ring([]) == 0.0


def test_depth_grid_rejects_truncated_file(data_dir: Path):
    manifest = json.loads((data_dir / "manifest.json").read_text(encoding="utf-8"))
    (data_dir / "flood" / "test-depth.bin").write_bytes(struct.pack("<4h", 0, 0, 0, 0))
    manifest["layers"]["floodSample"]["width"] = 4
    manifest["layers"]["floodSample"]["height"] = 4
    (data_dir / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
    with pytest.raises(ValueError, match="Grille d’inondation invalide"):
        DepthGrid.load(Repository(data_dir))
