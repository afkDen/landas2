"""One command for the map tiles: basemap, pedestrian layer, flood layer, area packs, manifest.

    python -m maptiles build [--steps basemap,pedestrian,flood,packs] [--out data/build/tiles] ...
    npm run pipeline:tiles            (from the app root; same thing)

Outputs (data/build/tiles/, gitignored; publishing publishes them under data/v{n}/):
  basemap.pmtiles      Protomaps daily build cut to the Philippines, z0-14; z14 buildings from buildings.yml
                       (detailed footprints with height, 3 m per level where height is missing)
  pedestrian.pmtiles   our Planetiler profile (pedestrian.yml), z14-16 (street detail at z16), names NFC-normalised
  flood.pmtiles        Project NOAH 5/25/100-year flood hazard, Tier 1-2 areas only, z10-14, ODbL, attributed
  packs/{id}/*.pmtiles, packs/{id}.json, packs/index.json   per-area offline packs with sizes and SHA-256
  manifest.json        SHA-256 and size of every published file, data_version (never goes down)
  stats.json           sizes, time per step, peak disk use (for the runner-fit check)
"""
import argparse
import datetime as dt
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request
from pathlib import Path

from . import areas as AREAS
from . import footprints, mvt, packs, profile, tools
from .props import BASELINE, DETAIL_ZOOM, STATE_ATTRS

APP = tools.PIPELINE.parent
DEFAULT_OUT = APP / "data" / "build" / "tiles"
DEFAULT_PBF = APP / "data" / "raw" / "philippines-latest.osm.pbf"
DEFAULT_GRAPH = APP / "data" / "build" / "graph"

# Philippines: Batanes (21.1 N) to Tawi-Tawi (4.6 N), Palawan (116.9 E) to Davao Oriental (126.6 E). The Kalayaan
# island group (around 114-116 E) is outside this box; the graph and search cover it only through OSM data.
PH_BBOX = (116.9, 4.5, 126.7, 21.2)
BASEMAP_MAXZOOM = 14
PROTOMAPS_BUILDS = "https://build-metadata.protomaps.dev/builds.json"
PROTOMAPS_URL = "https://build.protomaps.com/{key}"

# Project NOAH flood hazard via the bettergovph Hugging Face mirror, pinned to a commit (licence re-checked
# 2026-12-13: NOAH_License.pdf in the mirror says ODC-ODbL 1.0 with attribution to Project NOAH; docs/DECISIONS.md).
NOAH_REPO = "https://huggingface.co/datasets/bettergovph/project-noah-hazard-maps"
NOAH_COMMIT = "3820095a7e40b6bc852390d43a8c6d368d6fe081"
NOAH_LAYERS = ("flood_5yr", "flood_25yr", "flood_100yr")
# z10-12 of the mirror are unsimplified (about 1 MB a tile, 170 MB for Tier 1-2): we keep z13-14 (5 m detail)
FLOOD_MINZOOM, FLOOD_MAXZOOM = 13, 14
FLOOD_PAD_DEG = 0.01
FLOOD_ATTRIBUTION = ('Flood hazard: <a href="https://noah.up.edu.ph/" target="_blank">Project NOAH</a> and '
                     'contributors (UP NOAH Center; PAGASA flood modelling), '
                     '<a href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank">ODbL 1.0</a>')


def log(msg: str) -> None:
    print(f"[tiles {dt.datetime.now().strftime('%H:%M:%S')}] {msg}", flush=True)


def run(cmd: list[str], logfile: Path | None = None) -> None:
    shown = " ".join(Path(c).name if i == 0 else c for i, c in enumerate(cmd))
    log(f"$ {shown}")
    if logfile:
        with open(logfile, "ab") as f:
            r = subprocess.run(cmd, stdout=f, stderr=subprocess.STDOUT)
    else:
        r = subprocess.run(cmd)
    if r.returncode != 0:
        raise SystemExit(f"command failed ({r.returncode}): {shown}" + (f"; see {logfile}" if logfile else ""))


def mb(n: int) -> float:
    return round(n / 1e6, 1)


