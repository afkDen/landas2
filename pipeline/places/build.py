"""Rest stops and transit stops for the map (places/stops.json), plus the rail-station features used to curate
data/stations/stations.json (places/station-osm.json, a build-time aid that is not published).

stops.json is columnar so 20k stops stay small:
  {"version": 1, "extract_date": "YYYY-MM-DD", "kinds": [...KINDS],
   "x": [lon * 1e5 as int], "y": [lat * 1e5 as int], "k": [kind index],
   "s": [step-free: 0 unknown, 1 yes, 2 limited, 3 no], "c": [covered: 0 unknown, 1 yes, 2 no],
   "n": [name or ""], "r": ["n123" | "w123"]}
Order: by kind, then west to east, so the file compresses well and diffs stay readable.
"""
import json
from pathlib import Path

import osmium
import shapely

from graph import attrs as A
from graph.text import nfc

from .kinds import KINDS, covered, kind_of, step_free

KEYS = ("amenity", "highway", "public_transport", "railway", "leisure", "man_made", "conveying", "entrance")
STEP = {None: 0, "yes": 1, "limited": 2, "no": 3}
COVER = {None: 0, True: 1, False: 2}
# Where LRT-1 (with the Cavite extension), LRT-2 (with the east extension) and MRT-3 run, with a margin.
RAIL_BOX = (120.95, 14.43, 121.20, 14.68)
STATION_KEEP = ("railway", "public_transport", "highway", "conveying", "entrance", "amenity", "building")
_WC_NAMES = {A.UNKNOWN: "unknown", A.WHEELCHAIR["no"]: "no", A.WHEELCHAIR["limited"]: "limited", A.WHEELCHAIR["yes"]: "yes"}
_KERB_NAMES = {A.KERB["flush"]: "flush", A.KERB["lowered"]: "lowered", A.KERB["rolled"]: "rolled", A.KERB["raised"]: "raised"}


