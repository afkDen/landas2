"""Put PSGC areas on the map, and give every place a plain area label ("Ermita, Manila").

The PSGC has names and codes but no coordinates. Each area is located, best first:
  1. ref   an OSM admin boundary (admin_level 6 cities/towns, 10 barangays) whose `ref` is the PSGC code (10-digit,
           or the older 9-digit correspondence code)
  2. name  an OSM boundary or place node with the same accent-free name, inside the parent city (or near it)
  3. approx the parent city's point (barangays only); flagged `approx`, so a pin is never shown as exact
Provinces and regions take the middle of their located cities.
"""
import re
from dataclasses import dataclass, field

import numpy as np
import shapely

from graph.text import search_key

from .psgc import Area

_NUMBERED = re.compile(r"^(barangay|brgy\.?|bgy\.?|zone|purok|district)\s*[0-9ivx]|^[0-9]|\bzone\s*[0-9]", re.I)

NEAR_CITY_DEG = 0.12  # ~13 km: a barangay matched by name must be this close to its city when no polygon exists
NEAR_PROVINCE_DEG = 1.2
LOCALITY_DEG = 0.012  # ~1.6 km: nearest neighbourhood name used in area labels
BRGY_PLACES = {"village", "hamlet", "suburb", "quarter", "neighbourhood", "isolated_dwelling"}
CITY_PLACES = {"city", "town", "municipality", "borough"}


@dataclass
class Located:
    lon: float
    lat: float
    how: str  # ref | name | approx
    bbox: tuple | None = None
    geom: object = None
    osm_name: str | None = None
    osm_ref: str | None = None


@dataclass
class Gazette:
    areas: list[Area]
    by_code: dict[str, Area]
    loc: dict[str, Located] = field(default_factory=dict)
    stats: dict = field(default_factory=dict)


def name_keys(a: Area) -> set[str]:
    keys = {search_key(a.display), search_key(a.name), *(search_key(v) for v in a.variants())}
    for k in list(keys):
        for suffix in (" city",):
            if k.endswith(suffix):
                keys.add(k[: -len(suffix)])
    return {k for k in keys if k}


def _rep(geom) -> tuple[float, float]:
    p = shapely.point_on_surface(geom)
    return float(p.x), float(p.y)


