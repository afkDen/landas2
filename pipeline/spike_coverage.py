"""Spike: OSM pedestrian-tag coverage by region, from the local Philippines PBF (no Overpass).

Fills the numbers research track B could not get (Metro Manila overall, Davao, national, name:tl, transit routes).
Same metric definitions as docs/research/B-ph-data-sources.md section 3, so the tables compare.
Usage: python spike_coverage.py <philippines.osm.pbf> [out.json]
"""
import json
import sys
import time
from collections import Counter, defaultdict

import osmium

ROADS = {"primary", "secondary", "tertiary", "unclassified", "residential", "living_street",
         "primary_link", "secondary_link", "tertiary_link"}
FOOTWAYISH = {"footway", "path", "pedestrian", "steps"}
SIDEWALK_PRESENT = {"both", "left", "right", "yes", "separate"}
# lon/lat boxes (W, S, E, N)
REGIONS = {
    "metro_manila": (120.90, 14.34, 121.14, 14.79),
    "cebu_metro": (123.84, 10.22, 124.03, 10.45),
    "davao_core": (125.55, 7.03, 125.66, 7.13),
    "iloilo_city": (122.52, 10.68, 122.60, 10.74),
    "baguio": (120.55, 16.38, 120.62, 16.44),
}


def regions_of(lon, lat):
    out = ["philippines"]
    for name, (w, s, e, n) in REGIONS.items():
        if w <= lon <= e and s <= lat <= n:
            out.append(name)
    return out


class Coverage(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.c = defaultdict(Counter)
        self.routes = Counter()

    def _count(self, regs, key, n=1):
        for r in regs:
            self.c[r][key] += n

    def node(self, n):
        t = n.tags
        if not len(t):
            return
        regs = regions_of(n.location.lon, n.location.lat)
        if t.get("highway") == "crossing":
            self._count(regs, "crossing_nodes")
            if "tactile_paving" in t:
                self._count(regs, "crossing_nodes_tactile")
            if "kerb" in t:
                self._count(regs, "crossing_nodes_kerb")
        if t.get("highway") == "elevator":
            self._count(regs, "elevators")
        if "name" in t:
            self._count(regs, "named_nodes")
            if "name:tl" in t or "name:fil" in t:
                self._count(regs, "named_nodes_tl")
        if "wheelchair" in t:
            self._count(regs, "wheelchair_tagged")

    def way(self, w):
        t = w.tags
        hw = t.get("highway")
        if hw is None:
            return
        try:
            loc = w.nodes[0].location
            regs = regions_of(loc.lon, loc.lat)
        except osmium.InvalidLocationError:
            return
        self._count(regs, "highway_ways")
        if "lit" in t:
            self._count(regs, "highway_ways_lit")
        if hw in ROADS:
            self._count(regs, "roads")
            if any(tag.k == "sidewalk" or tag.k.startswith("sidewalk:") for tag in t):
                self._count(regs, "roads_any_sidewalk_key")
            if t.get("sidewalk") in SIDEWALK_PRESENT:
                self._count(regs, "roads_sidewalk_present")
            if t.get("sidewalk") in ("no", "none"):
                self._count(regs, "roads_sidewalk_no")
        if hw in FOOTWAYISH:
            self._count(regs, "footwayish")
            if "surface" in t:
                self._count(regs, "footwayish_surface")
            if "width" in t:
                self._count(regs, "footwayish_width")
            if "incline" in t:
                self._count(regs, "footwayish_incline")
        if hw == "footway" and t.get("footway") == "sidewalk":
            self._count(regs, "sidewalk_ways")
        if hw == "footway" and t.get("footway") == "crossing":
            self._count(regs, "crossing_ways")
        if "name" in t:
            self._count(regs, "named_ways")
            if "name:tl" in t or "name:fil" in t:
                self._count(regs, "named_ways_tl")

    def relation(self, r):
        if r.tags.get("type") == "route":
            self.routes[r.tags.get("route", "?")] += 1


def pct(a, b):
    return round(100 * a / b, 1) if b else None


def main(path, out=None):
    t0 = time.time()
    h = Coverage()
    h.apply_file(path, locations=True, idx="flex_mem")
    result = {"source": path, "seconds": round(time.time() - t0), "regions": {}, "route_relations": dict(h.routes.most_common(20))}
    for r, c in h.c.items():
        result["regions"][r] = {
            **c,
            "pct_roads_any_sidewalk_key": pct(c["roads_any_sidewalk_key"], c["roads"]),
            "pct_roads_sidewalk_present": pct(c["roads_sidewalk_present"], c["roads"]),
            "pct_highway_ways_lit": pct(c["highway_ways_lit"], c["highway_ways"]),
            "pct_footwayish_surface": pct(c["footwayish_surface"], c["footwayish"]),
            "pct_named_tl": pct(c["named_ways_tl"] + c["named_nodes_tl"], c["named_ways"] + c["named_nodes"]),
            "tactile_per_crossing_node": round(c["crossing_nodes_tactile"] / c["crossing_nodes"], 2) if c["crossing_nodes"] else None,
        }
    text = json.dumps(result, indent=2)
    print(text)
    if out:
        with open(out, "w", encoding="utf-8") as f:
            f.write(text)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None)
