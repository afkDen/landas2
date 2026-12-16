"""OSM tags -> walkable edge class and three-state attribute records.

The contract (ARCHITECTURE §4.2): every attribute has an explicit *unknown* (value 0 for enums, a sentinel for
numbers). Values that do not come straight from a tag are *inferred* and carry a confidence in `provenance`; an
inferred value is never a known value. The byte encoding of a record is in docs/graph-format.md; the enum numbers
below are part of that format (change them only with a format version bump).

Inference rules (the only ones; each needs evidence that is solid and written down here):
  I1 steps:   highway=steps -> steps=yes (explicit: the class tag says it). Every other walkable way -> steps=no,
              inferred MEDIUM: OSM maps steps as their own highway=steps ways, but unmapped steps exist.
  I2 covered: highway=corridor, indoor=yes, tunnel=building_passage or any tunnel=* (underpass) -> covered=yes,
              inferred HIGH (indoors, under a building or underground by definition).
  I3 crossing type: a footway=crossing way without its own crossing tags takes the type of the highway=crossing
              node(s) on it, inferred HIGH (same physical crossing). If nodes disagree, the least protected wins.
  I4 surface: a road with a sidewalk present but no sidewalk:*:surface gets the road's surface class, inferred LOW.
  I5 width:   est_width (a mapper's estimate) -> width, inferred LOW.
Rejected: sidewalks "likely" on primary roads in dense areas (no ground truth; 3.7% of PH roads carry any sidewalk
key), lit from nearby street lamps or road class, width or incline defaults by class. These stay unknown.
"""
import re
from typing import Iterable, Mapping, NamedTuple

from .text import nfc

# ---- enums (format v1) -------------------------------------------------------------------------------------------

UNKNOWN = 0
# generic tri-state used by steps, ramp_wheelchair, handrail, crossing_island, tactile, audible_signal, elevator
NO, YES = 1, 2
TACTILE_PARTIAL = 3  # tactile_paving=incorrect/partial

# edge kinds
K_FOOTWAY, K_SIDEWALK, K_CROSSING, K_PATH, K_PEDESTRIAN, K_AREA_OUTLINE, K_STEPS, K_CORRIDOR, K_ELEVATOR, \
    K_PLATFORM, K_LIVING_STREET, K_RESIDENTIAL, K_SERVICE, K_TRACK, K_UNCLASSIFIED, K_TERTIARY, K_SECONDARY, \
    K_PRIMARY, K_TRUNK, K_MOTORWAY, K_CYCLEWAY, K_OTHER = range(1, 23)
EDGE_KINDS = {
    "footway": K_FOOTWAY, "sidewalk": K_SIDEWALK, "crossing": K_CROSSING, "path": K_PATH,
    "pedestrian": K_PEDESTRIAN, "area_outline": K_AREA_OUTLINE, "steps": K_STEPS, "corridor": K_CORRIDOR,
    "elevator": K_ELEVATOR, "platform": K_PLATFORM, "living_street": K_LIVING_STREET, "residential": K_RESIDENTIAL,
    "service": K_SERVICE, "track": K_TRACK, "unclassified": K_UNCLASSIFIED, "tertiary": K_TERTIARY,
    "secondary": K_SECONDARY, "primary": K_PRIMARY, "trunk": K_TRUNK, "motorway": K_MOTORWAY,
    "cycleway": K_CYCLEWAY, "other": K_OTHER,
}
ROAD_KINDS = frozenset(range(K_LIVING_STREET, K_MOTORWAY + 1))
DEDICATED_KINDS = frozenset({K_FOOTWAY, K_SIDEWALK, K_CROSSING, K_PATH, K_PEDESTRIAN, K_AREA_OUTLINE, K_STEPS,
                             K_CORRIDOR, K_ELEVATOR, K_PLATFORM, K_CYCLEWAY})

# node kinds (same `kind` byte, node records)
N_CROSSING, N_KERB, N_ELEVATOR, N_BARRIER, N_OTHER = 1, 2, 3, 4, 5
NODE_KINDS = {"crossing": N_CROSSING, "kerb": N_KERB, "elevator": N_ELEVATOR, "barrier": N_BARRIER, "other": N_OTHER}

