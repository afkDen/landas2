"""Build z12 pedestrian graph tiles (and coverage.json, coverage-areas.json) from an OSM file with pyosmium.

Pass A (no locations): routing-relevant nodes -> node attribute records; walkable ways -> node use counts.
  A vertex is a node used twice or more (way ends count double, as in pipeline/spike_graph_size.py), or a node
  with a routing-relevant record (crossing, kerb, elevator, barrier, tactile paving).
Pass B (locations + admin boundary areas): each walkable way is cut at vertices into edges (shape points kept,
  length in decimetres); closed ways are also cut at their middle node so no edge is a self-loop.
Tiling: an edge belongs to the z12 tile of each endpoint; an edge crossing a tile border is stored in both tiles,
  with the far endpoint as a ghost node that carries its OSM id and home tile offset (docs/graph-format.md).
"""
import hashlib
import json
import math
import os
import time
from array import array
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
import osmium

from . import attrs as A
from . import fmt
from .terrain import SOURCE, Terrain, steep
from .text import has_combining_marks, nfc
from .tiles import ZOOM, tile_bounds, tiles_of

ADMIN_LEVELS = {"3": "region", "6": "city", "10": "barangay"}
METRO_MANILA_BBOX = (120.90, 14.34, 121.14, 14.79)
M_PER_E7_DEG = 2 * math.pi * 6371008.8 / 360 / 1e7  # metres per 1e-7 degree of latitude (mean sphere)


class Interner:
    def __init__(self):
        self.index: dict = {}
        self.items: list = []

    def __call__(self, item) -> int:
        i = self.index.get(item)
        if i is None:
            i = self.index[item] = len(self.items)
            self.items.append(item)
        return i


@dataclass
class Graph:
    """All edges of the build, as column arrays (numpy after `finish`)."""
    attrs: Interner = field(default_factory=Interner)
    strings: Interner = field(default_factory=Interner)
    tagged_ids: array = field(default_factory=lambda: array("q"))
    tagged_attr: array = field(default_factory=lambda: array("I"))
    cols: dict = field(default_factory=lambda: {
        "from": array("q"), "to": array("q"), "fx": array("i"), "fy": array("i"), "tx": array("i"),
        "ty": array("i"), "len": array("I"), "attr": array("I"), "name": array("i"), "way": array("q"),
        "seq": array("I"), "count": array("I"), "sx": array("i"), "sy": array("i")})
    boundaries: list = field(default_factory=list)  # (level, osm_ref, tags, shapely geometry)
    stats: dict = field(default_factory=dict)

    def np(self, k):
        return np.frombuffer(self.cols[k], dtype=self.cols[k].typecode).astype(np.int64)


def _seg_len_m(x1, y1, x2, y2) -> float:
    c = math.cos(math.radians((y1 + y2) * 0.5e-7))
    return math.hypot((x2 - x1) * c, y2 - y1) * M_PER_E7_DEG


