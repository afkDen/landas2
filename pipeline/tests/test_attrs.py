import pytest

from graph import attrs as A


@pytest.mark.parametrize("value,cm", [
    ("1.5", 150), ("1.5 m", 150), ("1.5m", 150), ("1,5", 150), ("150 cm", 150), ("1500 mm", 150),
    ("5'", 152), ("5 ft", 152), ("5'6\"", 168), ("3 feet", 91), ("36\"", 91), ("1-2", 100), ("1.2 - 1.8 m", 120),
    ("narrow", None), ("", None), (None, None), ("0", None), ("500", None),
])
def test_parse_length_cm(value, cm):
    assert A.parse_length_cm(value) == cm


@pytest.mark.parametrize("value,mm", [("0.02", 20), ("2 cm", 20), ("15 cm", 150), ("20 mm", 20), ("0", 0),
                                      ("3", None), ("high", None)])
def test_parse_kerb_height(value, mm):
    assert A.parse_kerb_height_mm(value) == mm


@pytest.mark.parametrize("value,pm", [("up", A.INCLINE_UP), ("down", A.INCLINE_DOWN), ("yes", A.INCLINE_YES),
                                      ("no", 0), ("8%", 80), ("-5 %", -50), ("12.5%", 125), ("5°", 87),
                                      ("steep", A.INCLINE_UNKNOWN), (None, A.INCLINE_UNKNOWN)])
def test_parse_incline(value, pm):
    assert A.parse_incline(value) == pm


def test_lit_and_covered_values():
    assert A.parse_lit("18:00-06:00") == A.LIT["limited"]
    assert A.parse_lit("disused") == A.LIT["no"]
    assert A.parse_lit("maybe") == A.UNKNOWN
    assert A.parse_covered("colonnade") == A.COVERED["yes"]
    assert A.parse_covered("partial") == A.COVERED["partial"]


def test_bare_footway_invents_no_known_ok():
    a = A.way_attrs({"highway": "footway"}, A.K_FOOTWAY)
    for f in ("surface", "smoothness", "kerb", "width_cm", "ramp_wheelchair", "handrail", "tactile", "lit",
              "covered", "sidewalk_left", "sidewalk_right", "wheelchair", "step_count"):
        assert getattr(a, f) == 0, f
    assert a.incline == A.INCLINE_UNKNOWN and a.kerb_height_mm == A.KERB_HEIGHT_UNKNOWN
    assert a.opening_hours is None
    # the only non-unknown pedestrian value is steps=no, and it is flagged as inferred
    assert a.steps == A.NO and A.prov_of(a.provenance, "steps") == A.INFERRED_MEDIUM
    assert a.provenance == A.prov(steps=A.INFERRED_MEDIUM)


def test_road_width_is_sidewalk_width_not_carriageway():
    a = A.way_attrs({"highway": "residential", "width": "8", "sidewalk": "both"}, A.K_RESIDENTIAL)
    assert a.width_cm == 0
    b = A.way_attrs({"highway": "residential", "sidewalk:left:width": "1.2", "sidewalk:right:width": "0.9",
                     "sidewalk": "both"}, A.K_RESIDENTIAL)
    assert b.width_cm == 90  # the narrower side


def test_conflicting_crossing_nodes_take_the_least_protected():
    nodes = [A.Attr(kind=A.N_CROSSING, crossing=A.CROSSING["traffic_signals"]),
             A.Attr(kind=A.N_CROSSING, crossing=A.CROSSING["unmarked"])]
    a = A.way_attrs({"highway": "footway", "footway": "crossing"}, A.K_CROSSING, nodes)
    assert a.crossing == A.CROSSING["unmarked"]


def test_motorroad_and_use_sidepath_excluded():
    assert A.edge_kind({"highway": "trunk", "motorroad": "yes"}) is None
    assert A.edge_kind({"highway": "primary", "foot": "use_sidepath"}) is None
    assert A.edge_kind({"highway": "trunk"}) == A.K_TRUNK
    assert A.edge_kind({"highway": "construction"}) is None


def test_node_records():
    assert A.node_attrs({"highway": "traffic_signals"}) is None
    assert A.node_attrs({"highway": "crossing"}).crossing == A.UNKNOWN
    gate = A.node_attrs({"barrier": "gate", "access": "private"})
    assert gate.barrier == A.BARRIER["gate"] and gate.access == A.ACCESS["no"]
    stile = A.node_attrs({"barrier": "stile", "maxwidth:physical": "0.6"})
    assert stile.barrier == A.BARRIER["stile"] and stile.width_cm == 60