SURFACE = {"paved": 1, "paved_rough": 2, "compacted": 3, "unpaved": 4, "wood_metal": 5, "other": 6}
SMOOTHNESS = {"excellent": 1, "good": 2, "intermediate": 3, "bad": 4, "very_bad": 5, "horrible": 6,
              "very_horrible": 7, "impassable": 8}
KERB = {"flush": 1, "lowered": 2, "rolled": 3, "raised": 4}
CROSSING = {"none": 1, "unmarked": 2, "marked": 3, "traffic_signals": 4, "prohibited": 5}
LIT = {"no": 1, "yes": 2, "limited": 3}
COVERED = {"no": 1, "yes": 2, "partial": 3}
STRUCTURE = {"none": 1, "bridge": 2, "tunnel": 3, "indoor": 4}
SIDEWALK = {"no": 1, "yes": 2, "separate": 3, "some_side": 4}
WHEELCHAIR = {"no": 1, "limited": 2, "yes": 3}
CONVEYING = {"none": 1, "forward": 2, "backward": 3, "reversible": 4}
ACCESS = {"yes": 1, "permissive": 2, "restricted": 3, "no": 4}
BARRIER = {"none": 1, "kerb": 2, "gate": 3, "bollard": 4, "turnstile": 5, "stile": 6, "cycle_barrier": 7, "other": 8}

INCLINE_UNKNOWN = -32768
INCLINE_UP = 32767       # incline=up, value unknown
INCLINE_DOWN = -32767    # incline=down, value unknown
INCLINE_YES = 32766      # incline=yes, direction and value unknown
KERB_HEIGHT_UNKNOWN = 0xFFFF

# provenance: 2 bits per slot; 0 = explicit tag (or the value is unknown), 1..3 = inferred low/medium/high
PROV_SLOTS = ("incline", "width", "kerb", "steps", "surface", "crossing", "tactile", "lit", "covered", "sidewalk",
              "elevator", "opening_hours", "smoothness", "wheelchair")
EXPLICIT, INFERRED_LOW, INFERRED_MEDIUM, INFERRED_HIGH = 0, 1, 2, 3
CONFIDENCE = {INFERRED_LOW: 0.4, INFERRED_MEDIUM: 0.7, INFERRED_HIGH: 0.9}


def prov(**slots: int) -> int:
    out = 0
    for name, code in slots.items():
        out |= code << (2 * PROV_SLOTS.index(name))
    return out


def prov_of(value: int, slot: str) -> int:
    return (value >> (2 * PROV_SLOTS.index(slot))) & 3


class Attr(NamedTuple):
    """One attribute record; field order = byte order in the tile (docs/graph-format.md)."""
    kind: int = 0
    surface: int = 0
    smoothness: int = 0
    kerb: int = 0
    incline: int = INCLINE_UNKNOWN
    width_cm: int = 0
    kerb_height_mm: int = KERB_HEIGHT_UNKNOWN
    steps: int = 0
    step_count: int = 0
    ramp_wheelchair: int = 0
    handrail: int = 0
    crossing: int = 0
    crossing_island: int = 0
    tactile: int = 0
    lit: int = 0
    covered: int = 0
    structure: int = 0
    sidewalk_left: int = 0
    sidewalk_right: int = 0
    elevator: int = 0
    wheelchair: int = 0
    conveying: int = 0
    access: int = 0
    barrier: int = 0
    audible_signal: int = 0
    opening_hours: str | None = None
    provenance: int = 0


# ---- walkability -------------------------------------------------------------------------------------------------

