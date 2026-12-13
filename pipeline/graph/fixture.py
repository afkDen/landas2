"""Writes the cross-language fixture: one real graph tile built from tests/fixtures/manila.opl, plus a JSON dump of
what the Python reference decoder reads from it and the format's enum tables. The TypeScript reference decoder
(src/routing/graph-format.test.ts) must read exactly the same values.
Run: python -m graph.fixture   (from pipeline/); pytest checks the committed files are current.
"""
import json
import shutil
import sys
from pathlib import Path

from . import attrs as A
from . import fmt
from .build import build

APP = Path(__file__).resolve().parents[2]
SOURCE = APP / "pipeline" / "tests" / "fixtures" / "manila.opl"
TARGET = APP / "tests" / "fixtures" / "graph"
TILE = (12, 3424, 1880)


def enums() -> dict:
    return {
        "edgeKind": A.EDGE_KINDS, "nodeKind": A.NODE_KINDS, "surface": A.SURFACE, "smoothness": A.SMOOTHNESS,
        "kerb": A.KERB, "crossing": A.CROSSING, "lit": A.LIT, "covered": A.COVERED, "structure": A.STRUCTURE,
        "sidewalk": A.SIDEWALK, "wheelchair": A.WHEELCHAIR, "conveying": A.CONVEYING, "access": A.ACCESS,
        "barrier": A.BARRIER, "provenanceSlots": list(A.PROV_SLOTS),
        "sentinels": {"inclineUnknown": A.INCLINE_UNKNOWN, "inclineUp": A.INCLINE_UP,
                      "inclineDown": A.INCLINE_DOWN, "inclineYes": A.INCLINE_YES,
                      "kerbHeightUnknown": A.KERB_HEIGHT_UNKNOWN},
    }


def dump(t: fmt.Tile) -> dict:
    return {
        "x": t.x, "y": t.y, "z": t.z, "extractDate": t.extract_date, "internalCount": t.internal_count,
        "strings": t.strings,
        "attrs": [a._asdict() for a in t.attrs],
        "nodes": [list(n) for n in t.nodes], "neighbours": [list(n) for n in t.neighbours],
        "ids": [list(i) for i in t.ids],
        "edges": [list(e) for e in t.edges], "shapes": [[list(p) for p in s] for s in t.shapes],
    }


def generate(work: Path) -> tuple[bytes, str]:
    shutil.rmtree(work, ignore_errors=True)
    build(str(SOURCE), work, extract_date=20261212, coverage=False, log=lambda m: None)
    gz = (work / "graph" / str(TILE[0]) / str(TILE[1]) / f"{TILE[2]}.bin").read_bytes()
    text = json.dumps({"tile": dump(fmt.decode(gz)), "enums": enums()}, ensure_ascii=False, indent=1) + "\n"
    return gz, text


def main() -> int:
    gz, text = generate(APP / "data" / "build" / "fixture-work")
    TARGET.mkdir(parents=True, exist_ok=True)
    (TARGET / "manila-3424-1880.bin").write_bytes(gz)
    (TARGET / "manila-3424-1880.json").write_text(text, encoding="utf-8", newline="\n")
    print(f"wrote {TARGET}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