class DiskMonitor:
    """Samples the bytes under the given folders every second; `peak` is the largest total seen."""

    def __init__(self, *dirs: Path, interval: float = 1.0):
        self.dirs, self.interval, self.peak = dirs, interval, 0
        self._stop = threading.Event()
        self._t = threading.Thread(target=self._loop, daemon=True)

    @staticmethod
    def size(path: Path) -> int:
        total = 0
        stack = [path]
        while stack:
            p = stack.pop()
            try:
                with os.scandir(p) as it:
                    for e in it:
                        try:
                            if e.is_dir(follow_symlinks=False):
                                stack.append(e.path)
                            else:
                                total += e.stat(follow_symlinks=False).st_size
                        except OSError:
                            pass
            except OSError:
                pass
        return total

    def sample(self) -> int:
        now = sum(self.size(d) for d in self.dirs if d.exists())
        self.peak = max(self.peak, now)
        return now

    def _loop(self):
        while not self._stop.wait(self.interval):
            self.sample()

    def __enter__(self):
        self.sample()
        self._t.start()
        return self

    def __exit__(self, *exc):
        self._stop.set()
        self._t.join()
        self.sample()


def extract_date(pbf: Path) -> str:
    """Replication timestamp of the extract (YYYY-MM-DD), else the file's modification date."""
    try:
        import osmium
        ts = osmium.io.Reader(str(pbf), osmium.osm.osm_entity_bits.NOTHING).header() \
            .get("osmosis_replication_timestamp")
        if ts:
            return ts[:10]
    except Exception:  # noqa: BLE001 - fall back to the file date below
        pass
    return dt.datetime.fromtimestamp(pbf.stat().st_mtime, dt.timezone.utc).strftime("%Y-%m-%d")


# ---- steps ---------------------------------------------------------------------------------------------------------

def latest_protomaps_build() -> str:
    req = urllib.request.Request(PROTOMAPS_BUILDS, headers={"User-Agent": "landas-pipeline"})
    with urllib.request.urlopen(req, timeout=60) as r:
        builds = json.load(r)
    return sorted(b["key"] for b in builds if b["key"].endswith(".pmtiles"))[-1]


def footprint_source(ctx: dict, key: str) -> dict:
    return {"name": "OpenStreetMap contributors", "licence": "ODbL-1.0",
            "url": "https://www.openstreetmap.org/copyright", "extract_date": ctx["extract_date"],
            "pbf_sha256": packs.sha256_file(ctx["pbf"]), "protomaps_build": key,
            "profile_sha256": packs.sha256_file(footprints.PROFILE)}


def step_basemap(ctx: dict) -> dict:
    key = ctx["protomaps_build"] or latest_protomaps_build()
    if not key.endswith(".pmtiles"):
        key += ".pmtiles"
    out = ctx["out"] / "basemap.pmtiles"
    with tempfile.TemporaryDirectory(dir=ctx["out"]) as scratch:
        work = Path(scratch)
        tmp = work / "original.pmtiles"
        run([ctx["pmtiles"], "extract", PROTOMAPS_URL.format(key=key), str(tmp), "--bbox=" + ",".join(map(str, PH_BBOX)),
             f"--maxzoom={BASEMAP_MAXZOOM}", "--download-threads=8", "--quiet"])
        run(footprints.planetiler_args(ctx, work), logfile=ctx["out"] / "planetiler.log")
        info = footprints.replace(tmp, work / "buildings.pmtiles", out, footprint_source(ctx, key))
    ctx["sources"]["footprints"] = info
    ctx["sources"]["basemap"] = {"name": "Protomaps basemap daily build", "build": key,
                                 "url": PROTOMAPS_URL.format(key=key), "licence": "ODbL-1.0 (OpenStreetMap)",
                                 "bbox": list(PH_BBOX), "maxzoom": BASEMAP_MAXZOOM}
    return {"file": out.name, "bytes": out.stat().st_size, "build": key, "footprint_tiles": info["tiles"]}


def terrain_ways(ctx: dict) -> set[int]:
    ctx["sources"].pop("terrain", None)
    graph = ctx.get("graph_dir")
    if not graph or not (graph / "tiles.json").exists():
        return set()
    index = json.loads((graph / "tiles.json").read_text(encoding="utf-8"))
    if "terrain" not in index:
        return set()
    data = json.loads((graph.parent / "terrain.json").read_text(encoding="utf-8"))
    with ctx["pbf"].open("rb") as f:
        if data["pbf_sha256"] != hashlib.file_digest(f, "sha256").hexdigest():
            raise ValueError("Terrain belongs to a different extract. Rebuild the graph with this PBF.")
    ctx["sources"]["terrain"] = index["terrain"]
    return set(data["ways"])


