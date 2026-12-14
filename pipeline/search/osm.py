"""One pyosmium pass over the OSM extract: every named place people search for, plus what locates PSGC areas.

Names: `name` is the display name; `name:tl`, `name:fil`, `name:en`, `alt_name`, `old_name`, `official_name`,
`short_name`, `loc_name` become alternative names. Every value is NFC-normalised (graph.text.nfc, the same code the
graph and map tiles use), so "Parañaque" typed with a decomposed ñ is stored precomposed.
"""
from dataclasses import dataclass, field

import osmium
import shapely

from graph.text import nfc, search_key

from .kinds import KINDS, kind_of, street_rank

ALT_KEYS = ("name:tl", "name:fil", "name:en", "alt_name", "old_name", "official_name", "short_name", "loc_name",
            "alt_name:tl", "name:ceb")
ADMIN = {"6": "city", "10": "barangay"}
LOCATE_PLACES = {"city", "town", "municipality", "village", "hamlet", "suburb", "quarter", "neighbourhood",
                 "isolated_dwelling", "borough"}


@dataclass
class Doc:
    ref: str  # n123 / w123 / r123 (OSM), p<psgc> (PSGC)
    name: str
    alts: list[str]
    kind: str
    lon: float
    lat: float
    rank: int
    extra: dict = field(default_factory=dict)  # build-time only (street highway class, place type)


@dataclass
class OsmData:
    docs: list[Doc] = field(default_factory=list)
    streets: list[tuple] = field(default_factory=list)  # (name, alts, highway, lon, lat, length_deg, ref)
    places: list[tuple] = field(default_factory=list)  # (place, name, keys, lon, lat, ref)
    boundaries: list[tuple] = field(default_factory=list)  # (level, ref, name, psgc_ref, geom)
    stats: dict = field(default_factory=dict)


def names_of(tags) -> tuple[str | None, list[str]]:
    name = nfc(tags.get("name"))
    alts, seen = [], {search_key(name)} if name else set()
    for k in ALT_KEYS:
        for v in (tags.get(k) or "").split(";"):
            v = nfc(v)
            if v and search_key(v) not in seen:
                seen.add(search_key(v))
                alts.append(v)
    if not name and alts:
        name, alts = alts[0], alts[1:]
    return name, alts


def _ring_center(ring) -> tuple[float, float] | None:
    xs, ys = [], []
    for n in ring:
        try:
            xs.append(n.lon)
            ys.append(n.lat)
        except osmium.InvalidLocationError:
            continue
    if not xs:
        return None
    return (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2


def read(path: str, log=print) -> OsmData:
    d = OsmData()
    wkb = osmium.geom.WKBFactory()
    fp = osmium.FileProcessor(path).with_locations() \
        .with_areas(osmium.filter.KeyFilter("name")) \
        .with_filter(osmium.filter.KeyFilter("name", "name:tl", "alt_name"))
    counts = {"nodes": 0, "ways": 0, "areas": 0}
    for o in fp:
        tags = o.tags
        if o.is_node():
            counts["nodes"] += 1
            name, alts = names_of(tags)
            if not name:
                continue
            lon, lat = o.location.lon, o.location.lat
            place = tags.get("place")
            ref = f"n{o.id}"
            if place in LOCATE_PLACES:
                keys = {search_key(name), *(search_key(a) for a in alts)}
                d.places.append((place, name, keys, lon, lat, ref))
                if place in ("city", "town", "municipality", "borough"):
                    continue  # cities and towns come from the PSGC
            kind = kind_of(tags, search_key(name))
            if kind:
                d.docs.append(Doc(ref, name, alts, kind, lon, lat, KINDS[kind]["rank"],
                                  {"place": place} if place else {}))
        elif o.is_way():
            counts["ways"] += 1
            name, alts = names_of(tags)
            if not name:
                continue
            hw = tags.get("highway")
            closed = o.is_closed()
            kind = kind_of(tags, search_key(name), is_way=True)
            if kind == "street" and not (closed and tags.get("area") == "yes"):
                try:
                    pts = [(n.lon, n.lat) for n in o.nodes]
                except osmium.InvalidLocationError:
                    continue
                if not pts:
                    continue
                mid = pts[len(pts) // 2]
                length = sum(abs(pts[i + 1][0] - pts[i][0]) + abs(pts[i + 1][1] - pts[i][1])
                             for i in range(len(pts) - 1))
                d.streets.append((name, alts, hw, mid[0], mid[1], length, f"w{o.id}"))
            elif kind and not closed:
                c = _ring_center(o.nodes)
                if c:
                    d.docs.append(Doc(f"w{o.id}", name, alts, kind, c[0], c[1], KINDS[kind]["rank"]))
            # closed ways with a kind arrive again as areas (below)
        elif o.is_area():
            counts["areas"] += 1
            name, alts = names_of(tags)
            if not name:
                continue
            ref = ("w" if o.from_way() else "r") + str(o.orig_id())
            if tags.get("boundary") == "administrative":
                level = ADMIN.get(tags.get("admin_level"))
                credible = not o.from_way() or "ref" in tags or "border_type" in tags
                if level and credible:
                    try:
                        geom = shapely.from_wkb(bytes.fromhex(wkb.create_multipolygon(o)))
                    except Exception:  # noqa: BLE001 - broken multipolygons are counted and skipped
                        d.stats["boundaries_failed"] = d.stats.get("boundaries_failed", 0) + 1
                        continue
                    d.boundaries.append((level, ref, name, (tags.get("ref") or "").strip(), geom))
                continue
            if tags.get("highway") and o.from_way():
                continue  # named closed highway ways are streets (handled above) or plazas (kind below)
            kind = kind_of(tags, search_key(name), is_way=True)
            if kind == "street":
                kind = "park" if tags.get("highway") == "pedestrian" else None
            if kind:
                c = None
                for ring in o.outer_rings():
                    c = _ring_center(ring)
                    break
                if c:
                    d.docs.append(Doc(ref, name, alts, kind, c[0], c[1], KINDS[kind]["rank"]))
    d.stats.update(counts, docs=len(d.docs), streets=len(d.streets), places=len(d.places),
                   boundaries=len(d.boundaries))
    log(f"osm: {len(d.docs):,} places, {len(d.streets):,} named street ways, {len(d.places):,} place nodes, "
        f"{len(d.boundaries):,} boundaries")
    return d


def merge_streets(streets: list[tuple], cell_deg: float = 0.02) -> list[Doc]:
    """One result per street name per ~2 km cell: a long avenue split into many OSM ways becomes a few results along
    its length, not hundreds. The point is the middle of the longest way in the group."""
    groups: dict[tuple, list] = {}
    for s in streets:
        key = (search_key(s[0]), int(s[3] // cell_deg), int(s[4] // cell_deg))
        groups.setdefault(key, []).append(s)
    out = []
    for g in groups.values():
        best = max(g, key=lambda s: s[5])
        alts, seen = [], {search_key(best[0])}
        for s in g:
            for a in s[1]:
                if search_key(a) not in seen:
                    seen.add(search_key(a))
                    alts.append(a)
        rank = max(street_rank(s[2]) for s in g)
        out.append(Doc(best[6], best[0], alts, "street", best[3], best[4], rank, {"highway": best[2]}))
    return out
