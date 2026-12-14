"""Build the offline search data: a small national gazetteer plus spatial shards (ARCHITECTURE §4.1).

  search/gazetteer.json.gz   always loaded first (small): regions, provinces, cities and towns, Manila districts,
                             every rail station, curated landmarks with their everyday aliases, the place-word table
                             (palengke -> market ...), spelling shortcuts, and the list of shards with their sizes
  search/{z}-{x}-{y}.json.gz one per tile of an adaptive quadtree (z8, split to z9..z13 where dense): every named
                             place, street, neighbourhood and PSGC barangay inside it

Files are gzip bodies (the browser decodes them with DecompressionStream('gzip'), as for the graph tiles: graph found
brotli is not decodable in every target browser). Columnar JSON: one array per field, coordinates as 1e-5 degree
integers delta-coded in Morton order. The search worker builds a MiniSearch index from a shard when it loads it;
indexes are not shipped (MiniSearch's JSON is several times larger than the documents).
"""
import gzip
import hashlib
import json
import math
import time
from pathlib import Path

import numpy as np

from graph.text import nfc, search_key

from . import osm as O
from .kinds import KINDS, refine, words_table
from .locate import Labeller, locate
from .psgc import Area, load as load_psgc

HERE = Path(__file__).resolve().parent
ALIASES = HERE / "aliases.json"
BASE_Z, MAX_Z = 8, 13
SPLIT_DOCS = 9000  # a shard indexes in ~0.2 s on a mid-range phone and is ~150-250 KB gzip
FORMAT_VERSION = 1


def _tile(lon: float, lat: float, z: int) -> tuple[int, int]:
    n = 2 ** z
    x = int((lon + 180) / 360 * n)
    la = math.radians(max(min(lat, 85.0), -85.0))
    y = int((1 - math.log(math.tan(la) + 1 / math.cos(la)) / math.pi) / 2 * n)
    return min(max(x, 0), n - 1), min(max(y, 0), n - 1)


def tile_bbox(z: int, x: int, y: int) -> tuple[float, float, float, float]:
    n = 2 ** z

    def lat(yy):
        return math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * yy / n))))
    return x / n * 360 - 180, lat(y + 1), (x + 1) / n * 360 - 180, lat(y)


def shards_for_bbox(shards: list[list[int]], bbox) -> list[str]:
    """Shard keys ("z-x-y") whose tile meets bbox (w, s, e, n): what an area pack must include (for offline)."""
    w, s, e, n = bbox
    out = []
    for z, x, y, *_ in shards:
        tw, ts, te, tn = tile_bbox(z, x, y)
        if tw <= e and te >= w and ts <= n and tn >= s:
            out.append(f"{z}-{x}-{y}")
    return out


def _morton(x: int, y: int) -> int:
    out = 0
    for i in range(20):
        out |= ((x >> i) & 1) << (2 * i) | ((y >> i) & 1) << (2 * i + 1)
    return out


def _gz(obj) -> bytes:
    raw = json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    return gzip.compress(raw, compresslevel=9, mtime=0)


def encode(docs: list[O.Doc], areas_of: list[str], extra: dict | None = None) -> dict:
    """Columnar shard body. `areas_of[i]` is doc i's area label."""
    order = sorted(range(len(docs)), key=lambda i: _morton(int((docs[i].lon + 180) * 1e4) & 0xFFFFF,
                                                          int((docs[i].lat + 90) * 1e4) & 0xFFFFF))
    kinds, kind_ix, areas, area_ix = [], {}, [], {}
    cols = {"name": [], "alt": [], "kind": [], "area": [], "x": [], "y": [], "rank": [], "ref": []}
    approx = []
    px = py = 0
    for j, i in enumerate(order):
        d = docs[i]
        if d.kind not in kind_ix:
            kind_ix[d.kind] = len(kinds)
            kinds.append(d.kind)
        a = areas_of[i] or ""
        if a not in area_ix:
            area_ix[a] = len(areas)
            areas.append(a)
        x, y = round(d.lon * 1e5), round(d.lat * 1e5)
        cols["name"].append(d.name)
        cols["alt"].append("|".join(d.alts))
        cols["kind"].append(kind_ix[d.kind])
        cols["area"].append(area_ix[a])
        cols["x"].append(x - px)
        cols["y"].append(y - py)
        cols["rank"].append(d.rank)
        cols["ref"].append(d.ref)
        if d.extra.get("approx"):
            approx.append(j)
        px, py = x, y
    return {"format": "landas-search", "version": FORMAT_VERSION, **(extra or {}), "kinds": kinds, "areas": areas,
            **cols, "approx": approx}