def locate(areas: list[Area], boundaries: list[tuple], places: list[tuple], log=print) -> Gazette:
    by_code = {a.code: a for a in areas}
    gz = Gazette(areas, by_code)
    corr_to_code = {a.corr.zfill(9): a.code for a in areas if a.corr}
    by_ref: dict[tuple, tuple] = {}
    by_name: dict[tuple, list] = {}
    for b in boundaries:
        level, ref, name, psgc, geom = b
        code = psgc.zfill(10) if len(psgc) == 10 else corr_to_code.get(psgc.zfill(9)) if psgc else None
        if code:
            by_ref.setdefault((level, code), b)
        by_name.setdefault((level, search_key(name)), []).append(b)
    place_by_key: dict[str, list] = {}
    for p in places:
        for k in p[2]:
            place_by_key.setdefault(k, []).append(p)

    def set_poly(a: Area, b, how: str):
        geom = b[4]
        x, y = _rep(geom)
        if a.level in ("city", "town"):
            # the town centre: a city/town place node of the same name inside the boundary, else a point inside it
            for p in (p for k in name_keys(a) | {search_key(b[2])} for p in place_by_key.get(k, [])):
                if p[0] in CITY_PLACES and shapely.contains_xy(geom, p[3], p[4]):
                    x, y = p[3], p[4]
                    break
        gz.loc[a.code] = Located(x, y, how, tuple(round(v, 4) for v in shapely.bounds(geom)), geom, b[2], b[1])

    def nearest(cands, anchor, max_deg, xy):
        best, bd = None, max_deg
        for c in cands:
            cx, cy = xy(c)
            dist = abs(cx - anchor[0]) + abs(cy - anchor[1])
            if dist <= bd:
                best, bd = c, dist
        return best

    cities = [a for a in areas if a.level in ("city", "town")]
    # 1. cities and towns by PSGC ref
    for a in cities:
        b = by_ref.get(("city", a.code))
        if b:
            set_poly(a, b, "ref")
    used = {gz.loc[a.code].osm_ref for a in cities if a.code in gz.loc}

    def anchor_of(a: Area):
        """Middle of the already-located cities of the same province (or region)."""
        group = a.province or a.region
        pts = [(gz.loc[c.code].lon, gz.loc[c.code].lat) for c in cities
               if c.code in gz.loc and (c.province or c.region) == group]
        if not pts:
            pts = [(gz.loc[c.code].lon, gz.loc[c.code].lat) for c in cities if c.code in gz.loc and c.region == a.region]
        return (float(np.median([p[0] for p in pts])), float(np.median([p[1] for p in pts]))) if pts else None

    # 2. cities and towns by name, nearest to their province's located cities
    for a in cities:
        if a.code in gz.loc:
            continue
        anchor = anchor_of(a)
        keys = name_keys(a)
        polys = [b for k in keys for b in by_name.get(("city", k), []) if b[1] not in used]
        if anchor and polys:
            b = nearest(polys, anchor, NEAR_PROVINCE_DEG, lambda b: _rep(b[4]))
            if b:
                set_poly(a, b, "name")
                used.add(b[1])
                continue
        nodes = [p for k in keys for p in place_by_key.get(k, []) if p[0] in CITY_PLACES]
        if anchor:
            p = nearest(nodes, anchor, NEAR_PROVINCE_DEG, lambda p: (p[3], p[4]))
        else:
            p = nodes[0] if len({n[5] for n in nodes}) == 1 else None
        if p:
            gz.loc[a.code] = Located(p[3], p[4], "name", None, None, p[1], p[5])

    # 3. Manila districts and barangays
    for a in areas:
        if a.level not in ("district", "barangay") or a.code in gz.loc:
            continue
        parent = by_code.get(a.parent) if a.parent else None
        pl = gz.loc.get(parent.code) if parent else None
        if pl is None and parent is not None and parent.level == "district":
            pl = gz.loc.get(parent.parent) if parent.parent else None
        b = by_ref.get(("barangay", a.code)) if a.level == "barangay" else None
        if b:
            set_poly(a, b, "ref")
            continue
        if pl is None:
            continue
        keys = name_keys(a)
        cands = [("poly", b) for k in keys for b in by_name.get(("barangay", k), [])] + \
                [("node", p) for k in keys for p in place_by_key.get(k, []) if p[0] in BRGY_PLACES]

        def xy(c):
            return _rep(c[1][4]) if c[0] == "poly" else (c[1][3], c[1][4])

        if pl.geom is not None:
            inside = [c for c in cands if shapely.contains_xy(pl.geom, *xy(c))]
            best = nearest(inside, (pl.lon, pl.lat), 10.0, xy)
        else:
            best = nearest(cands, (pl.lon, pl.lat), NEAR_CITY_DEG, xy)
        if best and best[0] == "poly":
            set_poly(a, best[1], "name")
        elif best:
            p = best[1]
            gz.loc[a.code] = Located(p[3], p[4], "name", None, None, p[1], p[5])
        else:
            gz.loc[a.code] = Located(pl.lon, pl.lat, "approx")

    # 4. provinces and regions: the middle and extent of their located cities
    for a in areas:
        if a.level not in ("province", "region"):
            continue
        kids = [gz.loc[c.code] for c in cities if c.code in gz.loc and (
            c.province == a.code if a.level == "province" else c.region == a.code)]
        if not kids:
            continue
        xs = [k.lon for k in kids]
        ys = [k.lat for k in kids]
        boxes = [k.bbox for k in kids if k.bbox] or [(x, y, x, y) for x, y in zip(xs, ys)]
        bbox = (min(b[0] for b in boxes), min(b[1] for b in boxes), max(b[2] for b in boxes), max(b[3] for b in boxes))
        gz.loc[a.code] = Located(float(np.median(xs)), float(np.median(ys)), "children", bbox)

    for lvl in ("region", "province", "city", "town", "district", "barangay"):
        group = [a for a in areas if a.level == lvl]
        hows = {}
        for a in group:
            h = gz.loc[a.code].how if a.code in gz.loc else "missing"
            hows[h] = hows.get(h, 0) + 1
        gz.stats[lvl] = {"total": len(group), **hows}
    log("psgc located: " + "; ".join(f"{k} {v}" for k, v in gz.stats.items()))
    return gz


