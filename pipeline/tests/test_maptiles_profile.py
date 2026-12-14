"""tiles pedestrian profile: the tile properties contract, the generated YAML and its Planetiler fixtures."""
import pytest
import yaml

from maptiles import cases, profile, tools
from maptiles.props import STATE_ATTRS, node_props, way_props


# ---- the contract, stated by hand (independent of graph.attrs) ---------------------------------------------------

def test_bare_footway_claims_nothing():
    assert way_props({"highway": "footway"}) == {"kind": "footway"}


def test_steps_are_known_bad_with_count():
    p = way_props({"highway": "steps", "step_count": "12"})
    assert p["steps"] == "yes" and p["steps_state"] == "bad" and p["step_count"] == 12


def test_road_sidewalks_per_side_and_inferred_surface():
    p = way_props({"highway": "residential", "sidewalk": "both", "surface": "asphalt"})
    assert p["sidewalk_left"] == p["sidewalk_right"] == "yes"
    assert p["sidewalk_state"] == "ok"
    assert p["surface"] == "paved" and p["inferred"] == "surface"
    assert "surface_state" not in p  # inferred is never known


def test_no_sidewalks_is_known_bad():
    assert way_props({"highway": "trunk", "sidewalk": "no"})["sidewalk_state"] == "bad"


@pytest.mark.parametrize("tags,state", [
    ({"incline": "5%"}, "ok"), ({"incline": "-5%"}, "ok"), ({"incline": "8%"}, "bad"), ({"incline": "no"}, "ok"),
    ({"width": "1.5"}, "ok"), ({"width": "1.2"}, "bad"),
])
def test_numeric_states_use_bp344_2024_baseline(tags, state):
    p = way_props({"highway": "footway", **tags})
    key = "incline_state" if "incline" in tags else "width_state"
    assert p[key] == state


def test_estimated_width_has_no_state():
    p = way_props({"highway": "footway", "est_width": "2"})
    assert p["width"] == 200 and p["inferred"] == "width" and "width_state" not in p


@pytest.mark.parametrize("tags,expected", [
    ({"crossing": "traffic_signals"}, ("traffic_signals", "ok")),
    ({"crossing": "zebra"}, ("marked", "ok")),
    ({"crossing": "unmarked"}, ("unmarked", "bad")),
    ({"crossing": "no"}, ("prohibited", "bad")),
])
def test_crossing_ways(tags, expected):
    p = way_props({"highway": "footway", "footway": "crossing", **tags})
    assert (p["crossing"], p["crossing_state"]) == expected


def test_crossing_way_of_unknown_type_stays_unknown():
    assert "crossing" not in way_props({"highway": "footway", "footway": "crossing"})


@pytest.mark.parametrize("tags", [{"highway": "footway", "foot": "no"}, {"highway": "motorway"},
                                  {"highway": "residential", "access": "private"}, {"highway": "construction"}])
def test_not_walkable(tags):
    assert way_props(tags) is None


def test_kerb_nodes():
    p = node_props({"barrier": "kerb", "kerb": "raised", "kerb:height": "0.15"})
    assert p == {"kind": "kerb", "kerb": "raised", "kerb_state": "bad", "kerb_mm": 150, "barrier": "kerb"}
    assert node_props({"kerb": "lowered"})["kerb_state"] == "ok"
    assert node_props({"amenity": "bench"}) is None


# ---- generated files ---------------------------------------------------------------------------------------------

def test_profile_and_spec_are_up_to_date():
    """pedestrian.yml and pedestrian.spec.yml are generated: regenerate with `python -m maptiles profile`."""
    assert profile.PROFILE.read_text(encoding="utf-8") == profile.render_profile()
    assert profile.SPEC.read_text(encoding="utf-8") == profile.render_spec()


def test_profile_shape():
    schema = yaml.safe_load(profile.PROFILE.read_text(encoding="utf-8"))
    assert [layer["id"] for layer in schema["layers"]] == ["ways", "areas", "points"]
    assert schema["args"]["minzoom"] == 12 and schema["args"]["maxzoom"] == 15
    assert "OpenStreetMap" in schema["attribution"]
    keys = {a["key"] for a in schema["layers"][0]["features"][0]["attributes"]}
    assert {f"{a}_state" for a in STATE_ATTRS} <= keys
    assert set(STATE_ATTRS) - {"sidewalk"} <= keys  # sidewalk is per side
    assert {"sidewalk_left", "sidewalk_right"} <= keys


def test_fixtures_exercise_every_state():
    """Each of the eleven attributes appears as known-ok and as known-bad somewhere in the fixtures."""
    seen = set()
    for _, tags in cases.WAYS:
        p = way_props(tags) or {}
        seen |= {(k, v) for k, v in p.items() if k.endswith("_state")}
    for _, tags in cases.NODES:
        p = node_props(tags) or {}
        seen |= {(k, v) for k, v in p.items() if k.endswith("_state")}
    for attr in STATE_ATTRS:
        for state in ("ok", "bad"):
            if (attr, state) == ("steps", "ok"):
                continue  # steps are only ever known as present
            assert (f"{attr}_state", state) in seen, (attr, state)


def test_fixture_names_are_unique():
    names = [n for n, _ in cases.WAYS] + [n for n, _ in cases.NODES]
    assert len(names) == len(set(names))


# ---- the YAML itself, run by Planetiler ----------------------------------------------------------------------------

def _planetiler_ready() -> bool:
    found = tools.available()
    return bool(found["java"] and found["planetiler"])


@pytest.mark.skipif(not _planetiler_ready(), reason="Java 25 and planetiler.jar not found (pipeline/tools/)")
def test_planetiler_verify_matches_reference():
    from maptiles.verify import verify
    ok, text = verify()
    assert ok, text
