"""Generates the Planetiler YAML profile `pedestrian.yml` (run: python -m maptiles profile, from pipeline/).

Planetiler's YAML expressions are CEL without local variables, so the same sub-expression (for example "the
sidewalk width tag of this road") has to be written out wherever it is used. Writing the YAML by hand would mean
copying long expressions many times; this module builds them from small functions instead, one per rule of
`graph.attrs` (T018), and `props.py` is the reference the generated YAML is tested against (`pedestrian.spec.yml`,
`planetiler verify`). Do not edit `pedestrian.yml` by hand: change this file and regenerate.
"""
import json
from pathlib import Path

import yaml

from graph import attrs as A

from .props import BASELINE

HERE = Path(__file__).resolve().parent
PROFILE = HERE / "pedestrian.yml"
SPEC = HERE / "pedestrian.spec.yml"

ATTRIBUTION = ('<a href="https://www.openstreetmap.org/copyright" target="_blank">&copy; OpenStreetMap '
               'contributors</a>')
MIN_ZOOM, MAX_ZOOM = 12, 15

ROADS = ["living_street", "residential", "service", "track", "unclassified", "tertiary", "tertiary_link",
         "secondary", "secondary_link", "primary", "primary_link", "trunk", "trunk_link"]
MOTORWAYS = ["motorway", "motorway_link"]
FOOT_OK = sorted(A.FOOT_OK)
WALKABLE = ["footway", "path", "pedestrian", "steps", "corridor", "elevator", "platform", "crossing", *ROADS,
            *MOTORWAYS, "cycleway", "bridleway", "busway", "road"]
# Zoom by kind: dedicated walkways (footways, sidewalks, crossings, steps...) from z12; main roads (where the
# sidewalk tags matter) from z13; minor roads from z14 (the basemap already draws them; measured 2026-12-13: drawing
# them from z13 put the layer at 194 MB against its 150 MB budget).
MAIN_ROADS = ["tertiary", "tertiary_link", "secondary", "secondary_link", "primary", "primary_link", "trunk",
              "trunk_link", *MOTORWAYS, "bridleway", "busway", "road"]
MINOR_ROADS = ["living_street", "residential", "service", "track", "unclassified"]


# ---- CEL building blocks -----------------------------------------------------------------------------------------

def lit(s: str) -> str:
    """CEL string literal."""
    return json.dumps(s, ensure_ascii=False)


def lst(items) -> str:
    return "[" + ", ".join(lit(i) for i in items) + "]"


def has(k: str) -> str:
    return f"feature.tags.has({lit(k)})"


def tag(k: str) -> str:
    """Raw tag value, "" when absent."""
    return f"feature.tags.getOrDefault({lit(k)}, \"\")"


def low(expr: str) -> str:
    return f"{expr}.trim().lowerAscii()"


def script(expr: str) -> str:
    return "${ " + expr + " }"


def let(value: str, var: str, body: str) -> str:
    """Evaluate `value` once and name it `var` inside `body` (CEL has no local variables; a one-element map does)."""
    return f"[{value}].map({var}, {body})[0]"


def any_of(*conds: str) -> str:
    return "(" + " || ".join(conds) + ")"


def all_of(*conds: str) -> str:
    return "(" + " && ".join(conds) + ")"


def ternary(*pairs, default: str = "null") -> str:
    """cond1 ? v1 : cond2 ? v2 : ... : default."""
    out = default
    for cond, value in reversed(pairs):
        out = f"({cond} ? {value} : {out})"
    return out


HW = tag("highway")
FOOT = tag("foot")
FOOT_IS_OK = f"({FOOT} in {lst(FOOT_OK)})"
IS_ROAD = f"({HW} in {lst(ROADS + MOTORWAYS)})"


def _sub(first: str, second: str) -> str:
    """`tags.get(first) or tags.get(second)` (T018's footway/path sub-tag)."""
    return f"({has(first)} ? {tag(first)} : {tag(second)})"


