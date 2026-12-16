"""Measure how much of each walking-relevant OSM attribute is mapped in the Philippines extract.

Reads only the raw PBF (pyosmium), never the built tiles. Same walkability rule as the app's graph
(pipeline/graph/attrs.py edge_kind), so denominators match what the router sees.

Usage (from the app root):
  pipeline/.venv/Scripts/python scripts/research/osm_feature_coverage.py data/raw/philippines-latest.osm.pbf out.json

Method
  * Pass 1 over nodes (tagged only), ways and relations. A way is assigned to a region by its first node.
  * Regions are lon/lat boxes (W,S,E,N), not admin polygons, so they include water and hills.
    metro_manila is the spike_coverage.py box; cebu_city is the research-B "Cebu City core" box.
  * For ways: `walkable` = the graph's edge_kind() is not None. Share = tagged walkable ways / walkable ways in the
    population: all, road (graph ROAD_KINDS), dedicated (everything else walkable: footway, path, steps, ...).
  * Nodes and ways with a tag are counted in absolute numbers nationally and per box.
"""
import json
import sys
import time
from collections import Counter, defaultdict
from pathlib import Path

import osmium

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "pipeline"))
from graph import attrs as A  # noqa: E402

REGIONS = {"metro_manila": (120.90, 14.34, 121.14, 14.79), "cebu_city": (123.84, 10.27, 123.93, 10.37)}


def regions_of(lon, lat):
    out = ["philippines"]
    for name, (w, s, e, n) in REGIONS.items():
        if w <= lon <= e and s <= lat <= n:
            out.append(name)
    return out


def has(*keys):
    return lambda t: any(k in t for k in keys)


def eq(k, *vals):
    return lambda t: t.get(k) in vals


def prefix(p):
    return lambda t: any(k == p or k.startswith(p + ":") for k in t)


def anyof(*fs):
    return lambda t: any(f(t) for f in fs)


# name -> predicate over a tag dict. Applied to nodes, ways and relations alike; the report keeps only what is relevant.
ATTRS = {
    "sidewalk (sidewalk=* or sidewalk:*)": prefix("sidewalk"),
    "sidewalk value present (both/left/right/yes/separate)": anyof(
        eq("sidewalk", "both", "left", "right", "yes", "separate"),
        eq("sidewalk:both", "yes", "separate"), eq("sidewalk:left", "yes", "separate"), eq("sidewalk:right", "yes", "separate")),
    "sidewalk=no/none": anyof(eq("sidewalk", "no", "none"), eq("sidewalk:both", "no")),
    "footway=sidewalk": eq("footway", "sidewalk"),
    "width": has("width"),
    "est_width": has("est_width"),
    "surface": has("surface"),
    "smoothness": has("smoothness"),
    "incline": has("incline"),
    "wheelchair": has("wheelchair"),
    "kerb": has("kerb"),
    "kerb:height": has("kerb:height"),
    "tactile_paving": has("tactile_paving"),
    "crossing=*": has("crossing"),
    "crossing:signals": has("crossing:signals"),
    "crossing:markings": has("crossing:markings"),
    "crossing:island": has("crossing:island"),
    "traffic_signals:sound": has("traffic_signals:sound"),
    "traffic_signals:vibration": has("traffic_signals:vibration"),
    "highway=steps": eq("highway", "steps"),
    "step_count": has("step_count"),
    "handrail (any)": prefix("handrail"),
    "ramp=*": has("ramp"),
    "ramp:wheelchair": has("ramp:wheelchair"),
    "ramp:stroller": has("ramp:stroller"),
    "highway=elevator": eq("highway", "elevator"),
    "conveying=*": has("conveying"),
    "lit": has("lit"),
    "covered": has("covered"),
    "building=roof": eq("building", "roof"),
    "tunnel=building_passage": eq("tunnel", "building_passage"),
    "indoor=*": has("indoor"),
    "level=*": has("level"),
    "opening_hours": has("opening_hours"),
    "access=* restriction": has("access"),
    "foot=*": has("foot"),
    "entrance=*": has("entrance"),
    "door=*": has("door"),
    "automatic_door": has("automatic_door"),
    "toilets:wheelchair": has("toilets:wheelchair"),
    "amenity=toilets": eq("amenity", "toilets"),
    "amenity=bench": eq("amenity", "bench"),
    "bench=yes (e.g. on a stop)": eq("bench", "yes"),
    "amenity=shelter": eq("amenity", "shelter"),
    "shelter=yes (e.g. on a stop)": eq("shelter", "yes"),
    "amenity=drinking_water": eq("amenity", "drinking_water"),
    "natural=tree": eq("natural", "tree"),
    "natural=tree_row": eq("natural", "tree_row"),
    "highway=street_lamp": eq("highway", "street_lamp"),
    "highway=cycleway": eq("highway", "cycleway"),
    "cycleway* / bicycle=designated": anyof(prefix("cycleway"), eq("bicycle", "designated")),
    "amenity=bicycle_parking": eq("amenity", "bicycle_parking"),
    "highway=bus_stop": eq("highway", "bus_stop"),
    "public_transport=*": has("public_transport"),
    "railway=station/halt": eq("railway", "station", "halt"),
    "railway=subway_entrance": eq("railway", "subway_entrance"),
    "railway=train_station_entrance": eq("railway", "train_station_entrance"),
    "railway=platform / public_transport=platform": anyof(eq("railway", "platform"), eq("public_transport", "platform")),
    "building=*": has("building"),
    "building:levels": has("building:levels"),
    "building:min_level / height": anyof(has("height"), has("building:height")),
    "amenity=pharmacy|hospital|clinic": eq("amenity", "pharmacy", "hospital", "clinic"),
}
# POI-level attributes that only mean something on a place: share of places that carry them
PLACE_KEYS = {"amenity", "shop", "tourism", "leisure", "office", "healthcare"}


