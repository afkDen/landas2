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

from graph.text import nfc

from .kinds import KINDS, covered, kind_of, step_free

KEYS = ("amenity", "highway", "public_transport", "railway", "leisure", "man_made", "conveying", "entrance")
STEP = {None: 0, "yes": 1, "limited": 2, "no": 3}
COVER = {None: 0, True: 1, False: 2}
# Where LRT-1 (with the Cavite extension), LRT-2 (with the east extension) and MRT-3 run, with a margin.
RAIL_BOX = (120.95, 14.43, 121.20, 14.68)
STATION_KEEP = ("railway", "public_transport", "highway", "conveying", "entrance", "amenity", "building")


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
    return (
        g("railway") in ("station", "halt", "subway_entrance", "platform", "train_station_entrance")
        or (g("public_transport") in ("station", "platform") and any(g(m) for m in ("train", "subway", "light_rail")))
        or g("highway") == "elevator"
        or g("conveying") is not None
        or (g("entrance") is not None and (g("railway") or g("public_transport")))
        or g("building") == "train_station"
    )


def read(path: str) -> tuple[list[dict], list[dict]]:
    stops: list[dict] = []
    station: list[dict] = []
    fp = osmium.FileProcessor(path).with_locations().with_filter(osmium.filter.KeyFilter(*KEYS, "building"))
    for o in fp:
        tags = o.tags
        if o.is_node():
            pos = (o.location.lon, o.location.lat)
            ref = f"n{o.id}"
        elif o.is_way():
            pos = _center(o.nodes)
            ref = f"w{o.id}"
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
        if _in_box(*pos) and _station_feature(tags):
            station.append({"ref": ref, "lon": round(pos[0], 6), "lat": round(pos[1], 6),
                            "tags": {k: v for k, v in ((t.k, t.v) for t in tags)}})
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


def build(pbf: str, outdir: str, extract_date: str | None = None, log=print) -> dict:
    out = Path(outdir)
    out.mkdir(parents=True, exist_ok=True)
    stops, station = read(pbf)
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
