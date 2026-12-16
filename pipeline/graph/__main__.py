"""CLI (run from pipeline/):
  python -m graph build <pbf> <outdir> [--date YYYYMMDD] [--no-coverage]
  python -m graph outlines <pbf> <outdir> [--date YYYYMMDD]   only coverage-areas.json (admin boundaries, no graph)
"""
import argparse
import sys
from pathlib import Path

from .build import _iso, build, extract_date_of


def outlines(pbf: str, outdir: str, date: int | None) -> int:
    import time

    from .coverage import read_boundaries, write_outlines
    t0 = time.time()
    date = date or extract_date_of(pbf)
    if date is None:
        raise SystemExit("no extract date in the file header; pass --date")
    stats = write_outlines(read_boundaries(pbf), _iso(date), outdir)
    print(f"coverage-areas.json {time.time() - t0:.0f}s: {stats}", flush=True)
    return 0


def main(argv=None) -> int:
    p = argparse.ArgumentParser(prog="graph", description="LANDAS pedestrian graph tiles + coverage.json")
    sub = p.add_subparsers(dest="cmd", required=True)
    b = sub.add_parser("build", help="build z12 graph tiles and coverage.json")
    b.add_argument("pbf")
    b.add_argument("outdir")
    b.add_argument("--date", type=int, help="extract date YYYYMMDD (default: from the file header)")
    b.add_argument("--dem-dir", type=Path, help="AWS GLO-30 COG directory (default: copernicus beside the PBF)")
    b.add_argument("--no-coverage", action="store_true")
    o = sub.add_parser("outlines", help="rebuild only coverage-areas.json (simplified city outlines)")
    o.add_argument("pbf")
    o.add_argument("outdir")
    o.add_argument("--date", type=int, help="extract date YYYYMMDD (default: from the file header)")
    a = p.parse_args(argv)
    if a.cmd == "outlines":
        return outlines(a.pbf, a.outdir, a.date)
    build(a.pbf, a.outdir, extract_date=a.date, coverage=not a.no_coverage, dem_dir=a.dem_dir,
          log=lambda m: print(m, flush=True))
    return 0


if __name__ == "__main__":
    sys.exit(main())