KIND = ternary(
    (f"{HW} in [\"footway\", \"path\"]",
     ternary((f"{_sub('footway', 'path')} == \"sidewalk\"", lit("sidewalk")),
             (f"{_sub('footway', 'path')} == \"crossing\"", lit("crossing")), default=HW)),
    (f"{HW} == \"pedestrian\"", lit("pedestrian")),
    (f"{HW} in {lst(['steps', 'corridor', 'elevator', 'platform', 'crossing'])}", HW),
    (f"{HW} in {lst(ROADS)}", f"{HW}.replace(\"_link\", \"\")"),
    (f"{HW} in {lst(MOTORWAYS)}", lit("motorway")),
    (f"{HW} == \"cycleway\"",
     ternary((f"{_sub('footway', 'cycleway')} == \"crossing\"", lit("crossing")),
             (f"{_sub('footway', 'cycleway')} == \"sidewalk\"", lit("sidewalk")), default=lit("cycleway"))),
    default=lit("other"))


# ---- number parsers (graph.attrs.parse_length_cm, parse_kerb_height_mm, parse_incline) -----------------------------

_N = r"[0-9]+(?:[.,][0-9]+)?"
RE_FT_IN = r"(?i)^\s*([0-9]+(?:\.[0-9]+)?)\s*(?:'|ft|feet|foot)\s*(?:([0-9]+(?:\.[0-9]+)?)\s*(?:\"|in|inch|inches))?\s*$"
RE_INCH = r"(?i)^\s*([0-9]+(?:\.[0-9]+)?)\s*(?:\"|in|inch|inches)\s*$"
RE_METRIC = r"(?i)^\s*(" + _N + r")\s*(m|cm|mm|metres?|meters?)?\s*$"
RE_RANGE = r"(?i)^\s*(" + _N + r")\s*(?:-|–|to)\s*(" + _N + r")\s*(m|cm|mm)?\s*$"


def _num(v: str, pattern: str, group: int) -> str:
    """double() of a regex group (comma decimals allowed)."""
    return f"double({v}.replaceRegex({lit(pattern)}, {lit('$' + str(group))}).replace(\",\", \".\"))"


def _unit_scale(v: str, pattern: str, group: int) -> str:
    unit = f"{v}.replaceRegex({lit(pattern)}, {lit('$' + str(group))}).lowerAscii()"
    return let(unit, "u", ternary(("u == \"cm\"", "1.0"), ("u == \"mm\"", "0.1"), default="100.0"))


def raw_cm(v: str) -> str:
    """Unrounded centimetres of an OSM length string, or -1.0 when it does not parse."""
    s = "s"
    ft_in = (f"({_num(s, RE_FT_IN, 1)} * 12.0 + ({s}.replaceRegex({lit(RE_FT_IN)}, \"$2\") == \"\" ? 0.0 : "
             f"{_num(s, RE_FT_IN, 2)})) * 2.54")
    inch = f"{_num(s, RE_INCH, 1)} * 2.54"
    metric = f"{_num(s, RE_METRIC, 1)} * {_unit_scale(s, RE_METRIC, 2)}"
    rng = f"min([{_num(s, RE_RANGE, 1)}, {_num(s, RE_RANGE, 2)}]) * {_unit_scale(s, RE_RANGE, 3)}"
    return let(v, s, ternary((f"{s}.matches({lit(RE_FT_IN)})", ft_in), (f"{s}.matches({lit(RE_INCH)})", inch),
                             (f"{s}.matches({lit(RE_METRIC)})", metric), (f"{s}.matches({lit(RE_RANGE)})", rng),
                             default="-1.0"))


def length_ok(v: str) -> str:
    """parse_length_cm(v) is not None."""
    return let(raw_cm(v), "cm", "cm > 0.0 && cm <= 10000.0")


def length_cm(v: str) -> str:
    """parse_length_cm(v) (only meaningful where length_ok(v))."""
    return let(raw_cm(v), "cm", "int(cm + 0.5)")


def _ambiguous_unitless(v: str) -> str:
    """kerb:height without a unit and above 1: metres or millimetres? (T018: unknown)."""
    return let(v, "s", f"(s.matches({lit(RE_METRIC)}) && s.replaceRegex({lit(RE_METRIC)}, \"$2\") == \"\" && "
                       f"{_num('s', RE_METRIC, 1)} > 1.0)")


def kerb_mm_ok(v: str) -> str:
    return all_of(f"!{_ambiguous_unitless(v)}",
                  any_of(let(raw_cm(v), "cm", "cm > 0.0 && cm <= 10000.0 && int(cm + 0.5) * 10 <= 2000"),
                         f"({v}.trim() in [\"0\", \"0.0\", \"0 cm\", \"0cm\"])"))


def kerb_mm(v: str) -> str:
    return ternary((length_ok(v), f"{length_cm(v)} * 10"), default="0")


