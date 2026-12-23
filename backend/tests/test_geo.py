"""Coordinate, projection and geometry correctness."""

from __future__ import annotations

import math

import pytest

from app.geo import (
    bbox_intersects,
    from_utm,
    geometry_bbox,
    haversine_m,
    line_length_m,
    parse_bbox,
    point_in_ring,
    polygon_centroid,
    ring_area_m2,
    to_utm,
    utm_distance_m,
)

# Reference values computed with proj4 (independent implementation), shared
# with the frontend test suite: tests/geo.test.ts.
REFERENCES = [
    (-17.3906, 14.7645, 242648.1078, 1633647.7293),
    (-17.4, 14.75, 241618.5302, 1632053.5586),
    (-17.38, 14.78, 243807.9728, 1635351.2403),
    (-16.5, 15.5, 339103.7619, 1714192.3673),
]


def test_utm_matches_independent_reference_values():
    for lng, lat, easting, northing in REFERENCES:
        x, y = to_utm(lng, lat, zone=28, northern=True)
        assert x == pytest.approx(easting, abs=0.05)
        assert y == pytest.approx(northing, abs=0.05)


def test_utm_round_trips_to_sub_millimetre():
    for lng, lat in [(-17.3906, 14.7645), (-17.1, 14.9), (-16.2, 15.2)]:
        x, y = to_utm(lng, lat)
        back_lng, back_lat = from_utm(x, y)
        assert back_lng == pytest.approx(lng, abs=1e-8)
        assert back_lat == pytest.approx(lat, abs=1e-8)


def test_utm_central_meridian_is_false_easting():
    x, y = to_utm(-15, 0, zone=28)
    assert x == pytest.approx(500000, abs=0.001)
    assert y == pytest.approx(0, abs=0.001)


def test_utm_rejects_invalid_latitude():
    with pytest.raises(ValueError):
        to_utm(-17.39, 89.5)


def test_parse_bbox_validates():
    assert parse_bbox(None) is None
    assert parse_bbox("-17.4,14.76,-17.38,14.78") == (-17.4, 14.76, -17.38, 14.78)
    for invalid in ["1,2,3", "a,b,c,d", "1,2,0,4", "1,4,3,2", "-200,0,1,1", "nan,0,1,1"]:
        with pytest.raises(ValueError):
            parse_bbox(invalid)


def test_bbox_intersects_is_inclusive_at_edges():
    a = (-17.4, 14.76, -17.39, 14.77)
    assert bbox_intersects(a, (-17.395, 14.765, -17.385, 14.775))
    assert bbox_intersects(a, (-17.39, 14.77, -17.38, 14.78))  # touching corner
    assert not bbox_intersects(a, (-17.38, 14.78, -17.37, 14.79))


def test_geometry_bbox_handles_every_geojson_shape():
    point = {"type": "Point", "coordinates": [-17.39, 14.76]}
    assert geometry_bbox(point) == (-17.39, 14.76, -17.39, 14.76)
    line = {"type": "LineString", "coordinates": [[-17.40, 14.76], [-17.38, 14.78]]}
    assert geometry_bbox(line) == (-17.40, 14.76, -17.38, 14.78)
    polygon_with_hole = {
        "type": "Polygon",
        "coordinates": [
            [[-17.40, 14.76], [-17.38, 14.76], [-17.38, 14.78], [-17.40, 14.78], [-17.40, 14.76]],
            [[-17.395, 14.765], [-17.385, 14.765], [-17.385, 14.775], [-17.395, 14.775]],
        ],
    }
    assert geometry_bbox(polygon_with_hole) == (-17.40, 14.76, -17.38, 14.78)
    multi = {
        "type": "MultiPolygon",
        "coordinates": [[[[-17.40, 14.76], [-17.39, 14.76], [-17.39, 14.77]]], [[[-17.30, 14.80], [-17.31, 14.81]]]],
    }
    assert geometry_bbox(multi) == (-17.40, 14.76, -17.30, 14.81)
    assert geometry_bbox({"type": "GeometryCollection", "geometries": []}) is None
    assert geometry_bbox(None) is None


def test_haversine_sanity():
    one_degree_lat = haversine_m(0, 0, 0, 1)
    assert 110_500 < one_degree_lat < 111_500


def test_utm_distance_matches_haversine_at_city_scale():
    lng1, lat1, lng2, lat2 = -17.3906, 14.7645, -17.3850, 14.7700
    planar = utm_distance_m(lng1, lat1, lng2, lat2)
    spherical = haversine_m(lng1, lat1, lng2, lat2)
    assert planar == pytest.approx(spherical, rel=0.01)


def test_ring_area_cross_checked_against_haversine_rectangle():
    square = [
        (-17.400, 14.760),
        (-17.399, 14.760),
        (-17.399, 14.761),
        (-17.400, 14.761),
        (-17.400, 14.760),
    ]
    width = haversine_m(-17.400, 14.760, -17.399, 14.760)
    height = haversine_m(-17.400, 14.760, -17.400, 14.761)
    assert ring_area_m2(square) == pytest.approx(width * height, rel=0.01)


def test_point_in_ring_and_centroid():
    square = [(-17.400, 14.760), (-17.399, 14.760), (-17.399, 14.761), (-17.400, 14.761)]
    assert point_in_ring(-17.3995, 14.7605, square)
    assert not point_in_ring(-17.401, 14.7605, square)
    cx, cy = polygon_centroid(square)
    assert cx == pytest.approx(-17.3995, abs=1e-7)
    assert cy == pytest.approx(14.7605, abs=1e-7)


def test_line_length_uses_metric_crs():
    length = line_length_m([(-17.400, 14.760), (-17.399, 14.760)])
    expected = haversine_m(-17.400, 14.760, -17.399, 14.760)
    assert length == pytest.approx(expected, rel=0.01)
    assert math.isfinite(length)
