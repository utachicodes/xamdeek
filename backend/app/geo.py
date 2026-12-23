"""Pure-Python geometry helpers shared by the API.

Coordinates are WGS84 (EPSG:4326) as stored in the GeoJSON layers. Metric
operations (lengths, graph distances) go through UTM zone 28N (EPSG:32628),
the project's working CRS. The UTM formulas are the same Snyder series used
by the frontend (``lib/geo/utm.ts``) and are checked against reference values
in the backend test suite.

No geodesy is ever approximated silently: anything that assumes a planar
metric uses UTM explicitly, and bbox filters are documented as bounding-box
(not exact geometry) intersections.
"""

from __future__ import annotations

import math
from typing import Any, Dict, Iterable, List, Optional, Tuple

Bounds = Tuple[float, float, float, float]  # west, south, east, north

WGS84_A = 6378137.0
WGS84_F = 1 / 298.257223563
WGS84_E2 = WGS84_F * (2 - WGS84_F)
UTM_K0 = 0.9996
UTM_FALSE_EASTING = 500000.0
UTM_FALSE_NORTHING_SOUTH = 10000000.0


def deg_to_rad(degrees: float) -> float:
    return degrees * math.pi / 180.0


def rad_to_deg(radians: float) -> float:
    return radians * 180.0 / math.pi


def parse_bbox(value: Optional[str]) -> Optional[Bounds]:
    """Parse ``west,south,east,north`` into a validated bbox."""
    if value is None:
        return None
    parts = value.split(",")
    if len(parts) != 4:
        raise ValueError("bbox: 4 valeurs attendues (ouest,sud,est,nord)")
    try:
        west, south, east, north = (float(part) for part in parts)
    except ValueError as error:
        raise ValueError("bbox: valeurs numériques attendues") from error
    for number in (west, south, east, north):
        if not math.isfinite(number):
            raise ValueError("bbox: valeurs finies attendues")
    if west >= east or south >= north:
        raise ValueError("bbox: ouest<est et sud<nord attendus")
    if west < -180 or east > 180 or south < -90 or north > 90:
        raise ValueError("bbox: hors des bornes WGS84")
    return (west, south, east, north)


def bbox_intersects(a: Bounds, b: Bounds) -> bool:
    return not (a[2] < b[0] or a[0] > b[2] or a[3] < b[1] or a[1] > b[3])


def bbox_contains_point(bounds: Bounds, lng: float, lat: float) -> bool:
    west, south, east, north = bounds
    return west <= lng <= east and south <= lat <= north


def _iter_coordinates(coordinates: Iterable[Any]) -> Iterable[Tuple[float, float]]:
    """Yield every (lng, lat) pair from nested GeoJSON coordinate arrays."""
    if not coordinates:
        return
    if isinstance(coordinates[0], (int, float)):
        yield (float(coordinates[0]), float(coordinates[1]))
        return
    for item in coordinates:
        for point in _iter_coordinates(item):
            yield point


def geometry_bbox(geometry: Optional[Dict[str, Any]]) -> Optional[Bounds]:
    """Bounding box of any GeoJSON geometry; None for empty geometry."""
    if not geometry:
        return None
    coordinates = geometry.get("coordinates")
    if not coordinates:
        return None
    lngs: List[float] = []
    lats: List[float] = []
    for lng, lat in _iter_coordinates(coordinates):
        lngs.append(lng)
        lats.append(lat)
    if not lngs:
        return None
    return (min(lngs), min(lats), max(lngs), max(lats))


def haversine_m(lng1: float, lat1: float, lng2: float, lat2: float) -> float:
    """Great-circle distance in metres (for sanity checks and snapping)."""
    r = 6371008.8
    phi1 = deg_to_rad(lat1)
    phi2 = deg_to_rad(lat2)
    dphi = phi2 - phi1
    dlambda = deg_to_rad(lng2 - lng1)
    h = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    return 2 * r * math.asin(min(1.0, math.sqrt(h)))


def utm_zone_for_longitude(lng: float) -> int:
    return min(60, max(1, int((lng + 180) / 6) + 1))


def central_meridian(zone: int) -> float:
    return (zone - 1) * 6 - 180 + 3


