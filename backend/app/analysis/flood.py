"""Depth-grid decoding and sampling.

Mirrors the frontend semantics (``reconstruction/analysis/FloodManager.ts``):
rows are stored north-to-south, cell centres on a regular lon/lat grid, and
samples are bilinear. The grid is data-agnostic: a real LISFLOOD-FP output
uses the same int16 encoding, and the ``synthetic`` flag travels with the
metadata so no caller can mistake one for the other.
"""

from __future__ import annotations

import math
import struct
from array import array
from typing import Any, Dict, List, Optional, Tuple

from ..repository import Repository


class DepthGrid:
    def __init__(self, meta: Dict[str, Any], depth: array) -> None:
        self.meta = meta
        self.depth = depth
        self.width = int(meta["width"])
        self.height = int(meta["height"])
        self.bounds: Tuple[float, float, float, float] = tuple(float(v) for v in meta["bounds"])  # type: ignore[assignment]

    @property
    def synthetic(self) -> bool:
        return bool(self.meta.get("synthetic"))

    @classmethod
    def load(cls, repository: Repository) -> "DepthGrid":
        meta = repository.layer_meta("floodSample")
        if not meta:
            raise ValueError("Aucune grille de profondeur d’inondation n’est disponible.")
        if meta.get("depthEncoding") != "int16le":
            raise ValueError(f"Encodage de profondeur non pris en charge: {meta.get('depthEncoding')}")
        raw = repository.resolve_asset_path(str(meta["url"])).read_bytes()
        width, height = int(meta["width"]), int(meta["height"])
        expected = width * height * 2
        if len(raw) != expected:
            raise ValueError(
                f"Grille d’inondation invalide: {len(raw)} octets, {expected} attendus ({width}x{height})."
            )
        scale = float(meta.get("depthScale", 0.01))
        values = struct.unpack(f"<{width * height}h", raw)
        depth = array("f", (max(0.0, value * scale) for value in values))
        return cls(meta, depth)

    def _grid_position(self, lng: float, lat: float) -> Optional[Tuple[float, float]]:
        west, south, east, north = self.bounds
        if lng < west or lng > east or lat < south or lat > north:
            return None
        x = (lng - west) / (east - west) * self.width - 0.5
        y = (north - lat) / (north - south) * self.height - 0.5
        return x, y

    def depth_at(self, lng: float, lat: float) -> float:
        """Bilinear depth in metres; 0 outside the grid."""
        position = self._grid_position(lng, lat)
        if position is None:
            return 0.0
        x = min(self.width - 1, max(0.0, position[0]))
        y = min(self.height - 1, max(0.0, position[1]))
        x0, y0 = math.floor(x), math.floor(y)
        x1, y1 = min(self.width - 1, x0 + 1), min(self.height - 1, y0 + 1)
        tx, ty = x - x0, y - y0
        d00 = self.depth[y0 * self.width + x0]
        d10 = self.depth[y0 * self.width + x1]
        d01 = self.depth[y1 * self.width + x0]
        d11 = self.depth[y1 * self.width + x1]
        top = d00 * (1 - tx) + d10 * tx
        bottom = d01 * (1 - tx) + d11 * tx
        return float(top * (1 - ty) + bottom * ty)

    def max_over_ring(self, ring: List[Tuple[float, float]]) -> float:
        """Max depth over vertices, edge midpoints and centroid (as in the UI)."""
        if not ring:
            return 0.0
        maximum = 0.0
        cx = cy = 0.0
        for index, (lng, lat) in enumerate(ring):
            nxt = ring[(index + 1) % len(ring)]
            cx += lng
            cy += lat
            maximum = max(maximum, self.depth_at(lng, lat))
            maximum = max(maximum, self.depth_at((lng + nxt[0]) / 2, (lat + nxt[1]) / 2))
        maximum = max(maximum, self.depth_at(cx / len(ring), cy / len(ring)))
        return maximum

    def stats(self, wet_threshold: float = 0.03) -> Dict[str, Any]:
        wet = sum(1 for value in self.depth if value > wet_threshold)
        return {
            "wetCells": wet,
            "maxDepthM": round(max(self.depth) if self.depth else 0.0, 3),
            "synthetic": self.synthetic,
        }
