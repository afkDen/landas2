"""Area packs and the signed-data manifest (ARCHITECTURE §4.1, §11.10).

A pack is what a walker downloads to use one area offline: small PMTiles archives cut from the national files for
the area's bounding box (basemap, pedestrian, flood) plus the routing-graph tiles that cover it. Each pack has a
manifest `packs/{id}.json` listing every file with its exact byte size and SHA-256, and `packs/index.json` lists the
packs with the SHA-256 of each manifest. `manifest.json` covers every published file of this build.

`data_version` is an integer that only goes up: the client stores the highest version it has accepted and refuses
an older one (no downgrade). It is the build time as YYYYMMDDHHMM (UTC), raised to previous + 1 if a clock or a
re-run would otherwise repeat or go back.
"""
import datetime as dt
import hashlib
import json
from pathlib import Path

FORMAT = "landas-pack"
FORMAT_VERSION = 1
MANIFEST_FORMAT = "landas-data-manifest"
CHUNK = 1 << 20


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(CHUNK), b""):
            h.update(block)
    return h.hexdigest()


def file_entry(path: Path, rel: str, **extra) -> dict:
    return {"path": rel, "bytes": Path(path).stat().st_size, "sha256": sha256_file(path), **extra}


def next_data_version(previous: int | None, now: dt.datetime | None = None) -> int:
    now = now or dt.datetime.now(dt.timezone.utc)
    stamp = int(now.strftime("%Y%m%d%H%M"))
    if previous is not None and stamp <= previous:
        return previous + 1
    return stamp


def previous_version(manifest_path: Path | None) -> int | None:
    if manifest_path and Path(manifest_path).is_file():
        try:
            return int(json.loads(Path(manifest_path).read_text(encoding="utf-8"))["data_version"])
        except (KeyError, ValueError, json.JSONDecodeError):
            return None
    return None


# ---- graph tiles inside a bbox -------------------------------------------------------------------------------------

def _tile_bounds(z: int, x: int, y: int) -> tuple[float, float, float, float]:
    import math
    n = 2 ** z

    def lat(yy):
        return math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * yy / n))))

    return x / n * 360 - 180, lat(y + 1), (x + 1) / n * 360 - 180, lat(y)


def _intersects(a, b) -> bool:
    return a[0] < b[2] and b[0] < a[2] and a[1] < b[3] and b[1] < a[3]


def graph_tiles_in(graph_dir: Path, bbox) -> list[tuple[int, int, int]]:
    """Graph tiles listed in graph/tiles.json whose extent meets the bbox (docs/graph-format.md)."""
    idx = json.loads((Path(graph_dir) / "tiles.json").read_text(encoding="utf-8"))
    cols = idx["columns"]
    iz, ix, iy = cols.index("z"), cols.index("x"), cols.index("y")
    return sorted((t[iz], t[ix], t[iy]) for t in idx["tiles"] if _intersects(_tile_bounds(t[iz], t[ix], t[iy]), bbox))


# ---- manifests -----------------------------------------------------------------------------------------------------

def pack_manifest(area: dict, files: list[dict], data_version: int, extract_date: str, built: str) -> dict:
    return {
        "format": FORMAT, "format_version": FORMAT_VERSION, "data_version": data_version,
        "id": area["id"], "name": area["name"], "kind": area["kind"], "tier": area["tier"],
        "psgc": area.get("psgc"), "bbox": area["bbox"], "extract_date": extract_date, "built": built,
        "files": files,
        "total_bytes": sum(f["bytes"] for f in files),
    }


def write_json(path: Path, data: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")


def data_manifest(out_dir: Path, data_version: int, extract_date: str, built: str, sources: dict) -> dict:
    """SHA-256 and size of every file under out_dir that is published (pmtiles and json, not logs or temp)."""
    out_dir = Path(out_dir)
    files = []
    for p in sorted(out_dir.rglob("*")):
        if p.is_file() and p.suffix in (".pmtiles", ".json") and p.name not in ("manifest.json", "stats.json"):
            files.append(file_entry(p, p.relative_to(out_dir).as_posix()))
    return {"format": MANIFEST_FORMAT, "format_version": 1, "data_version": data_version,
            "extract_date": extract_date, "built": built, "sources": sources, "files": files}