def _meridian_arc(phi: float) -> float:
    a, e2 = WGS84_A, WGS84_E2
    e4 = e2 * e2
    e6 = e4 * e2
    return a * (
        (1 - e2 / 4 - 3 * e4 / 64 - 5 * e6 / 256) * phi
        - (3 * e2 / 8 + 3 * e4 / 32 + 45 * e6 / 1024) * math.sin(2 * phi)
        + (15 * e4 / 256 + 45 * e6 / 1024) * math.sin(4 * phi)
        - (35 * e6 / 3072) * math.sin(6 * phi)
    )


def to_utm(lng: float, lat: float, zone: int = 28, northern: bool = True) -> Tuple[float, float]:
    """WGS84 -> UTM easting/northing (default zone 28N = EPSG:32628)."""
    if not (math.isfinite(lng) and math.isfinite(lat)):
        raise ValueError("to_utm: coordonnées invalides")
    if lat < -80 or lat > 84:
        raise ValueError("to_utm: latitude hors du domaine UTM (-80..84)")
    a, e2 = WGS84_A, WGS84_E2
    ep2 = e2 / (1 - e2)
    phi = deg_to_rad(lat)
    lam = deg_to_rad(lng)
    lam0 = deg_to_rad(central_meridian(zone))
    sin_phi, cos_phi, tan_phi = math.sin(phi), math.cos(phi), math.tan(phi)
    n = a / math.sqrt(1 - e2 * sin_phi * sin_phi)
    t = tan_phi * tan_phi
    c = ep2 * cos_phi * cos_phi
    big_a = cos_phi * (lam - lam0)
    a2, a3, a4, a5, a6 = big_a**2, big_a**3, big_a**4, big_a**5, big_a**6
    easting = UTM_FALSE_EASTING + UTM_K0 * n * (
        big_a + (1 - t + c) * a3 / 6 + (5 - 18 * t + t * t + 72 * c - 58 * ep2) * a5 / 120
    )
    northing_base = UTM_K0 * (
        _meridian_arc(phi)
        + n
        * tan_phi
        * (a2 / 2 + (5 - t + 9 * c + 4 * c * c) * a4 / 24 + (61 - 58 * t + t * t + 600 * c - 330 * ep2) * a6 / 720)
    )
    northing = northing_base if northern else northing_base + UTM_FALSE_NORTHING_SOUTH
    return (easting, northing)


def from_utm(easting: float, northing: float, zone: int = 28, northern: bool = True) -> Tuple[float, float]:
    """UTM easting/northing -> WGS84 (lng, lat)."""
    a, e2 = WGS84_A, WGS84_E2
    ep2 = e2 / (1 - e2)
    e1 = (1 - math.sqrt(1 - e2)) / (1 + math.sqrt(1 - e2))
    x = easting - UTM_FALSE_EASTING
    y = northing if northern else northing - UTM_FALSE_NORTHING_SOUTH
    m = y / UTM_K0
    mu = m / (a * (1 - e2 / 4 - 3 * e2 * e2 / 64 - 5 * e2**3 / 256))
    phi1 = (
        mu
        + (3 * e1 / 2 - 27 * e1**3 / 32) * math.sin(2 * mu)
        + (21 * e1**2 / 16 - 55 * e1**4 / 32) * math.sin(4 * mu)
        + 151 * e1**3 / 96 * math.sin(6 * mu)
        + 1097 * e1**4 / 512 * math.sin(8 * mu)
    )
    sin_phi1, cos_phi1, tan_phi1 = math.sin(phi1), math.cos(phi1), math.tan(phi1)
    c1 = ep2 * cos_phi1 * cos_phi1
    t1 = tan_phi1 * tan_phi1
    n1 = a / math.sqrt(1 - e2 * sin_phi1 * sin_phi1)
    r1 = a * (1 - e2) / (1 - e2 * sin_phi1 * sin_phi1) ** 1.5
    d = x / (n1 * UTM_K0)
    d2, d3, d4, d5, d6 = d**2, d**3, d**4, d**5, d**6
    lat_rad = phi1 - (n1 * tan_phi1 / r1) * (
        d2 / 2
        - (5 + 3 * t1 + 10 * c1 - 4 * c1 * c1 - 9 * ep2) * d4 / 24
        + (61 + 90 * t1 + 298 * c1 + 45 * t1 * t1 - 252 * ep2 - 3 * c1 * c1) * d6 / 720
    )
    lng_rad = deg_to_rad(central_meridian(zone)) + (
        d - (1 + 2 * t1 + c1) * d3 / 6 + (5 - 2 * c1 + 28 * t1 - 3 * c1 * c1 + 8 * ep2 + 24 * t1 * t1) * d5 / 120
    ) / cos_phi1
    return (rad_to_deg(lng_rad), rad_to_deg(lat_rad))


