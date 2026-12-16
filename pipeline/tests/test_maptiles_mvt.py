"""tiles vector-tile rewriting: NFC names, archive copy with metadata, and the layer merge used for flood.pmtiles."""
import gzip
import unicodedata

import pytest

from pmtiles.tile import Compression, TileType, zxy_to_tileid

from maptiles_fixtures import work  # noqa: F401 (fixture)
from maptiles import mvt


def _varint(n: int) -> bytes:
    return mvt._put_varint(n)


def _ld(num: int, payload: bytes) -> bytes:
    return _varint((num << 3) | 2) + _varint(len(payload)) + payload


def make_tile(layer: str, values: list[str]) -> bytes:
    """A minimal MVT: one layer with one point feature whose single attribute points at the first value."""
    feature = (_varint((1 << 3) | 0) + _varint(7)  # id
               + _ld(2, _varint(0) + _varint(0))  # tags: key 0, value 0
               + _varint((3 << 3) | 0) + _varint(1)  # type POINT
               + _ld(4, _varint(9) + _varint(50) + _varint(50)))  # MoveTo(25, 25)
    body = (_varint((15 << 3) | 0) + _varint(2) + _ld(1, layer.encode()) + _ld(2, feature)
            + _ld(3, b"name") + b"".join(_ld(4, _ld(1, v.encode("utf-8"))) for v in values)
            + _varint((5 << 3) | 0) + _varint(4096))
    return _ld(3, body)


DECOMPOSED = unicodedata.normalize("NFD", "Parañaque")


def test_nfc_tile_normalises_values_only():
    tile = make_tile("ways", [DECOMPOSED, "Taft  Avenue "])
    assert mvt.string_values(tile) == [DECOMPOSED, "Taft  Avenue "]
    out = mvt.nfc_tile(tile)
    assert mvt.string_values(out) == ["Parañaque", "Taft Avenue"]
    assert all(unicodedata.is_normalized("NFC", v) for v in mvt.string_values(out))
    assert mvt.layer_names(out) == ["ways"]
    # the feature (geometry and tags) is untouched
    assert make_tile("ways", ["Parañaque", "Taft Avenue"]) == out


def test_nfc_tile_returns_same_object_when_clean():
    tile = make_tile("ways", ["Makati"])
    assert mvt.nfc_tile(tile) is tile


def _write_archive(path, tiles: dict, metadata: dict):
    w = mvt.Writer(path)
    for (z, x, y), raw in sorted(tiles.items(), key=lambda t: zxy_to_tileid(*t[0])):
        w.write_tile(zxy_to_tileid(z, x, y), gzip.compress(raw, mtime=0))
    w.finalize({"tile_type": TileType.MVT, "tile_compression": Compression.GZIP, "min_zoom": 14, "max_zoom": 14,
                "min_lon_e7": 1209000000, "min_lat_e7": 145000000, "max_lon_e7": 1211000000,
                "max_lat_e7": 147000000, "center_zoom": 14, "center_lon_e7": 1210000000, "center_lat_e7": 146000000},
               metadata)


def test_rewrite_applies_transform_and_metadata(work):
    src, dst = work / "a.pmtiles", work / "b.pmtiles"
    _write_archive(src, {(14, 13700, 7590): make_tile("ways", [DECOMPOSED]),
                         (14, 13701, 7590): make_tile("ways", ["Manila"])}, {"name": "x"})
    counts = mvt.rewrite(src, dst, mvt.nfc_tile, {"landas": {"names": "NFC"}})
    assert counts == {"tiles": 2, "changed": 1}
    with mvt.Archive(dst) as a:
        assert a.metadata() == {"name": "x", "landas": {"names": "NFC"}}
        assert mvt.string_values(a.decompress(a.get(14, 13700, 7590))) == ["Parañaque"]
        assert mvt.string_values(a.decompress(a.get(14, 13701, 7590))) == ["Manila"]


def test_merge_concatenates_layers(work):
    a, b, out = work / "a.pmtiles", work / "b.pmtiles", work / "m.pmtiles"
    _write_archive(a, {(14, 1, 1): make_tile("flood_5yr", ["x"]), (14, 2, 1): make_tile("flood_5yr", ["y"])}, {})
    _write_archive(b, {(14, 1, 1): make_tile("flood_100yr", ["z"])}, {})
    assert mvt.merge([a, b], out, {"attribution": "Project NOAH"}) == {"tiles": 2}
    with mvt.Archive(out) as m:
        assert m.metadata() == {"attribution": "Project NOAH"}
        assert mvt.layer_names(m.decompress(m.get(14, 1, 1))) == ["flood_5yr", "flood_100yr"]
        assert mvt.layer_names(m.decompress(m.get(14, 2, 1))) == ["flood_5yr"]
        assert m.get(14, 3, 1) is None