def dedupe(docs: list[O.Doc], cell_deg: float = 0.002) -> list[O.Doc]:
    """One result for the same name and kind within ~200 m (a mall mapped as a node and an area, 30 platform points
    of one bus terminal). The higher-ranked, then area-or-way, copy wins; alternative names are merged."""
    best: dict[tuple, O.Doc] = {}
    for x in docs:
        k = (x.kind, search_key(x.name), round(x.lon / cell_deg), round(x.lat / cell_deg))
        cur = best.get(k)
        if cur is None:
            best[k] = x
            continue
        keep, drop = (x, cur) if (x.rank, x.ref[0] != "n") > (cur.rank, cur.ref[0] != "n") else (cur, x)
        seen = {search_key(a) for a in keep.alts} | {search_key(keep.name)}
        keep.alts += [a for a in drop.alts if search_key(a) not in seen]
        best[k] = keep
    return list(best.values())


def _core_station_key(name: str) -> str:
    k = search_key(name).replace("–", " ").replace("-", " ")
    drop = {"station", "lrt", "mrt", "lrt1", "lrt2", "mrt3", "line", "1", "2", "3", "istasyon"}
    return " ".join(t for t in k.replace(".", " ").split() if t not in drop)


def build(pbf: str, psgc_path: str, outdir: str, extract_date: str | None = None, data=None, log=print) -> dict:
    t0 = time.time()
    out = Path(outdir)
    (out / "search").mkdir(parents=True, exist_ok=True)
    for f in (out / "search").glob("*.json.gz"):
        f.unlink()
    cur = json.loads(ALIASES.read_text(encoding="utf-8"))
    d = data or O.read(pbf, log=log)
    t_read = time.time() - t0
    areas = load_psgc(psgc_path)
    gz = locate(areas, d.boundaries, d.places, log=log)
    lab = Labeller(gz, d.places)
    by_code = gz.by_code

    # --- documents ------------------------------------------------------------------------------------------
    docs: list[O.Doc] = list(d.docs) + O.merge_streets(d.streets)
    for x in docs:
        k = refine(x.kind, search_key(x.name))
        if k != x.kind:
            x.kind, x.rank = k, KINDS[k]["rank"]
    # PSGC barangays (with their old names) go into the shards; drop OSM neighbourhood points they duplicate
    brgy_docs, brgy_cells = [], set()
    for a in areas:
        if a.level != "barangay" or a.code not in gz.loc:
            continue
        loc = gz.loc[a.code]
        doc = O.Doc("p" + a.code, a.display, a.variants(), "barangay", loc.lon, loc.lat,
                    KINDS["barangay"]["rank"], {"approx": loc.how == "approx", "psgc": a})
        brgy_docs.append(doc)
        if loc.osm_ref:
            brgy_cells.add(loc.osm_ref)
        brgy_cells.add((search_key(a.display), round(loc.lon, 2), round(loc.lat, 2)))
    docs = [x for x in docs if not (x.kind == "neighbourhood" and (
        x.ref in brgy_cells or (search_key(x.name), round(x.lon, 2), round(x.lat, 2)) in brgy_cells))]
    docs += brgy_docs
    docs = dedupe(docs)

    lon = np.array([x.lon for x in docs])
    lat = np.array([x.lat for x in docs])
    cities = lab.cities_for(lon, lat)
    locs = lab.localities_for(lon, lat)

    def label(i: int) -> str:
        x = docs[i]
        a = x.extra.get("psgc")
        if a is not None:  # a barangay: its district (Manila) and city
            parent = by_code.get(a.parent) if a.parent else None
            if parent and parent.level == "district":
                city = by_code.get(parent.parent)
                return f"{parent.display}, {lab.city_name(city)}" if city else parent.display
            return lab.city_name(parent) if parent else ""
        c = cities[i]
        cname = lab.city_name(c) if c else ""
        loc = locs[i]
        if loc and search_key(loc) not in (search_key(cname), search_key(x.name)):
            return f"{loc}, {cname}" if cname else loc
        return cname

    labels = [label(i) for i in range(len(docs))]

    # --- curated landmarks and rail stations -> gazetteer ---------------------------------------------------------
    by_key: dict[str, list[int]] = {}
    for i, x in enumerate(docs):
        for k in {search_key(x.name), *(search_key(a) for a in x.alts)}:
            by_key.setdefault(k, []).append(i)

    def add_alts(i, names):
        seen = {search_key(docs[i].name), *(search_key(a) for a in docs[i].alts)}
        for n in names:
            n = nfc(n)
            if n and search_key(n) not in seen:
                seen.add(search_key(n))
                docs[i].alts.append(n)

    gaz_idx: list[int] = []
    report = {"landmarks_found": [], "landmarks_missing": [], "stations_found": {}, "stations_missing": {}}
    for lm in cur["landmarks"]:
        best, bd = None, lm["km"] / 111.0
        for name in lm["find"]:
            for i in by_key.get(search_key(name), []):
                if lm.get("kind") and docs[i].kind != lm["kind"]:
                    continue
                dist = math.hypot(docs[i].lon - lm["near"][0], (docs[i].lat - lm["near"][1]))
                if dist <= bd:
                    best, bd = i, dist
        if best is None:
            report["landmarks_missing"].append(lm["find"][0])
            continue
        add_alts(best, lm["aliases"])
        docs[best].rank = max(docs[best].rank, 8)
        gaz_idx.append(best)
        report["landmarks_found"].append([lm["find"][0], docs[best].name, docs[best].ref])

    rail = cur["rail"]
    w, s, e, n = rail["bbox"]
    stations = [i for i, x in enumerate(docs) if x.kind == "station"]
    mm_stations = [i for i in stations if w <= docs[i].lon <= e and s <= docs[i].lat <= n]
    claimed: set[int] = set()
    for line, names in rail["lines"].items():
        for name in names:
            want = _core_station_key(name)
            cands = [i for i in mm_stations if i not in claimed and (
                _core_station_key(docs[i].name) == want
                or any(_core_station_key(a) == want for a in docs[i].alts))]
            if not cands:
                cands = [i for i in mm_stations if i not in claimed and want and (
                    want in _core_station_key(docs[i].name) or _core_station_key(docs[i].name) in want)
                    and _core_station_key(docs[i].name)]
            if not cands:
                report["stations_missing"].setdefault(line, []).append(name)
                continue
            i = cands[0]
            claimed.add(i)
            words = rail["line_words"][line]
            add_alts(i, [f"{name} Station", *[f"{wd} {name}" for wd in words],
                         *[f"{wd} {f}" for f in rail["former_names"].get(name, []) for wd in words[:1]],
                         *rail["former_names"].get(name, [])])
            report["stations_found"].setdefault(line, []).append([name, docs[i].name, docs[i].ref])
    gaz_idx += [i for i in stations if i not in gaz_idx]
    gaz_set = set(gaz_idx)

    # --- gazetteer: PSGC areas down to Manila districts + the above ----------------------------------------------
    gaz_docs, gaz_labels, gaz_box = [], [], []
    for a in areas:
        if a.level == "barangay" or a.code not in gz.loc:
            continue
        loc = gz.loc[a.code]
        name = lab.city_name(a) if a.level in ("city", "town") else a.display
        alts = [v for v in a.variants() + ([a.display] if name != a.display else []) if search_key(v) != search_key(name)]
        rank = KINDS[a.level]["rank"]
        if a.population:
            rank = min(9, max(rank - 2, rank - 2 + int(math.log10(max(a.population, 1)) - 3)))
        gaz_docs.append(O.Doc("p" + a.code, name, alts, a.level, loc.lon, loc.lat, rank))
        parent = by_code.get(a.parent) if a.parent else None
        if a.level == "district":
            gaz_labels.append(lab.city_name(parent) if parent else "")
        elif a.level in ("city", "town"):
            gaz_labels.append(parent.display if parent else "")
        elif a.level == "province":
            gaz_labels.append(by_code[a.region].display if a.region in by_code else "")
        else:
            gaz_labels.append("Philippines")
        gaz_box.append(list(loc.bbox) if loc.bbox else None)
    for i in gaz_idx:
        gaz_docs.append(docs[i])
        gaz_labels.append(labels[i])
        gaz_box.append(None)

    # --- shards ----------------------------------------------------------------------------------------------
    shard_docs = [i for i in range(len(docs)) if i not in gaz_set]
    leaves: list[tuple[int, int, int, list[int]]] = []
    groups: dict[tuple, list[int]] = {}
    for i in shard_docs:
        groups.setdefault((BASE_Z, *_tile(docs[i].lon, docs[i].lat, BASE_Z)), []).append(i)
    stack = list(groups.items())
    while stack:
        (z, x, y), idx = stack.pop()
        if len(idx) <= SPLIT_DOCS or z >= MAX_Z:
            leaves.append((z, x, y, idx))
            continue
        kids: dict[tuple, list[int]] = {}
        for i in idx:
            kids.setdefault((z + 1, *_tile(docs[i].lon, docs[i].lat, z + 1)), []).append(i)
        stack.extend(kids.items())
    leaves.sort()
    shard_index, sizes = [], []
    for z, x, y, idx in leaves:
        body = _gz(encode([docs[i] for i in idx], [labels[i] for i in idx], {"tile": [z, x, y]}))
        (out / "search" / f"{z}-{x}-{y}.json.gz").write_bytes(body)
        shard_index.append([z, x, y, len(body), len(idx), hashlib.sha256(body).hexdigest()[:16]])
        sizes.append(len(body))

    gaz = encode(gaz_docs, gaz_labels, {"extract_date": extract_date, "psgc": Path(psgc_path).name})
    # bbox per gazetteer doc, in the same (Morton) order as the encoded columns
    order = sorted(range(len(gaz_docs)), key=lambda i: _morton(int((gaz_docs[i].lon + 180) * 1e4) & 0xFFFFF,
                                                              int((gaz_docs[i].lat + 90) * 1e4) & 0xFFFFF))
    gaz["box"] = [gaz_box[i] for i in order]
    gaz["words"] = words_table()
    gaz["terms"] = cur["terms"]
    gaz["stopwords"] = cur["stopwords"]
    gaz["shards"] = shard_index
    gbody = _gz(gaz)
    (out / "search" / "gazetteer.json.gz").write_bytes(gbody)

    kinds_count: dict[str, int] = {}
    for x in docs:
        kinds_count[x.kind] = kinds_count.get(x.kind, 0) + 1
    sizes_sorted = sorted(sizes)
    stats = {
        "extract_date": extract_date, "psgc": Path(psgc_path).name,
        "seconds": {"osm_read": round(t_read, 1), "total": round(time.time() - t0, 1)},
        "docs": len(docs) + len(gaz_docs) - len(gaz_idx), "gazetteer_docs": len(gaz_docs), "shard_docs": len(shard_docs),
        "gazetteer_bytes": len(gbody), "shards": len(leaves), "shard_bytes_total": sum(sizes),
        "total_bytes": sum(sizes) + len(gbody),
        "shard_bytes_max": max(sizes) if sizes else 0,
        "shard_bytes_p50": sizes_sorted[len(sizes) // 2] if sizes else 0,
        "shard_bytes_p95": sizes_sorted[int(len(sizes) * 0.95)] if sizes else 0,
        "shards_by_zoom": {str(zz): sum(1 for leaf in leaves if leaf[0] == zz) for zz in range(BASE_Z, MAX_Z + 1)},
        "kinds": dict(sorted(kinds_count.items(), key=lambda kv: -kv[1])),
        "psgc_located": gz.stats, "curated": report, "osm": d.stats,
    }
    (out / "search" / "stats.json").write_text(json.dumps(stats, ensure_ascii=False, indent=1), encoding="utf-8")
    log(f"search: {stats['docs']:,} places, gazetteer {len(gbody):,} B ({len(gaz_docs):,}), {len(leaves)} shards "
        f"{sum(sizes):,} B (max {stats['shard_bytes_max']:,}), {stats['seconds']['total']} s")
    if report["landmarks_missing"] or report["stations_missing"]:
        log(f"search: not found: landmarks {report['landmarks_missing']}, stations {report['stations_missing']}")
    return stats


def psgc_area(a: Area) -> str:  # pragma: no cover - debugging helper
    return f"{a.code} {a.level} {a.name}"
