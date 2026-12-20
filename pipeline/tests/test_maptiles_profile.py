"""tiles pedestrian profile: the tile properties contract, the generated YAML and its Planetiler fixtures."""
import pytest
import yaml

from maptiles import cases, profile, tools
from maptiles.props import (DETAIL_ZOOM, STATE_ATTRS, building_props, node_props, node_props_at, road_area_props,
                            street_props, way_props, way_props_at)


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


# ---- street-level detail (z16 only), stated by hand ----------------------------------------------------------------

ROAD = {"highway": "primary", "lanes": "4", "lanes:forward": "2", "lanes:backward": "2", "maxspeed": "60",
        "oneway": "no", "width": "14", "surface": "asphalt", "turn:lanes:forward": "left|through"}


def test_road_detail_only_at_z16():
    p16 = way_props_at(ROAD, DETAIL_ZOOM)
    assert (p16["lanes"], p16["lanes_forward"], p16["lanes_backward"]) == (4, 2, 2)
    assert p16["maxspeed"] == 60 and p16["oneway"] == "no" and p16["road_width"] == 1400
    assert p16["road_surface"] == "paved" and p16["turn_lanes_forward"] == "left|through"
    assert way_props_at(ROAD, 15) == way_props(ROAD)  # city-zoom tiles unchanged


def test_bare_road_claims_no_detail():
    """Absent tags stay absent: no default lane count, speed, width, one way or surface."""
    assert way_props_at({"highway": "primary"}, DETAIL_ZOOM) == {"kind": "primary"}


@pytest.mark.parametrize("tags", [
    {"lanes": "2;3"}, {"lanes": "0"}, {"lanes": "25"}, {"maxspeed": "PH:urban"}, {"maxspeed": "none"},
    {"maxspeed": "walk"}, {"maxspeed": "300"}, {"oneway": "maybe"}, {"turn:lanes": "|"}, {"turn:lanes": "left|1"},
    {"width": "wide"},
])
def test_road_values_that_do_not_parse_stay_unknown(tags):
    assert way_props_at({"highway": "residential", **tags}, DETAIL_ZOOM) == {"kind": "residential"}


def test_speed_units_and_one_way_rules():
    assert way_props_at({"highway": "trunk", "maxspeed": "40 mph"}, 16)["maxspeed"] == 64
    assert way_props_at({"highway": "trunk", "oneway": "-1"}, 16)["oneway"] == "-1"
    assert way_props_at({"highway": "secondary", "junction": "roundabout"}, 16)["oneway"] == "yes"
    assert way_props_at({"highway": "secondary", "junction": "roundabout", "oneway": "no"}, 16)["oneway"] == "no"
    assert "oneway" not in way_props_at({"highway": "footway", "oneway": "yes"}, 16)  # roads only


def test_estimated_road_width_is_marked_inferred():
    p = way_props_at({"highway": "service", "est_width": "4"}, 16)
    assert p["road_width"] == 400 and "road_width" in p["inferred"].split(",")
    assert "inferred" not in way_props_at({"highway": "service", "width": "4"}, 16)


def test_sidewalk_sides():
    p = way_props_at({"highway": "tertiary", "sidewalk:left": "yes", "sidewalk:right": "no",
                      "sidewalk:both:surface": "concrete", "sidewalk:right:width": "1.2"}, 16)
    assert p["sidewalk_left_surface"] == "paved" and "sidewalk_right_surface" not in p  # no sidewalk on the right
    assert p["sidewalk_right_width"] == 120  # a side's own key always counts
    p = way_props_at({"highway": "residential", "sidewalk": "yes", "sidewalk:surface": "concrete"}, 16)
    assert not any(k.startswith(("sidewalk_left_", "sidewalk_right_")) for k in p)  # which side is not known
    assert way_props_at({"highway": "residential", "sidewalk": "both"}, 16) == way_props(
        {"highway": "residential", "sidewalk": "both"})


def test_crossing_signal_detail():
    tags = {"highway": "footway", "footway": "crossing", "crossing:markings": "zebra;dots", "button_operated": "only",
            "traffic_signals:sound": "yes", "traffic_signals:vibration": "no", "traffic_signals:countdown": "yes",
            "crossing:signals": "yes"}
    p = way_props_at(tags, 16)
    assert (p["crossing_markings"], p["button"], p["audible"], p["vibration"], p["countdown"],
            p["crossing_signals"]) == ("zebra;dots", "yes", "yes", "no", "yes", "yes")
    bare = {"highway": "footway", "footway": "crossing"}
    assert way_props_at(bare, 16) == way_props(bare)
    assert "crossing_markings" not in way_props_at({**bare, "crossing:markings": "rainbow"}, 16)
    n = node_props_at({"highway": "crossing", "crossing:markings": "lines", "button_operated": "no"}, 16)
    assert n["crossing_markings"] == "lines" and n["button"] == "no"
    assert "button" not in node_props_at({"highway": "crossing", "button_operated": "no"}, 15)