RE_PCT = r"^\s*[+-]?[0-9]+(?:[.,][0-9]+)?\s*%\s*$"
RE_DEG = r"^\s*[+-]?[0-9]+(?:[.,][0-9]+)?\s*°\s*$"


def _incline_raw(v: str) -> str:
    """Unrounded per mille of a % or degree incline (only where it matches RE_PCT or RE_DEG)."""
    num = f"double({v}.replaceRegex(\"[^0-9.,+-]\", \"\").replace(\",\", \".\"))"
    # tan(x) by its Taylor series: within 0.1 per mille of tan up to 20 degrees; walkways are never that steep
    tan = let("d * 0.017453292519943295", "r",
              "r * (1.0 + r*r * (1.0 / 3.0 + r*r * (2.0 / 15.0 + r*r * 17.0 / 315.0))) * 1000.0")
    return let(num, "d", ternary((f"{v}.matches({lit(RE_PCT)})", "d * 10.0"), default=tan))


def _signed_round(x: str) -> str:
    return let(x, "p", "(p >= 0.0 ? int(p + 0.5) : -int(-p + 0.5))")


INC = low(tag("incline"))
INCLINE_NUMERIC = all_of(f"({INC}.matches({lit(RE_PCT)}) || {INC}.matches({lit(RE_DEG)}))",
                         let(_incline_raw(INC), "q", "q < 10000.5 && q > -10000.5"))
INCLINE = ternary((f"{INC} == \"up\"", lit("up")), (f"{INC} == \"down\"", lit("down")),
                  (f"{INC} == \"yes\"", lit("yes")), (f"{INC} == \"no\"", "dyn(0)"),
                  default=f"dyn({_signed_round(_incline_raw(INC))})")
INCLINE_KNOWN = any_of(f"{INC} in [\"up\", \"down\", \"yes\", \"no\"]", INCLINE_NUMERIC)
INCLINE_STATE = ternary((f"{INC} == \"no\"", lit("ok")),
                        (let(_incline_raw(INC), "q", f"q < {BASELINE['max_incline_pm']}.5 && "
                                                     f"q > -{BASELINE['max_incline_pm']}.5"), lit("ok")),
                        default=lit("bad"))


# ---- sidewalks (graph.attrs.parse_sidewalk, _sidewalk_key) ----------------------------------------------------------

_SIDE_VALUES = {"yes": "yes", "no": "no", "none": "no", "separate": "separate"}


def _side_map(k: str) -> str:
    return f"{json.dumps(_SIDE_VALUES)}.getOrDefault({tag(k)}, \"\")"


def sidewalk_side(side: str) -> str:
    """'yes' / 'no' / 'separate' / 'some_side' / '' for one side of a road."""
    sw = tag("sidewalk")
    base = ternary((f"{sw} == \"both\"", lit("yes")),
                   (f"{sw} == \"left\"", lit("yes" if side == "left" else "no")),
                   (f"{sw} == \"right\"", lit("no" if side == "left" else "yes")),
                   (f"{sw} in [\"no\", \"none\"]", lit("no")), (f"{sw} == \"separate\"", lit("separate")),
                   (f"{sw} == \"yes\"", lit("some_side")), default=lit(""))
    return ternary((f"{_side_map('sidewalk:' + side)} != \"\"", _side_map("sidewalk:" + side)),
                   (f"{_side_map('sidewalk:both')} != \"\"", _side_map("sidewalk:both")), default=base)


LEFT, RIGHT = sidewalk_side("left"), sidewalk_side("right")
SIDEWALK_PRESENT = let(LEFT, "sl", let(RIGHT, "sr", "sl in [\"yes\", \"some_side\"] || sr in [\"yes\", \"some_side\"]"))
_SIDE_OK = "[\"yes\", \"separate\", \"some_side\"]"
SIDEWALK_STATE = let(LEFT, "sl", let(RIGHT, "sr", f"(sl in {_SIDE_OK} || sr in {_SIDE_OK}) ? \"ok\" : "
                                                  "((sl == \"no\" && sr == \"no\") ? \"bad\" : \"\")"))


def sidewalk_key(suffix: str) -> str:
    l_, r_ = f"sidewalk:left:{suffix}", f"sidewalk:right:{suffix}"
    return ternary((has(f"sidewalk:{suffix}"), tag(f"sidewalk:{suffix}")),
                   (has(f"sidewalk:both:{suffix}"), tag(f"sidewalk:both:{suffix}")),
                   (f"{has(l_)} && {has(r_)}", f"({tag(l_)} < {tag(r_)} ? {tag(l_)} : {tag(r_)})"),
                   (has(l_), tag(l_)), default=tag(r_))