def step_pedestrian(ctx: dict) -> dict:
    warnings = terrain_ways(ctx)
    if profile.render_profile() != profile.PROFILE.read_text(encoding="utf-8"):
        raise SystemExit("pedestrian.yml is stale: run `python -m maptiles profile` and commit it")
    work = ctx["out"] / "planetiler"
    raw = work / "pedestrian-raw.pmtiles"
    work.mkdir(parents=True, exist_ok=True)
    cmd = [ctx["java"], f"-Xmx{ctx['java_heap']}", "-jar", ctx["planetiler"], "generate-custom",
           f"--schema={profile.PROFILE}", f"--osm_path={ctx['pbf']}", f"--output={raw}", f"--tmpdir={work / 'tmp'}",
           "--force"]
    if ctx["threads"]:
        cmd.append(f"--threads={ctx['threads']}")
    run(cmd,
        logfile=ctx["out"] / "planetiler.log")
    raw_bytes = raw.stat().st_size
    out = ctx["out"] / "pedestrian.pmtiles"
    meta = {
        "name": "LANDAS pedestrian layer",
        "license": "ODbL-1.0",
        "landas": {"schema": "pedestrian", "schema_version": 2, "extract_date": ctx["extract_date"],
                   "absent_means": "unknown", "state_attributes": list(STATE_ATTRS), "baseline": BASELINE,
                   "detail_zoom": DETAIL_ZOOM, "names": "NFC", "contract": "pipeline/maptiles/props.py",
                   "doc": "docs/DATA.md"},
    }
    if "terrain" in ctx["sources"]:
        source = ctx["sources"]["terrain"]
        meta["landas"]["terrain"] = source
        with mvt.Archive(raw) as archive:
            original = archive.metadata()
        meta["attribution"] = " ".join([original.get("attribution", ""), source["notice"], source["liability"]])
        meta["vector_layers"] = original["vector_layers"]
        for layer in meta["vector_layers"]:
            if layer["id"] == "ways":
                layer["fields"]["may_be_steep"] = "String"

    nfc_tiles = 0

    def transform(tile):
        nonlocal nfc_tiles
        normalized = mvt.nfc_tile(tile)
        nfc_tiles += normalized != tile
        return mvt.terrain_tile(normalized, warnings) if warnings else normalized

    t = time.time()
    counts = mvt.rewrite(raw, out, transform=transform, metadata=meta)
    log(f"NFC and terrain pass: {counts['changed']} of {counts['tiles']} tiles rewritten in {time.time() - t:.0f}s")
    shutil.rmtree(work, ignore_errors=True)
    ctx["sources"]["pedestrian"] = {"name": "OpenStreetMap (Geofabrik Philippines extract)",
                                    "extract_date": ctx["extract_date"], "licence": "ODbL-1.0",
                                    "profile": "pipeline/maptiles/pedestrian.yml"}
    return {"file": out.name, "bytes": out.stat().st_size, "raw_bytes": raw_bytes, "nfc_tiles": nfc_tiles,
            "terrain_ways": len(warnings),
            "tiles": counts["tiles"]}


def noah_url(layer: str) -> str:
    return f"{NOAH_REPO}/resolve/{NOAH_COMMIT}/PMTiles/layers/{layer}.pmtiles"


def step_flood(ctx: dict) -> dict:
    tier12 = [a for a in AREAS.load() if a["kind"] == "city" and a["tier"] in (1, 2)]
    work = ctx["out"] / "flood-work"
    work.mkdir(parents=True, exist_ok=True)
    region = work / "tier12.geojson"
    region.write_text(json.dumps(AREAS.region_geojson(tier12, FLOOD_PAD_DEG)["geometry"]), encoding="utf-8")
    parts, layers = [], []
    for layer in NOAH_LAYERS:
        part = work / f"{layer}.pmtiles"
        run([ctx["pmtiles"], "extract", noah_url(layer), str(part), f"--region={region}",
             f"--minzoom={FLOOD_MINZOOM}", f"--maxzoom={FLOOD_MAXZOOM}", "--download-threads=8", "--quiet"])
        with mvt.Archive(part) as a:
            layers += a.metadata().get("vector_layers", [])
        parts.append(part)
    out = ctx["out"] / "flood.pmtiles"
    meta = {
        "name": "LANDAS flood hazard (Project NOAH)",
        "description": ("Modelled flood hazard for 5-, 25- and 100-year rain, from Project NOAH. It shows where "
                        "water can collect in heavy rain, not current water levels. Var: 1 low (up to 0.5 m), "
                        "2 medium (0.5-1.5 m), 3 high (over 1.5 m). Cut to the Tier 1-2 cities of LANDAS."),
        "attribution": FLOOD_ATTRIBUTION,
        "license": "ODbL-1.0",
        "type": "overlay",
        "format": "pbf",
        "vector_layers": layers,
        "landas": {"schema": "flood", "schema_version": 1, "source": NOAH_REPO, "source_commit": NOAH_COMMIT,
                   "licence_checked": "2026-12-13", "areas": [a["id"] for a in tier12],
                   "minzoom": FLOOD_MINZOOM, "maxzoom": FLOOD_MAXZOOM},
    }
    counts = mvt.merge(parts, out, meta)
    shutil.rmtree(work, ignore_errors=True)
    ctx["sources"]["flood"] = {"name": "Project NOAH flood hazard maps (bettergovph mirror)", "url": NOAH_REPO,
                               "commit": NOAH_COMMIT, "licence": "ODbL-1.0",
                               "attribution": "Project NOAH and contributors"}
    return {"file": out.name, "bytes": out.stat().st_size, "tiles": counts["tiles"]}


