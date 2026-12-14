"""Search data (pipeline/search): kinds and Filipino place words, PSGC reading, locating, aliases, shards, budgets."""
import gzip
import json
import shutil
import unicodedata
import zipfile
from pathlib import Path

import pytest

from graph.text import search_key
from search import kinds as K
from search.build import build, shards_for_bbox, tile_bbox
from search.psgc import load as load_psgc
from search.xlsx import read_sheet, sheet_names

APP = Path(__file__).resolve().parents[2]
OUT = APP / "data" / "build" / "pytest" / "search"
CASES = APP / "tests" / "fixtures" / "search" / "normalize-cases.json"
NATIONAL = APP / "data" / "build" / "search" / "stats.json"

# A small hand-written OSM file around Quiapo-Ermita-Malate (real names, approximate real positions). Parañaque's
# name is written with a decomposed ñ (n + U+0303) on purpose: the build must store it NFC.
DECOMPOSED_PARANAQUE = "Parañaque"
OPL = f"""
n1 v1 x120.9842 y14.5995 Tplace=suburb,name=Quiapo
n2 v1 x120.9790 y14.5820 Tplace=suburb,name=Ermita
n3 v1 x120.9850 y14.5700 Tplace=suburb,name=Malate
n4 v1 x120.9830 y14.5900 Tplace=city,name=Manila
n5 v1 x121.0190 y14.4790 Tplace=city,name={DECOMPOSED_PARANAQUE}
n6 v1 x120.9830 y14.4450 Tplace=city,name=Las%20%Piñas
n10 v1 x120.9837 y14.5986 Tamenity=place_of_worship,religion=christian,name=Quiapo%20%Church,alt_name=Minor%20%Basilica%20%of%20%the%20%Black%20%Nazarene
n11 v1 x120.9862 y14.6005 Tbuilding=yes,name=Quinta%20%Market
n12 v1 x120.9905 y14.5735 Tamenity=marketplace,name=San%20%Andres%20%Market,name:tl=Palengke%20%ng%20%San%20%Andres
n13 v1 x120.9881 y14.5765 Trailway=station,public_transport=station,train=yes,name=Pedro%20%Gil
n14 v1 x120.9830 y14.5785 Tamenity=hospital,name=Ospital%20%ng%20%Maynila
n15 v1 x120.9800 y14.5810 Tamenity=townhall,name=Barangay%20%649%20%Hall
n16 v1 x120.9845 y14.5990 Thighway=bus_stop,name=Quiapo%20%Church
n17 v1 x120.9845 y14.5991 Thighway=bus_stop,name=Quiapo%20%Church
n18 v1 x120.9850 y14.5995 Tshop=convenience,name=IOS%20%Marketing%20%Corp.
n20 v1 x120.9930 y14.5600
n21 v1 x120.9935 y14.5650
n22 v1 x120.9940 y14.5700
n23 v1 x120.9945 y14.5750
n30 v1 x120.9880 y14.5960
n31 v1 x120.9890 y14.5960
n32 v1 x120.9890 y14.5970
n33 v1 x120.9880 y14.5970
w100 v1 Thighway=primary,name=Taft%20%Avenue Nn20,n21,n22
w101 v1 Thighway=primary,name=Taft%20%Avenue Nn22,n23
w102 v1 Tamenity=marketplace,name=Quiapo%20%Public%20%Market Nn30,n31,n32,n33,n30
""".strip()

PSGC_CSV = """10-digit PSGC,Name,Correspondence Code,Geographic Level,Old names,City Class,Income,Urban,2024 Population
1300000000,National Capital Region (NCR),130000000,Reg,,,,,14001751
1380600000,City of Manila,133900000,City,,HUC,,,1846513
1380603000,Quiapo,133903000,SubMun,,,,,
1380603001,Barangay 306,133903001,Bgy,,,,U,1000
1380608000,Ermita,133908000,SubMun,,,,,
1380608001,Barangay 649,133908001,Bgy,Barangay 649-A,,,U,2000
1381200000,City of Parañaque,137604000,City,,HUC,,,700000
1381200001,Poblacion (Bgy. 1),137604001,Bgy,,,,U,900
1380200000,City of Las Piñas,137601000,City,,HUC,,,600000
0700000000,Region VII (Central Visayas),070000000,Reg,,,,,
0702200000,Cebu,072200000,Prov,,,,,
0730600000,City of Cebu,072217000,City,,HUC,,,960000
"""


