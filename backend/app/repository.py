"""Read-only access to the processed geospatial dataset.

The API reads the same immutable artefacts the frontend consumes
(``public/data``): a validated manifest plus GeoJSON layers and binary grids.
Nothing here mutates raw data. Filters are bounding-box based, which is
documented in every response that uses them.

The class is the seam for a future PostGIS implementation: routers only use
these methods, so swapping the storage backend does not touch the API layer.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Tuple

from .geo import Bounds, bbox_intersects, feature_outer_ring, geometry_bbox, ring_area_m2

LAYER_IDS = ("buildings", "roads", "drainage", "facilities", "floodSample")
TILE_GRID = 4  # 4x4 geographic grid, row 0 = south (matches the TS TileManager)


class DataUnavailable(Exception):
    """The processed dataset (or one artefact) is missing or malformed."""


class AssetNotFound(Exception):
    """A requested asset does not exist inside the data directory."""


class UnknownLayer(Exception):
    """The layer id is not part of the manifest."""


class Repository:
    def __init__(self, data_dir: Path) -> None:
        self.data_dir = Path(data_dir)
        self._manifest: Optional[Dict[str, Any]] = None
        self._buildings: Optional[List[Dict[str, Any]]] = None
        self._building_index: Optional[Dict[str, Dict[str, Any]]] = None
        self._layer_cache: Dict[str, List[Dict[str, Any]]] = {}

    # ------------------------------------------------------------------ manifest

    @property
    def manifest(self) -> Dict[str, Any]:
        if self._manifest is None:
            path = self.data_dir / "manifest.json"
            try:
                raw = json.loads(path.read_text(encoding="utf-8"))
            except FileNotFoundError as error:
                raise DataUnavailable(
                    f"Manifeste absent: {path}. Générez les données avec `pnpm data:all`."
                ) from error
            except json.JSONDecodeError as error:
                raise DataUnavailable(f"Manifeste illisible: {error}") from error
            if raw.get("schemaVersion") != 1:
                raise DataUnavailable("Manifeste invalide: schemaVersion 1 attendu.")
            self._manifest = raw
        return self._manifest

    def sources(self) -> List[Dict[str, Any]]:
        return list(self.manifest.get("sources") or [])

    def source(self, source_id: Optional[str]) -> Optional[Dict[str, Any]]:
        if not source_id:
            return None
        for source in self.sources():
            if source.get("id") == source_id:
                return source
        return None

    def pilot(self) -> Dict[str, Any]:
        pilot = self.manifest.get("pilot")
        if not pilot:
            raise DataUnavailable("Manifeste invalide: zone pilote absente.")
        return pilot

    def pilot_bounds(self) -> Bounds:
        bbox = self.pilot().get("bbox")
        if not isinstance(bbox, list) or len(bbox) != 4:
            raise DataUnavailable("Manifeste invalide: bbox pilote invalide.")
        return (float(bbox[0]), float(bbox[1]), float(bbox[2]), float(bbox[3]))

    def commune(self, commune_id: str) -> Optional[Dict[str, Any]]:
        pilot = self.pilot()
        if commune_id != pilot.get("id"):
            return None
        return pilot

    def communes(self) -> List[Dict[str, Any]]:
        return [self.pilot()]

    # -------------------------------------------------------------------- layers

    def layer_meta(self, layer_id: str) -> Optional[Dict[str, Any]]:
        layers = self.manifest.get("layers") or {}
        return layers.get(layer_id)

    def layers(self) -> List[Dict[str, Any]]:
        """Layer catalogue with install status derived from the manifest."""
        entries: List[Dict[str, Any]] = []
        buildings = self.layer_meta("buildings")
        if buildings:
            source_id = buildings.get("sourceId")
            entries.append(
                {
                    "id": "buildings",
                    "kind": "vector",
                    "sourceId": source_id,
                    "count": buildings.get("count"),
                    "url": "/data/buildings/{tile}.geojson",
                    "tiled": True,
                    "synthetic": False,
                    "installed": True,
                    "description": f"Emprises bâties OSM, grille {TILE_GRID}x{TILE_GRID} (ligne 0 = sud).",
                }
            )
        for layer_id in ("roads", "drainage", "facilities"):
            meta = self.layer_meta(layer_id)
            if meta:
                entries.append(
                    {
                        "id": layer_id,
                        "kind": "vector",
                        "sourceId": meta.get("sourceId"),
                        "count": meta.get("count"),
                        "url": meta.get("url"),
                        "tiled": False,
                        "synthetic": False,
                        "installed": True,
                        "description": meta.get("description"),
                    }
                )
        flood = self.layer_meta("floodSample")
        if flood:
            entries.append(
                {
                    "id": "floodSample",
                    "kind": "grid",
                    "sourceId": flood.get("sourceId"),
                    "count": None,
                    "url": flood.get("url"),
                    "tiled": False,
                    "synthetic": bool(flood.get("synthetic")),
                    "installed": True,
                    "description": flood.get("label"),
                }
            )
        basemap = self.manifest.get("basemap")
        if basemap:
            entries.append(
                {
                    "id": "basemap",
                    "kind": "basemap",
                    "sourceId": basemap.get("sourceId"),
                    "count": None,
                    "url": basemap.get("url"),
                    "tiled": False,
                    "synthetic": False,
                    "installed": True,
                    "description": basemap.get("attribution"),
                }
            )
        return entries

    # ------------------------------------------------------------------ features

    def _load_geojson(self, relative_url: str) -> Dict[str, Any]:
        path = self.resolve_asset_path(relative_url)
        try:
            return json.loads(path.read_text(encoding="utf-8"))
        except json.JSONDecodeError as error:
            raise DataUnavailable(f"GeoJSON illisible: {relative_url} ({error})") from error

    def layer_features(self, layer_id: str) -> List[Dict[str, Any]]:
        """All features of a single-file vector layer (cached, never mutated)."""
        if layer_id in self._layer_cache:
            return self._layer_cache[layer_id]
        meta = self.layer_meta(layer_id)
        if not meta or not meta.get("url"):
            raise UnknownLayer(f"Couche non disponible: {layer_id}")
        collection = self._load_geojson(str(meta["url"]))
        features = list(collection.get("features") or [])
        self._layer_cache[layer_id] = features
        return features

    def buildings(self) -> List[Dict[str, Any]]:
        if self._buildings is not None:
            return self._buildings
        meta = self.layer_meta("buildings")
        if not meta:
            raise UnknownLayer("Couche non disponible: buildings")
        features: List[Dict[str, Any]] = []
        for tile in meta.get("tiles") or []:
            collection = self._load_geojson(str(tile["url"]))
            for feature in collection.get("features") or []:
                properties = feature.setdefault("properties", {})
                properties.setdefault("tileId", tile.get("id"))
                features.append(feature)
        self._buildings = features
        return features

    def building_index(self) -> Dict[str, Dict[str, Any]]:
        if self._building_index is None:
            index: Dict[str, Dict[str, Any]] = {}
            for feature in self.buildings():
                feature_id = (feature.get("properties") or {}).get("id")
                if feature_id:
                    index[str(feature_id)] = feature
            self._building_index = index
        return self._building_index

    def feature_summary(self, feature: Dict[str, Any], layer_id: str) -> Dict[str, Any]:
        properties = feature.get("properties") or {}
        geometry = feature.get("geometry")
        return {
            "id": properties.get("id"),
            "layer": layer_id,
            "bbox": geometry_bbox(geometry),
            "geometry": geometry,
            "properties": properties,
        }

    def filter_features(
        self,
        features: Iterable[Dict[str, Any]],
        bounds: Optional[Bounds],
    ) -> List[Dict[str, Any]]:
        if bounds is None:
            return list(features)
        selected: List[Dict[str, Any]] = []
        for feature in features:
            feature_bounds = geometry_bbox(feature.get("geometry"))
            if feature_bounds is not None and bbox_intersects(feature_bounds, bounds):
                selected.append(feature)
        return selected

    # --------------------------------------------------------------- tile scheme

    def tile_bounds(self, x: int, y: int) -> Bounds:
        west, south, east, north = self.pilot_bounds()
        width = (east - west) / TILE_GRID
        height = (north - south) / TILE_GRID
        return (west + x * width, south + y * height, west + (x + 1) * width, south + (y + 1) * height)

    def tile(self, layer_id: str, z: int, x: int, y: int) -> Dict[str, Any]:
        """Vector tile at z=0 on the pilot 4x4 grid (row 0 = south)."""
        if z != 0 or not (0 <= x < TILE_GRID) or not (0 <= y < TILE_GRID):
            raise UnknownLayer("Tuile hors du schéma pilote: z=0, x et y dans 0..3 attendus.")
        bounds = self.tile_bounds(x, y)
        if layer_id == "buildings":
            for tile in (self.layer_meta("buildings") or {}).get("tiles") or []:
                if tile.get("id") == f"b-{y}-{x}":
                    return self._load_geojson(str(tile["url"]))
            raise UnknownLayer(f"Tuile bâtiments absente: b-{y}-{x}")
        if layer_id not in ("roads", "drainage", "facilities"):
            raise UnknownLayer(f"Couche non tuilée: {layer_id}")
        features = self.filter_features(self.layer_features(layer_id), bounds)
        return {"type": "FeatureCollection", "features": features, "bbox": list(bounds)}

    # -------------------------------------------------------------------- assets

    def resolve_asset_path(self, relative_url: str) -> Path:
        """Map a manifest URL (``/data/...``) to a file inside the data dir.

        Path traversal is rejected after resolution, so symlinks and ``..``
        cannot escape the data directory.
        """
        if not relative_url.startswith("/data/"):
            raise AssetNotFound(f"Chemin d’actif invalide: {relative_url}")
        relative = relative_url[len("/data/") :]
        root = self.data_dir.resolve()
        candidate = (root / relative).resolve()
        if candidate != root and root not in candidate.parents:
            raise AssetNotFound(f"Chemin d’actif hors du répertoire de données: {relative_url}")
        if not candidate.is_file():
            raise AssetNotFound(f"Actif introuvable: {relative_url}")
        return candidate

    def assets(self) -> List[Dict[str, Any]]:
        entries: List[Dict[str, Any]] = []
        terrain = self.manifest.get("terrain")
        if terrain:
            for tile in terrain.get("tiles") or []:
                entries.append(
                    {
                        "id": f"terrain-{tile.get('id')}",
                        "layer": "terrain",
                        "kind": "terrain",
                        "lod": 0,
                        "bounds": tile.get("bounds"),
                        "url": tile.get("url"),
                        "sourceId": terrain.get("sourceId"),
                        "bytes": self._size(tile.get("url")),
                        "synthetic": False,
                    }
                )
        buildings = self.layer_meta("buildings")
        if buildings:
            for tile in buildings.get("tiles") or []:
                entries.append(
                    {
                        "id": f"buildings-{tile.get('id')}",
                        "layer": "buildings",
                        "kind": "vector",
                        "lod": 1,
                        "bounds": tile.get("bounds"),
                        "url": tile.get("url"),
                        "sourceId": buildings.get("sourceId"),
                        "bytes": self._size(tile.get("url")),
                        "synthetic": False,
                    }
                )
        for layer_id in ("roads", "drainage", "facilities"):
            meta = self.layer_meta(layer_id)
            if meta:
                entries.append(
                    {
                        "id": f"{layer_id}-all",
                        "layer": layer_id,
                        "kind": "vector",
                        "lod": 1,
                        "bounds": list(self.pilot_bounds()),
                        "url": meta.get("url"),
                        "sourceId": meta.get("sourceId"),
                        "bytes": self._size(meta.get("url")),
                        "synthetic": False,
                    }
                )
        flood = self.layer_meta("floodSample")
        if flood:
            entries.append(
                {
                    "id": "flood-sample",
                    "layer": "floodSample",
                    "kind": "raster-depth",
                    "lod": 0,
                    "bounds": flood.get("bounds"),
                    "url": flood.get("url"),
                    "sourceId": flood.get("sourceId"),
                    "bytes": self._size(flood.get("url")),
                    "synthetic": bool(flood.get("synthetic")),
                }
            )
        basemap = self.manifest.get("basemap")
        if basemap:
            entries.append(
                {
                    "id": "basemap",
                    "layer": "basemap",
                    "kind": "basemap",
                    "lod": 0,
                    "bounds": basemap.get("bounds"),
                    "url": basemap.get("url"),
                    "sourceId": basemap.get("sourceId"),
                    "bytes": self._size(basemap.get("url")),
                    "synthetic": False,
                }
            )
        return entries

    def _size(self, url: Optional[str]) -> Optional[int]:
        if not url:
            return None
        try:
            return self.resolve_asset_path(url).stat().st_size
        except AssetNotFound:
            return None

    # ------------------------------------------------------------------ buildings

    def building_footprint_area_m2(self, feature: Dict[str, Any]) -> float:
        return ring_area_m2(feature_outer_ring(feature.get("geometry") or {}))

    def paginate(self, items: List[Any], limit: int, offset: int) -> Tuple[List[Any], Optional[int]]:
        total = len(items)
        page = items[offset : offset + limit]
        next_offset = offset + limit if offset + limit < total else None
        return page, next_offset