def test_header_center_zoom_is_kept_inside_zoom_range(work):
    """Planetiler wrote CenterZoom=5 into the z12-15 pedestrian archive; `pmtiles verify` rejects that header."""
    src, dst = work / "a.pmtiles", work / "b.pmtiles"
    w = mvt.Writer(src)
    w.write_tile(zxy_to_tileid(14, 13700, 7590), gzip.compress(make_tile("ways", ["x"]), mtime=0))
    w.finalize({"tile_type": TileType.MVT, "tile_compression": Compression.GZIP, "min_zoom": 14, "max_zoom": 14,
                "min_lon_e7": 1209000000, "min_lat_e7": 145000000, "max_lon_e7": 1211000000,
                "max_lat_e7": 147000000, "center_zoom": 5, "center_lon_e7": 1210000000, "center_lat_e7": 146000000},
               {})
    with mvt.Archive(src) as a:
        assert a.header["center_zoom"] == 14
    mvt.rewrite(src, dst)
    with mvt.Archive(dst) as a:
        assert a.header["min_zoom"] <= a.header["center_zoom"] <= a.header["max_zoom"]


def _pmtiles_cli():
    from maptiles import tools
    return tools.available()["pmtiles"]


@pytest.mark.skipif(not _pmtiles_cli(), reason="pmtiles CLI not found (pipeline/tools/)")
def test_build_verifies_every_archive(work):
    from maptiles.build import verify_archives
    _write_archive(work / "ok.pmtiles", {(14, 13700, 7590): make_tile("ways", ["x"])}, {"name": "ok"})
    assert verify_archives(_pmtiles_cli(), work) == 1
    (work / "packs").mkdir()
    (work / "packs" / "bad.pmtiles").write_bytes(b"not an archive")
    with pytest.raises(SystemExit, match="packs/bad.pmtiles"):
        verify_archives(_pmtiles_cli(), work)


def test_footprint_replacement_preserves_other_layers_zooms_and_attribution(tmp_path):
    from maptiles import footprints
    tile = (14, 13697, 7519)
    other = (14, 13698, 7519)
    overview = (13, 6848, 3759)
    roads = make_tile("roads", ["Cristobal Street"])
    coarse = make_tile("buildings", ["coarse"])
    fine = make_tile("buildings", ["fine"])
    base, detail, result = [tmp_path / n for n in ("base", "detail", "result")]
    _write_archive(base, {tile: coarse + roads + coarse, other: coarse, overview: coarse}, {"attribution": "OSM"})
    _write_archive(detail, {tile: fine, (14, 13000, 7400): fine}, {})
    source = {"extract_date": "2026-12-12"}
    footprints.replace(base, detail, result, source)
    with mvt.Archive(result) as a:
        assert a.decompress(a.get(*tile)) == roads + fine
        assert a.get(14, 13000, 7400) is None
        assert a.decompress(a.get(*other)) == coarse
        assert a.decompress(a.get(*overview)) == coarse
        assert a.metadata()["attribution"] == "OSM"
        assert a.metadata()["landas:footprints"]["tiles"] == 1
        assert a.metadata()["landas:footprints"]["extract_date"] == "2026-12-12"


@pytest.mark.parametrize("zoom,layers", [(14, ["roads"]), (14, ["buildings", "buildings"]), (13, ["buildings"])])
def test_footprint_invalid_layer_cannot_replace_basemap(tmp_path, zoom, layers):
    from maptiles import footprints
    tile = (zoom, 6800, 3700)
    base, detail, result = [tmp_path / n for n in ("base", "detail", "result")]
    _write_archive(base, {tile: make_tile("buildings", ["coarse"])}, {})
    _write_archive(detail, {tile: b"".join(make_tile(name, ["wrong"]) for name in layers)}, {})
    result.write_bytes(b"previous")
    with pytest.raises(ValueError):
        footprints.replace(base, detail, result, {})
    assert result.read_bytes() == b"previous"
