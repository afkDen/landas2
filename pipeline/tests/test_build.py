"""End-to-end: OPL fixtures (Manila and Cebu tagging edge cases) -> tiles -> decode -> assert attributes."""
import json
from pathlib import Path

import shutil

import pytest

from graph import attrs as A
from graph.build import build
from graph.fmt import decode
from graph.text import has_combining_marks

FIX = Path(__file__).parent / "fixtures"
# Build output goes under data/build/ (gitignored); the system temp folder may not be writable in sandboxes.
OUT = Path(__file__).resolve().parents[2] / "data" / "build" / "pytest"


def fresh(name: str) -> Path:
    d = OUT / name
    shutil.rmtree(d, ignore_errors=True)
    d.mkdir(parents=True)
    return d


class Built:
    def __init__(self, out: Path):
        self.out = out
        self.tiles = {}
        for f in (out / "graph").glob("*/*/*.bin"):
            self.tiles[(int(f.parent.parent.name), int(f.parent.name), int(f.stem))] = decode(f.read_bytes())
        self.coverage = json.loads((out / "coverage.json").read_text(encoding="utf-8"))
        for k in ("cities", "barangays"):  # columnar tables -> dicts for the assertions
            t = self.coverage[k]
            self.coverage[k] = [dict(zip(t["columns"], row)) for row in t["rows"]]
        self.index = json.loads((out / "graph" / "tiles.json").read_text(encoding="utf-8"))

    def edges(self, way):
        """[(edge, attr, name, tile, shape)] for one OSM way, deduplicated across tiles, ordered by seq."""
        seen, out = set(), []
        for key, t in sorted(self.tiles.items()):
            for i, e in enumerate(t.edges):
                if e[5] == way and e[6] not in seen:
                    seen.add(e[6])
                    out.append((e, t.attrs[e[3]], None if e[4] < 0 else t.strings[e[4]], t, t.shapes[i]))
        return sorted(out, key=lambda r: r[0][6])

    def attr(self, way):
        recs = {r[1] for r in self.edges(way)}
        assert len(recs) == 1, f"way {way}: {len(recs)} records"
        return recs.pop()

    def node(self, x, y):
        for t in self.tiles.values():
            for n in t.nodes[:t.internal_count]:
                if (n[0], n[1]) == (round(x * 1e7), round(y * 1e7)):
                    return None if n[2] < 0 else t.attrs[n[2]]
        raise KeyError((x, y))


@pytest.fixture(scope="module")
def manila():
    out = fresh("manila")
    build(str(FIX / "manila.opl"), out, extract_date=20261212, log=lambda m: None)
    return Built(out)


@pytest.fixture(scope="module")
def cebu():
    out = fresh("cebu")
    build(str(FIX / "cebu.opl"), out, extract_date=20261212, log=lambda m: None)
    return Built(out)


# ---- walkability --------------------------------------------------------------------------------------------------

def test_private_excluded_unless_foot_allowed(manila):
    assert manila.edges(11) == []          # access=private
    assert len(manila.edges(12)) == 1      # access=private + foot=yes
    assert manila.attr(12).access == A.ACCESS["yes"]


def test_foot_no_and_motorway_excluded_trunk_included(manila):
    assert manila.edges(24) == [] and manila.edges(23) == []
    assert manila.attr(22).kind == A.K_TRUNK


def test_cycleway_only_with_foot(cebu):
    assert cebu.edges(10) == []
    assert cebu.attr(11).kind == A.K_CYCLEWAY


def test_pedestrian_area_outline_is_walkable_and_not_a_self_loop(manila):
    plaza = manila.edges(13)
    assert plaza and all(r[1].kind == A.K_AREA_OUTLINE for r in plaza)
    assert all(e[0] != e[1] or t is not t for (e, _, _, t, _) in plaza)
    assert plaza[0][2] == "Plaza"


def test_footway_area_outline_and_closed_loop_split(cebu, manila):
    assert cebu.attr(7).kind == A.K_AREA_OUTLINE
    loop = manila.edges(26)
    assert len(loop) == 2 and all(e[0] != e[1] for (e, *_rest) in loop)


# ---- sidewalks ----------------------------------------------------------------------------------------------------

