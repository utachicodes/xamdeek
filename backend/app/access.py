"""Network accessibility on the mapped road graph.

This is real graph analysis, not a traffic model: Dijkstra over the OSM street
network, with a documented assumed walking speed. It is not schedule-based
(no GTFS) and not real-time traffic. Transit accessibility requires r5py plus
a GTFS feed and is reported as unavailable instead of being approximated.

Distances are computed in UTM 28N metres (the project working CRS), never by
treating lon/lat as a Cartesian plane.
"""

from __future__ import annotations

import heapq
import math
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Tuple

from .geo import to_utm, utm_distance_m

WALK_SPEED_KMH = 5.0
MAX_SNAP_M = 500.0
# Classes excluded from the pedestrian graph: they are not walkable surfaces
# or not roads. Everything else mapped is treated as walkable (documented).
NON_WALKABLE_HIGHWAYS = frozenset({"motorway", "motorway_link", "busway", "platform", "raceway"})


class OriginNotNearNetwork(Exception):
    """The origin is farther than MAX_SNAP_M from any mapped road vertex."""


@dataclass
class WalkNetwork:
    lonlat: Dict[str, Tuple[float, float]] = field(default_factory=dict)
    utm: Dict[str, Tuple[float, float]] = field(default_factory=dict)
    adjacency: Dict[str, List[Tuple[str, float]]] = field(default_factory=dict)
    total_length_m: float = 0.0
    road_features: int = 0
    excluded_features: int = 0

    @staticmethod
    def _key(lng: float, lat: float) -> str:
        return f"{lng:.7f},{lat:.7f}"

    @classmethod
    def from_roads(cls, roads: List[Dict[str, Any]]) -> "WalkNetwork":
        network = cls()
        for feature in roads:
            properties = feature.get("properties") or {}
            if properties.get("kind") not in (None, "road"):
                network.excluded_features += 1
                continue
            if properties.get("highway") in NON_WALKABLE_HIGHWAYS:
                network.excluded_features += 1
                continue
            geometry = feature.get("geometry") or {}
            parts: List[List[Tuple[float, float]]] = []
            if geometry.get("type") == "LineString":
                parts = [[(float(p[0]), float(p[1])) for p in geometry.get("coordinates") or []]]
            elif geometry.get("type") == "MultiLineString":
                parts = [
                    [(float(p[0]), float(p[1])) for p in part]
                    for part in geometry.get("coordinates") or []
                ]
            network.road_features += 1
            for part in parts:
                for (lng1, lat1), (lng2, lat2) in zip(part, part[1:]):
                    a = network._add_node(lng1, lat1)
                    b = network._add_node(lng2, lat2)
                    if a == b:
                        continue
                    length = utm_distance_m(lng1, lat1, lng2, lat2)
                    if length <= 0:
                        continue
                    network.adjacency[a].append((b, length))
                    network.adjacency[b].append((a, length))
                    network.total_length_m += length
        return network

    def _add_node(self, lng: float, lat: float) -> str:
        key = self._key(lng, lat)
        if key not in self.lonlat:
            self.lonlat[key] = (lng, lat)
            self.utm[key] = to_utm(lng, lat)
            self.adjacency[key] = []
        return key

    def nearest_node(self, lng: float, lat: float) -> Tuple[Optional[str], float]:
        if not self.utm:
            return None, math.inf
        x, y = to_utm(lng, lat)
        best_key: Optional[str] = None
        best = math.inf
        for key, (nx, ny) in self.utm.items():
            distance = math.hypot(nx - x, ny - y)
            if distance < best:
                best = distance
                best_key = key
        return best_key, best

    def dijkstra(self, start: str, max_cost: float) -> Dict[str, float]:
        distances: Dict[str, float] = {start: 0.0}
        queue: List[Tuple[float, str]] = [(0.0, start)]
        while queue:
            cost, node = heapq.heappop(queue)
            if cost > distances.get(node, math.inf):
                continue
            if cost > max_cost:
                continue
            for neighbour, weight in self.adjacency.get(node, []):
                candidate = cost + weight
                if candidate < distances.get(neighbour, math.inf) and candidate <= max_cost:
                    distances[neighbour] = candidate
                    heapq.heappush(queue, (candidate, neighbour))
        return distances


