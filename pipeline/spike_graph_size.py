"""Spike: how big is a walkable graph for the Philippines and for Metro Manila?

Counts walkable OSM ways, their nodes, the junction nodes that would become graph vertices, and edges between
junctions, nationwide and inside Metro Manila. Used once to size the architecture (see docs/DECISIONS.md).
Usage: python spike_graph_size.py <philippines.osm.pbf>
"""
import sys
import time
from collections import Counter

import osmium

# Highways a pedestrian may use. Trunk/motorway are excluded unless foot/sidewalk tags allow them.
WALKABLE = {
    "footway", "path", "pedestrian", "steps", "living_street", "residential", "service", "unclassified",
    "tertiary", "tertiary_link", "secondary", "secondary_link", "primary", "primary_link", "track", "corridor",
    "elevator", "crossing", "platform",
}
METRO_MANILA = (120.90, 14.34, 121.14, 14.79)  # lon/lat bbox, generous


def walkable(tags):
    hw = tags.get("highway")
    if hw is None:
        return False
    if tags.get("foot") in ("no", "private") or tags.get("access") in ("no", "private") and tags.get("foot") not in ("yes", "designated", "permissive"):
        return False
    if hw in WALKABLE:
        return True
    if hw in ("trunk", "trunk_link", "motorway", "motorway_link"):
        return tags.get("foot") in ("yes", "designated") or tags.get("sidewalk") in ("both", "left", "right", "yes", "separate")
    return False


class Pass1(osmium.SimpleHandler):
    """Count how many walkable ways use each node (junction detection)."""

    def __init__(self):
        super().__init__()
        self.use = Counter()
        self.ways = 0
        self.tags = Counter()

    def way(self, w):
        if not walkable(w.tags):
            return
        self.ways += 1
        self.tags[w.tags.get("highway")] += 1
        for k in ("sidewalk", "footway", "kerb", "tactile_paving", "wheelchair", "lit", "surface", "width", "incline", "covered", "smoothness"):
            if k in w.tags:
                self.tags["tag:" + k] += 1
        refs = [n.ref for n in w.nodes]
        for i, r in enumerate(refs):
            self.use[r] += 2 if i in (0, len(refs) - 1) else 1


class Pass2(osmium.SimpleHandler):
    def __init__(self, use):
        super().__init__()
        self.use = use
        self.stats = {"all": Counter(), "mm": Counter()}
        self.vertices = {"all": set(), "mm": set()}

    def way(self, w):
        if not walkable(w.tags):
            return
        nodes = list(w.nodes)
        in_mm = False
        try:
            lon, lat = nodes[0].location.lon, nodes[0].location.lat
            in_mm = METRO_MANILA[0] <= lon <= METRO_MANILA[2] and METRO_MANILA[1] <= lat <= METRO_MANILA[3]
        except osmium.InvalidLocationError:
            pass
        scopes = ("all", "mm") if in_mm else ("all",)
        edges = 0
        for i, n in enumerate(nodes):
            junction = i in (0, len(nodes) - 1) or self.use[n.ref] > 1
            if junction:
                for s in scopes:
                    self.vertices[s].add(n.ref)
                if i > 0:
                    edges += 1
        for s in scopes:
            self.stats[s]["ways"] += 1
            self.stats[s]["edges"] += edges
            self.stats[s]["shape_points"] += len(nodes)


def main(path):
    t = time.time()
    p1 = Pass1()
    p1.apply_file(path)
    print(f"pass1 {time.time() - t:.0f}s walkable ways={p1.ways:,} distinct nodes={len(p1.use):,}")
    p2 = Pass2(p1.use)
    p2.apply_file(path, locations=True, idx="flex_mem")
    for s in ("all", "mm"):
        st = p2.stats[s]
        v = len(p2.vertices[s])
        # Compact binary estimate: vertex 8 B (int32 lon/lat e7 deltas), edge 12 B (2×u32 ids + u16 length + u16 attrs)
        # + shape points 4 B each (delta-coded), before gzip/brotli (~2-3x smaller).
        est = v * 8 + st["edges"] * 12 + st["shape_points"] * 4
        print(f"[{s}] ways={st['ways']:,} vertices={v:,} edges={st['edges']:,} shape_pts={st['shape_points']:,} "
              f"raw~{est / 1e6:.0f} MB")
    print("highway mix:", p1.tags.most_common(40))
    print(f"total {time.time() - t:.0f}s")


if __name__ == "__main__":
    main(sys.argv[1])
