"""coverage-areas.json: simplified city outlines (valid rings, a size bound, coordinates on the 1e-4 degree grid)."""
import json
import math

import shapely

from graph.coverage import (OUTLINE_SCALE, OUTLINE_TOLERANCE, compute_outlines, decode_ring, encode_outline, read_boundaries,
                            select_cities, simplify_outline, write_outlines)
from graph.build import build

from test_build import FIX, fresh


def _circle(cx, cy, r, n):
    return [(cx + r * math.cos(2 * math.pi * i / n), cy + r * math.sin(2 * math.pi * i / n)) for i in range(n)]


# A detailed city about 4 km across (2,000 vertices, unrounded) with a hole and an islet, and a speck of an islet.
CITY = shapely.MultiPolygon([
    shapely.Polygon(_circle(121.05, 14.62, 0.02, 2000), [_circle(121.05, 14.62, 0.004, 400)]),
    shapely.Polygon(_circle(121.10, 14.62, 0.003, 300)),
    shapely.Polygon(_circle(121.12, 14.62, 0.0001, 30)),  # about 0.01 ha: dropped
])


def test_city_selection_requires_a_psgc_shaped_ref_or_border_type_for_ways():
    boundaries = [
        ("region", "r1", {"name": "Region"}, shapely.box(120, 14, 122, 15)),
        ("city", "r2", {"name": "Town"}, CITY),
        ("city", "w3", {"name": "Cebu City Health Department", "ref": "DOH000000000023729"}, CITY),
        ("city", "w4", {"name": "City", "ref": "1380600000"}, CITY),
        ("city", "w5", {"name": "Legacy", "ref": "133900000"}, CITY),
        ("city", "w6", {"name": "Municipality", "border_type": "municipality"}, CITY),
        ("city", "w7", {"name": "Office", "ref": "1234"}, CITY),
    ]
    _, cities, _ = select_cities(boundaries)
    assert [c[1] for c in cities] == ["r2", "w4", "w5", "w6"]


def test_simplified_outline_is_valid_small_and_on_the_grid():
    g = simplify_outline(CITY)
    assert g.is_valid and g.geom_type == "MultiPolygon" and len(g.geoms) == 2  # the speck is gone
    assert len(g.geoms[0].interiors) == 1  # the hole is kept
    assert shapely.get_num_coordinates(g) < 200  # from 2,730
    # never further from the true border than the tolerance plus one grid step (about 55 m)
    kept = shapely.MultiPolygon(list(CITY.geoms)[:2])
    assert shapely.hausdorff_distance(g, kept) <= OUTLINE_TOLERANCE + 1 / OUTLINE_SCALE
    for v in shapely.get_coordinates(g).ravel():
        assert abs(round(v * OUTLINE_SCALE) - v * OUTLINE_SCALE) < 1e-6


def test_encoding_round_trips_to_valid_rings():
    g = simplify_outline(CITY)
    enc = encode_outline(g)
    assert [len(rings) for rings in enc] == [2, 1]  # outer + hole, then the islet
    assert len(json.dumps(enc, separators=(",", ":"))) < 1200  # delta-encoded integers stay short
    for part, rings in zip(g.geoms, enc):
        assert all(isinstance(v, int) for r in rings for v in r)
        outer = decode_ring(rings[0])
        assert len(outer) >= 3 and outer[0] != outer[-1]  # the closing point is implied
        poly = shapely.Polygon(outer, [decode_ring(r) for r in rings[1:]])
        assert poly.is_valid and poly.equals_exact(part, 1e-9)


def test_nothing_left_means_no_outline():
    assert simplify_outline(shapely.Polygon(_circle(121, 14, 0.00005, 20))) is None


def test_outlines_name_the_cities_coverage_lists_and_the_lone_step_matches_the_build():
    out = fresh("outlines")
    build(str(FIX / "manila.opl"), out, extract_date=20261212, log=lambda m: None)
    cov = json.loads((out / "coverage.json").read_text(encoding="utf-8"))
    areas = json.loads((out / "coverage-areas.json").read_text(encoding="utf-8"))
    assert areas["format"] == "landas-coverage-areas" and areas["scale"] == OUTLINE_SCALE
    assert areas["extract_date"] == cov["extract_date"]
    assert set(areas["areas"]) == {r[0] for r in cov["cities"]["rows"]}  # Makati only, not the mistagged city hall
    alone = fresh("outlines-alone")
    stats = write_outlines(read_boundaries(str(FIX / "manila.opl")), "2026-12-12", alone)
    assert stats["areas"] == 1 and stats["gzip_bytes"] < stats["bytes"]
    assert (alone / "coverage-areas.json").read_bytes() == (out / "coverage-areas.json").read_bytes()
    assert compute_outlines([], "2026-12-12")["areas"] == {}
