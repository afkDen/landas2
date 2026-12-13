"""CLI: python -m graph build <pbf> <outdir> [--date YYYYMMDD] [--no-coverage]   (run from pipeline/)."""
import argparse
import sys

from .build import build


def main(argv=None) -> int:
    p = argparse.ArgumentParser(prog="graph", description="LANDAS pedestrian graph tiles + coverage.json")
    sub = p.add_subparsers(dest="cmd", required=True)
    b = sub.add_parser("build", help="build z12 graph tiles and coverage.json")
    b.add_argument("pbf")
    b.add_argument("outdir")
    b.add_argument("--date", type=int, help="extract date YYYYMMDD (default: from the file header)")
    b.add_argument("--no-coverage", action="store_true")
    a = p.parse_args(argv)
    build(a.pbf, a.outdir, extract_date=a.date, coverage=not a.no_coverage,
          log=lambda m: print(m, flush=True))
    return 0


if __name__ == "__main__":
    sys.exit(main())