def utm_distance_m(lng1: float, lat1: float, lng2: float, lat2: float, zone: int = 28) -> float:
    """Planar distance in metres using UTM 28N (accurate at city scale)."""
    x1, y1 = to_utm(lng1, lat1, zone)
    x2, y2 = to_utm(lng2, lat2, zone)
    return math.hypot(x2 - x1, y2 - y1)


def ring_area_m2(ring: List[Tuple[float, float]], zone: int = 28) -> float:
    """Shoelace area of a lon/lat ring, computed in UTM metres."""
    if len(ring) < 3:
        return 0.0
    projected = [to_utm(lng, lat, zone) for lng, lat in ring]
    area = 0.0
    for index, (x1, y1) in enumerate(projected):
        x2, y2 = projected[(index + 1) % len(projected)]
        area += x1 * y2 - x2 * y1
    return abs(area) / 2.0


def point_in_ring(lng: float, lat: float, ring: List[Tuple[float, float]]) -> bool:
    """Ray-casting point-in-polygon (ring may be open or closed)."""
    inside = False
    count = len(ring)
    if count < 3:
        return False
    j = count - 1
    for i in range(count):
        xi, yi = ring[i]
        xj, yj = ring[j]
        if (yi > lat) != (yj > lat) and lng < (xj - xi) * (lat - yi) / (yj - yi) + xi:
            inside = not inside
        j = i
    return inside


def polygon_centroid(ring: List[Tuple[float, float]]) -> Optional[Tuple[float, float]]:
    """Area-weighted centroid of a ring; falls back to the vertex mean."""
    if not ring:
        return None
    if len(ring) < 3:
        return (sum(p[0] for p in ring) / len(ring), sum(p[1] for p in ring) / len(ring))
    area = 0.0
    cx = 0.0
    cy = 0.0
    for index, (x1, y1) in enumerate(ring):
        x2, y2 = ring[(index + 1) % len(ring)]
        cross = x1 * y2 - x2 * y1
        area += cross
        cx += (x1 + x2) * cross
        cy += (y1 + y2) * cross
    if abs(area) < 1e-12:
        return (sum(p[0] for p in ring) / len(ring), sum(p[1] for p in ring) / len(ring))
    return (cx / (3 * area), cy / (3 * area))


def feature_outer_ring(geometry: Dict[str, Any]) -> List[Tuple[float, float]]:
    """Outer ring of a Polygon/MultiPolygon (largest polygon for multi)."""
    if geometry.get("type") == "Polygon":
        coordinates = geometry.get("coordinates") or []
        return [(float(p[0]), float(p[1])) for p in coordinates[0]] if coordinates else []
    if geometry.get("type") == "MultiPolygon":
        best: List[Tuple[float, float]] = []
        best_area = -1.0
        for polygon in geometry.get("coordinates") or []:
            ring = [(float(p[0]), float(p[1])) for p in polygon[0]] if polygon else []
            area = ring_area_m2(ring)
            if area > best_area:
                best, best_area = ring, area
        return best
    return []


def line_coordinates(geometry: Dict[str, Any]) -> List[List[Tuple[float, float]]]:
    """Every part of a LineString/MultiLineString as a list of vertices."""
    kind = geometry.get("type")
    coordinates = geometry.get("coordinates") or []
    if kind == "LineString":
        return [[(float(p[0]), float(p[1])) for p in coordinates]]
    if kind == "MultiLineString":
        return [[(float(p[0]), float(p[1])) for p in part] for part in coordinates]
    return []


def line_length_m(vertices: List[Tuple[float, float]], zone: int = 28) -> float:
    """UTM length of a polyline in metres."""
    total = 0.0
    for (lng1, lat1), (lng2, lat2) in zip(vertices, vertices[1:]):
        total += utm_distance_m(lng1, lat1, lng2, lat2, zone)
    return total