# ---- classed values -------------------------------------------------------------------------------------------------

SURFACE_CLASSES = {}
for _v, _code in A._SURFACE_CLASS.items():  # T018's table: one source of truth for surface classes
    SURFACE_CLASSES[_v] = next(k for k, c in A.SURFACE.items() if c == _code)


def surface_of(v: str) -> str:
    return let(low(v), "sv", f"{json.dumps(SURFACE_CLASSES)}.getOrDefault(sv, \"other\")")


ROAD_SW = all_of(IS_ROAD, SIDEWALK_PRESENT)
SW_SURFACE = sidewalk_key("surface")
SURFACE_INFERRED = all_of(f"{low(tag('surface'))} != \"\"", f"{low(SW_SURFACE)} == \"\"", ROAD_SW)
SURFACE_SRC = let(SW_SURFACE, "ss", f"({low('ss')} != \"\" && {ROAD_SW}) ? ss : {tag('surface')}")
SURFACE_KNOWN = f"{low(SURFACE_SRC)} != \"\""
SMOOTHNESS_SRC = ternary((ROAD_SW, sidewalk_key("smoothness")), default=tag("smoothness"))

KERB_MAP = {"flush": "flush", "no": "flush", "lowered": "lowered", "rolled": "rolled", "raised": "raised",
            "regular": "raised"}
TACTILE_MAP = {"yes": "yes", "no": "no", "incorrect": "partial", "partial": "partial", "contrasted": "yes",
               "primitive": "yes"}
LIT_MAP = {"no": "no", "disused": "no", "yes": "yes", "24/7": "yes", "automatic": "yes", "sunset-sunrise": "yes",
           "dusk-dawn": "yes", "interval": "yes", "limited": "limited"}
COVERED_MAP = {"no": "no", "partial": "partial", **{v: "yes" for v in
                                                   ("yes", "arcade", "colonnade", "roof", "booth", "awning", "canopy")}}
WHEELCHAIR_MAP = {"yes": "yes", "designated": "yes", "limited": "limited", "no": "no"}
SMOOTHNESS_VALUES = list(A.SMOOTHNESS)


def mapped(table: dict, v: str) -> str:
    return f"{json.dumps(table)}.getOrDefault({low(v)}, \"\")"


LIT = ternary((f"{mapped(LIT_MAP, tag('lit'))} != \"\"", mapped(LIT_MAP, tag("lit"))),
              (f"{low(tag('lit'))}.matches(\"[0-9]{{1,2}}:[0-9]{{2}}\")", lit("limited")), default=lit(""))
COVERED_EXPLICIT = mapped(COVERED_MAP, tag("covered"))
INDOOR = all_of(has("indoor"), f"!({tag('indoor')} in [\"no\", \"\"])")
TUNNEL = all_of(has("tunnel"), f"{tag('tunnel')} != \"no\"")
BRIDGE = all_of(has("bridge"), f"{tag('bridge')} != \"no\"")
COVERED_INFERRED = all_of(f"{COVERED_EXPLICIT} == \"\"", any_of(f"{HW} == \"corridor\"", INDOOR, TUNNEL))

# T018 width: roads -> the sidewalk width; other ways -> width, else est_width (inferred, I5)
W_ROAD = sidewalk_key("width")
WIDTH_EXPLICIT = ternary((IS_ROAD, f"({length_ok(W_ROAD)})"), default=f"({length_ok(tag('width'))})")
WIDTH_INFERRED = all_of(f"!{IS_ROAD}", f"!{length_ok(tag('width'))}", length_ok(tag("est_width")))
WIDTH = ternary((IS_ROAD, length_cm(W_ROAD)), (length_ok(tag("width")), length_cm(tag("width"))),
                default=length_cm(tag("est_width")))
WIDTH_STATE = let(WIDTH, "w", f"w >= {BASELINE['min_width_cm']} ? \"ok\" : \"bad\"")