def read_graph(path: str, with_boundaries: bool = True, log=print, terrain: Terrain | None = None) -> Graph:
    g = Graph()
    sampled = flagged = missing = 0
    t0 = time.time()
    # ---- pass A
    node_attr: dict[int, int] = {}
    entrance_ids: set[int] = set()
    refs = array("q")
    ends = array("q")
    ways = 0
    fp = osmium.FileProcessor(path, osmium.osm.NODE | osmium.osm.WAY) \
        .with_filter(osmium.filter.KeyFilter(*A.NODE_KEYS).enable_for(osmium.osm.NODE)) \
        .with_filter(osmium.filter.KeyFilter("highway").enable_for(osmium.osm.WAY))
    for o in fp:
        if o.is_node():
            tags_dict = dict(o.tags)
            rec = A.node_attrs(tags_dict)
            if rec is not None:
                node_attr[o.id] = g.attrs(rec)
                if A.is_entrance_tags(tags_dict) or tags_dict.get("highway") == "elevator":
                    entrance_ids.add(o.id)
        elif A.edge_kind(dict(o.tags)) is not None:
            r = [n.ref for n in o.nodes]
            if len(r) < 2:
                continue
            ways += 1
            refs.extend(r)
            ends.append(r[0])
            ends.append(r[-1])
    all_refs = np.concatenate([np.frombuffer(refs, dtype=np.int64), np.frombuffer(ends, dtype=np.int64)])
    uniq, counts = np.unique(all_refs, return_counts=True)
    del all_refs, refs, ends
    vertices = set(uniq[counts >= 2].tolist())
    t_ids = np.fromiter(sorted(node_attr), dtype=np.int64, count=len(node_attr))
    t_ids = t_ids[np.isin(t_ids, uniq)]  # only tagged nodes that lie on a walkable way
    del uniq, counts
    tagged: dict[int, int] = {}
    for nid in t_ids.tolist():
        aid = node_attr[nid]
        vertices.add(nid)
        tagged[nid] = aid
        g.tagged_ids.append(nid)
        g.tagged_attr.append(aid)
    entrance_ids &= set(tagged)
    del node_attr, t_ids
    log(f"pass A {time.time() - t0:.0f}s: walkable ways {ways:,}, vertices {len(vertices):,}, "
        f"tagged nodes on ways {len(tagged):,}")

    # ---- pass B
    t1 = time.time()
    c = g.cols
    f_from, f_to, f_fx, f_fy, f_tx, f_ty = c["from"].append, c["to"].append, c["fx"].append, c["fy"].append, \
        c["tx"].append, c["ty"].append
    f_len, f_attr, f_name, f_way, f_seq, f_count = c["len"].append, c["attr"].append, c["name"].append, \
        c["way"].append, c["seq"].append, c["count"].append
    sx_ext, sy_ext = c["sx"].extend, c["sy"].extend
    skipped = 0
    wkb = osmium.geom.WKBFactory()
    from .coverage import boundary_record
    from .venues import VENUE_AREA_KEYS, apply_venues, venue_record
    area_keys = list(VENUE_AREA_KEYS)
    if with_boundaries:
        area_keys.append("boundary")
    fp = osmium.FileProcessor(path).with_locations() \
        .with_filter(osmium.filter.EntityFilter(osmium.osm.WAY | osmium.osm.AREA)) \
        .with_filter(osmium.filter.KeyFilter("highway").enable_for(osmium.osm.WAY)) \
        .with_areas(osmium.filter.KeyFilter(*area_keys))
    venues = []
    explicit_outdoor_edges: set[int] = set()
    building_passage_edges: set[int] = set()
    node_coords: dict[int, tuple[int, int]] = {}
    for o in fp:
        if o.is_area():
            if with_boundaries:
                try:
                    b = boundary_record(o, wkb)
                except Exception:  # noqa: BLE001 - broken multipolygons are skipped and counted
                    g.stats["boundaries_failed"] = g.stats.get("boundaries_failed", 0) + 1
                    b = None
                if b is not None:
                    g.boundaries.append(b)
            try:
                v = venue_record(o, wkb)
            except Exception:  # noqa: BLE001 - broken venue polygons are skipped and counted
                g.stats["venues_failed"] = g.stats.get("venues_failed", 0) + 1
                v = None
            if v is not None:
                venues.append(v)
            continue
        tags = dict(o.tags)
        kind = A.edge_kind(tags)
        if kind is None:
            continue
        try:
            pts = [(n.ref, n.x, n.y) for n in o.nodes]
        except osmium.InvalidLocationError:
            skipped += 1
            continue
        dedup = [pts[0]]
        for p in pts[1:]:
            if p[0] != dedup[-1][0]:
                dedup.append(p)
        n = len(dedup)
        if n < 2:
            continue
        if entrance_ids:
            for ref, x, y in dedup:
                if ref in entrance_ids and ref not in node_coords:
                    node_coords[ref] = (x, y)
        closed = dedup[0][0] == dedup[-1][0]
        mid = n // 2 if closed else -1
        on_way = [g.attrs.items[tagged[p[0]]] for p in dedup if p[0] in tagged] if kind == A.K_CROSSING else ()
        attr = A.way_attrs(tags, kind, on_way)
        aid = g.attrs(attr)
        infer = terrain is not None and attr.incline == A.INCLINE_UNKNOWN and attr.structure == A.STRUCTURE["none"]
        name = nfc(tags.get("name"))
        nid = -1 if name is None else g.strings(name)
        wid = o.id
        is_explicit_outdoor = (tags.get("indoor") or "").strip().lower() == "no"
        is_building_passage = (tags.get("tunnel") or "").strip().lower() == "building_passage"
        start = 0
        acc = 0.0
        px, py = dedup[0][1], dedup[0][2]
        for i in range(1, n):
            ref, x, y = dedup[i]
            acc += _seg_len_m(px, py, x, y)
            px, py = x, y
            if i == n - 1 or i == mid or ref in vertices:
                s = dedup[start]
                edge_idx = len(c["from"])
                f_from(s[0]); f_fx(s[1]); f_fy(s[2])
                f_to(ref); f_tx(x); f_ty(y)
                edge_attr = aid
                if infer and acc >= 30:
                    h0, h1 = terrain.height(s[1], s[2]), terrain.height(x, y)
                    if h0 is None or h1 is None:
                        missing += 1
                    else:
                        sampled += 1
                        if steep(h0, h1, acc):
                            flagged += 1
                            edge_attr = g.attrs(attr._replace(
                                incline=A.INCLINE_YES, provenance=attr.provenance | A.prov(incline=A.INFERRED_LOW)))
                f_len(int(round(acc * 10))); f_attr(edge_attr); f_name(nid); f_way(wid); f_seq(start)
                f_count(i - start - 1)
                if is_explicit_outdoor:
                    explicit_outdoor_edges.add(edge_idx)
                if is_building_passage:
                    building_passage_edges.add(edge_idx)
                if i - start > 1:
                    inner = dedup[start + 1:i]
                    sx_ext(p[1] for p in inner)
                    sy_ext(p[2] for p in inner)
                start = i
                acc = 0.0
    venue_stats = apply_venues(
        g, venues, explicit_outdoor_edges, building_passage_edges, entrance_ids, node_coords,
    )
    for s in g.strings.items:
        if has_combining_marks(s):
            g.stats["names_with_combining_marks"] = g.stats.get("names_with_combining_marks", 0) + 1
    if terrain is not None:
        g.stats["terrain"] = dict(tiles=len(terrain.tiles), sampled=sampled, missing=missing, flagged=flagged)
        log(f"terrain: {g.stats['terrain']}")
    g.stats.update(walkable_ways=ways, ways_missing_locations=skipped, edges=len(c["from"]),
                   shape_points=len(c["sx"]), attr_records=len(g.attrs.items), strings=len(g.strings.items),
                   boundaries=len(g.boundaries), venues=venue_stats["venues"],
                   venue_edges_hours=venue_stats["edges_hours"], venue_edges_indoor=venue_stats["edges_indoor"],
                   venue_nodes_hours=venue_stats["nodes_hours"])
    log(f"pass B {time.time() - t1:.0f}s: edges {len(c['from']):,}, shape points {len(c['sx']):,}, "
        f"attr records {len(g.attrs.items):,}, boundaries {len(g.boundaries):,}")
    return g


