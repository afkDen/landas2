"""tiles pack manifests: exact sizes, SHA-256, monotonic data version, graph tiles per area, the area list."""
import datetime as dt
import hashlib
import json

import pytest

from maptiles_fixtures import work  # noqa: F401 (fixture)
from maptiles import areas, packs

UTC = dt.timezone.utc


def test_sha256_and_size_are_exact(work):
    p = work / "x.bin"
    p.write_bytes(b"abc")
    e = packs.file_entry(p, "packs/x.bin", layer="basemap")
    assert e == {"path": "packs/x.bin", "bytes": 3,
                 "sha256": "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad", "layer": "basemap"}


def test_sha256_streams_large_files(work):
    data = bytes(range(256)) * 9000  # > 1 MiB chunk
    p = work / "big.bin"
    p.write_bytes(data)
    assert packs.sha256_file(p) == hashlib.sha256(data).hexdigest()


def test_data_version_only_goes_up():
    t = dt.datetime(2026, 12, 13, 14, 5, tzinfo=UTC)
    assert packs.next_data_version(None, t) == 202612131405
    assert packs.next_data_version(202612120000, t) == 202612131405
    assert packs.next_data_version(202612131405, t) == 202612131406  # same minute
    assert packs.next_data_version(202701010000, t) == 202701010001  # clock behind the last publish


def test_previous_version_reads_manifest(work):
    m = work / "manifest.json"
    assert packs.previous_version(m) is None
    m.write_text(json.dumps({"data_version": 202612131405}))
    assert packs.previous_version(m) == 202612131405
    m.write_text("not json")
    assert packs.previous_version(m) is None


def test_graph_tiles_in_bbox(work):
    # z12 tiles around Manila: x 3424 spans 120.94-121.03 E
    (work / "tiles.json").write_text(json.dumps({
        "columns": ["z", "x", "y", "bytes", "edges", "nodes"],
        "tiles": [[12, 3424, 1880, 1, 1, 1], [12, 3425, 1880, 1, 1, 1], [12, 3000, 1800, 1, 1, 1],
                  [13, 6848, 3760, 1, 1, 1]]}))
    got = packs.graph_tiles_in(work, [120.95, 14.55, 121.0, 14.60])
    assert (12, 3424, 1880) in got and (12, 3000, 1800) not in got
    assert all(t[0] in (12, 13) for t in got)


def test_pack_manifest_totals():
    area = {"id": "makati", "name": "Makati", "kind": "city", "tier": 1, "psgc": "1380300000",
            "bbox": [120.99, 14.52, 121.05, 14.58]}
    files = [{"path": "packs/makati/basemap.pmtiles", "bytes": 10, "sha256": "a" * 64},
             {"path": "graph/12/1/1.bin", "bytes": 5, "sha256": "b" * 64}]
    m = packs.pack_manifest(area, files, 202612131405, "2026-12-12", "2026-12-13T14:05:00Z")
    assert m["total_bytes"] == 15 and m["data_version"] == 202612131405
    assert m["format"] == "landas-pack" and m["id"] == "makati" and m["tier"] == 1


def test_data_manifest_lists_published_files_only(work):
    (work / "packs").mkdir()
    (work / "basemap.pmtiles").write_bytes(b"pm")
    (work / "packs" / "index.json").write_text("{}")
    (work / "planetiler.log").write_text("log")
    (work / "stats.json").write_text("{}")
    m = packs.data_manifest(work, 7, "2026-12-12", "now", {})
    assert [f["path"] for f in m["files"]] == ["basemap.pmtiles", "packs/index.json"]
    assert m["files"][0]["bytes"] == 2 and m["data_version"] == 7


# ---- areas -----------------------------------------------------------------------------------------------------------

def _coverage(work):
    cols = ["id", "psgc", "name", "key", "region", "type", "tier", "bbox"]
    rows = [["r1", "1380600000", "Manila", "manila", "NCR", "highly_urbanized_city", 1, [120.9, 14.5, 121.0, 14.6]],
            ["r2", "1381000000", "Parañaque", "paranaque", "NCR", "highly_urbanized_city", 1,
             [120.94, 14.43, 121.05, 14.53]],
            ["r3", "0730600000", "Cebu City", "cebu city", "VII", "highly_urbanized_city", 2,
             [123.76, 10.25, 123.93, 10.5]],
            ["r4", "0000000000", "Somewhere", "somewhere", "X", "municipality", 3, [1, 1, 2, 2]]]
    p = work / "coverage.json"
    p.write_text(json.dumps({"extract_date": "2026-12-12", "cities": {"columns": cols, "rows": rows}}),
                 encoding="utf-8")
    return p


def test_areas_from_coverage(work):
    data = areas.from_coverage(_coverage(work))
    ids = [a["id"] for a in data["areas"]]
    assert ids == ["metro-manila", "manila", "paranaque", "cebu-city"]
    mm = data["areas"][0]
    assert mm["kind"] == "region" and mm["bbox"] == [120.9, 14.43, 121.05, 14.6]
    assert data["areas"][2]["name"] == "Parañaque"


def test_committed_area_list():
    """17 Metro Manila LGUs (Tier 1), the Tier 2 highly urbanised cities, and the Metro Manila region."""
    a = areas.load()
    cities = [x for x in a if x["kind"] == "city"]
    assert sum(1 for x in cities if x["tier"] == 1) == 17
    tier2 = {x["id"] for x in cities if x["tier"] == 2}
    assert {"cebu-city", "davao-city", "iloilo-city", "baguio", "bacolod", "cagayan-de-oro"} <= tier2
    assert len({x["id"] for x in a}) == len(a)
    for x in a:
        w, s, e, n = x["bbox"]
        assert 116 < w < e < 127 and 4 < s < n < 22, x["id"]


def test_region_geojson():
    g = areas.region_geojson([{"bbox": [1, 2, 3, 4]}], pad_deg=0.5)
    assert g["geometry"]["type"] == "MultiPolygon"
    assert g["geometry"]["coordinates"][0][0][0] == [0.5, 1.5]


@pytest.mark.parametrize("text,expected", [("cebu city", "cebu-city"), ("lapu-lapu", "lapu-lapu"),
                                           ("las pinas", "las-pinas")])
def test_slug(text, expected):
    assert areas.slug(text) == expected