def crossing_type() -> str:
    """graph.attrs.parse_crossing: '' when the crossing type is unknown."""
    c = low(tag("crossing"))
    marks = tag("crossing:markings")
    ref = tag("crossing_ref")
    return ternary(
        (f"{c} == \"no\"", lit("prohibited")),
        (any_of(f"{c} == \"traffic_signals\"", f"{tag('crossing:signals')} == \"yes\"",
                f"{ref} in [\"pelican\", \"toucan\", \"puffin\", \"pegasus\"]"), lit("traffic_signals")),
        (any_of(f"{c} in [\"marked\", \"zebra\", \"uncontrolled\"]", f"{ref} == \"zebra\"",
                f"({has('crossing:markings')} && {marks} != \"no\")"), lit("marked")),
        (any_of(f"{c} in [\"unmarked\", \"informal\"]", f"({has('crossing:markings')} && {marks} == \"no\")"),
         lit("unmarked")),
        default=lit(""))


CROSSING = crossing_type()
CROSSING_STATE = ternary((f"{CROSSING} in [\"marked\", \"traffic_signals\"]", lit("ok")), default=lit("bad"))


def access() -> str:
    acc = tag("access")
    return ternary(
        (any_of(f"{FOOT} in [\"no\", \"private\"]", all_of(f"{acc} in [\"no\", \"private\"]", f"!{FOOT_IS_OK}")),
         lit("no")),
        (any_of(f"{FOOT} in [\"yes\", \"designated\"]", f"!{has('access')}", f"{acc} in [\"yes\", \"public\"]"),
         lit("")),
        (any_of(f"{FOOT} == \"permissive\"", f"{acc} == \"permissive\""), lit("permissive")),
        (f"{acc} in [\"destination\", \"customers\", \"delivery\", \"permit\"]", lit("restricted")),
        default=lit(""))


ACCESS = access()
HANDRAIL = ternary((any_of(*(f"{tag(k)} == \"yes\"" for k in ("handrail", "handrail:left", "handrail:right",
                                                              "handrail:center", "handrail:both"))), lit("yes")),
                   (f"{tag('handrail')} == \"no\"", lit("no")), default=lit(""))
STRUCTURE = ternary((BRIDGE, lit("bridge")), (TUNNEL, lit("tunnel")),
                    (any_of(f"{HW} == \"corridor\"", INDOOR), lit("indoor")), default=lit(""))
STEP_COUNT_OK = all_of(f"{tag('step_count')}.matches(\"^\\\\s*[0-9]{{1,3}}\\\\s*$\")",
                       f"int({tag('step_count')}.trim()) > 0", f"int({tag('step_count')}.trim()) <= 255")
INFERRED_LIST = (f"[{SURFACE_INFERRED} ? \"surface\" : \"\", {WIDTH_INFERRED} ? \"width\" : \"\", "
                 f"{COVERED_INFERRED} ? \"covered\" : \"\"].filter(x, x != \"\").join(\",\")")
WHEELCHAIR = mapped(WHEELCHAIR_MAP, tag("wheelchair"))


def nonempty(expr: str) -> str:
    return f"{expr} != \"\""


def attr(key: str, value: str, when: str | None = None, **extra) -> dict:
    out = {"key": key, "value": script(value)}
    if when:
        out["include_when"] = script(when)
    out.update(extra)
    return out


def tri(key: str, k: str) -> dict:
    """graph.attrs._tri: exactly 'yes' or 'no'."""
    return attr(key, tag(k), f"{tag(k)} in [\"yes\", \"no\"]")


# ---- layers --------------------------------------------------------------------------------------------------------