def step_packs(ctx: dict) -> dict:
    out = ctx["out"]
    pack_dir = out / "packs"
    if pack_dir.exists():
        shutil.rmtree(pack_dir)
    pack_dir.mkdir(parents=True)
    layers = [name for name in ("basemap", "pedestrian", "flood") if (out / f"{name}.pmtiles").exists()]
    graph = ctx["graph_dir"] if ctx["graph_dir"] and (ctx["graph_dir"] / "tiles.json").exists() else None
    if graph is None:
        log("no graph/tiles.json: packs list map files only (run the graph build first to include routing tiles)")
    index, sizes = [], {}
    for area in AREAS.load():
        files = []
        bbox = ",".join(str(v) for v in area["bbox"])
        for name in layers:
            dst = pack_dir / area["id"] / f"{name}.pmtiles"
            dst.parent.mkdir(parents=True, exist_ok=True)
            run([ctx["pmtiles"], "extract", str(out / f"{name}.pmtiles"), str(dst), f"--bbox={bbox}", "--quiet"])
            files.append(packs.file_entry(dst, dst.relative_to(out).as_posix(), layer=name))
        if graph is not None:
            for z, x, y in packs.graph_tiles_in(graph, area["bbox"]):
                p = graph / str(z) / str(x) / f"{y}.bin"
                files.append(packs.file_entry(p, f"graph/{z}/{x}/{y}.bin", layer="graph"))
        m = packs.pack_manifest(area, files, ctx["data_version"], ctx["extract_date"], ctx["built"])
        mpath = pack_dir / f"{area['id']}.json"
        packs.write_json(mpath, m)
        sizes[area["id"]] = m["total_bytes"]
        index.append({"id": area["id"], "name": area["name"], "kind": area["kind"], "tier": area["tier"],
                      "psgc": area.get("psgc"), "bbox": area["bbox"], "total_bytes": m["total_bytes"],
                      "manifest": f"packs/{area['id']}.json", "manifest_bytes": mpath.stat().st_size,
                      "manifest_sha256": packs.sha256_file(mpath)})
        log(f"pack {area['id']}: {mb(m['total_bytes'])} MB, {len(files)} files")
    packs.write_json(pack_dir / "index.json", {"format": "landas-pack-index", "format_version": 1,
                                               "data_version": ctx["data_version"], "built": ctx["built"],
                                               "extract_date": ctx["extract_date"], "packs": index})
    largest = max(sizes, key=sizes.get)
    on_disk = DiskMonitor.size(pack_dir)
    return {"packs": len(index), "largest": largest, "largest_bytes": sizes[largest], "pack_files_bytes": on_disk,
            "graph_included": graph is not None}


def verify_archives(pmtiles: str, out: Path) -> int:
    """`pmtiles verify` on every archive under out/ (header, offsets, tile order); a bad archive fails the build."""
    archives = sorted(out.rglob("*.pmtiles"))
    for p in archives:
        r = subprocess.run([pmtiles, "verify", str(p)], capture_output=True, text=True, encoding="utf-8",
                           errors="replace")
        if r.returncode != 0:
            raise SystemExit(f"pmtiles verify failed for {p.relative_to(out).as_posix()}: "
                             f"{(r.stdout + r.stderr).strip()[-500:]}")
    return len(archives)