class Labeller:
    """Area labels for places: the city or town (from its OSM boundary, else the nearest located one) and, when
    there is one within ~1.6 km, the nearest neighbourhood name."""

    def __init__(self, gz: Gazette, places: list[tuple]):
        self.gz = gz
        cities = [a for a in gz.areas if a.level in ("city", "town") and a.code in gz.loc]
        self.cities = cities
        polys = [(a, gz.loc[a.code].geom) for a in cities if gz.loc[a.code].geom is not None]
        self.poly_areas = [p[0] for p in polys]
        self.poly_tree = shapely.STRtree([p[1] for p in polys]) if polys else None
        self.poly_geoms = [p[1] for p in polys]
        self.point_tree = shapely.STRtree(shapely.points([(gz.loc[a.code].lon, gz.loc[a.code].lat) for a in cities]))
        # two tiers: districts people name places by (suburb, quarter) first, then smaller named areas; numbered
        # barangays ("Barangay 726", "Zone 75") never label a place - they mean nothing to a visitor
        def usable(p):
            return not _NUMBERED.match(p[1])
        self.tiers = []
        for kinds, reach in ((("suburb", "quarter"), LOCALITY_DEG * 1.5), (("neighbourhood", "village"), LOCALITY_DEG)):
            locs = [p for p in places if p[0] in kinds and usable(p)]
            if locs:
                self.tiers.append(([p[1] for p in locs], shapely.STRtree(shapely.points([(p[3], p[4]) for p in locs])),
                                   reach))

    def city_name(self, a: Area) -> str:
        """The everyday name: the OSM boundary's name when matched by code ("Manila", "Makati"), else the PSGC
        name without "City of"."""
        loc = self.gz.loc.get(a.code)
        return loc.osm_name if loc is not None and loc.how == "ref" and loc.osm_name else a.display

    def cities_for(self, lon: np.ndarray, lat: np.ndarray) -> list[Area | None]:
        pts = shapely.points(np.column_stack([lon, lat]))
        out: list[Area | None] = [None] * len(pts)
        if self.poly_tree is not None:
            pi, gi = self.poly_tree.query(pts, predicate="intersects")
            for p, g in zip(pi.tolist(), gi.tolist()):
                if out[p] is None:
                    out[p] = self.poly_areas[g]
        missing = [i for i, c in enumerate(out) if c is None]
        if missing:
            idx = self.point_tree.query_nearest(pts[missing], max_distance=0.3, return_distance=False, all_matches=False)
            for p, g in zip(idx[0].tolist(), idx[1].tolist()):
                out[missing[p]] = self.cities[g]
        return out

    def localities_for(self, lon: np.ndarray, lat: np.ndarray) -> list[str | None]:
        out: list[str | None] = [None] * len(lon)
        if not len(lon):
            return out
        pts = shapely.points(np.column_stack([lon, lat]))
        for names, tree, reach in self.tiers:
            todo = [i for i, v in enumerate(out) if v is None]
            if not todo:
                break
            idx = tree.query_nearest(pts[todo], max_distance=reach, return_distance=False, all_matches=False)
            for p, g in zip(idx[0].tolist(), idx[1].tolist()):
                out[todo[p]] = names[g]
        return out
