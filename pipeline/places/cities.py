"""City (PSGC code) of each curated station: the OSM city boundary that contains it, matched to the PSGC by the
same locator the search build uses (search.locate). Self-contained: it reads the city boundaries straight from the
OSM extract, so it never depends on another step's intermediates. The boundaries are cached in
data/build/places-work (disposable; rebuilt when missing). Run from pipeline/:
  python -m places.cities <curated.json> <station-osm.json> <psgc.xlsx> <pbf> <out.json> [--work <dir>]
"""
import argparse
import json
import pickle
import sys
from pathlib import Path

import numpy as np
import osmium
import shapely

from graph.text import nfc
from search.locate import Labeller, locate
from search.psgc import load as load_psgc

ADMIN = {"6": "city"}


def read_boundaries(pbf: str) -> list[tuple]:
    """(level, ref, name, psgc_ref, geom) for every city boundary, the tuple search.locate expects."""
    wkb = osmium.geom.WKBFactory()
    out = []
    fp = osmium.FileProcessor(pbf).with_locations().with_areas(osmium.filter.TagFilter(("boundary", "administrative"))) \
        .with_filter(osmium.filter.TagFilter(("boundary", "administrative")))
    for o in fp:
        if not o.is_area():
            continue
        t = o.tags
        level = ADMIN.get(t.get("admin_level"))
        name = nfc(t.get("name"))
        if not level or not name:
            continue
        if o.from_way() and "ref" not in t and "border_type" not in t:
            continue  # the same credibility rule as search.osm
        try:
            geom = shapely.from_wkb(bytes.fromhex(wkb.create_multipolygon(o)))
        except Exception:  # noqa: BLE001 - broken multipolygons are skipped
            continue
        ref = ("w" if o.from_way() else "r") + str(o.orig_id())
        out.append((level, ref, name, (t.get("ref") or "").strip(), geom))
    return out


def main(argv=None) -> int:
    p = argparse.ArgumentParser(prog="places.cities")
    for a in ("curated", "station_osm", "psgc", "pbf", "out"):
        p.add_argument(a)
    p.add_argument("--work", default="../data/build/places-work")
    a = p.parse_args(argv)
    work = Path(a.work)
    work.mkdir(parents=True, exist_ok=True)
    cache = work / "city-boundaries.pkl"
    if cache.exists():
        boundaries = pickle.loads(cache.read_bytes())
    else:
        boundaries = read_boundaries(a.pbf)
        cache.write_bytes(pickle.dumps(boundaries))
    cur = json.load(open(a.curated, encoding="utf-8"))
    feats = {f["ref"]: f for f in json.load(open(a.station_osm, encoding="utf-8"))["features"]}
    gz = locate(load_psgc(a.psgc), boundaries, [], log=lambda m: None)
    lab = Labeller(gz, [])
    pts = [feats[s["anchor"]] for s in cur["stations"]]
    cities = lab.cities_for(np.array([q["lon"] for q in pts]), np.array([q["lat"] for q in pts]))
    res = {s["id"]: {"psgc": c.code if c else None, "city": lab.city_name(c) if c else None}
           for s, c in zip(cur["stations"], cities)}
    Path(a.out).write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")
    missing = [k for k, v in res.items() if not v["psgc"]]
    print(f"places.cities: {len(res) - len(missing)} of {len(res)} stations placed in a city"
          + (f"; missing {missing}" if missing else ""))
    return 1 if missing else 0


if __name__ == "__main__":
    sys.exit(main())