def walking_access(
    network: WalkNetwork,
    facilities: List[Dict[str, Any]],
    origin_lng: float,
    origin_lat: float,
    minutes: int,
) -> Dict[str, Any]:
    max_cost = minutes * 60.0 * (WALK_SPEED_KMH * 1000.0 / 3600.0)
    start, snap_m = network.nearest_node(origin_lng, origin_lat)
    if start is None or snap_m > MAX_SNAP_M:
        raise OriginNotNearNetwork(
            f"Origine à plus de {MAX_SNAP_M:.0f} m du réseau routier cartographié."
        )
    distances = network.dijkstra(start, max_cost)

    tree_length = 0.0
    for node, edges in network.adjacency.items():
        node_cost = distances.get(node)
        if node_cost is None:
            continue
        for neighbour, weight in edges:
            neighbour_cost = distances.get(neighbour)
            if neighbour_cost is not None and node_cost < neighbour_cost and abs(node_cost + weight - neighbour_cost) < 1e-6:
                tree_length += weight

    reachable: List[Dict[str, Any]] = []
    for feature in facilities:
        properties = feature.get("properties") or {}
        geometry = feature.get("geometry") or {}
        if geometry.get("type") != "Point":
            continue
        lng, lat = float(geometry["coordinates"][0]), float(geometry["coordinates"][1])
        node, facility_snap = network.nearest_node(lng, lat)
        if node is None:
            continue
        node_cost = distances.get(node)
        if node_cost is None:
            continue
        travel_seconds = (node_cost + facility_snap) / (WALK_SPEED_KMH * 1000.0 / 3600.0)
        travel_minutes = travel_seconds / 60.0
        if travel_minutes > minutes:
            continue
        reachable.append(
            {
                "id": properties.get("id"),
                "name": properties.get("name"),
                "category": properties.get("category") or "other",
                "lon": lng,
                "lat": lat,
                "travel_minutes": round(travel_minutes, 1),
            }
        )
    reachable.sort(key=lambda item: item["travel_minutes"])
    by_category: Dict[str, int] = {}
    for item in reachable:
        by_category[item["category"]] = by_category.get(item["category"], 0) + 1

    snapped_lng, snapped_lat = network.lonlat[start]
    return {
        "mode": "walk",
        "minutes": minutes,
        "origin": {"lon": origin_lng, "lat": origin_lat},
        "snapped": {
            "lon": snapped_lng,
            "lat": snapped_lat,
            "distance_m": round(snap_m, 1),
        },
        "speed_kmh": WALK_SPEED_KMH,
        "reachable": {
            "nodes": len(distances),
            "networkKm": round(tree_length / 1000.0, 3),
            "networkTotalKm": round(network.total_length_m / 1000.0, 3),
        },
        "facilities": reachable,
        "facilities_by_category": by_category,
        "population": None,
        "engine": {
            "name": "graph-dijkstra",
            "version": "1",
            "scheduleBased": False,
            "realTimeTraffic": False,
            "walkSpeedAssumedKmh": WALK_SPEED_KMH,
        },
        "caveats": [
            "Vitesse de marche supposée 5 km/h, sans pente, feux, barrières ni traversée difficile.",
            "Réseau OSM uniquement: trottoirs et chemins non cartographiés absents; classes non piétonnes exclues.",
            "Pas de GTFS: l’accessibilité en transport en commun exige r5py et une offre de transport.",
            "Pas de données de population: aucune estimation de population desservie n’est produite.",
            "Distance le long du réseau, pas un temps de trajet observé.",
        ],
    }
