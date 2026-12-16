"""Replace only z14 building layers in the national archive, before cutting offline packs."""
import os
from pathlib import Path
from tempfile import TemporaryDirectory

from pmtiles.tile import Compression, TileType, tileid_to_zxy

from . import mvt

PROFILE = Path(__file__).with_name("buildings.yml")
ZOOM = 14


def planetiler_args(ctx: dict, work: Path) -> list[str]:
    cmd = [ctx["java"], f"-Xmx{ctx['java_heap']}", "-jar", ctx["planetiler"], "generate-custom",
           f"--schema={PROFILE}", f"--osm_path={ctx['pbf']}", f"--output={work / 'buildings.pmtiles'}",
           f"--tmpdir={work / 'tmp'}",
           "--min_feature_size_at_max_zoom=0", "--simplify_tolerance_at_max_zoom=0"]
    if ctx["threads"]:
        cmd.append(f"--threads={ctx['threads']}")
    return cmd


def _layers(tile: bytes):
    for num, wt, body, raw in mvt.fields(tile):
        name = None
        if num == 3 and wt == 2:
            name = next((v for n, w, v, _ in mvt.fields(body) if n == 1 and w == 2), None)
        yield name, raw


def _replace_tiles(original: mvt.Archive, fine: mvt.Archive, writer: mvt.Writer) -> int:
    # Both archives are Hilbert ordered. Intersect their tile IDs in one pass,
    # without loading the overlay into RAM or extending the national coverage.
    stream = iter(fine.tiles())
    current = next(stream, None)
    changed = 0
    for tid, data in original.tiles():
        while current and current[0] < tid:
            current = next(stream, None)
        if current and current[0] == tid:
            replacement = fine.decompress(current[1])
            if tileid_to_zxy(tid)[0] != ZOOM or [name for name, _ in _layers(replacement)] != [b"buildings"]:
                raise ValueError("Expected exactly one z14 buildings layer")
            keep = (raw for name, raw in _layers(original.decompress(data)) if name != b"buildings")
            data = mvt._gzip(b"".join(keep) + replacement)
            changed += 1
            current = next(stream, None)
        writer.write_tile(tid, data)
    if not changed:
        raise ValueError("No detailed building tiles intersect the basemap")
    return changed


def replace(base: Path, detail: Path, dst: Path, source: dict) -> dict:
    """Keep unchanged tile payloads byte-for-byte. Swap output only after checks pass."""
    with mvt.Archive(base) as original, mvt.Archive(detail) as fine, TemporaryDirectory(dir=dst.parent) as work:
        for archive in (original, fine):
            h = archive.header
            if h["tile_compression"] != Compression.GZIP or h["tile_type"] != TileType.MVT:
                raise ValueError("Expected gzip vector tiles")
        info = dict(source, zoom=ZOOM, planetiler=fine.metadata().get("planetiler:version"),
                    overlay_tiles=fine.header["addressed_tiles_count"])
        meta = original.metadata()
        meta["landas:footprints"] = info
        output = Path(work) / "basemap.pmtiles"
        writer = mvt.Writer(output)
        try:
            info["tiles"] = _replace_tiles(original, fine, writer)
            writer.finalize(original.header, meta)
        finally:
            writer.tile_f.close()
        os.replace(output, dst)
    return info
