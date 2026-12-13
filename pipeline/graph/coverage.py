"""coverage.json: how well each city/municipality and barangay is mapped for walking (SPEC AC3, DESIGN §3 levels).

Areas come from OSM boundary=administrative in the same extract (checked in the 2026-12-12 data):
  admin_level=3  regions (18; Metro Manila = ref 1300000000) - used only to keep Philippine areas and set Tier 1
  admin_level=6  cities and municipalities (border_type, PSGC `ref`) - admin_level=7 is city council districts,
                 8/9 are Manila districts and zones: not used
  admin_level=10 barangays (relations and closed ways; ~5,100 of ~42,000 barangays are mapped)
Tiers (SPEC scope tiers): 1 = the 17 LGUs inside the Metro Manila region; 2 = other highly urbanised cities
  (border_type=highly_urbanized_city: Cebu, Davao, Iloilo, Baguio, Bacolod, Cagayan de Oro and 12 more);
  3 = everything else. A barangay takes its city's tier.
Metrics (length-weighted; each edge counted once, at its middle point):
  walk_km      walkable length; road_km: of which roads (living_street..trunk)
  sidewalk     share of road length whose sidewalk is known for at least one side (incl. "no" and "separate")
  lit          share of walkable length with lit known (yes/no/limited)
  crossings    crossing nodes + crossing ways; crossing_known: share with a known type; tactile: share with
               tactile_paving known
  checked      mean over walkable length of three questions answered: sidewalk-or-dedicated path, surface, lit
  level        "well" (checked >= 0.8), "partly" (>= 0.4) or "not" - DESIGN's "Well checked / Partly checked /
               Not checked yet"
"""
import numpy as np
import shapely

from . import attrs as A
from .text import search_key

WELL, PARTLY = 0.8, 0.4
METRO_MANILA_REF = "1300000000"


def _level(checked: float) -> str:
    return "well" if checked >= WELL else "partly" if checked >= PARTLY else "not"


METRICS = ["walk_km", "road_km", "sidewalk", "lit", "crossings", "crossing_known", "tactile", "checked", "level"]
CITY_COLUMNS = ["id", "psgc", "name", "key", "region", "type", "tier", "bbox", *METRICS]
BARANGAY_COLUMNS = ["id", "psgc", "name", "key", "city", "tier", *METRICS]


def _table(rows: list[dict], columns: list[str]) -> dict:
    """Column names once, then one array per area (keeps coverage.json under 1 MB)."""
    return {"columns": columns, "rows": [[r[c] for c in columns] for r in rows]}


def _credible(b) -> bool:
    """Boundary relations count; a closed way counts only with a PSGC ref or border_type. Some buildings (city halls,
    3S centres) are wrongly tagged boundary=administrative admin_level=6 as closed ways."""
    return b[1].startswith("r") or "ref" in b[2] or "border_type" in b[2]


def _dedupe(items):
    """Keep one boundary per (name, ref); relations win over closed ways."""
    best = {}
    for it in sorted(items, key=lambda b: b[1][0] != "r"):
        k = (it[2].get("name"), it[2].get("ref"))
        best.setdefault(k, it)
    return list(best.values())


def _assign(points, polys) -> np.ndarray:
    """Index of the polygon containing each point, or -1."""
    out = np.full(len(points), -1, dtype=np.int64)
    if not polys or not len(points):
        return out
    tree = shapely.STRtree(polys)
    pi, gi = tree.query(points, predicate="intersects")
    # a point in overlapping polygons goes to the smallest one
    areas = shapely.area(np.asarray(polys))
    o = np.lexsort((areas[gi], pi))
    pi, gi = pi[o], gi[o]
    first = np.unique(pi, return_index=True)[1]
    out[pi[first]] = gi[first]
    return out