def test_sidewalk_both_is_known_on_both_sides(manila):
    a = manila.attr(1)
    assert (a.sidewalk_left, a.sidewalk_right) == (A.SIDEWALK["yes"], A.SIDEWALK["yes"])
    assert A.prov_of(a.provenance, "sidewalk") == A.EXPLICIT


def test_sidewalk_separate_vs_separate_sidewalk_way(manila):
    road = manila.attr(2)
    assert (road.sidewalk_left, road.sidewalk_right) == (A.SIDEWALK["separate"], A.SIDEWALK["separate"])
    sw = manila.attr(3)
    assert sw.kind == A.K_SIDEWALK and sw.surface == A.SURFACE["paved"] and sw.width_cm == 150


def test_sidewalk_side_keys_and_unspecified_yes(cebu):
    a = cebu.attr(1)
    assert (a.sidewalk_left, a.sidewalk_right) == (A.SIDEWALK["yes"], A.SIDEWALK["no"])
    b = cebu.attr(2)
    assert (b.sidewalk_left, b.sidewalk_right) == (A.SIDEWALK["separate"],) * 2
    c = cebu.attr(3)
    assert (c.sidewalk_left, c.sidewalk_right) == (A.SIDEWALK["some_side"],) * 2
    assert c.width_cm == 150                                   # sidewalk:width=1,5 (comma decimal)
    assert c.surface == A.SURFACE["paved"] and A.prov_of(c.provenance, "surface") == A.INFERRED_LOW  # I4


def test_unknown_sidewalk_stays_unknown(manila):
    a = manila.attr(22)
    assert (a.sidewalk_left, a.sidewalk_right) == (A.UNKNOWN, A.UNKNOWN)
    assert a.lit == A.UNKNOWN and a.surface == A.UNKNOWN and a.width_cm == 0 and a.incline == A.INCLINE_UNKNOWN


# ---- crossings, kerbs, tactile ------------------------------------------------------------------------------------

def test_crossing_type_inferred_from_node_with_kerb_and_tactile_nodes(manila):
    a = manila.attr(4)
    assert a.kind == A.K_CROSSING and a.crossing == A.CROSSING["traffic_signals"]
    assert A.prov_of(a.provenance, "crossing") == A.INFERRED_HIGH  # I3
    lowered = manila.node(121.0030, 14.5501)
    assert lowered.kind == A.N_KERB and lowered.kerb == A.KERB["lowered"] and lowered.tactile == A.YES
    raised = manila.node(121.0030, 14.5499)
    assert raised.kerb == A.KERB["raised"] and raised.tactile == A.UNKNOWN
    signal = manila.node(121.0030, 14.5500)
    assert signal.kind == A.N_CROSSING and signal.audible_signal == A.YES


def test_crossing_explicit_without_kerb_or_tactile(manila):
    a = manila.attr(5)
    assert a.crossing == A.CROSSING["unmarked"] and A.prov_of(a.provenance, "crossing") == A.EXPLICIT
    assert a.tactile == A.UNKNOWN and a.kerb == A.UNKNOWN


def test_non_crossing_edges_say_not_a_crossing(manila):
    assert manila.attr(1).crossing == A.CROSSING["none"]


def test_kerb_heights_and_markings(cebu):
    assert cebu.node(123.8920, 10.3001).kerb_height_mm == 20
    assert cebu.node(123.8920, 10.2999).kerb_height_mm == 150
    zebra = cebu.node(123.8920, 10.3000)
    assert zebra.crossing == A.CROSSING["marked"] and zebra.crossing_island == A.NO
    w = cebu.attr(4)
    assert w.kerb == A.KERB["lowered"] and w.crossing == A.CROSSING["marked"]


def test_barrier_node(cebu):
    b = cebu.node(123.9000, 10.3000)
    assert b.kind == A.N_BARRIER and b.barrier == A.BARRIER["bollard"]


# ---- steps, elevators, covered, footbridges -----------------------------------------------------------------------

def test_steps_with_ramp_wheelchair(manila, cebu):
    s = manila.attr(6)
    assert s.kind == A.K_STEPS and s.steps == A.YES and A.prov_of(s.provenance, "steps") == A.EXPLICIT
    assert s.ramp_wheelchair == A.YES and s.step_count == 12 and s.handrail == A.YES and s.incline == A.INCLINE_UP
    c = cebu.attr(5)
    assert c.ramp_wheelchair == A.NO and c.incline == A.INCLINE_DOWN