FOOT_OK = frozenset({"yes", "designated", "permissive"})
_ROADS = {
    "living_street": K_LIVING_STREET, "residential": K_RESIDENTIAL, "service": K_SERVICE, "track": K_TRACK,
    "unclassified": K_UNCLASSIFIED, "tertiary": K_TERTIARY, "tertiary_link": K_TERTIARY,
    "secondary": K_SECONDARY, "secondary_link": K_SECONDARY, "primary": K_PRIMARY, "primary_link": K_PRIMARY,
    "trunk": K_TRUNK, "trunk_link": K_TRUNK,
}
_SIMPLE = {"steps": K_STEPS, "corridor": K_CORRIDOR, "elevator": K_ELEVATOR, "platform": K_PLATFORM,
           "crossing": K_CROSSING}


def _is_area(tags: Mapping[str, str]) -> bool:
    return tags.get("area") == "yes"


def edge_kind(tags: Mapping[str, str]) -> int | None:
    """Walkable edge kind for a way's tags, or None when a pedestrian may not (or cannot) use it.

    Excluded: foot=no/private/use_sidepath; access=no/private without a foot=yes/designated/permissive override
    (as OSRM's and GraphHopper's foot profiles do; gated subdivisions are therefore only reachable where mappers
    added foot=yes); motorways and motorroad=yes (RA 2000 Limited Access Highway Act bars pedestrians) unless
    foot=yes; cycleways, bridleways and busways unless foot is allowed; construction/proposed/abandoned.
    Trunk roads are included: in the Philippines they are the national highways through towns, legally walkable.
    """
    hw = tags.get("highway")
    if hw is None:
        return None
    foot = tags.get("foot")
    if foot in ("no", "private", "use_sidepath"):
        return None
    foot_ok = foot in FOOT_OK
    if tags.get("access") in ("no", "private") and not foot_ok:
        return None
    if hw in ("footway", "path"):
        if _is_area(tags):
            return K_AREA_OUTLINE
        sub = tags.get("footway") or tags.get("path")
        if sub == "sidewalk":
            return K_SIDEWALK
        if sub == "crossing":
            return K_CROSSING
        return K_FOOTWAY if hw == "footway" else K_PATH
    if hw == "pedestrian":
        return K_AREA_OUTLINE if _is_area(tags) else K_PEDESTRIAN
    if hw in _SIMPLE:
        return _SIMPLE[hw]
    if hw in _ROADS:
        if tags.get("motorroad") == "yes" and not foot_ok:
            return None
        return _ROADS[hw]
    if hw in ("motorway", "motorway_link"):
        return K_MOTORWAY if foot_ok else None
    if hw == "cycleway":
        if not foot_ok:
            return None
        sub = tags.get("footway") or tags.get("cycleway")
        if sub == "crossing":
            return K_CROSSING
        if sub == "sidewalk":
            return K_SIDEWALK
        return K_CYCLEWAY
    if hw in ("bridleway", "busway", "road") and foot_ok:
        return K_OTHER
    return None


# ---- value parsers -----------------------------------------------------------------------------------------------

_NUM = r"(\d+(?:[.,]\d+)?)"
_FT_IN = re.compile(r"^\s*(\d+(?:\.\d+)?)\s*(?:'|ft|feet|foot)\s*(?:(\d+(?:\.\d+)?)\s*(?:\"|in|inch|inches))?\s*$", re.I)
_INCH = re.compile(r"^\s*(\d+(?:\.\d+)?)\s*(?:\"|in|inch|inches)\s*$", re.I)
_METRIC = re.compile(r"^\s*" + _NUM + r"\s*(m|cm|mm|metres?|meters?)?\s*$", re.I)
_RANGE = re.compile(r"^\s*" + _NUM + r"\s*(?:-|–|to)\s*" + _NUM + r"\s*(m|cm|mm)?\s*$", re.I)
_SCALE = {None: 100.0, "m": 100.0, "metre": 100.0, "metres": 100.0, "meter": 100.0, "meters": 100.0,
          "cm": 1.0, "mm": 0.1}