SPLIT_BYTES = 280_000   # estimated gzip size above which a tile is split into its four children
MAX_ZOOM = 16
# Per-tile size model (gzip bytes), fitted on the densest 2026-12-12 tiles: ~9.5 per edge (edge columns + its
# share of nodes and names) + 3.5 per intermediate shape point.
EST_PER_EDGE, EST_PER_SHAPE_POINT = 9.5, 3.5


def pack(z, x, y):
    return (np.asarray(z, np.int64) << 40) | (np.asarray(x, np.int64) << 20) | np.asarray(y, np.int64)


def unpack(k: int) -> tuple[int, int, int]:
    return k >> 40, (k >> 20) & 0xFFFFF, k & 0xFFFFF


def leaf_tiles(fx, fy, tx, ty, ecount, split_bytes=SPLIT_BYTES, z0=ZOOM, zmax=MAX_ZOOM):
    """Leaf tile key of every edge endpoint: z12, or a deeper quadtree child where z12 would be too big."""
    fz = np.full(fx.size, z0, np.int64)
    tz = np.full(tx.size, z0, np.int64)
    cost = EST_PER_EDGE + EST_PER_SHAPE_POINT * ecount
    while True:
        fk = pack(fz, *tiles_of(fx, fy, fz))
        tk = pack(tz, *tiles_of(tx, ty, tz))
        cross = fk != tk
        keys = np.concatenate([fk, tk[cross]])
        uk, inv = np.unique(keys, return_inverse=True)
        est = np.bincount(inv, weights=np.concatenate([cost, cost[cross]]))
        over = uk[(est > split_bytes) & ((uk >> 40) < zmax)]
        if not over.size:
            return fk, tk
        fz = np.where(np.isin(fk, over), fz + 1, fz)
        tz = np.where(np.isin(tk, over), tz + 1, tz)