def main(path, out):
    t0 = time.time()
    node_c, way_c, rel_c = (defaultdict(Counter) for _ in range(3))
    pop = defaultdict(Counter)        # region -> walkable way population counts
    walk_c = defaultdict(Counter)     # (region, population) -> attribute -> n tagged walkable ways
    xtab = defaultdict(Counter)       # cross counts: crossing nodes with tactile etc., per region
    routes = Counter()
    fp = (osmium.FileProcessor(path).with_locations()
          .with_filter(osmium.filter.EmptyTagFilter().enable_for(osmium.osm.NODE)))
    for o in fp:
        if o.is_node():
            t = {k.k: k.v for k in o.tags}
            regs = regions_of(o.location.lon, o.location.lat)
            for name, f in ATTRS.items():
                if f(t):
                    for r in regs:
                        node_c[r][name] += 1
            if t.get("highway") == "crossing" or t.get("railway") == "crossing":
                for r in regs:
                    xtab[r]["crossing_nodes"] += 1
                    for k in ("tactile_paving", "kerb", "crossing:markings", "crossing:signals", "traffic_signals:sound",
                              "traffic_signals:vibration", "crossing:island", "crossing"):
                        if k in t:
                            xtab[r]["crossing_nodes_with:" + k] += 1
            if t.get("highway") == "traffic_signals":
                for r in regs:
                    xtab[r]["traffic_signal_nodes"] += 1
                    if "traffic_signals:sound" in t:
                        xtab[r]["traffic_signal_nodes_with:sound"] += 1
            if t.get("highway") == "bus_stop" or t.get("public_transport") == "platform":
                for r in regs:
                    xtab[r]["stops"] += 1
                    for k in ("wheelchair", "shelter", "bench", "tactile_paving", "name", "ref", "network", "operator", "covered"):
                        if k in t:
                            xtab[r]["stops_with:" + k] += 1
            if t.get("amenity") == "toilets":
                for r in regs:
                    xtab[r]["toilets"] += 1
                    if "wheelchair" in t or "toilets:wheelchair" in t:
                        xtab[r]["toilets_with:wheelchair"] += 1
            if t.get("entrance") or t.get("door"):
                for r in regs:
                    xtab[r]["entrance_nodes"] += 1
                    if "wheelchair" in t:
                        xtab[r]["entrance_nodes_with:wheelchair"] += 1
            if any(k in t for k in PLACE_KEYS) and "name" in t:
                for r in regs:
                    xtab[r]["named_places"] += 1
                    if "wheelchair" in t:
                        xtab[r]["named_places_with:wheelchair"] += 1
                    if "opening_hours" in t:
                        xtab[r]["named_places_with:opening_hours"] += 1
        elif o.is_way():
            t = {k.k: k.v for k in o.tags}
            if not t:
                continue
            try:
                loc = o.nodes[0].location
                regs = regions_of(loc.lon, loc.lat)
            except osmium.InvalidLocationError:
                continue
            for name, f in ATTRS.items():
                if f(t):
                    for r in regs:
                        way_c[r][name] += 1
            kind = A.edge_kind(t) if "highway" in t else None
            if kind is not None:
                popn = ["all", "road" if kind in A.ROAD_KINDS else "dedicated"]
                if kind == A.K_CROSSING:
                    popn.append("crossing_way")
                if kind == A.K_STEPS:
                    popn.append("steps_way")
                for r in regs:
                    for p in popn:
                        pop[r][p] += 1
                    for name, f in ATTRS.items():
                        if f(t):
                            for p in popn:
                                walk_c[(r, p)][name] += 1
            if any(k in t for k in PLACE_KEYS) and "name" in t:
                for r in regs:
                    xtab[r]["named_places"] += 1
                    if "wheelchair" in t:
                        xtab[r]["named_places_with:wheelchair"] += 1
                    if "opening_hours" in t:
                        xtab[r]["named_places_with:opening_hours"] += 1
        elif o.is_relation():
            t = {k.k: k.v for k in o.tags}
            if t.get("type") == "route":
                routes["route=" + t.get("route", "?")] += 1
                if t.get("route") in ("bus", "train", "subway", "light_rail", "tram", "ferry", "share_taxi", "minibus"):
                    for k in ("ref", "network", "operator", "from", "to"):
                        if k in t:
                            routes[f"route_pt_with:{k}"] += 1
                    routes["route_pt_total"] += 1
            elif t.get("type") == "route_master":
                routes["route_master"] += 1
            elif t.get("public_transport") == "stop_area":
                routes["stop_area"] += 1
            for name, f in ATTRS.items():
                if f(t):
                    rel_c["philippines"][name] += 1
    res = {"source": str(path), "seconds": round(time.time() - t0), "regions_wsen": REGIONS,
           "walkable_ways": {r: dict(c) for r, c in pop.items()},
           "node_counts": {r: dict(c) for r, c in node_c.items()},
           "way_counts": {r: dict(c) for r, c in way_c.items()},
           "relation_counts": {r: dict(c) for r, c in rel_c.items()},
           "walkable_tagged": {f"{r}|{p}": dict(c) for (r, p), c in walk_c.items()},
           "cross": {r: dict(c) for r, c in xtab.items()}, "routes": dict(routes)}
    Path(out).write_text(json.dumps(res, indent=1), encoding="utf-8")
    print("done", res["seconds"], "s")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