def parse_length_cm(value: str | None) -> int | None:
    """OSM length (default unit metres; also cm, mm, feet/inches, comma decimals, ranges -> lower bound) in cm."""
    if not value:
        return None
    value = value.strip()
    m = _FT_IN.match(value)
    if m:
        inches = float(m.group(1)) * 12 + (float(m.group(2)) if m.group(2) else 0.0)
        return round(inches * 2.54)
    m = _INCH.match(value)
    if m:
        return round(float(m.group(1)) * 2.54)
    m = _METRIC.match(value)
    if m:
        cm = float(m.group(1).replace(",", ".")) * _SCALE[(m.group(2) or "").lower() or None]
    else:
        m = _RANGE.match(value)
        if not m:
            return None
        lo = min(float(m.group(1).replace(",", ".")), float(m.group(2).replace(",", ".")))
        cm = lo * _SCALE[(m.group(3) or "").lower() or None]
    if cm <= 0 or cm > 10000:  # > 100 m is not a path width; treat as a tagging error
        return None
    return round(cm)


def parse_kerb_height_mm(value: str | None) -> int | None:
    """kerb:height in mm. Unitless values are metres per the wiki; a unitless value > 1 is ambiguous -> unknown."""
    if not value:
        return None
    m = _METRIC.match(value.strip())
    if m and m.group(2) is None and float(m.group(1).replace(",", ".")) > 1:
        return None
    cm = parse_length_cm(value)
    if cm is None and value.strip() in ("0", "0.0", "0 cm", "0cm"):
        return 0
    if cm is None:
        return None
    mm = cm * 10
    return mm if mm <= 2000 else None


_PCT = re.compile(r"^\s*([+-]?\d+(?:[.,]\d+)?)\s*%\s*$")
_DEG = re.compile(r"^\s*([+-]?\d+(?:[.,]\d+)?)\s*°\s*$")


def parse_incline(value: str | None) -> int:
    """incline -> per mille (signed along the way direction) or a sentinel."""
    if not value:
        return INCLINE_UNKNOWN
    v = value.strip().lower()
    if v == "up":
        return INCLINE_UP
    if v == "down":
        return INCLINE_DOWN
    if v == "yes":
        return INCLINE_YES
    if v == "no":
        return 0
    m = _PCT.match(v)
    if m:
        pm = round(float(m.group(1).replace(",", ".")) * 10)
    else:
        m = _DEG.match(v)
        if not m:
            return INCLINE_UNKNOWN
        import math
        pm = round(math.tan(math.radians(float(m.group(1).replace(",", ".")))) * 1000)
    if abs(pm) > 10000:
        return INCLINE_UNKNOWN
    return pm


def _tri(value: str | None, yes=("yes",), no=("no",)) -> int:
    if value is None:
        return UNKNOWN
    if value in yes:
        return YES
    if value in no:
        return NO
    return UNKNOWN


_SURFACE_CLASS = {}
for _cls, _vals in {
    "paved": "paved asphalt concrete concrete:plates concrete:lanes paving_stones paving_stones:lanes bricks "
             "chipseal tartan rubber acrylic artificial_turf",
    "paved_rough": "sett cobblestone unhewn_cobblestone cobblestone:flattened grass_paver stepping_stones",
    "compacted": "compacted fine_gravel",
    "unpaved": "unpaved gravel pebblestone rock dirt earth ground grass sand mud soil clay woodchips",
    "wood_metal": "wood metal metal_grid",
}.items():
    for _v in _vals.split():
        _SURFACE_CLASS[_v] = SURFACE[_cls]


def parse_surface(value: str | None) -> int:
    if not value:
        return UNKNOWN
    return _SURFACE_CLASS.get(value.strip().lower(), SURFACE["other"])


def parse_smoothness(value: str | None) -> int:
    return SMOOTHNESS.get((value or "").strip().lower(), UNKNOWN)


def parse_kerb(value: str | None) -> int:
    v = (value or "").strip().lower()
    if v in ("flush", "no"):
        return KERB["flush"]
    if v == "lowered":
        return KERB["lowered"]
    if v == "rolled":
        return KERB["rolled"]
    if v in ("raised", "regular"):
        return KERB["raised"]
    return UNKNOWN  # kerb=yes (type not given) and anything else


_TIME = re.compile(r"\d{1,2}:\d{2}")