def test_sidewalk_parent_road_only_from_an_explicit_tag():
    p = way_props_at({"highway": "footway", "footway": "sidewalk", "is_sidepath:of:name": "Taft Avenue"}, 16)
    assert p["street_name"] == "Taft Avenue"
    assert "street_name" not in way_props_at({"highway": "footway", "footway": "sidewalk"}, 16)


def test_street_points():
    assert street_props({"highway": "street_lamp"}) == {"kind": "street_lamp"}
    assert street_props({"natural": "tree"}) == {"kind": "tree"}
    assert street_props({"amenity": "bench"}) == {"kind": "bench"}  # backrest unknown, not "no"
    assert street_props({"amenity": "bench", "backrest": "yes"})["backrest"] == "yes"
    assert street_props({"amenity": "toilets"}) is None and street_props({"entrance": "no"}) is None
    e = street_props({"entrance": "main", "wheelchair": "limited", "door": "sliding", "automatic_door": "button",
                      "level": "1"})
    assert e == {"kind": "entrance", "entrance": "main", "wheelchair": "limited", "door": "sliding",
                 "automatic_door": "button", "level": "1"}
    # a staircase entrance claims nothing about wheelchairs on the map (the router's inferred "no" stays there)
    assert "wheelchair" not in street_props({"entrance": "staircase"})
    s = street_props({"highway": "traffic_signals", "button_operated": "yes", "traffic_signals:sound": "no"})
    assert s == {"kind": "traffic_signals", "button": "yes", "audible": "no"}


def test_entrances_leave_the_points_layer():
    assert node_props({"entrance": "main"}) is None
    assert node_props({"entrance": "yes", "barrier": "gate"})["kind"] == "barrier"


def test_road_areas():
    assert road_area_props({"area:highway": "traffic_island", "surface": "grass"}) == {
        "kind": "traffic_island", "surface": "unpaved"}
    assert road_area_props({"area:highway": "no"}) is None and road_area_props({"highway": "primary"}) is None


@pytest.mark.parametrize("tags,expected", [
    ({"building": "yes"}, {"kind": "building"}),
    ({"building": "yes", "height": "12.4"}, {"kind": "building", "height": 12}),
    ({"building": "yes", "height": "45 m", "building:levels": "9"}, {"kind": "building", "height": 45}),
    ({"building": "yes", "building:levels": "4"}, {"kind": "building", "height": 12, "inferred": "height"}),
    ({"building": "yes", "building:levels": "6", "building:min_level": "2"},
     {"kind": "building", "height": 18, "min_height": 6, "inferred": "height,min_height"}),
    ({"building": "yes", "height": "40 ft"}, {"kind": "building"}),
    ({"building": "yes", "building:levels": "0"}, {"kind": "building"}),
])
def test_building_height(tags, expected):
    assert building_props(tags) == expected


def test_detail_fixtures_cover_every_new_attribute():
    keys = set()
    for _, tags in cases.WAYS:
        keys |= set(way_props_at(tags, DETAIL_ZOOM) or {})
    for _, tags in cases.NODES + cases.STREET_AREAS:
        keys |= set(node_props_at(tags, DETAIL_ZOOM) or {}) | set(street_props(tags) or {})
    for _, tags in cases.BUILDINGS:
        keys |= set(building_props(tags) or {})
    expected = {"lanes", "lanes_forward", "lanes_backward", "turn_lanes", "turn_lanes_forward", "turn_lanes_backward",
                "road_width", "road_surface", "maxspeed", "oneway", "crossing_markings", "crossing_signals", "button",
                "audible", "vibration", "countdown", "street_name", "entrance", "door", "automatic_door", "level",
                "backrest", "shelter_type", "height", "min_height"}
    expected |= {f"sidewalk_{s}_{k}" for s in ("left", "right") for k in ("surface", "width", "smoothness", "kerb")}
    assert expected <= keys, expected - keys


# ---- generated files ---------------------------------------------------------------------------------------------

def test_profile_and_spec_are_up_to_date():
    """pedestrian.yml and pedestrian.spec.yml are generated: regenerate with `python -m maptiles profile`."""
    assert profile.PROFILE.read_text(encoding="utf-8") == profile.render_profile()
    assert profile.SPEC.read_text(encoding="utf-8") == profile.render_spec()
    assert profile.BUILDINGS.read_text(encoding="utf-8") == profile.render_buildings()
    assert profile.BUILDINGS_SPEC.read_text(encoding="utf-8") == profile.render_buildings_spec()


def test_profile_shape():
    schema = yaml.safe_load(profile.PROFILE.read_text(encoding="utf-8"))
    assert [layer["id"] for layer in schema["layers"]] == ["ways", "areas", "points", "street", "road_areas"]
    assert schema["args"]["minzoom"] == 14 and schema["args"]["maxzoom"] == 16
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