def _center(nodes) -> tuple[float, float] | None:
    xs, ys = [], []
    for n in nodes:
        try:
            xs.append(n.lon)
            ys.append(n.lat)
        except osmium.InvalidLocationError:
            continue
    if not xs:
        return None
    return (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2


def _in_box(lon: float, lat: float, box=RAIL_BOX) -> bool:
    return box[0] <= lon <= box[2] and box[1] <= lat <= box[3]


def _station_feature(tags) -> bool:
    g = tags.get
    return bool(
        g("railway") in ("station", "halt", "subway_entrance", "platform", "train_station_entrance")
        or (g("public_transport") in ("station", "platform") and any(g(m) for m in ("train", "subway", "light_rail")))
        or g("highway") == "elevator"
        or g("conveying") is not None
        or (g("entrance") is not None and (g("railway") or g("public_transport")))
        or g("building") == "train_station"
    )


def _is_station_area(tags) -> bool:
    g = tags.get
    return bool(
        g("building") == "train_station"
        or g("railway") in ("station", "halt")
        or (g("public_transport") == "station" and any(g(m) for m in ("train", "subway", "light_rail")))
    )


def _station_accessibility(tags: dict[str, str], fallback_oh: str | None = None) -> dict:
    """Normalized accessibility summary for a station feature, keeping unknown distinct from step-free."""
    g = tags.get
    entrance = (g("entrance") or "").strip().lower() or None
    door = (g("door") or "").strip().lower() or None
    auto_door = (g("automatic_door") or "").strip().lower() or None
    step_cnt = A._step_count(g("step_count"))
    steps_tag = (g("steps") or "").strip().lower()
    wc_str = _WC_NAMES[A.parse_wheelchair(g("wheelchair"))]
    steps_present = entrance == "staircase" or step_cnt > 0 or steps_tag == "yes"
    ramp_wc = (g("ramp:wheelchair") or "").strip().lower() or None
    if wc_str != "unknown":
        sf = wc_str
    elif (steps_present or door == "revolving") and ramp_wc != "yes":
        sf = "no"
    else:
        sf = "unknown"

    foot = (g("foot") or "").strip().lower()
    access = (g("access") or "").strip().lower() or None
    usable = not (
        (entrance == "emergency" and foot not in A.FOOT_OK and access not in ("yes", "public", "permissive"))
        or (access in ("no", "private") and foot not in A.FOOT_OK)
        or foot in ("no", "private")
    )

    if g("highway") == "elevator":
        fkind = "elevator"
    elif g("conveying") not in (None, "", "no"):
        fkind = "escalator"
    elif A.is_entrance_tags(tags):
        fkind = "entrance"
    elif g("railway") == "platform" or g("public_transport") == "platform":
        fkind = "platform"
    elif _is_station_area(tags):
        fkind = "station"
    else:
        fkind = "facility"

    own_oh = A.valid_opening_hours(g("opening_hours"))
    if own_oh is not None:
        oh, oh_src = own_oh, "explicit"
    elif fallback_oh is not None:
        oh, oh_src = fallback_oh, "station"
    else:
        oh, oh_src = None, None

    return {
        "kind": fkind,
        "wheelchair": wc_str,
        "step_free": sf,
        "entrance": entrance,
        "usable": usable,
        "step_count": step_cnt if step_cnt > 0 else None,
        "kerb": _KERB_NAMES.get(A.parse_kerb(g("kerb"))),
        "kerb_height_mm": A.parse_kerb_height_mm(g("kerb:height")),
        "door": door,
        "automatic_door": auto_door,
        "ramp_wheelchair": ramp_wc,
        "tactile_paving": (g("tactile_paving") or "").strip().lower() or None,
        "access": access,
        "opening_hours": oh,
        "opening_hours_source": oh_src,
    }


def _way_ring(nodes) -> list[tuple[float, float]] | None:
    pts: list[tuple[float, float]] = []
    refs: list[int] = []
    for n in nodes:
        try:
            pts.append((n.lon, n.lat))
            refs.append(n.ref)
        except osmium.InvalidLocationError:
            continue
    if len(pts) < 4 or refs[0] != refs[-1]:
        return None
    return pts


def read(path: str, rail_box=RAIL_BOX) -> tuple[list[dict], list[dict]]:
    stops: list[dict] = []
    station: list[dict] = []
    candidate_entrances: list[tuple[int, tuple[float, float], dict[str, str]]] = []
    station_node_refs: set[int] = set()
    station_node_oh: dict[int, tuple[float, str]] = {}
    station_polys: list[tuple[shapely.Geometry, float, str | None]] = []
    fp = osmium.FileProcessor(path).with_locations().with_filter(osmium.filter.KeyFilter(*KEYS, "building"))
    for o in fp:
        tags = o.tags
        if o.is_node():
            pos = (o.location.lon, o.location.lat)
            ref = f"n{o.id}"
            nid: int | None = o.id
        elif o.is_way():
            pos = _center(o.nodes)
            ref = f"w{o.id}"
            nid = None
        else:
            continue
        if pos is None:
            continue
        kind = kind_of(tags)
        if kind:
            stops.append({
                "ref": ref, "kind": kind, "lon": pos[0], "lat": pos[1], "name": nfc(tags.get("name")) or "",
                "step": step_free(tags, kind), "covered": covered(tags, kind),
            })
        in_area = rail_box is None or _in_box(*pos, rail_box)
        if not in_area:
            continue
        tags_dict = {t.k: t.v for t in tags}
        if o.is_way() and _is_station_area(tags):
            way_refs = [n.ref for n in o.nodes]
            station_node_refs.update(way_refs)
            way_oh = A.valid_opening_hours(tags.get("opening_hours"))
            ring = _way_ring(o.nodes)
            if ring is not None:
                poly = shapely.Polygon(ring)
                if not poly.is_valid:
                    poly = shapely.make_valid(poly)
                if poly.area > 0:
                    area = float(poly.area)
                    station_polys.append((poly, area, way_oh))
                    if way_oh is not None:
                        for r_id in way_refs:
                            prev = station_node_oh.get(r_id)
                            if prev is None or area < prev[0]:
                                station_node_oh[r_id] = (area, way_oh)
        if _station_feature(tags):
            station.append({
                "ref": ref, "lon": round(pos[0], 6), "lat": round(pos[1], 6), "tags": tags_dict,
                "_is_node": o.is_node(), "_nid": nid, "_pos": pos,
            })
        elif o.is_node() and nid is not None and (tags_dict.get("entrance") or "").strip().lower() not in ("", "no"):
            candidate_entrances.append((nid, pos, tags_dict))

    if candidate_entrances and (station_node_refs or station_polys):
        for nid, pos, tags_dict in candidate_entrances:
            pt = shapely.Point(pos[0], pos[1])
            if nid in station_node_refs or any(poly.intersects(pt) for poly, _, _ in station_polys):
                station.append({
                    "ref": f"n{nid}", "lon": round(pos[0], 6), "lat": round(pos[1], 6), "tags": tags_dict,
                    "_is_node": True, "_nid": nid, "_pos": pos,
                })

    station_oh_polys = [(poly, area, oh) for poly, area, oh in station_polys if oh is not None]
    station_oh_polys.sort(key=lambda item: item[1])
    for feat in station:
        is_node = feat.pop("_is_node", False)
        feat_nid = feat.pop("_nid", None)
        raw_pos = feat.pop("_pos", None)
        fallback_oh = None
        fallback_area = float("inf")
        if is_node:
            if feat_nid in station_node_oh:
                fallback_area, fallback_oh = station_node_oh[feat_nid]
            if station_oh_polys and raw_pos is not None:
                pt = shapely.Point(raw_pos[0], raw_pos[1])
                for poly, area, oh in station_oh_polys:
                    if area < fallback_area and poly.intersects(pt):
                        fallback_oh = oh
                        fallback_area = area
                        break
        feat["accessibility"] = _station_accessibility(feat["tags"], fallback_oh=fallback_oh)
    return stops, station


def columnar(stops: list[dict], extract_date: str | None) -> dict:
    order = sorted(stops, key=lambda s: (KINDS.index(s["kind"]), round(s["lon"] * 1e5), round(s["lat"] * 1e5), s["ref"]))
    return {
        "version": 1,
        "extract_date": extract_date,
        "kinds": list(KINDS),
        "x": [round(s["lon"] * 1e5) for s in order],
        "y": [round(s["lat"] * 1e5) for s in order],
        "k": [KINDS.index(s["kind"]) for s in order],
        "s": [STEP[s["step"]] for s in order],
        "c": [COVER[s["covered"]] for s in order],
        "n": [s["name"] for s in order],
        "r": [s["ref"] for s in order],
    }


def build(pbf: str, outdir: str, extract_date: str | None = None, log=print, rail_box=RAIL_BOX) -> dict:
    out = Path(outdir)
    out.mkdir(parents=True, exist_ok=True)
    stops, station = read(pbf, rail_box=rail_box)
    data = columnar(stops, extract_date)
    (out / "stops.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    (out / "station-osm.json").write_text(json.dumps({"extract_date": extract_date, "features": station},
                                                     ensure_ascii=False, indent=0), encoding="utf-8")
    counts = {k: data["k"].count(i) for i, k in enumerate(KINDS)}
    stats = {"stops": len(stops), "by_kind": counts, "station_features": len(station),
             "bytes": (out / "stops.json").stat().st_size}
    (out / "stats.json").write_text(json.dumps(stats, indent=2), encoding="utf-8")
    log(f"places: {len(stops):,} stops ({counts}), {len(station):,} rail-station features")
    return stats