def parse_lit(value: str | None) -> int:
    v = (value or "").strip().lower()
    if not v:
        return UNKNOWN
    if v in ("no", "disused"):
        return LIT["no"]
    if v in ("yes", "24/7", "automatic", "sunset-sunrise", "dusk-dawn", "interval"):
        return LIT["yes"]
    if v == "limited" or _TIME.search(v):
        return LIT["limited"]
    return UNKNOWN


def parse_covered(value: str | None) -> int:
    v = (value or "").strip().lower()
    if not v:
        return UNKNOWN
    if v == "no":
        return COVERED["no"]
    if v == "partial":
        return COVERED["partial"]
    if v in ("yes", "arcade", "colonnade", "roof", "booth", "awning", "canopy"):
        return COVERED["yes"]
    return UNKNOWN


def parse_tactile(value: str | None) -> int:
    v = (value or "").strip().lower()
    if v == "yes":
        return YES
    if v == "no":
        return NO
    if v in ("incorrect", "partial", "contrasted", "primitive"):
        return TACTILE_PARTIAL if v in ("incorrect", "partial") else YES
    return UNKNOWN


def parse_wheelchair(value: str | None) -> int:
    v = (value or "").strip().lower()
    if v in ("yes", "designated"):
        return WHEELCHAIR["yes"]
    if v == "limited":
        return WHEELCHAIR["limited"]
    if v == "no":
        return WHEELCHAIR["no"]
    return UNKNOWN


def parse_crossing(tags: Mapping[str, str]) -> int:
    """Crossing type of a crossing way or node. 0 = it is a crossing but the type is unknown."""
    c = (tags.get("crossing") or "").lower()
    if c == "no":
        return CROSSING["prohibited"]
    if c == "traffic_signals" or tags.get("crossing:signals") == "yes" or \
            tags.get("crossing_ref") in ("pelican", "toucan", "puffin", "pegasus"):
        return CROSSING["traffic_signals"]
    markings = tags.get("crossing:markings")
    if c in ("marked", "zebra", "uncontrolled") or tags.get("crossing_ref") == "zebra" or \
            (markings is not None and markings != "no"):
        return CROSSING["marked"]
    if c in ("unmarked", "informal") or markings == "no":
        return CROSSING["unmarked"]
    return UNKNOWN


_SIDE = {"yes": SIDEWALK["yes"], "no": SIDEWALK["no"], "none": SIDEWALK["no"], "separate": SIDEWALK["separate"]}


def parse_sidewalk(tags: Mapping[str, str]) -> tuple[int, int]:
    """(left, right) sidewalk state from sidewalk=* and sidewalk:both/left/right=*."""
    y, n, s = SIDEWALK["yes"], SIDEWALK["no"], SIDEWALK["separate"]
    left = right = UNKNOWN
    v = tags.get("sidewalk")
    if v in ("both",):
        left, right = y, y
    elif v == "left":
        left, right = y, n
    elif v == "right":
        left, right = n, y
    elif v in ("no", "none"):
        left, right = n, n
    elif v == "separate":
        left, right = s, s
    elif v == "yes":
        left = right = SIDEWALK["some_side"]
    both = _SIDE.get(tags.get("sidewalk:both") or "")
    if both:
        left = right = both
    left = _SIDE.get(tags.get("sidewalk:left") or "", left)
    right = _SIDE.get(tags.get("sidewalk:right") or "", right)
    return left, right


def _barrier(value: str | None) -> int:
    v = (value or "").lower()
    if not v:
        return BARRIER["none"]
    if v == "kerb":
        return BARRIER["kerb"]
    if v in ("gate", "lift_gate", "swing_gate", "sliding_gate", "wicket_gate", "entrance", "door", "hampshire_gate"):
        return BARRIER["gate"]
    if v in ("bollard", "block"):
        return BARRIER["bollard"]
    if v in ("turnstile", "full-height_turnstile", "kissing_gate"):
        return BARRIER["turnstile"]
    if v in ("stile", "step_over"):
        return BARRIER["stile"]
    if v == "cycle_barrier":
        return BARRIER["cycle_barrier"]
    return BARRIER["other"]


