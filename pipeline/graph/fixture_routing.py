"""Router golden-test fixtures (T023): small real graph tiles for Malate–Ermita (Manila) and downtown Cebu City.

1. `extract`: cut every walkable `highway` way with at least one node inside an area's box out of the national
   extract (complete ways, with all their nodes and node tags) into a small OSM PBF,
   `tests/fixtures/routing/src/<area>.osm.pbf` (committed, so the tiles rebuild without the 600 MB national file).
2. `build`: run the T018 pipeline (`graph.build`) on each small PBF into `tests/fixtures/routing/<area>/graph/`
   (`tiles.json` + `{z}/{x}/{y}.bin`), with the national extract's date.

Run from pipeline/:
    python -m graph.fixture_routing            # build tiles from the committed small PBFs
    python -m graph.fixture_routing --extract  # re-cut the small PBFs from data/raw/philippines-latest.osm.pbf first
"""
import argparse
import shutil
import sys
from pathlib import Path

import osmium

from . import attrs as A
from .build import build

APP = Path(__file__).resolve().parents[2]
NATIONAL = APP / "data" / "raw" / "philippines-latest.osm.pbf"
TARGET = APP / "tests" / "fixtures" / "routing"
EXTRACT_DATE = 20261212

# (west, south, east, north) in degrees
AREAS = {
    "malate-ermita": (120.9740, 14.5640, 120.9940, 14.5880),
    "cebu": (123.8880, 10.2900, 123.9060, 10.3120),
}


def _inside(box, lon, lat) -> bool:
    w, s, e, n = box
    return w <= lon <= e and s <= lat <= n


def extract(src: Path = NATIONAL, areas: dict = AREAS, out: Path = TARGET / "src", log=print) -> None:
    out.mkdir(parents=True, exist_ok=True)
    keep: dict[str, list[int]] = {k: [] for k in areas}
    refs: dict[str, set[int]] = {k: set() for k in areas}
    fp = osmium.FileProcessor(str(src), osmium.osm.NODE | osmium.osm.WAY).with_locations() \
        .with_filter(osmium.filter.KeyFilter("highway").enable_for(osmium.osm.WAY))
    for o in fp:
        if not o.is_way() or A.edge_kind(dict(o.tags)) is None:
            continue
        for name, box in areas.items():
            try:
                if any(_inside(box, n.lon, n.lat) for n in o.nodes):
                    keep[name].append(o.id)
                    refs[name].update(n.ref for n in o.nodes)
            except osmium.InvalidLocationError:
                pass
    for name, ids in keep.items():
        path = out / f"{name}.osm.pbf"
        path.unlink(missing_ok=True)
        # nodes first (with their tags: crossings, curbs, barriers), then ways, as OSM files require
        with osmium.SimpleWriter(str(path)) as w:
            for o in osmium.FileProcessor(str(src), osmium.osm.NODE) \
                    .with_filter(osmium.filter.IdFilter(refs[name]).enable_for(osmium.osm.NODE)):
                w.add_node(o)
            for o in osmium.FileProcessor(str(src), osmium.osm.WAY) \
                    .with_filter(osmium.filter.IdFilter(set(ids)).enable_for(osmium.osm.WAY)):
                w.add_way(o)
        log(f"{name}: {len(ids):,} ways, {len(refs[name]):,} nodes -> {path} ({path.stat().st_size / 1e3:.0f} KB)")


def build_tiles(areas=AREAS, log=print) -> None:
    for name in areas:
        src = TARGET / "src" / f"{name}.osm.pbf"
        work = APP / "data" / "build" / "fixture-routing" / name
        shutil.rmtree(work, ignore_errors=True)
        build(str(src), work, extract_date=EXTRACT_DATE, coverage=False, log=lambda m: None)
        dest = TARGET / name / "graph"
        shutil.rmtree(dest, ignore_errors=True)
        shutil.copytree(work / "graph", dest)
        size = sum(p.stat().st_size for p in dest.rglob("*.bin"))
        log(f"{name}: tiles -> {dest} ({size / 1e3:.0f} KB)")


def main(argv=None) -> int:
    p = argparse.ArgumentParser(prog="graph.fixture_routing", description=__doc__.splitlines()[0])
    p.add_argument("--extract", action="store_true", help="re-cut the small PBFs from the national extract first")
    a = p.parse_args(argv)
    if a.extract:
        extract()
    build_tiles()
    return 0


if __name__ == "__main__":
    sys.exit(main())