def ways_layer() -> dict:
    kind_is = lambda k: f"{KIND} == {lit(k)}"  # noqa: E731
    attributes = [
        attr("kind", KIND),
        {"key": "name", "tag_value": "name", "min_zoom": 14},
        attr("incline", INCLINE, INCLINE_KNOWN),
        attr("incline_state", INCLINE_STATE, all_of(INCLINE_KNOWN, f"!({INC} in [\"up\", \"down\", \"yes\"])")),
        attr("width", WIDTH, any_of(WIDTH_EXPLICIT, WIDTH_INFERRED)),
        attr("width_state", WIDTH_STATE, WIDTH_EXPLICIT),
        attr("kerb", mapped(KERB_MAP, tag("kerb")), nonempty(mapped(KERB_MAP, tag("kerb")))),
        attr("kerb_state", ternary((f"{mapped(KERB_MAP, tag('kerb'))} == \"raised\"", lit("bad")), default=lit("ok")),
             nonempty(mapped(KERB_MAP, tag("kerb")))),
        attr("kerb_mm", kerb_mm(tag("kerb:height")), kerb_mm_ok(tag("kerb:height"))),
        attr("crossing", CROSSING, all_of(kind_is("crossing"), nonempty(CROSSING))),
        attr("crossing_state", CROSSING_STATE, all_of(kind_is("crossing"), nonempty(CROSSING))),
        tri("crossing_island", "crossing:island"),
        attr("tactile", mapped(TACTILE_MAP, tag("tactile_paving")), nonempty(mapped(TACTILE_MAP, tag("tactile_paving")))),
        attr("tactile_state", ternary((f"{mapped(TACTILE_MAP, tag('tactile_paving'))} == \"yes\"", lit("ok")),
                                      default=lit("bad")), nonempty(mapped(TACTILE_MAP, tag("tactile_paving")))),
        attr("wheelchair", WHEELCHAIR, nonempty(WHEELCHAIR)),
        attr("access", ACCESS, nonempty(ACCESS)),
        attr("steps", lit("yes"), kind_is("steps")),
        attr("steps_state", lit("bad"), kind_is("steps")),
        attr("step_count", f"int({tag('step_count')}.trim())", all_of(kind_is("steps"), STEP_COUNT_OK)),
        attr("surface", surface_of(SURFACE_SRC), SURFACE_KNOWN),
        attr("surface_state", let(surface_of(SURFACE_SRC), "sc",
                                  "sc in [\"paved\", \"compacted\", \"wood_metal\"] ? \"ok\" : "
                                  "(sc in [\"paved_rough\", \"unpaved\"] ? \"bad\" : \"\")"),
             all_of(SURFACE_KNOWN, f"!{SURFACE_INFERRED}")),
        attr("smoothness", low(SMOOTHNESS_SRC), f"{low(SMOOTHNESS_SRC)} in {lst(SMOOTHNESS_VALUES)}"),
        attr("lit", LIT, nonempty(LIT)),
        attr("lit_state", ternary((f"{LIT} == \"yes\"", lit("ok")), default=lit("bad")),
             f"{LIT} in [\"yes\", \"no\"]"),
        attr("covered", ternary((COVERED_INFERRED, lit("yes")), default=COVERED_EXPLICIT),
             any_of(nonempty(COVERED_EXPLICIT), COVERED_INFERRED)),
        attr("covered_state", ternary((f"{COVERED_EXPLICIT} == \"yes\"", lit("ok")), default=lit("bad")),
             f"{COVERED_EXPLICIT} in [\"yes\", \"no\"]"),
        attr("sidewalk_left", LEFT, all_of(IS_ROAD, nonempty(LEFT))),
        attr("sidewalk_right", RIGHT, all_of(IS_ROAD, nonempty(RIGHT))),
        attr("sidewalk_state", SIDEWALK_STATE, all_of(IS_ROAD, nonempty(SIDEWALK_STATE))),
        attr("elevator", lit("yes"), kind_is("elevator")),
        attr("elevator_state", ternary((f"{WHEELCHAIR} == \"no\"", lit("bad")), default=lit("ok")),
             kind_is("elevator")),
        tri("ramp", "ramp:wheelchair"),
        attr("handrail", HANDRAIL, nonempty(HANDRAIL)),
        attr("structure", STRUCTURE, nonempty(STRUCTURE)),
        attr("inferred", INFERRED_LIST, any_of(SURFACE_INFERRED, WIDTH_INFERRED, COVERED_INFERRED)),
    ]
    not_foot_ok = {"__not__": {"foot": FOOT_OK}}
    return {
        "id": "ways",
        "features": [{
            "source": "osm",
            "geometry": "line",
            "id": script("feature.id"),
            "min_zoom": {"default_value": MIN_ZOOM, "overrides": {13: {"highway": MAIN_ROADS}, 14: {"highway": MINOR_ROADS}}},
            "include_when": {"highway": WALKABLE},
            "exclude_when": {"__any__": [
                {"foot": ["no", "private", "use_sidepath"]},
                {"__all__": [{"access": ["no", "private"]}, not_foot_ok]},
                {"__all__": [{"motorroad": "yes"}, {"highway": ROADS}, not_foot_ok]},
                {"__all__": [{"highway": MOTORWAYS + ["cycleway", "bridleway", "busway", "road"]}, not_foot_ok]},
                {"__all__": [{"area": "yes"}, {"highway": ["footway", "path", "pedestrian"]}]},
            ]},
            "attributes": attributes,
        }],
    }