def _morton(x: np.ndarray, y: np.ndarray) -> np.ndarray:
    def spread(v):
        v = v.astype(np.uint64) & np.uint64(0xFFFF)
        v = (v | (v << np.uint64(8))) & np.uint64(0x00FF00FF)
        v = (v | (v << np.uint64(4))) & np.uint64(0x0F0F0F0F)
        v = (v | (v << np.uint64(2))) & np.uint64(0x33333333)
        v = (v | (v << np.uint64(1))) & np.uint64(0x55555555)
        return v
    if not x.size:
        return x.astype(np.uint64)
    qx = np.minimum((x - x.min()) >> 4, 0xFFFF)
    qy = np.minimum((y - y.min()) >> 4, 0xFFFF)
    return spread(qx) | (spread(qy) << np.uint64(1))


def write_tiles(g: Graph, outdir: Path, extract_date: int, split_bytes: int = SPLIT_BYTES, log=print) -> dict:
    """Write graph/{z}/{x}/{y}.bin (gzip) and graph/tiles.json; return size stats."""
    t0 = time.time()
    fid, tid = g.np("from"), g.np("to")
    fx, fy, tx, ty = g.np("fx"), g.np("fy"), g.np("tx"), g.np("ty")
    elen, eattr, ename, eway, eseq, ecount = g.np("len"), g.np("attr"), g.np("name"), g.np("way"), g.np("seq"), \
        g.np("count")
    sx, sy = g.np("sx"), g.np("sy")
    eoff = np.cumsum(ecount) - ecount
    fkey, tkey = leaf_tiles(fx, fy, tx, ty, ecount, split_bytes)
    cross = fkey != tkey
    rows = np.concatenate([np.arange(fid.size), np.nonzero(cross)[0]])
    keys = np.concatenate([fkey, tkey[cross]])
    order = np.argsort(keys, kind="stable")
    rows, keys = rows[order], keys[order]
    bounds = np.flatnonzero(np.diff(keys)) + 1
    starts = np.concatenate([[0], bounds]).astype(np.int64)
    ends_ = np.concatenate([bounds, [keys.size]]).astype(np.int64)
    tagged_ids = np.frombuffer(g.tagged_ids, dtype=np.int64)
    tagged_attr = np.frombuffer(g.tagged_attr, dtype=np.uint32).astype(np.int64)
    srt = np.argsort(tagged_ids)
    tagged_ids, tagged_attr = tagged_ids[srt], tagged_attr[srt]
    attr_items = g.attrs.items
    oh_of_attr = np.array([-1 if a.opening_hours is None else g.strings(a.opening_hours) for a in attr_items],
                          dtype=np.int64)
    str_items = g.strings.items

    gdir = outdir / "graph"
    gdir.mkdir(parents=True, exist_ok=True)
    index = []
    total_raw = total_gz = 0
    for s, e in zip(starts, ends_):
        key = int(keys[s])
        z, x, y = unpack(key)
        idx = rows[s:e]
        idx = idx[np.lexsort((eseq[idx], eway[idx]))]  # edges in (way, seq) order
        f_ids, t_ids = fid[idx], tid[idx]
        ids = np.concatenate([f_ids, t_ids])
        xs, ys = np.concatenate([fx[idx], tx[idx]]), np.concatenate([fy[idx], ty[idx]])
        homes = np.concatenate([fkey[idx], tkey[idx]])
        u, first = np.unique(ids, return_index=True)
        ux, uy, uhome = xs[first], ys[first], homes[first]
        inside = uhome == key
        perm = np.lexsort((u, _morton(ux, uy), ~inside))  # internal first, then ghosts; each in Morton order
        local = np.empty(u.size, dtype=np.int64)
        local[perm] = np.arange(u.size)
        n_internal = int(inside.sum())
        if tagged_ids.size:
            pos = np.minimum(np.searchsorted(tagged_ids, u), tagged_ids.size - 1)
            n_attr_g = np.where(tagged_ids[pos] == u, tagged_attr[pos], -1)
        else:
            n_attr_g = np.full(u.size, -1, dtype=np.int64)
        # id entries: ghosts + internal endpoints of border-crossing edges; ghosts name their home tile
        cr = cross[idx]
        border_ids = np.unique(np.concatenate([f_ids[cr], t_ids[cr]]))
        need = np.isin(u, border_ids) | ~inside
        id_local = local[need]
        o = np.argsort(id_local)
        id_local, id_osm, hk = id_local[o], u[need][o], uhome[need][o]
        neighbours = np.unique(hk[hk != key])
        id_home = np.where(hk == key, 0, np.searchsorted(neighbours, hk) + 1)
        e_from = local[np.searchsorted(u, f_ids)]
        e_to = local[np.searchsorted(u, t_ids)]
        node_attr_local = np.full(u.size, -1, dtype=np.int64)
        node_attr_local[local] = n_attr_g
        used_attr = np.unique(np.concatenate([eattr[idx], node_attr_local[node_attr_local >= 0]]))
        a_local = lambda v: np.where(v >= 0, np.searchsorted(used_attr, v), -1)  # noqa: E731
        names = ename[idx]
        ohs = oh_of_attr[used_attr]
        used_str = np.unique(np.concatenate([names[names >= 0], ohs[ohs >= 0]]))
        s_local = np.where(names >= 0, np.searchsorted(used_str, names), -1)
        cnt = ecount[idx]
        tot = int(cnt.sum())
        if tot:
            base = np.repeat(eoff[idx] - (np.cumsum(cnt) - cnt), cnt) + np.arange(tot)
            shx, shy = sx[base], sy[base]
        else:
            shx = shy = np.empty(0, dtype=np.int64)
        nx_, ny_ = np.empty(u.size, np.int64), np.empty(u.size, np.int64)
        nx_[local], ny_[local] = ux, uy
        body = fmt.encode(
            z, x, y, extract_date, [str_items[i] for i in used_str], [attr_items[i] for i in used_attr], n_internal,
            nx_, ny_, a_local(node_attr_local), [unpack(int(k)) for k in neighbours], id_local, id_osm, id_home,
            e_from, e_to, elen[idx], a_local(eattr[idx]), s_local, eway[idx], eseq[idx], cnt, shx, shy)
        gz = fmt.compress(body)
        d = gdir / str(z) / str(x)
        d.mkdir(parents=True, exist_ok=True)
        (d / f"{y}.bin").write_bytes(gz)
        index.append([z, x, y, len(gz), int(idx.size), int(u.size)])
        total_raw += len(body)
        total_gz += len(gz)
    index.sort()
    (gdir / "tiles.json").write_text(json.dumps({
        "format": "landas-graph", "format_version": fmt.VERSION, "base_zoom": ZOOM,
        "max_zoom": max((t[0] for t in index), default=ZOOM), "extract_date": _iso(extract_date),
        **({"terrain": SOURCE} if "terrain" in g.stats else {}),
        "compression": "gzip", "columns": ["z", "x", "y", "bytes", "edges", "nodes"], "tiles": index},
        separators=(",", ":")), encoding="utf-8")
    sizes = np.array([t[3] for t in index]) if index else np.zeros(1)
    w, s_, e_, n_ = METRO_MANILA_BBOX

    def in_mm(t):
        west, south, east, north = tile_bounds(t[1], t[2], t[0])
        return west < e_ and east > w and south < n_ and north > s_  # tiles touching the Metro Manila box
    mm = sum(t[3] for t in index if in_mm(t))
    largest = max(index, key=lambda t: t[3]) if index else [0, 0, 0, 0]
    by_zoom = {int(zz): int(c) for zz, c in zip(*np.unique([t[0] for t in index], return_counts=True))} \
        if index else {}
    stats = {"tiles": len(index), "tiles_by_zoom": by_zoom, "raw_bytes": total_raw, "gzip_bytes": total_gz,
             "largest_tile": {"z": largest[0], "x": largest[1], "y": largest[2], "bytes": largest[3]},
             "p95_tile_bytes": int(np.percentile(sizes, 95)), "metro_manila_gzip_bytes": int(mm),
             "seconds": round(time.time() - t0)}
    log(f"tiles {time.time() - t0:.0f}s: {len(index):,} tiles {by_zoom}, {total_gz / 1e6:.1f} MB gzip "
        f"({total_raw / 1e6:.1f} MB raw), largest {largest[3] / 1e3:.0f} KB at {largest[0]}/{largest[1]}/{largest[2]}, "
        f"Metro Manila {mm / 1e6:.1f} MB")
    return stats