def test_non_steps_are_inferred_no_steps_never_known(manila):
    a = manila.attr(8)
    assert a.steps == A.NO and A.prov_of(a.provenance, "steps") == A.INFERRED_MEDIUM  # I1


def test_elevator_node(manila):
    e = manila.node(121.0060, 14.5515)
    assert e.kind == A.N_ELEVATOR and e.elevator == A.YES and e.wheelchair == A.WHEELCHAIR["yes"]
    assert e.opening_hours == "Mo-Su 05:00-22:00"


def test_covered_footbridge_covered_walkway_and_corridor(manila, cebu):
    fb = manila.attr(7)
    assert fb.structure == A.STRUCTURE["bridge"] and fb.covered == A.COVERED["yes"]
    assert A.prov_of(fb.provenance, "covered") == A.EXPLICIT
    assert manila.edges(7)[0][2] == "Ayala Footbridge"
    assert manila.attr(9).covered == A.COVERED["yes"]
    corridor = manila.attr(10)
    assert corridor.kind == A.K_CORRIDOR and corridor.covered == A.COVERED["yes"]
    assert A.prov_of(corridor.provenance, "covered") == A.INFERRED_HIGH  # I2
    assert corridor.structure == A.STRUCTURE["indoor"]
    tunnel = cebu.attr(9)
    assert tunnel.structure == A.STRUCTURE["tunnel"] and A.prov_of(tunnel.provenance, "covered") == A.INFERRED_HIGH
    arcade = cebu.attr(6)
    assert arcade.covered == A.COVERED["yes"] and arcade.lit == A.LIT["no"]
    assert arcade.surface == A.SURFACE["paved_rough"] and arcade.smoothness == A.SMOOTHNESS["bad"]


def test_plain_footway_covered_is_unknown(manila):
    assert manila.attr(8).covered == A.UNKNOWN


# ---- incline and width --------------------------------------------------------------------------------------------

def test_incline_values(manila, cebu):
    assert manila.attr(15).incline == 80
    assert manila.attr(16).incline == A.INCLINE_DOWN
    assert manila.attr(17).incline == -50
    assert cebu.attr(8).incline == 213  # 12 degrees -> tan = 21.3 %


def test_width_metres_feet_and_estimates(manila, cebu):
    assert manila.attr(18).width_cm == 152   # 5'
    assert manila.attr(19).width_cm == 91    # 3 ft
    assert manila.attr(20).width_cm == 120   # 1.2 m
    est = manila.attr(21)
    assert est.width_cm == 200 and A.prov_of(est.provenance, "width") == A.INFERRED_LOW  # I5
    assert cebu.attr(8).width_cm == 0        # width=narrow -> unknown


def test_lit_values(manila, cebu):
    assert manila.attr(1).lit == A.LIT["yes"]
    assert cebu.attr(1).lit == A.LIT["yes"]


# ---- graph structure ----------------------------------------------------------------------------------------------

def test_edge_lengths_and_shapes(manila):
    (e, _a, _n, t, shape), = manila.edges(26)[:1]
    assert e[2] > 0
    road = manila.edges(1)  # n1-n2 / n2-n3 split at junction? n2 is not a junction -> one edge with one shape point
    assert len(road) == 1 and len(road[0][4]) == 1
    assert 2100 <= road[0][0][2] <= 2200  # ~215 m along 0.002 deg of longitude at 14.55 N, in dm


def test_border_edge_is_in_both_tiles_with_ghosts_that_stitch(manila):
    tiles = [k for k, t in manila.tiles.items() if any(e[5] == 25 for e in t.edges)]
    assert len(tiles) == 2
    a, b = (manila.tiles[k] for k in sorted(tiles))
    for t, other in ((a, b), (b, a)):
        ghosts = [i for i in t.ids if i[0] >= t.internal_count]
        assert ghosts, "far endpoint must be a ghost"
        for node, osm_id, home in ghosts:
            assert home > 0 and t.neighbours[home - 1] == (other.z, other.x, other.y)
            assert any(i[1] == osm_id and i[0] < other.internal_count and i[2] == 0 for i in other.ids)