STEPS = {"basemap": step_basemap, "pedestrian": step_pedestrian, "flood": step_flood, "packs": step_packs}


def build(argv=None) -> dict:
    p = argparse.ArgumentParser(prog="maptiles build", description=__doc__,
                                formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--steps", default=",".join(STEPS), help="comma list of: " + ", ".join(STEPS))
    p.add_argument("--out", type=Path, default=DEFAULT_OUT)
    p.add_argument("--pbf", type=Path, default=DEFAULT_PBF)
    p.add_argument("--graph-dir", type=Path, default=DEFAULT_GRAPH)
    p.add_argument("--protomaps-build", default=os.environ.get("PROTOMAPS_BUILD", ""),
                   help="e.g. 20261213 (default: the latest build)")
    p.add_argument("--previous-manifest", type=Path, default=None,
                   help="manifest.json of the last published data (data_version must go up)")
    p.add_argument("--java-heap", default=os.environ.get("PLANETILER_HEAP", "6g"))
    p.add_argument("--threads", type=int, default=0, help="Planetiler threads (default: all cores)")
    a = p.parse_args(argv)
    steps = [s.strip() for s in a.steps.split(",") if s.strip()]
    unknown = [s for s in steps if s not in STEPS]
    if unknown:
        p.error(f"unknown steps: {unknown}")
    out = a.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    ctx = {"out": out, "pbf": a.pbf.resolve(), "graph_dir": a.graph_dir.resolve() if a.graph_dir else None,
           "protomaps_build": a.protomaps_build, "java_heap": a.java_heap, "threads": a.threads,
           "pmtiles": tools.find_pmtiles(), "sources": {}}
    if "pedestrian" in steps or "basemap" in steps:
        ctx["java"], ctx["planetiler"] = tools.find_java(), tools.find_planetiler()
        if not ctx["pbf"].is_file():
            raise SystemExit(f"OSM extract not found: {ctx['pbf']}")
    stats_path = out / "stats.json"
    old = json.loads(stats_path.read_text(encoding="utf-8")) if stats_path.exists() else {}
    ctx["sources"] = old.get("sources", {})
    ctx["extract_date"] = extract_date(ctx["pbf"]) if ctx["pbf"].is_file() else old.get("extract_date", "")
    prev = packs.previous_version(a.previous_manifest) or packs.previous_version(out / "manifest.json")
    ctx["data_version"] = packs.next_data_version(prev)
    ctx["built"] = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    stats = {"steps": dict(old.get("steps", {}))}
    t0 = time.time()
    free0 = shutil.disk_usage(out).free
    with DiskMonitor(out) as disk:
        for name in steps:
            t = time.time()
            log(f"step {name}")
            result = STEPS[name](ctx)
            result["seconds"] = round(time.time() - t, 1)
            stats["steps"][name] = result
            log(f"step {name} done in {result['seconds']}s: " + ", ".join(
                f"{k}={mb(v)} MB" if k.endswith("bytes") else f"{k}={v}" for k, v in result.items()
                if k != "seconds"))
        verified = verify_archives(ctx["pmtiles"], out)
        log(f"pmtiles verify: {verified} archives ok")
        manifest = packs.data_manifest(out, ctx["data_version"], ctx["extract_date"], ctx["built"], ctx["sources"])
        packs.write_json(out / "manifest.json", manifest)
    stats.update({
        "data_version": ctx["data_version"], "built": ctx["built"], "extract_date": ctx["extract_date"],
        "sources": ctx["sources"], "seconds": round(time.time() - t0, 1), "steps_run": steps,
        "peak_disk_bytes": disk.peak, "archives_verified": verified, "output_bytes": DiskMonitor.size(out),
        "input_bytes": ctx["pbf"].stat().st_size if ctx["pbf"].is_file() else 0,
        "free_disk_drop_bytes": max(0, free0 - shutil.disk_usage(out).free),
        "machine": {"cpus": os.cpu_count(), "platform": sys.platform},
    })
    packs.write_json(stats_path, stats)
    log(f"done in {stats['seconds']}s; peak disk under {out.name}/ {mb(disk.peak)} MB; "
        + "; ".join(f"{k} {mb(v['bytes'])} MB" for k, v in stats["steps"].items() if "bytes" in v)
        + (f"; largest pack {stats['steps']['packs']['largest']} "
           f"{mb(stats['steps']['packs']['largest_bytes'])} MB" if "packs" in stats["steps"] else ""))
    return stats
