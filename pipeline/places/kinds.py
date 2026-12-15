"""Which OSM features are rest stops and transit stops, and what a walker needs to know about each.

Kinds (the order is the index stored in stops.json; append only, never reorder):
  bench, shade, water, toilets, shelter      rest stops (DESIGN.md §6 "Rest stops")
  bus_stop, jeepney_stop, terminal, station  transit (DESIGN.md §6 "Transit"); tricycle stands are terminals
Step-free state per feature: "yes" / "limited" / "no" from `wheelchair` (or `toilets:wheelchair` for toilets),
absent when unknown. Never inferred.
"""

KINDS = ("bench", "shade", "water", "toilets", "shelter", "bus_stop", "jeepney_stop", "terminal", "station")
REST = {"bench", "shade", "water", "toilets", "shelter"}

# amenity=shelter types that keep rain off a person waiting (OSM wiki: Tag:amenity=shelter).
RAIN_SHELTER_TYPES = {"public_transport", "weather_shelter", "basic_hut", "lean_to", "pavilion", "", "yes"}
SHADE_TYPES = {"sun_shelter", "gazebo", "picnic_shelter"}
RAIL = {"subway", "light_rail", "train", "monorail", "tram"}


def _yes(v: str | None) -> bool:
    return (v or "").strip().lower() in ("yes", "designated", "1", "true")


def kind_of(tags) -> str | None:
    """The stop kind of a feature, or None when it is not one."""
    g = tags.get
    amenity = g("amenity")
    railway = g("railway")
    pt = g("public_transport")
    highway = g("highway")
    if railway in ("station", "halt") or (pt == "station" and any(_yes(g(m)) for m in RAIL)):
        return "station"
    if amenity in ("bus_station",) or (pt == "station" and (_yes(g("bus")) or _yes(g("share_taxi")))):
        return "terminal"
    if amenity == "taxi" and ("tricycle" in (g("taxi") or "").lower() or "tricycle" in (g("name") or "").lower()):
        return "terminal"
    if highway == "bus_stop" or amenity == "jeepney_stop" or (
            pt == "platform" and not railway and g("train") is None and g("subway") is None
            and g("light_rail") is None):
        name = (g("name") or "").lower()
        if amenity == "jeepney_stop" or _yes(g("share_taxi")) or _yes(g("jeepney")) or "jeep" in name \
                or " uv" in f" {name}" or _yes(g("minibus")):
            return "jeepney_stop"
        return "bus_stop"
    if amenity == "drinking_water" or (amenity == "water_point" and _yes(g("drinking_water"))) \
            or (g("man_made") == "water_tap" and _yes(g("drinking_water"))):
        return "water"
    if amenity == "toilets":
        return "toilets"
    if amenity == "bench" or g("leisure") == "picnic_table":
        return "bench"
    if amenity == "shelter":
        st = (g("shelter_type") or "").strip().lower()
        if st in SHADE_TYPES:
            return "shade"
        if st in RAIN_SHELTER_TYPES:
            return "shelter"
        return None  # rock_shelter, field_shelter, …: not a place to wait
    return None


def step_free(tags, kind: str) -> str | None:
    """yes / limited / no from OSM, None when unknown."""
    v = tags.get("toilets:wheelchair") if kind == "toilets" else None
    v = (v or tags.get("wheelchair") or "").strip().lower()
    if v in ("yes", "designated"):
        return "yes"
    if v == "limited":
        return "limited"
    if v == "no":
        return "no"
    return None


def covered(tags, kind: str) -> bool | None:
    """A stop with a roof (rain shelter at a bus stop). None when unknown."""
    if kind in ("shelter",):
        return True
    v = (tags.get("shelter") or tags.get("covered") or "").strip().lower()
    if v == "yes":
        return True
    if v == "no":
        return False
    return None