def compute_coverage(g, extract_date: str) -> dict:
    items = g.attrs.items
    kind = np.array([a.kind for a in items])
    road = np.isin(kind, list(A.ROAD_KINDS))
    dedicated = np.isin(kind, list(A.DEDICATED_KINDS))
    sw_known = np.array([(a.sidewalk_left != A.UNKNOWN) or (a.sidewalk_right != A.UNKNOWN) for a in items])
    lit_known = np.array([a.lit != A.UNKNOWN for a in items])
    surf_known = np.array([a.surface != A.UNKNOWN for a in items])
    is_crossing = kind == A.K_CROSSING
    cr_known = np.array([a.crossing not in (A.UNKNOWN, A.CROSSING["none"]) for a in items])
    tac_known = np.array([a.tactile != A.UNKNOWN for a in items])

    ea = g.np("attr")
    km = g.np("len") / 1e4
    cnt, sx, sy = g.np("count"), g.np("sx"), g.np("sy")
    fx, fy, tx, ty = g.np("fx"), g.np("fy"), g.np("tx"), g.np("ty")
    off = np.cumsum(cnt) - cnt
    mid = np.minimum(off + cnt // 2, max(sx.size - 1, 0))
    mx = np.where(cnt > 0, sx[mid] if sx.size else 0, (fx + tx) // 2)
    my = np.where(cnt > 0, sy[mid] if sy.size else 0, (fy + ty) // 2)

    # crossing nodes on the graph: one point per tagged crossing node
    ids = np.concatenate([g.np("from"), g.np("to")])
    u, first = np.unique(ids, return_index=True)
    allx, ally = np.concatenate([fx, tx])[first], np.concatenate([fy, ty])[first]
    tagged_ids = np.frombuffer(g.tagged_ids, dtype=np.int64)
    tagged_attr = np.frombuffer(g.tagged_attr, dtype=np.uint32).astype(np.int64)
    is_cn = kind[tagged_attr] == A.N_CROSSING if tagged_attr.size else np.zeros(0, bool)
    cn_ids, cn_attr = tagged_ids[is_cn], tagged_attr[is_cn]
    pos = np.searchsorted(u, cn_ids)
    cnx, cny = allx[pos], ally[pos]

    regions = _dedupe([b for b in g.boundaries if b[0] == "region" and _credible(b)])
    cities = _dedupe([b for b in g.boundaries if b[0] == "city" and _credible(b)])
    brgys = _dedupe([b for b in g.boundaries if b[0] == "barangay" and _credible(b)])

    def reps(bs):
        return shapely.point_on_surface(np.asarray([b[3] for b in bs])) if bs else np.empty(0)

    city_region = _assign(reps(cities), [b[3] for b in regions])
    keep = city_region >= 0
    cities = [c for c, k in zip(cities, keep) if k]
    city_region = city_region[keep]
    brgy_city = _assign(reps(brgys), [c[3] for c in cities])
    brgys = [b for b, c in zip(brgys, brgy_city) if c >= 0]
    brgy_city = brgy_city[brgy_city >= 0]

    def tier(ci):
        reg = regions[city_region[ci]][2]
        if reg.get("ref") == METRO_MANILA_REF or reg.get("name") == "Metro Manila":
            return 1
        return 2 if cities[ci][2].get("border_type") == "highly_urbanized_city" else 3

    pts = shapely.points(mx / 1e7, my / 1e7)
    cpts = shapely.points(cnx / 1e7, cny / 1e7) if cnx.size else np.empty(0)
    e_city = _assign(pts, [c[3] for c in cities])
    e_brgy = _assign(pts, [b[3] for b in brgys])
    n_city = _assign(cpts, [c[3] for c in cities]) if cnx.size else np.empty(0, np.int64)
    n_brgy = _assign(cpts, [b[3] for b in brgys]) if cnx.size else np.empty(0, np.int64)
    del pts, cpts

    w_walk = km
    w_road = km * road[ea]
    w_sw = w_road * sw_known[ea]
    w_lit = km * lit_known[ea]
    q_side = (dedicated[ea] | sw_known[ea]).astype(float)
    w_checked = km * (q_side + surf_known[ea] + lit_known[ea]) / 3
    first_of_way = (g.np("seq") == 0).astype(float)  # one count per crossing way, not per edge
    e_cr = is_crossing[ea] * first_of_way
    e_crk = (is_crossing & cr_known)[ea] * first_of_way
    e_tac = (is_crossing & tac_known)[ea] * first_of_way
    n_crk = cr_known[cn_attr].astype(float)
    n_tac = tac_known[cn_attr].astype(float)

    def sums(e_idx, n_idx, size):
        def bc(idx, w):
            m = idx >= 0
            return np.bincount(idx[m], weights=w[m], minlength=size)
        return {
            "walk": bc(e_idx, w_walk), "road": bc(e_idx, w_road), "sw": bc(e_idx, w_sw), "lit": bc(e_idx, w_lit),
            "chk": bc(e_idx, w_checked),
            "cr": bc(e_idx, e_cr) + bc(n_idx, np.ones(n_idx.size)),
            "crk": bc(e_idx, e_crk) + bc(n_idx, n_crk), "tac": bc(e_idx, e_tac) + bc(n_idx, n_tac),
        }

    def metrics(s, i):
        walk, road_, cr = s["walk"][i], s["road"][i], s["cr"][i]
        checked = s["chk"][i] / walk if walk else 0.0
        return {
            "walk_km": round(float(walk), 1), "road_km": round(float(road_), 1),
            "sidewalk": round(float(s["sw"][i] / road_), 2) if road_ else None,
            "lit": round(float(s["lit"][i] / walk), 2) if walk else None,
            "crossings": int(cr),
            "crossing_known": round(float(s["crk"][i] / cr), 2) if cr else None,
            "tactile": round(float(s["tac"][i] / cr), 2) if cr else None,
            "checked": round(float(checked), 2), "level": _level(checked),
        }

    cs = sums(e_city, n_city, len(cities))
    bs = sums(e_brgy, n_brgy, len(brgys))
    ns = sums(np.zeros(km.size, np.int64), np.zeros(cn_ids.size, np.int64), 1)
    city_out = []
    for i, c in enumerate(cities):
        t = c[2]
        w, s, e, n = shapely.bounds(c[3])
        city_out.append({
            "id": c[1], "psgc": t.get("ref"), "name": t["name"], "key": search_key(t["name"]),
            "region": regions[city_region[i]][2].get("name"), "type": t.get("border_type"), "tier": tier(i),
            "bbox": [round(float(w), 4), round(float(s), 4), round(float(e), 4), round(float(n), 4)],
            **metrics(cs, i)})
    brgy_out = []
    for i, b in enumerate(brgys):
        t = b[2]
        ci = int(brgy_city[i])
        brgy_out.append({
            "id": b[1], "psgc": t.get("ref"), "name": t["name"], "key": search_key(t["name"]),
            "city": cities[ci][1], "tier": city_out[ci]["tier"], **metrics(bs, i)})
    return {
        "format": "landas-coverage", "version": 1, "extract_date": extract_date,
        "levels": {"well": WELL, "partly": PARTLY},
        "admin_levels": {"region": 3, "city": 6, "barangay": 10},
        "national": metrics(ns, 0),
        "cities": _table(city_out, CITY_COLUMNS), "barangays": _table(brgy_out, BARANGAY_COLUMNS),
    }