@pytest.fixture(scope="module")
def built():
    shutil.rmtree(OUT, ignore_errors=True)
    OUT.mkdir(parents=True)
    (OUT / "fixture.opl").write_text(OPL + "\n", encoding="utf-8")
    (OUT / "psgc.csv").write_text(PSGC_CSV, encoding="utf-8")
    stats = build(str(OUT / "fixture.opl"), str(OUT / "psgc.csv"), str(OUT), extract_date="2026-12-12", log=lambda m: None)
    gz = json.loads(gzip.decompress((OUT / "search" / "gazetteer.json.gz").read_bytes()))
    shards = {f.name: json.loads(gzip.decompress(f.read_bytes())) for f in (OUT / "search").glob("*-*-*.json.gz")}
    return stats, gz, shards


def rows(body):
    """Decoded rows of a shard or the gazetteer: dicts with absolute coordinates."""
    out, x, y = [], 0, 0
    for i, name in enumerate(body["name"]):
        x += body["x"][i]
        y += body["y"][i]
        out.append({"name": name, "alt": body["alt"][i].split("|") if body["alt"][i] else [],
                    "kind": body["kinds"][body["kind"][i]], "area": body["areas"][body["area"][i]],
                    "lon": x / 1e5, "lat": y / 1e5, "ref": body["ref"][i], "approx": i in body["approx"]})
    return out


def find(rs, name, kind=None):
    return next(r for r in rs if r["name"] == name and (kind is None or r["kind"] == kind))


# --- kinds and place words -------------------------------------------------------------------------------------

def test_filipino_place_words_point_to_kinds():
    w = K.words_table()
    assert "palengke" in w["market"].split() and "tiangge" in w["market"]
    assert "simbahan" in w["church"].split() and "kapilya" in w["church"]
    assert "munisipyo" in w["city_hall"]
    assert "barangay hall" in w["barangay_hall"]
    assert "ospital" in w["hospital"] and "botika" in w["pharmacy"] and "paaralan" in w["school"]


@pytest.mark.parametrize("tags,name,want", [
    ({"amenity": "marketplace"}, "San Andres Market", "market"),
    ({"building": "yes"}, "Quinta Market", "market"),  # a market tagged only as a building
    ({"shop": "convenience"}, "IOS Marketing Corp.", "shop"),  # "Marketing" is not a market
    ({"amenity": "townhall"}, "Barangay 649 Hall", "barangay_hall"),
    ({"amenity": "townhall"}, "Manila City Hall", "city_hall"),
    ({"amenity": "place_of_worship", "religion": "muslim"}, "Golden Mosque", "mosque"),
    ({"railway": "station"}, "Pedro Gil", "station"),
    ({"public_transport": "station", "train": "yes"}, "Recto", "station"),
    ({"highway": "bus_stop"}, "Quiapo Church", "stop"),
    ({"amenity": "parking"}, "Parking", None),
])
def test_kind_of(tags, name, want):
    assert K.kind_of(tags, search_key(name)) == want


# --- PSGC ------------------------------------------------------------------------------------------------------

UNIT = OUT.parent / "search-unit"  # not tmp_path: the system temp folder is not writable on every machine


def test_psgc_csv_levels_parents_and_names():
    UNIT.mkdir(parents=True, exist_ok=True)
    p = UNIT / "psgc.csv"
    p.write_text(PSGC_CSV, encoding="utf-8")
    areas = {a.code: a for a in load_psgc(p)}
    manila, brgy = areas["1380600000"], areas["1380608001"]
    assert (manila.level, manila.display) == ("city", "Manila")
    assert "Manila City" in manila.variants()
    assert brgy.parent == "1380608000" and areas[brgy.parent].level == "district"
    assert "Barangay 649-A" in brgy.variants()  # old names are kept as other names
    assert areas["1300000000"].display == "Metro Manila"
    pob = areas["1381200001"]
    assert pob.display == "Poblacion (Bgy. 1)" and {"Poblacion", "Bgy. 1"} <= set(pob.variants())
    # an independent city sits in its province through the older correspondence code
    assert areas["0730600000"].province == "0702200000"