def areas_layer() -> dict:
    """Pedestrian squares and footway areas (T018 walks their outlines; the map fills them)."""
    return {
        "id": "areas",
        "features": [{
            "source": "osm",
            "geometry": "polygon",
            "id": script("feature.id"),
            "min_zoom": 14,
            "include_when": {"__all__": [{"highway": ["pedestrian", "footway", "path"]}, {"area": "yes"}]},
            "exclude_when": {"__any__": [{"foot": ["no", "private", "use_sidepath"]},
                                         {"__all__": [{"access": ["no", "private"]}, {"__not__": {"foot": FOOT_OK}}]}]},
            "attributes": [
                {"key": "kind", "value": "area"},
                {"key": "name", "tag_value": "name"},
                attr("surface", surface_of(tag("surface")), nonempty(low(tag("surface")))),
                attr("lit", LIT, nonempty(LIT)),
                attr("wheelchair", WHEELCHAIR, nonempty(WHEELCHAIR)),
            ],
        }],
    }


def _node_kind() -> str:
    """graph.attrs.node_attrs kind; '' when the node is not routing-relevant."""
    hw, barrier = tag("highway"), tag("barrier")
    has_kerb = any_of(f"{barrier} == \"kerb\"", has("kerb"), has("kerb:height"))
    return ternary(
        (any_of(f"{hw} == \"crossing\"", all_of(has("crossing"), f"!{has('highway')}", f"!{has('barrier')}")),
         lit("crossing")),
        (f"{hw} == \"elevator\"", lit("elevator")),
        (has_kerb, lit("kerb")),
        (has("barrier"), lit("barrier")),
        (has("tactile_paving"), lit("other")),
        default=lit(""))


NODE_KIND = _node_kind()
BARRIER_MAP = {"kerb": "kerb", "bollard": "bollard", "block": "bollard", "turnstile": "turnstile",
               "full-height_turnstile": "turnstile", "kissing_gate": "turnstile", "stile": "stile",
               "step_over": "stile", "cycle_barrier": "cycle_barrier",
               **{g: "gate" for g in ("gate", "lift_gate", "swing_gate", "sliding_gate", "wicket_gate", "entrance",
                                      "door", "hampshire_gate")}}
BARRIER = f"{json.dumps(BARRIER_MAP)}.getOrDefault({tag('barrier')}.lowerAscii(), \"other\")"
BARRIER_WIDTH_SRC = ternary((has("maxwidth:physical"), tag("maxwidth:physical")), default=tag("width"))


def points_layer() -> dict:
    node_is = lambda k: f"{NODE_KIND} == {lit(k)}"  # noqa: E731
    attributes = [
        attr("kind", NODE_KIND),
        attr("crossing", CROSSING, all_of(node_is("crossing"), nonempty(CROSSING))),
        attr("crossing_state", CROSSING_STATE, all_of(node_is("crossing"), nonempty(CROSSING))),
        tri("crossing_island", "crossing:island"),
        attr("kerb", mapped(KERB_MAP, tag("kerb")), nonempty(mapped(KERB_MAP, tag("kerb")))),
        attr("kerb_state", ternary((f"{mapped(KERB_MAP, tag('kerb'))} == \"raised\"", lit("bad")), default=lit("ok")),
             nonempty(mapped(KERB_MAP, tag("kerb")))),
        attr("kerb_mm", kerb_mm(tag("kerb:height")), kerb_mm_ok(tag("kerb:height"))),
        attr("width", length_cm(BARRIER_WIDTH_SRC), all_of(node_is("barrier"), length_ok(BARRIER_WIDTH_SRC))),
        attr("tactile", mapped(TACTILE_MAP, tag("tactile_paving")), nonempty(mapped(TACTILE_MAP, tag("tactile_paving")))),
        attr("tactile_state", ternary((f"{mapped(TACTILE_MAP, tag('tactile_paving'))} == \"yes\"", lit("ok")),
                                      default=lit("bad")), nonempty(mapped(TACTILE_MAP, tag("tactile_paving")))),
        attr("wheelchair", WHEELCHAIR, nonempty(WHEELCHAIR)),
        attr("access", ACCESS, all_of(has("barrier"), f"{tag('barrier')} != \"kerb\"", nonempty(ACCESS))),
        attr("elevator", lit("yes"), node_is("elevator")),
        attr("elevator_state", ternary((f"{WHEELCHAIR} == \"no\"", lit("bad")), default=lit("ok")),
             node_is("elevator")),
        attr("barrier", BARRIER, has("barrier")),
        tri("audible", "traffic_signals:sound"),
    ]
    return {
        "id": "points",
        "features": [{
            "source": "osm",
            "geometry": "point",
            "id": script("feature.id"),
            "min_zoom": 14,
            "include_when": {"__all__": [
                {"highway": ["crossing", "elevator"], "crossing": "__any__", "barrier": "__any__",
                 "kerb": "__any__", "kerb:height": "__any__", "tactile_paving": "__any__"},
                script(nonempty(NODE_KIND)),
            ]},
            "attributes": attributes,
        }],
    }


