"""CLI (run from pipeline/):
  python -m search build <pbf> <psgc.xlsx|csv> <outdir> [--date YYYY-MM-DD]   national search data -> <outdir>/search/
  python -m search fixture                                                      rebuild tests/fixtures/search (e2e)
"""
import argparse
import sys

from .build import build


def main(argv=None) -> int:
    p = argparse.ArgumentParser(prog="search", description="LANDAS offline search shards + gazetteer")
    sub = p.add_subparsers(dest="cmd", required=True)
    b = sub.add_parser("build")
    b.add_argument("pbf")
    b.add_argument("psgc")
    b.add_argument("outdir")
    b.add_argument("--date", help="OSM extract date YYYY-MM-DD (default: from the file header)")
    sub.add_parser("fixture")
    a = p.parse_args(argv)
    if a.cmd == "fixture":
        from .fixture import write_fixture
        write_fixture()
        return 0
    date = a.date
    if not date:
        from graph.build import _iso, extract_date_of
        d = extract_date_of(a.pbf)
        date = _iso(d) if d else None
    build(a.pbf, a.psgc, a.outdir, extract_date=date, log=lambda m: print(m, flush=True))
    return 0


if __name__ == "__main__":
    sys.exit(main())