def valid_opening_hours(value: str | None) -> str | None:
    """Normalize OSM opening_hours and reject non-schedule placeholders like 'yes' or 'unknown'."""
    v = nfc(value)
    if v is None:
        return None
    low = v.lower()
    if low in ("yes", "no", "unknown", "fixme", "tbd", "none", "?", "-"):
        return None
    if any(ch.isdigit() for ch in v) or any(tok in low for tok in ("off", "closed", "open", "sunrise", "sunset", "dawn", "dusk", "ph", "mo", "tu", "we", "th", "fr", "sa", "su")):
        return v
    return None


def _access(tags: Mapping[str, str]) -> int:
    foot, access = tags.get("foot"), tags.get("access")
    entrance = (tags.get("entrance") or "").strip().lower()
    if entrance == "emergency" and foot not in FOOT_OK and access not in ("yes", "public", "permissive"):
        return ACCESS["no"]
    if foot in ("no", "private") or (access in ("no", "private") and foot not in FOOT_OK):
        return ACCESS["no"]
    if foot in ("yes", "designated") or access in (None, "yes", "public"):
        return ACCESS["yes"]
    if foot == "permissive" or access == "permissive":
        return ACCESS["permissive"]
    if access in ("destination", "customers", "delivery", "permit"):
        return ACCESS["restricted"]
    return ACCESS["yes"]


def _handrail(tags: Mapping[str, str]) -> int:
    if any(tags.get(k) == "yes" for k in ("handrail", "handrail:left", "handrail:right", "handrail:center",
                                           "handrail:both")):
        return YES
    if tags.get("handrail") == "no":
        return NO
    return UNKNOWN


def _conveying(value: str | None) -> int:
    v = (value or "").lower()
    if not v or v == "no":
        return CONVEYING["none"]
    if v == "forward":
        return CONVEYING["forward"]
    if v == "backward":
        return CONVEYING["backward"]
    return CONVEYING["reversible"]


def _structure(tags: Mapping[str, str], kind: int) -> int:
    if tags.get("bridge", "no") != "no":
        return STRUCTURE["bridge"]
    if tags.get("tunnel", "no") != "no":
        return STRUCTURE["tunnel"]
    if kind == K_CORRIDOR or tags.get("indoor", "no") not in ("no", ""):
        return STRUCTURE["indoor"]
    return STRUCTURE["none"]


def _step_count(value: str | None) -> int:
    try:
        n = int((value or "").strip())
    except ValueError:
        return 0
    return n if 0 < n <= 255 else 0


def _sidewalk_key(tags: Mapping[str, str], suffix: str) -> str | None:
    for k in (f"sidewalk:{suffix}", f"sidewalk:both:{suffix}"):
        if k in tags:
            return tags[k]
    sides = [tags[k] for k in (f"sidewalk:left:{suffix}", f"sidewalk:right:{suffix}") if k in tags]
    return sides[0] if len(sides) == 1 else (sorted(sides)[0] if sides else None)


# ---- records -----------------------------------------------------------------------------------------------------

