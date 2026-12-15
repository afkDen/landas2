"""Rest stops and transit stops (pipeline/places): kinds, step-free state, the columnar file."""
import json
from pathlib import Path

import osmium

from places.build import build
from places.kinds import KINDS, covered, kind_of, step_free

APP = Path(__file__).resolve().parents[2]
OUT = APP / "data" / "build" / "pytest" / "places"

OPL = """
n1 v1 x120.9881 y14.5765 Trailway=station,public_transport=station,train=yes,name=Pedro%20%Gil
n2 v1 x120.9845 y14.5990 Thighway=bus_stop,name=Quiapo%20%Church,shelter=yes,wheelchair=yes
n3 v1 x120.9846 y14.5991 Thighway=bus_stop,public_transport=platform,share_taxi=yes,name=Jeep%20%stop
n4 v1 x120.9850 y14.5995 Tamenity=bench
n5 v1 x120.9851 y14.5996 Tamenity=toilets,toilets:wheelchair=no,wheelchair=yes
n6 v1 x120.9852 y14.5997 Tamenity=drinking_water
n7 v1 x120.9853 y14.5998 Tamenity=shelter,shelter_type=rock_shelter
n8 v1 x120.9854 y14.5999 Tamenity=shelter,shelter_type=gazebo
n9 v1 x120.9855 y14.6000 Tamenity=taxi,taxi=tricycle,name=Toda
n10 v1 x120.9856 y14.6001 Tshop=bakery,name=Not%20%a%20%stop
n20 v1 x120.9860 y14.6010
n21 v1 x120.9862 y14.6010
n22 v1 x120.9862 y14.6012
n23 v1 x120.9860 y14.6012
w100 v1 Tamenity=shelter,shelter_type=public_transport Nn20,n21,n22,n23,n20
n30 v1 x121.0198 y14.6564 Thighway=elevator,wheelchair=yes
""".strip()


def test_kinds_are_plain_and_never_guessed():
    assert kind_of({"railway": "station"}) == "station"
    assert kind_of({"highway": "bus_stop"}) == "bus_stop"
    assert kind_of({"highway": "bus_stop", "name": "UV Express Cubao"}) == "jeepney_stop"
    assert kind_of({"amenity": "bus_station"}) == "terminal"
    assert kind_of({"amenity": "shelter", "shelter_type": "sun_shelter"}) == "shade"
    assert kind_of({"amenity": "shelter"}) == "shelter"
    assert kind_of({"amenity": "shelter", "shelter_type": "field_shelter"}) is None
    assert kind_of({"railway": "platform", "public_transport": "platform", "train": "yes"}) is None
    assert step_free({}, "bench") is None
    assert step_free({"wheelchair": "designated"}, "bus_stop") == "yes"
    assert step_free({"wheelchair": "yes", "toilets:wheelchair": "no"}, "toilets") == "no"
    assert covered({}, "bus_stop") is None
    assert covered({"shelter": "yes"}, "bus_stop") is True


def test_build_writes_a_small_columnar_file():
    OUT.mkdir(parents=True, exist_ok=True)
    opl = OUT / "fixture.opl"
    opl.write_text(OPL + "\n", encoding="utf-8")
    stats = build(str(opl), str(OUT), extract_date="2026-12-12", log=lambda m: None)
    data = json.loads((OUT / "stops.json").read_text(encoding="utf-8"))
    assert data["kinds"] == list(KINDS)
    n = len(data["x"])
    assert all(len(data[c]) == n for c in "ykscnr")
    rows = {data["r"][i]: (KINDS[data["k"][i]], data["s"][i], data["c"][i], data["n"][i]) for i in range(n)}
    assert rows["n1"] == ("station", 0, 0, "Pedro Gil")
    assert rows["n2"] == ("bus_stop", 1, 1, "Quiapo Church")
    assert rows["n3"][0] == "jeepney_stop"
    assert rows["n5"] == ("toilets", 3, 0, "")
    assert rows["n8"][0] == "shade"
    assert rows["n9"][0] == "terminal"
    assert rows["w100"][0] == "shelter"
    assert "n7" not in rows and "n10" not in rows and "n30" not in rows
    i = data["r"].index("w100")
    assert (data["x"][i], data["y"][i]) == (12098610, 1460110)
    assert stats["stops"] == n == 9
    station = json.loads((OUT / "station-osm.json").read_text(encoding="utf-8"))
    refs = {f["ref"] for f in station["features"]}
    assert {"n1", "n30"} <= refs


def test_opl_reader_available():
    assert osmium.FileProcessor is not None