def _iso(d: int) -> str:
    return f"{d // 10000:04d}-{d // 100 % 100:02d}-{d % 100:02d}"


def extract_date_of(path: str) -> int | None:
    try:
        r = osmium.io.Reader(path, osmium.osm.NOTHING)
        ts = r.header().get("osmosis_replication_timestamp") or r.header().get("timestamp")
        r.close()
    except Exception:  # noqa: BLE001
        return None
    if not ts:
        return None
    return int(ts[:10].replace("-", ""))


def build(path: str, outdir: str | os.PathLike, extract_date: int | None = None, coverage: bool = True,
          split_bytes: int = SPLIT_BYTES, log=print, dem_dir: Path | None = None) -> dict:
    t0 = time.time()
    outdir = Path(outdir)
    outdir.mkdir(parents=True, exist_ok=True)
    date = extract_date or extract_date_of(path)
    if date is None:
        raise ValueError("no extract date in the file header; pass extract_date")
    if dem_dir is None:
        local = Path(path).parent / "copernicus"
        dem_dir = local if local.is_dir() else None
    terrain = Terrain(dem_dir) if dem_dir is not None else None
    if terrain is None:
        log("terrain: no local copernicus directory, leaving untagged inclines unknown")
    g = read_graph(path, with_boundaries=coverage, log=log, terrain=terrain)
    sidecar = outdir / "terrain.json"
    sidecar.unlink(missing_ok=True)
    if terrain is not None:
        with open(path, "rb") as f:
            digest = hashlib.file_digest(f, "sha256").hexdigest()
        flagged = np.array([a.incline == A.INCLINE_YES and A.prov_of(a.provenance, "incline") == A.INFERRED_LOW
                            for a in g.attrs.items], dtype=bool)
        mask = flagged[np.frombuffer(g.cols["attr"], dtype=np.uint32)]
        ways = np.unique(np.frombuffer(g.cols["way"], dtype=np.int64)[mask])
        sidecar.write_text(json.dumps({"pbf_sha256": digest, "ways": ways.tolist()}), encoding="utf-8")
    stats = {"extract_date": _iso(date), "graph": g.stats, "tiles": write_tiles(g, outdir, date, split_bytes, log=log)}
    if coverage:
        from .coverage import compute_coverage, write_outlines
        t1 = time.time()
        cov = compute_coverage(g, _iso(date))
        (outdir / "coverage.json").write_text(json.dumps(cov, ensure_ascii=False, separators=(",", ":")),
                                              encoding="utf-8")
        stats["coverage"] = {"cities": len(cov["cities"]["rows"]), "barangays": len(cov["barangays"]["rows"]),
                             "bytes": (outdir / "coverage.json").stat().st_size,
                             "outlines": write_outlines(g.boundaries, _iso(date), outdir),
                             "seconds": round(time.time() - t1)}
        log(f"coverage {time.time() - t1:.0f}s: {stats['coverage']['cities']} cities, "
            f"{stats['coverage']['barangays']} barangays")
    stats["seconds"] = round(time.time() - t0)
    (outdir / "build-stats.json").write_text(json.dumps(stats, indent=2), encoding="utf-8")
    log(f"total {stats['seconds']}s")
    return stats