def way_attrs(tags: Mapping[str, str], kind: int, nodes_on_way: Iterable[Attr] = ()) -> Attr:
    """Attribute record for a walkable way. `nodes_on_way` = node records of the way's tagged nodes (for I3)."""
    p: dict[str, int] = {}
    road = kind in ROADS_KINDS_SET
    left, right = parse_sidewalk(tags) if road else (UNKNOWN, UNKNOWN)
    sidewalk_present = SIDEWALK["yes"] in (left, right) or SIDEWALK["some_side"] in (left, right)

    # surface / smoothness / width: what the walker stands on
    if road and sidewalk_present:
        surface = parse_surface(_sidewalk_key(tags, "surface"))
        smoothness = parse_smoothness(_sidewalk_key(tags, "smoothness"))
        if surface == UNKNOWN and tags.get("surface"):
            surface = parse_surface(tags.get("surface"))  # I4
            p["surface"] = INFERRED_LOW
    else:
        surface = parse_surface(tags.get("surface"))
        smoothness = parse_smoothness(tags.get("smoothness"))
    if road:
        width = parse_length_cm(_sidewalk_key(tags, "width"))
    else:
        width = parse_length_cm(tags.get("width"))
        if width is None:
            width = parse_length_cm(tags.get("est_width"))  # I5
            if width is not None:
                p["width"] = INFERRED_LOW

    # steps (I1)
    step_cnt = _step_count(tags.get("step_count"))
    steps_tag = (tags.get("steps") or "").strip().lower()
    if kind == K_STEPS or steps_tag == "yes" or step_cnt > 0:
        steps = YES
    elif steps_tag == "no":
        steps = NO
    else:
        steps = NO
        p["steps"] = INFERRED_MEDIUM

    # covered (I2)
    covered = parse_covered(tags.get("covered"))
    if covered == UNKNOWN and (kind == K_CORRIDOR or tags.get("indoor", "no") not in ("no", "")
                               or tags.get("tunnel", "no") != "no"):
        covered = COVERED["yes"]
        p["covered"] = INFERRED_HIGH

    # crossing (I3)
    if kind == K_CROSSING:
        crossing = parse_crossing(tags)
        if crossing == UNKNOWN:
            types = [n.crossing for n in nodes_on_way
                     if n.kind == N_CROSSING and n.crossing not in (UNKNOWN, CROSSING["none"])]
            if types:
                order = [CROSSING["prohibited"], CROSSING["unmarked"], CROSSING["marked"], CROSSING["traffic_signals"]]
                crossing = min(types, key=order.index)
                p["crossing"] = INFERRED_HIGH
    else:
        crossing = CROSSING["none"]

    wheelchair = parse_wheelchair(tags.get("wheelchair"))
    if wheelchair == UNKNOWN and (tags.get("door") or "").strip().lower() == "revolving":
        wheelchair = WHEELCHAIR["no"]
        p["wheelchair"] = INFERRED_HIGH

    kh = parse_kerb_height_mm(tags.get("kerb:height"))
    return Attr(
        kind=kind,
        surface=surface,
        smoothness=smoothness,
        kerb=parse_kerb(tags.get("kerb")),
        incline=parse_incline(tags.get("incline")),
        width_cm=width or 0,
        kerb_height_mm=KERB_HEIGHT_UNKNOWN if kh is None else kh,
        steps=steps,
        step_count=step_cnt if (kind == K_STEPS or steps == YES) else 0,
        ramp_wheelchair=_tri(tags.get("ramp:wheelchair")),
        handrail=_handrail(tags),
        crossing=crossing,
        crossing_island=_tri(tags.get("crossing:island")),
        tactile=parse_tactile(tags.get("tactile_paving")),
        lit=parse_lit(tags.get("lit")),
        covered=covered,
        structure=_structure(tags, kind),
        sidewalk_left=left,
        sidewalk_right=right,
        elevator=YES if kind == K_ELEVATOR else NO,
        wheelchair=wheelchair,
        conveying=_conveying(tags.get("conveying")),
        access=_access(tags),
        barrier=BARRIER["none"],
        audible_signal=_tri(tags.get("traffic_signals:sound")),
        opening_hours=valid_opening_hours(tags.get("opening_hours")),
        provenance=prov(**p),
    )


ROADS_KINDS_SET = ROAD_KINDS

# Keys that make a node routing-relevant (pass-1 filter; node_attrs decides).
NODE_KEYS = ("highway", "barrier", "kerb", "kerb:height", "crossing", "crossing:markings", "tactile_paving",
             "traffic_signals:sound", "entrance", "railway")

_AUTO_DOOR_OK = frozenset({"yes", "motion", "button", "floor", "slowdown_button", "continuous"})
_MANUAL_DOORS = frozenset({"hinged", "swinging", "manual", "yes"})


def is_entrance_tags(tags: Mapping[str, str]) -> bool:
    entrance = (tags.get("entrance") or "").strip().lower()
    railway = (tags.get("railway") or "").strip().lower()
    return (entrance not in ("", "no")) or railway in ("subway_entrance", "train_station_entrance")


