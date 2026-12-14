"""Writes the e2e and unit-test search data, tests/fixtures/search/: the national gazetteer plus the shards of
central Manila (Quiapo, Sampaloc, Ermita, Malate, Paco), cut from a national build in data/build/search.

Run after a national build:  python -m search fixture   (from pipeline/)
The cut keeps the files byte-for-byte; only the gazetteer's shard list is narrowed to the shards included, so a test
never asks for a file that is not there. Data: OpenStreetMap contributors (ODbL 1.0) and PSA PSGC (see README there).
"""
import gzip
import json
import shutil
from pathlib import Path

from .build import shards_for_bbox

APP = Path(__file__).resolve().parents[2]
SOURCE = APP / "data" / "build" / "search"
TARGET = APP / "tests" / "fixtures" / "search"
BOX = (120.975, 14.555, 121.0, 14.605)  # Quiapo to Malate


def write_fixture(source: Path = SOURCE, target: Path = TARGET) -> list[str]:
    g = json.loads(gzip.decompress((source / "gazetteer.json.gz").read_bytes()))
    keys = shards_for_bbox(g["shards"], BOX)
    g["shards"] = [s for s in g["shards"] if f"{s[0]}-{s[1]}-{s[2]}" in keys]
    target.mkdir(parents=True, exist_ok=True)
    for old in target.glob("*.json.gz"):
        old.unlink()
    raw = json.dumps(g, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    (target / "gazetteer.json.gz").write_bytes(gzip.compress(raw, compresslevel=9, mtime=0))
    for k in keys:
        shutil.copyfile(source / f"{k}.json.gz", target / f"{k}.json.gz")
    print(f"search fixture: gazetteer + {len(keys)} shards -> {target}")
    return keys
