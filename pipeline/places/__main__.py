"""CLI (run from pipeline/):
  python -m places build <pbf> <outdir> [--date YYYY-MM-DD]   rest stops and transit stops -> <outdir>/stops.json
"""
import argparse
import sys

from .build import build


def main(argv=None) -> int:
    p = argparse.ArgumentParser(prog="places", description="LANDAS rest stops and transit stops")
    sub = p.add_subparsers(dest="cmd", required=True)
    b = sub.add_parser("build")
    b.add_argument("pbf")
    b.add_argument("outdir")
    b.add_argument("--date", help="OSM extract date YYYY-MM-DD (default: from the file header)")
    a = p.parse_args(argv)
    date = a.date
    if not date:
        from graph.build import _iso, extract_date_of
        d = extract_date_of(a.pbf)
        date = _iso(d) if d else None
    build(a.pbf, a.outdir, extract_date=date, log=lambda m: print(m, flush=True))
    return 0


if __name__ == "__main__":
    sys.exit(main())