def node_attrs(tags: Mapping[str, str]) -> Attr | None:
    """Record for a routing-relevant node (crossing, kerb, elevator, barrier, entrance, tactile paving), else None."""
    hw = tags.get("highway")
    barrier = tags.get("barrier")
    entrance = (tags.get("entrance") or "").strip().lower()
    door = (tags.get("door") or "").strip().lower()
    auto_door = (tags.get("automatic_door") or "").strip().lower()
    is_ent = is_entrance_tags(tags)
    has_kerb = barrier == "kerb" or "kerb" in tags or "kerb:height" in tags
    manual_door = bool(
        is_ent and door not in ("", "no", "revolving")
        and auto_door not in _AUTO_DOOR_OK
        and (auto_door == "no" or door in _MANUAL_DOORS)
    )
    has_width = bool(is_ent and (tags.get("maxwidth:physical") or tags.get("width")))
    if hw == "crossing" or ("crossing" in tags and hw is None and barrier is None):
        kind = N_CROSSING
    elif hw == "elevator":
        kind = N_ELEVATOR
    elif has_kerb and not is_ent and not (barrier and barrier != "kerb"):
        kind = N_KERB
    elif barrier:
        kind = N_BARRIER
    elif is_ent and (door == "revolving" or manual_door or has_width):
        kind = N_BARRIER
    elif is_ent or "tactile_paving" in tags:
        kind = N_OTHER
    else:
        return None
    if barrier:
        b_val = _barrier(barrier)
    elif is_ent and door == "revolving":
        b_val = BARRIER["turnstile"]
    elif is_ent and (manual_door or has_width):
        b_val = BARRIER["gate"]
    else:
        b_val = BARRIER["none"]
    p: dict[str, int] = {}
    step_cnt = _step_count(tags.get("step_count"))
    steps_tag = (tags.get("steps") or "").strip().lower()
    if entrance == "staircase" or step_cnt > 0 or steps_tag == "yes":
        steps = YES
    elif steps_tag == "no":
        steps = NO
    else:
        steps = UNKNOWN
    wc = parse_wheelchair(tags.get("wheelchair"))
    if wc == UNKNOWN and is_ent:
        # Step-only or revolving-door entrances cannot be traversed by standard wheelchairs unless ramped.
        if (entrance == "staircase" or step_cnt > 0 or steps_tag == "yes" or door == "revolving") \
                and (tags.get("ramp:wheelchair") or "").strip().lower() != "yes":
            wc = WHEELCHAIR["no"]
            p["wheelchair"] = INFERRED_HIGH
    if (barrier and barrier != "kerb") or is_ent or kind == N_ELEVATOR or "access" in tags or "foot" in tags:
        acc = _access(tags)
    else:
        acc = ACCESS["yes"]
    kh = parse_kerb_height_mm(tags.get("kerb:height"))
    kerb = parse_kerb(tags.get("kerb"))
    width = parse_length_cm(tags.get("maxwidth:physical") or tags.get("width")) if (kind == N_BARRIER or is_ent) else None
    return Attr(
        kind=kind,
        kerb=kerb,
        width_cm=width or 0,
        kerb_height_mm=KERB_HEIGHT_UNKNOWN if kh is None else kh,
        steps=steps,
        step_count=step_cnt,
        ramp_wheelchair=_tri(tags.get("ramp:wheelchair")),
        handrail=_handrail(tags),
        crossing=parse_crossing(tags) if kind == N_CROSSING else CROSSING["none"],
        crossing_island=_tri(tags.get("crossing:island")),
        tactile=parse_tactile(tags.get("tactile_paving")),
        elevator=YES if kind == N_ELEVATOR else NO,
        wheelchair=wc,
        access=acc,
        barrier=b_val,
        audible_signal=_tri(tags.get("traffic_signals:sound")),
        opening_hours=valid_opening_hours(tags.get("opening_hours")),
        provenance=prov(**p),
    )