def test_xlsx_reader_reads_shared_and_inline_strings():
    UNIT.mkdir(parents=True, exist_ok=True)
    p = UNIT / "t.xlsx"
    ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'
    rns = 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
    with zipfile.ZipFile(p, "w") as z:
        z.writestr("xl/workbook.xml", f'<workbook {ns} {rns}><sheets><sheet name="PSGC" sheetId="1" r:id="rId1"/></sheets></workbook>')
        z.writestr("xl/_rels/workbook.xml.rels", '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                   '<Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>')
        z.writestr("xl/sharedStrings.xml", f"<sst {ns}><si><t>Name</t></si><si><t>City of Parañaque</t></si></sst>")
        z.writestr("xl/worksheets/sheet1.xml", f'<worksheet {ns}><sheetData>'
                   '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="inlineStr"><is><t>Level</t></is></c></row>'
                   '<row r="2"><c r="A2" t="s"><v>1</v></c><c r="B2"><v>42</v></c><c r="C2" t="inlineStr"><is><t>City</t></is></c></row>'
                   '</sheetData></worksheet>')
    assert sheet_names(p) == ["PSGC"]
    assert read_sheet(p, "PSGC") == [["Name", "", "Level"], ["City of Parañaque", "42", "City"]]


# --- build -----------------------------------------------------------------------------------------------------

def test_every_name_is_nfc(built):
    _, gz, shards = built
    for body in [gz, *shards.values()]:
        for r in rows(body):
            for n in [r["name"], *r["alt"], r["area"]]:
                assert unicodedata.is_normalized("NFC", n), n
    assert any(r["name"] == "Parañaque" for r in rows(gz))


def test_gazetteer_holds_areas_stations_and_curated_landmarks(built):
    _, gz, _ = built
    rs = rows(gz)
    manila = find(rs, "Manila", "city")
    assert manila["area"] == "Metro Manila" and "City of Manila" in manila["alt"]
    assert find(rs, "Ermita", "district")["area"] == "Manila"
    gil = find(rs, "Pedro Gil", "station")
    assert {"LRT-1 Pedro Gil", "LRT 1 Pedro Gil", "Pedro Gil Station"} <= set(gil["alt"])
    taft = find(rs, "Taft Avenue", "street")
    assert "Taft" in taft["alt"]  # curated alias
    assert set(gz["words"]) == set(K.KINDS) and "palengke" in gz["words"]["market"]
    assert gz["terms"]["brgy"] == "barangay" and "ng" in gz["stopwords"]
    assert all(len(s) == 6 for s in gz["shards"])


def test_shards_hold_places_with_plain_area_labels(built):
    _, gz, shards = built
    rs = [r for body in shards.values() for r in rows(body)]
    # Quiapo Church is a curated landmark, so it moved to the national gazetteer
    church = find(rows(gz), "Quiapo Church", "church")
    assert not [r for r in rs if r["name"] == "Quiapo Church" and r["kind"] == "church"]
    assert church["area"] == "Quiapo, Manila"
    assert "Minor Basilica of the Black Nazarene" in church["alt"]
    assert find(rs, "Quinta Market")["kind"] == "market"
    assert find(rs, "San Andres Market")["alt"] == ["Palengke ng San Andres"]
    assert find(rs, "Quiapo Public Market")["kind"] == "market"  # a closed way, as an area
    assert find(rs, "Barangay 649 Hall")["kind"] == "barangay_hall"
    # two platform points of one stop become one result
    assert len([r for r in rs if r["name"] == "Quiapo Church" and r["kind"] == "stop"]) == 1
    # PSGC barangays without a mapped boundary or place sit at their town, flagged approximate
    b306 = find(rs, "Barangay 306", "barangay")
    assert b306["approx"] and b306["area"] == "Quiapo, Manila"
    # the station and the curated street moved to the gazetteer
    assert not [r for r in rs if r["kind"] == "station"]


def test_stats_and_shard_lookup(built):
    stats, gz, _ = built
    assert stats["total_bytes"] == stats["gazetteer_bytes"] + stats["shard_bytes_total"]
    assert stats["curated"]["stations_found"]["LRT-1"][0][0] == "Pedro Gil"
    keys = shards_for_bbox(gz["shards"], (120.98, 14.59, 120.99, 14.60))
    assert keys and all((OUT / "search" / f"{k}.json.gz").exists() for k in keys)
    w, s, e, n = tile_bbox(8, 215, 120)
    assert w < e and s < n


def test_search_keys_match_the_typescript_side():
    cases = json.loads(CASES.read_text(encoding="utf-8"))["cases"]
    assert len(cases) >= 10
    for c in cases:
        assert search_key(c["input"]) == c["key"], c


@pytest.mark.skipif(not NATIONAL.exists(), reason="national search build not present (python -m search build ...)")
def test_national_build_meets_the_budgets():
    s = json.loads(NATIONAL.read_text(encoding="utf-8"))
    assert s["total_bytes"] <= 60_000_000  # ARCHITECTURE §4.1 budget
    assert s["gazetteer_bytes"] <= 100_000  # the first download before any query
    assert s["shard_bytes_max"] <= 200_000  # one shard on a slow connection
    assert s["curated"]["landmarks_missing"] == [] and s["curated"]["stations_missing"] == {}
    assert s["psgc_located"]["city"]["total"] >= 140