def schema() -> dict:
    return {
        "schema_name": "LANDAS pedestrian layer",
        "schema_description": (
            "Walkable ways, pedestrian areas and crossings/curbs/elevators/barriers with three-state accessibility "
            "attributes (absent = unknown). Generated by pipeline/maptiles/profile.py from the rules in "
            "pipeline/graph/attrs.py (T018); property contract in pipeline/maptiles/props.py."),
        "attribution": ATTRIBUTION,
        "version": "1.0.0",
        "is_overlay": True,
        "examples": SPEC.name,
        "args": {
            "osm_path": {"description": "OSM extract (.osm.pbf)", "default": "data/raw/philippines-latest.osm.pbf"},
            "minzoom": MIN_ZOOM,
            "maxzoom": MAX_ZOOM,
        },
        "sources": {"osm": {"type": "osm", "local_path": script("args.osm_path")}},
        "layers": [ways_layer(), areas_layer(), points_layer()],
    }


HEADER = ("# GENERATED by pipeline/maptiles/profile.py (python -m maptiles profile). Do not edit by hand.\n"
          "# Planetiler custom-map schema for pedestrian.pmtiles; fixtures: pedestrian.spec.yml.\n")


def render_profile() -> str:
    return HEADER + yaml.safe_dump(schema(), sort_keys=False, allow_unicode=True, width=10_000)


def write_profile() -> Path:
    PROFILE.write_text(render_profile(), encoding="utf-8", newline="\n")
    return PROFILE


# ---- fixtures ------------------------------------------------------------------------------------------------------

def _way_min_zoom(tags: dict) -> int:
    hw = tags.get("highway")
    return 14 if hw in MINOR_ROADS else 13 if hw in MAIN_ROADS else MIN_ZOOM


def spec() -> dict:
    """Test cases for `planetiler verify`, expected values from props.py (T018's rules)."""
    from . import cases
    from .props import node_props, way_props

    examples = []
    for name, tags in cases.WAYS:
        p = way_props(tags)
        out = []
        if p is not None:
            expected = dict(p)
            if "name" in tags:
                expected["name"] = tags["name"]
            out = [{"layer": "ways", "geometry": "line", "min_zoom": _way_min_zoom(tags), "at_zoom": MAX_ZOOM,
                    "allow_extra_tags": False, "tags": expected}]
        examples.append({"name": f"way: {name}", "input": {"source": "osm", "geometry": "line", "tags": tags},
                         "output": out})
    for name, tags in cases.NODES:
        p = node_props(tags)
        out = [] if p is None else [{"layer": "points", "geometry": "point", "min_zoom": 14, "at_zoom": MAX_ZOOM,
                                     "allow_extra_tags": False, "tags": p}]
        examples.append({"name": f"node: {name}", "input": {"source": "osm", "geometry": "point", "tags": tags},
                         "output": out})
    examples.append({"name": "area: pedestrian square", "input": {
        "source": "osm", "geometry": "polygon",
        "tags": {"highway": "pedestrian", "area": "yes", "name": "Plaza Miranda", "surface": "concrete"}},
        "output": [{"layer": "areas", "geometry": "polygon", "min_zoom": 14, "at_zoom": MAX_ZOOM,
                    "allow_extra_tags": False,
                    "tags": {"kind": "area", "name": "Plaza Miranda", "surface": "paved"}}]})
    return {"examples": examples}


def render_spec() -> str:
    return ("# GENERATED by pipeline/maptiles/profile.py from maptiles/cases.py and maptiles/props.py. Do not edit.\n"
            + yaml.safe_dump(spec(), sort_keys=False, allow_unicode=True, width=10_000))


def write_spec() -> Path:
    SPEC.write_text(render_spec(), encoding="utf-8", newline="\n")
    return SPEC