def test_tile_index_lists_every_tile(manila):
    assert manila.index["format_version"] == 1 and manila.index["extract_date"] == "2026-12-12"
    assert manila.index["base_zoom"] == 12
    assert sorted((t[0], t[1], t[2]) for t in manila.index["tiles"]) == sorted(manila.tiles)


# ---- text ---------------------------------------------------------------------------------------------------------

def test_names_are_nfc_without_combining_marks(manila, cebu):
    assert manila.edges(1)[0][2] == "Calle Parañaque"
    assert manila.edges(2)[0][2] == "Las Piñas Road"
    for built in (manila, cebu):
        for t in built.tiles.values():
            assert not any(has_combining_marks(s) for s in t.strings)
        text = json.dumps(built.coverage, ensure_ascii=False)
        assert not has_combining_marks(text)


# ---- coverage -----------------------------------------------------------------------------------------------------

def test_coverage_tiers_levels_and_keys(manila, cebu):
    m, c = manila.coverage, cebu.coverage
    assert m["extract_date"] == "2026-12-12" and m["admin_levels"] == {"region": 3, "city": 6, "barangay": 10}
    (makati,) = m["cities"]  # the city hall closed way tagged admin_level=6 is not a city
    assert makati["tier"] == 1 and makati["psgc"] == "1380300000" and makati["region"] == "Metro Manila"
    (belair,) = m["barangays"]
    assert belair["city"] == makati["id"] and belair["tier"] == 1
    (cebu_city,) = c["cities"]
    assert cebu_city["tier"] == 2
    (nino,) = c["barangays"]
    assert nino["name"] == "Santo Niño" and nino["key"] == "santo nino" and nino["tier"] == 2
    for area in (makati, belair, cebu_city):
        assert 0 <= area["checked"] <= 1 and area["level"] in ("well", "partly", "not")
        assert area["walk_km"] > 0 and 0 <= area["sidewalk"] <= 1 and 0 <= area["lit"] <= 1
    assert cebu_city["crossings"] == 2 and cebu_city["crossing_known"] == 1.0  # zebra node + crossing way


def test_coverage_sidewalk_share_counts_known_roads(cebu):
    # roads: w1 (left yes), w2 (separate), w3 (sidewalk=yes) all known; w12 track unknown -> share < 1
    s = cebu.coverage["national"]["sidewalk"]
    assert 0.5 < s < 1.0


# ---- adaptive tiles -----------------------------------------------------------------------------------------------

def test_dense_tiles_split_into_children_and_still_stitch():
    out = fresh("manila-split")
    stats = build(str(FIX / "manila.opl"), out, extract_date=20261212, coverage=False, split_bytes=60,
                  log=lambda m: None)
    b = Built.__new__(Built)
    b.tiles = {}
    for f in (out / "graph").glob("*/*/*.bin"):
        b.tiles[(int(f.parent.parent.name), int(f.parent.name), int(f.stem))] = decode(f.read_bytes())
    assert max(z for z, _, _ in b.tiles) > 12 and stats["tiles"]["tiles"] == len(b.tiles)
    for (z, x, y), t in b.tiles.items():
        assert (t.z, t.x, t.y) == (z, x, y)
        for node, osm_id, home in t.ids:
            if home:
                assert t.neighbours[home - 1] in b.tiles, "ghost home tile must exist"
                other = b.tiles[t.neighbours[home - 1]]
                assert any(i[1] == osm_id and i[0] < other.internal_count for i in other.ids)
    # every edge of the unsplit build is still present exactly once per (way, seq)
    keys = {(e[5], e[6]) for t in b.tiles.values() for e in t.edges}
    whole = Built.__new__(Built)
    whole.tiles = {}
    ref = fresh("manila-whole")
    build(str(FIX / "manila.opl"), ref, extract_date=20261212, coverage=False, log=lambda m: None)
    for f in (ref / "graph").glob("*/*/*.bin"):
        whole.tiles[f] = decode(f.read_bytes())
    assert keys == {(e[5], e[6]) for t in whole.tiles.values() for e in t.edges}
