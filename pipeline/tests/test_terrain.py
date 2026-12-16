"""Real GLO-30 point samples in Baguio, on synthetic OSM geometry. See docs/data-terrain.md."""
import json
import struct
import tempfile
import zlib
from pathlib import Path

import numpy as np
import pytest

from graph import attrs as A
from graph.__main__ import main
from graph.fmt import decode
from graph.terrain import steep, Terrain

FIX = Path(__file__).parent / "fixtures" / "baguio.opl"


def test_threshold_and_missing():
    assert not steep(100, 108, 100)
    assert steep(100, 108.01, 100)
    assert steep(109, 100, 100)
    assert not steep(100, 120, 29)
    assert not steep(None, 120, 100)
    assert not steep(100, float("nan"), 100)


@pytest.fixture
def workdir():
    with tempfile.TemporaryDirectory(dir=FIX.parent.parent) as d:
        yield Path(d)


def test_baguio(workdir):
    dem = workdir / "copernicus"
    dem.mkdir()
    write_sample(dem)
    terrain = Terrain(dem)
    assert terrain.height(1206000000, 164100000) == pytest.approx(1483.3, abs=.05)
    assert terrain.height(1210000000, 145000000) is None
    assert main(["build", str(FIX), str(workdir), "--date", "20261212",
                 "--no-coverage", "--dem-dir", str(dem)]) == 0
    records = {}
    for path in (workdir / "graph").glob("*/*/*.bin"):
        tile = decode(path.read_bytes())
        for edge in tile.edges:
            records[edge[5]] = tile.attrs[edge[3]]
    hill = records[101]
    assert hill.incline == A.INCLINE_YES
    assert A.prov_of(hill.provenance, "incline") == A.INFERRED_LOW
    assert A.prov_of(hill.provenance, "steps") == A.INFERRED_MEDIUM
    for way in (102, 104, 105):  # park, bridge, long detour with the hill's endpoints
        assert records[way].incline == A.INCLINE_UNKNOWN
        assert A.prov_of(records[way].provenance, "incline") == A.EXPLICIT
    assert records[103].incline == 0
    assert json.loads((workdir / "terrain.json").read_text())["ways"] == [101]

    from maptiles.build import terrain_ways
    ctx = {"graph_dir": workdir / "graph", "pbf": FIX, "sources": {}}
    assert terrain_ways(ctx) == {101}
    assert "DLR" in ctx["sources"]["terrain"]["notice"]
    assert "liability" in ctx["sources"]["terrain"]["liability"]
    ctx["pbf"] = FIX.with_name("manila.opl")
    with pytest.raises(ValueError, match="different extract"):
        terrain_ways(ctx)


def write_sample(directory):
    """Pack rounded values from AWS block 10 into a tiny predictor-3 test TIFF."""
    pixels = np.zeros((1024, 1024), ">f4")
    pixels[76, 112:118] = [1483.328, 1480.379, 1474.8, 1465.7, 1458.9, 1454.397]
    pixels[76, 118] = 1454.240
    pixels[69:71, 91:93] = [[1438.079, 1439.965], [1436.955, 1437.704]]
    pixels[69:71, 95:97] = [[1436.579, 1436.491], [1437.198, 1435.967]]
    rows = pixels.view("u1").reshape(1024, 1024, 4).transpose(0, 2, 1).reshape(1024, 4096)
    data = zlib.compress(np.diff(rows, axis=1, prepend=np.zeros((1024, 1), "u1")).tobytes())
    tags = {256: 3600, 257: 3600, 258: 32, 259: 8, 277: 1, 317: 3, 322: 1024, 323: 1024, 339: 3}
    entries = [(k, 3, 1, v) for k, v in tags.items()]
    entries += [(324, 4, 16, 256), (325, 4, 16, 320), (33550, 12, 3, 384), (33922, 12, 6, 408)]
    path = directory / "Copernicus_DSM_COG_10_N16_00_E120_00_DEM.tif"
    with path.open("wb") as f:
        f.write(struct.pack("<4sIH", b"II*\0", 8, len(entries)))
        for entry in sorted(entries):
            f.write(struct.pack("<HHII", *entry))
        f.seek(256)
        f.write(struct.pack("<16I", *([456] * 16)))
        f.write(struct.pack("<16I", *([len(data)] * 16)))
        f.write(struct.pack("<9d", 1/3600, 1/3600, 0, 0, 0, 0, 120, 17, 0))
        f.write(data)


def test_only_flagged_ways_get_a_caution():
    from maptiles.mvt import _ld, fields, terrain_tile
    hill = _ld(2, b"\x08\x65" + _ld(2, b"\0\0"))
    flat = _ld(2, b"\x08\x66" + _ld(2, b"\0\0"))
    layer = hill + flat + _ld(3, b"kind") + _ld(4, _ld(1, b"footway"))
    nodes = _ld(3, _ld(1, b"nodes") + layer)
    tile = _ld(3, _ld(1, b"ways") + layer) + nodes
    assert terrain_tile(tile, {999}) == tile
    result = terrain_tile(tile, {101})
    assert result.endswith(nodes)
    parts = list(fields(next(fields(result))[2]))
    assert parts[1][2] == b"\x08\x65" + _ld(2, b"\0\0\1\1")
    assert parts[2][3] == flat
    assert parts[-2][2] == b"may_be_steep"
    assert parts[-1][2] == _ld(1, b"yes")


def test_pedestrian_archive_with_default_cache(workdir):
    """Exercise both production entry points including Planetiler feature IDs and metadata."""
    import osmium
    from maptiles import mvt, tools
    from maptiles.build import build

    available = tools.available()
    if not all(available.get(name) for name in ("java", "planetiler", "pmtiles")):
        pytest.skip("requires local Planetiler, Java and pmtiles")
    dem = workdir / "copernicus"
    dem.mkdir()
    write_sample(dem)
    pbf = workdir / "baguio.osm.pbf"
    with osmium.SimpleWriter(str(pbf)) as writer:
        for obj in osmium.FileProcessor(str(FIX)):
            writer.add(obj)
    assert main(["build", str(pbf), str(workdir), "--date", "20261212", "--no-coverage"]) == 0
    out = workdir / "tiles"
    build(["--steps", "pedestrian", "--pbf", str(pbf), "--graph-dir", str(workdir / "graph"),
           "--out", str(out), "--java-heap", "1g", "--threads", "2"])
    manifest = json.loads((out / "manifest.json").read_text(encoding="utf-8"))
    source = manifest["sources"]["terrain"]
    with mvt.Archive(out / "pedestrian.pmtiles") as archive:
        attribution = archive.metadata()["attribution"]
        assert source["notice"] in attribution and source["liability"] in attribution
        tiles = [archive.decompress(data) for _, data in archive.tiles()]
        assert any(b"may_be_steep" in tile for tile in tiles)
        for tile in tiles:
            assert (b"may_be_steep" in tile) == any(
                part == b"\x08\x65" for n, _, layer, _ in mvt.fields(tile) if n == 3
                for k, _, feature, _ in mvt.fields(layer) if k == 2
                for tag, _, _, part in mvt.fields(feature) if tag == 1
            )
