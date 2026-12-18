"""Venue opening hours propagation, uncertain pass-through gap handling, and accessible station entrances."""
import json
import shutil
from pathlib import Path

import pytest

from graph import attrs as A
from graph.build import build as build_graph
from graph.fmt import decode
from places.build import build as build_places
from places.kinds import KINDS

FIX_OUT = Path(__file__).resolve().parents[2] / "data" / "build" / "pytest" / "venues"


def _fresh(name: str) -> Path:
    d = FIX_OUT / name
    shutil.rmtree(d, ignore_errors=True)
    d.mkdir(parents=True)
    return d


def _build_opl(name: str, opl: str):
    work = _fresh(name)
    src = work / "fixture.opl"
    src.write_text(opl.strip() + "\n", encoding="utf-8")
    out = work / "out"
    build_graph(str(src), out, extract_date=20261212, coverage=False, log=lambda m: None)
    tiles = {
        (int(f.parent.parent.name), int(f.parent.name), int(f.stem)): decode(f.read_bytes())
        for f in (out / "graph").glob("*/*/*.bin")
    }
    return src, out, tiles


def _way_attrs(tiles, way_id: int) -> list[A.Attr]:
    seen: set[int] = set()
    out: list[A.Attr] = []
    for t in tiles.values():
        for e in t.edges:
            if e[5] == way_id and e[6] not in seen:
                seen.add(e[6])
                out.append(t.attrs[e[3]])
    assert out, f"no edges found for way {way_id}"
    return out


def _node_attr(tiles, lon: float, lat: float) -> A.Attr | None:
    tx, ty = round(lon * 1e7), round(lat * 1e7)
    for t in tiles.values():
        for n in t.nodes[:t.internal_count]:
            if (n[0], n[1]) == (tx, ty):
                return None if n[2] < 0 else t.attrs[n[2]]
    raise KeyError((lon, lat))


# ---- 1. Closed mall & nested venue precedence ---------------------------------------------------------------------

MALL_OPL = """
n1 v1 x121.0000 y14.5500
n2 v1 x121.0040 y14.5500
n3 v1 x121.0040 y14.5540
n4 v1 x121.0000 y14.5540
n10 v1 x120.9990 y14.5520
n11 v1 x121.0000 y14.5520 Tentrance=yes,wheelchair=yes,automatic_door=yes,door=sliding,kerb=flush
n12 v1 x121.0010 y14.5520
n13 v1 x121.0020 y14.5520
n14 v1 x121.0030 y14.5520
n15 v1 x121.0035 y14.5520
n20 v1 x121.0015 y14.5515
n21 v1 x121.0028 y14.5515
n22 v1 x121.0028 y14.5528
n23 v1 x121.0015 y14.5528
n30 v1 x121.0016 y14.5518
n31 v1 x121.0026 y14.5518
n32 v1 x121.0026 y14.5526
n33 v1 x121.0016 y14.5526
w1 v1 Tshop=mall,name=Center%20%Mall,opening_hours=Mo-Su%20%10:00-21:00 Nn1,n2,n3,n4,n1
w2 v1 Tbuilding=retail,opening_hours=Mo-Su%20%09:00-22:00 Nn20,n21,n22,n23,n20
w3 v1 Tbuilding=commercial Nn30,n31,n32,n33,n30
w10 v1 Thighway=footway Nn10,n11
w11 v1 Thighway=corridor,indoor=yes Nn11,n12
w12 v1 Thighway=corridor,indoor=yes,opening_hours=Mo-Su%20%08:00-23:00 Nn12,n13
w13 v1 Thighway=footway Nn13,n14
w14 v1 Thighway=footway,indoor=no,covered=no Nn14,n15
"""


def test_closed_mall_hours_precedence_and_nested_fallback():
    """Way explicit hours take EXPLICIT provenance; enclosed ways inherit innermost valid venue at INFERRED_HIGH."""
    _, _, tiles = _build_opl("closed_mall", MALL_OPL)

    # Sidewalk outside mall ending at boundary entrance stays outdoor with unknown hours.
    sidewalk = _way_attrs(tiles, 10)[0]
    assert sidewalk.opening_hours is None
    assert sidewalk.structure == A.STRUCTURE["none"]

    # Corridor inside mall without own hours inherits mall hours with INFERRED_HIGH provenance.
    corridor = _way_attrs(tiles, 11)[0]
    assert corridor.opening_hours == "Mo-Su 10:00-21:00"
    assert A.prov_of(corridor.provenance, "opening_hours") == A.INFERRED_HIGH
    assert corridor.structure == A.STRUCTURE["indoor"]
    assert corridor.covered == A.COVERED["yes"]

    # Corridor inside nested retail wing with explicit way hours keeps EXPLICIT (0) provenance.
    explicit_way = _way_attrs(tiles, 12)[0]
    assert explicit_way.opening_hours == "Mo-Su 08:00-23:00"
    assert A.prov_of(explicit_way.provenance, "opening_hours") == A.EXPLICIT

    # Footway inside nested commercial wing (no hours on wing) inside retail wing (09:00-22:00) inside mall:
    # picks innermost valid venue (retail wing 09:00-22:00) and marks enclosed footprint indoor + covered.
    nested = _way_attrs(tiles, 13)[0]
    assert nested.opening_hours == "Mo-Su 09:00-22:00"
    assert A.prov_of(nested.provenance, "opening_hours") == A.INFERRED_HIGH
    assert nested.structure == A.STRUCTURE["indoor"]
    assert nested.covered == A.COVERED["yes"]
    assert A.prov_of(nested.provenance, "covered") == A.INFERRED_HIGH

    # Open-air courtyard explicitly tagged indoor=no, covered=no stays outdoor (never forced indoor).
    courtyard = _way_attrs(tiles, 14)[0]
    assert courtyard.structure == A.STRUCTURE["none"]
    assert courtyard.covered == A.COVERED["no"]

    # Boundary entrance node without own hours inherits mall hours at INFERRED_HIGH and keeps wheelchair=yes.
    ent = _node_attr(tiles, 121.0000, 14.5520)
    assert ent is not None
    assert ent.opening_hours == "Mo-Su 10:00-21:00"
    assert A.prov_of(ent.provenance, "opening_hours") == A.INFERRED_HIGH
    assert ent.wheelchair == A.WHEELCHAIR["yes"]
    assert ent.kerb == A.KERB["flush"]
    assert ent.barrier == A.BARRIER["none"]


MULTIPOLYGON_VENUE_OPL = """
n1 v1 x121.0100 y14.5600
n2 v1 x121.0140 y14.5600
n3 v1 x121.0140 y14.5640
n4 v1 x121.0100 y14.5640
n10 v1 x121.0110 y14.5620
n11 v1 x121.0130 y14.5620
w1 v1 Nn1,n2,n3,n4,n1
w10 v1 Thighway=corridor,indoor=yes Nn10,n11
r1 v1 Ttype=multipolygon,amenity=marketplace,opening_hours=Mo-Su%20%04:00-20:00 Mw1@outer
"""


def test_multipolygon_relation_venue_propagates_opening_hours():
    """Multipolygon venue relations are collected before propagation so corridors inside inherit hours."""
    _, _, tiles = _build_opl("multipolygon_venue", MULTIPOLYGON_VENUE_OPL)
    corridor = _way_attrs(tiles, 10)[0]
    assert corridor.opening_hours == "Mo-Su 04:00-20:00"
    assert A.prov_of(corridor.provenance, "opening_hours") == A.INFERRED_HIGH


# ---- 2. Uncertain pass-throughs (data gap handling) ---------------------------------------------------------------

UNCERTAIN_PASSTHROUGH_OPL = """
n1 v1 x121.0200 y14.5600
n2 v1 x121.0230 y14.5600
n3 v1 x121.0230 y14.5630
n4 v1 x121.0200 y14.5630
n10 v1 x121.0205 y14.5610
n11 v1 x121.0225 y14.5610
n12 v1 x121.0205 y14.5620
n13 v1 x121.0225 y14.5620
n14 v1 x121.0240 y14.5610
n15 v1 x121.0250 y14.5610
w1 v1 Tshop=mall,building=retail,name=Unmapped%20%Hours%20%Mall Nn1,n2,n3,n4,n1
w10 v1 Thighway=corridor,indoor=yes Nn10,n11
w11 v1 Thighway=footway Nn12,n13
w12 v1 Thighway=footway,tunnel=building_passage Nn14,n15
"""


def test_uncertain_passthrough_preserves_flags_and_unknown_hours():
    """Data gap rule: missing OSM opening_hours on corridor and mall stays unknown (never 24/7).

    Preserving kind=corridor / structure=indoor allows routing passage checks to reject uncertain
    pass-throughs conservatively rather than assuming round-the-clock public access.
    """
    _, _, tiles = _build_opl("uncertain_passthrough", UNCERTAIN_PASSTHROUGH_OPL)

    corridor = _way_attrs(tiles, 10)[0]
    assert corridor.kind == A.K_CORRIDOR
    assert corridor.structure == A.STRUCTURE["indoor"]
    assert corridor.covered == A.COVERED["yes"]
    assert corridor.opening_hours is None
    assert A.prov_of(corridor.provenance, "opening_hours") == A.EXPLICIT

    # Plain footway inside a recorded mall/retail building without opening_hours gets indoor indicator,
    # keeping opening_hours=None so routing flags/blocks it as an uncertain pass-through.
    interior_footway = _way_attrs(tiles, 11)[0]
    assert interior_footway.structure == A.STRUCTURE["indoor"]
    assert interior_footway.covered == A.COVERED["yes"]
    assert interior_footway.opening_hours is None

    # Standalone tunnel=building_passage without opening_hours retains tunnel + covered indicators.
    passage = _way_attrs(tiles, 12)[0]
    assert passage.structure == A.STRUCTURE["tunnel"]
    assert passage.covered == A.COVERED["yes"]
    assert passage.opening_hours is None


# ---- 3. Skywalk (elevated covered bridge) -------------------------------------------------------------------------

SKYWALK_OPL = """
n1 v1 x121.0300 y14.5700
n2 v1 x121.0320 y14.5700
n3 v1 x121.0320 y14.5720
n4 v1 x121.0300 y14.5720
n10 v1 x121.0310 y14.5710
n11 v1 x121.0320 y14.5710
n12 v1 x121.0340 y14.5710
n13 v1 x121.0350 y14.5710
n14 v1 x121.0340 y14.5705
n20 v1 x121.0320 y14.5715
n21 v1 x121.0340 y14.5715
n30 v1 x121.0360 y14.5700
n31 v1 x121.0375 y14.5700
w1 v1 Tshop=mall,name=Connected%20%Mall,opening_hours=Mo-Su%20%10:00-21:00 Nn1,n2,n3,n4,n1
w10 v1 Thighway=corridor,indoor=yes Nn10,n11
w11 v1 Thighway=footway,bridge=yes,layer=1,covered=yes,name=Mall%20%Skywalk Nn11,n12,n13
w12 v1 Thighway=footway,bridge=yes,layer=1,covered=yes,opening_hours=Mo-Su%20%06:00-22:00 Nn20,n21
w13 v1 Thighway=footway,bridge=yes,layer=1,covered=yes,name=Public%20%Footbridge Nn30,n31
w14 v1 Thighway=steps Nn12,n14
"""


def test_skywalk_own_hours_vs_connected_mall_hours_keeps_bridge_and_covered():
    """Elevated skywalks keep structure=bridge and covered=yes; connected mall hours stay INFERRED_HIGH."""
    _, _, tiles = _build_opl("skywalk", SKYWALK_OPL)

    # Skywalk attached to the mall corridor inherits mall hours up to the stair down to the street (n12); the span
    # beyond that stair is reachable without entering the mall, so it keeps no hours.
    connected = [attr for _, attr in sorted(
        {e[6]: t.attrs[e[3]] for t in tiles.values() for e in t.edges if e[5] == 11}.items())]
    assert len(connected) == 2
    for attr in connected:
        assert attr.structure == A.STRUCTURE["bridge"]
        assert attr.covered == A.COVERED["yes"]
    entering, beyond_stair = connected
    assert entering.opening_hours == "Mo-Su 10:00-21:00"
    assert A.prov_of(entering.provenance, "opening_hours") == A.INFERRED_HIGH
    assert beyond_stair.opening_hours is None

    # Skywalk with its own explicit opening_hours overrides connected mall hours with EXPLICIT (0).
    own = _way_attrs(tiles, 12)[0]
    assert own.structure == A.STRUCTURE["bridge"]
    assert own.covered == A.COVERED["yes"]
    assert own.opening_hours == "Mo-Su 06:00-22:00"
    assert A.prov_of(own.provenance, "opening_hours") == A.EXPLICIT

    # Unconnected public footbridge stays unaffected (open, no mall hours).
    public = _way_attrs(tiles, 13)[0]
    assert public.structure == A.STRUCTURE["bridge"]
    assert public.covered == A.COVERED["yes"]
    assert public.opening_hours is None


# ---- 4. Station with accessible, inaccessible, emergency, and unmapped entrances ----------------------------------

STATION_OPL = """
n1 v1 x120.9900 y14.5600
n2 v1 x120.9920 y14.5600
n3 v1 x120.9920 y14.5620
n4 v1 x120.9900 y14.5620
n10 v1 x120.9890 y14.5610
n11 v1 x120.9900 y14.5610 Tentrance=main,wheelchair=yes,automatic_door=yes,door=sliding,kerb=flush,name=South%20%Lift%20%Gate
n12 v1 x120.9910 y14.5610
n13 v1 x120.9920 y14.5610 Tentrance=staircase,wheelchair=no,step_count=18,kerb=raised,name=North%20%Stair%20%Gate
n14 v1 x120.9930 y14.5610
n15 v1 x120.9910 y14.5600 Tentrance=yes,door=hinged,automatic_door=no,width=1.1,opening_hours=Mo-Su%20%05:00-21:30
n16 v1 x120.9910 y14.5590
n17 v1 x120.9910 y14.5620 Tentrance=emergency,name=Fire%20%Exit
n18 v1 x120.9910 y14.5630
n19 v1 x120.9905 y14.5600 Trailway=subway_entrance,access=private
n20 v1 x120.9905 y14.5590
n21 v1 x120.9915 y14.5600 Tentrance=yes,door=revolving
n22 v1 x120.9915 y14.5590
n23 v1 x120.9915 y14.5615 Thighway=elevator,wheelchair=yes
w1 v1 Tbuilding=train_station,railway=station,public_transport=station,train=yes,name=Test%20%Central%20%Station,opening_hours=Mo-Su%20%04:30-22:30 Nn1,n19,n15,n21,n2,n13,n3,n17,n4,n11,n1
w10 v1 Thighway=footway Nn10,n11
w11 v1 Thighway=corridor,indoor=yes Nn11,n12
w12 v1 Thighway=steps,step_count=18 Nn12,n13
w13 v1 Thighway=footway Nn13,n14
w14 v1 Thighway=platform,indoor=yes Nn12,n15
w15 v1 Thighway=footway Nn15,n16
w16 v1 Thighway=corridor,indoor=yes Nn12,n17
w17 v1 Thighway=footway Nn17,n18
w18 v1 Thighway=footway Nn19,n20
w19 v1 Thighway=footway Nn21,n22
"""


def test_station_accessible_and_restricted_entrances_in_graph_and_places():
    """Station entrances preserve wheelchair, step_count, emergency/private access, and hours in graph + station-osm.json.

    Data gap checks:
    - An entrance with missing `wheelchair` tag (n15) stays wheelchair=UNKNOWN (0), never assumed step-free.
    - Confirmed `wheelchair=yes` (n11) stays distinct from unmapped (n15) and `wheelchair=no` (n13).
    """
    src, work, tiles = _build_opl("station_entrances", STATION_OPL)

    # Graph checks:
    # Step-free entrance (n11): wheelchair=yes, kerb=flush, barrier=none, station hours inferred high.
    ent_ok = _node_attr(tiles, 120.9900, 14.5610)
    assert ent_ok is not None
    assert ent_ok.wheelchair == A.WHEELCHAIR["yes"]
    assert ent_ok.kerb == A.KERB["flush"]
    assert ent_ok.barrier == A.BARRIER["none"]
    assert ent_ok.access == A.ACCESS["yes"]
    assert ent_ok.opening_hours == "Mo-Su 04:30-22:30"
    assert A.prov_of(ent_ok.provenance, "opening_hours") == A.INFERRED_HIGH

    # Staircase / wheelchair=no entrance (n13): wheelchair=no, steps=yes, step_count=18, kerb=raised.
    ent_bad = _node_attr(tiles, 120.9920, 14.5610)
    assert ent_bad is not None
    assert ent_bad.wheelchair == A.WHEELCHAIR["no"]
    assert ent_bad.steps == A.YES
    assert ent_bad.step_count == 18
    assert ent_bad.kerb == A.KERB["raised"]

    # Unmapped wheelchair entrance (n15): wheelchair stays UNKNOWN (0), explicit hours win, manual door -> gate + width.
    ent_unk = _node_attr(tiles, 120.9910, 14.5600)
    assert ent_unk is not None
    assert ent_unk.wheelchair == A.UNKNOWN
    assert ent_unk.barrier == A.BARRIER["gate"]
    assert ent_unk.width_cm == 110
    assert ent_unk.opening_hours == "Mo-Su 05:00-21:30"
    assert A.prov_of(ent_unk.provenance, "opening_hours") == A.EXPLICIT

    # Emergency exit (n17) and private subway entrance (n19): access=no so routing avoids them.
    ent_emerg = _node_attr(tiles, 120.9910, 14.5620)
    assert ent_emerg is not None and ent_emerg.access == A.ACCESS["no"]
    ent_priv = _node_attr(tiles, 120.9905, 14.5600)
    assert ent_priv is not None and ent_priv.access == A.ACCESS["no"]

    # Revolving door (n21): barrier=turnstile and inferred wheelchair=no.
    ent_rev = _node_attr(tiles, 120.9915, 14.5600)
    assert ent_rev is not None
    assert ent_rev.barrier == A.BARRIER["turnstile"]
    assert ent_rev.wheelchair == A.WHEELCHAIR["no"]
    assert A.prov_of(ent_rev.provenance, "wheelchair") == A.INFERRED_HIGH

    # Station corridor & platform inherit station hours; step-free corridor stays wheelchair-clear.
    corridor = _way_attrs(tiles, 11)[0]
    assert corridor.opening_hours == "Mo-Su 04:30-22:30"
    assert A.prov_of(corridor.provenance, "opening_hours") == A.INFERRED_HIGH
    assert corridor.wheelchair == A.UNKNOWN
    platform = _way_attrs(tiles, 14)[0]
    assert platform.kind == A.K_PLATFORM
    assert platform.opening_hours == "Mo-Su 04:30-22:30"
    assert A.prov_of(platform.provenance, "opening_hours") == A.INFERRED_HIGH

    # Places output checks: stops.json v1 schema intact + station-osm.json preserves entrance accessibility tags.
    places_dir = work / "places"
    build_places(str(src), str(places_dir), extract_date="2026-12-12", log=lambda m: None)
    stops = json.loads((places_dir / "stops.json").read_text(encoding="utf-8"))
    assert stops["version"] == 1
    assert stops["kinds"] == list(KINDS)
    assert set(stops.keys()) == {"version", "extract_date", "kinds", "x", "y", "k", "s", "c", "n", "r"}

    st_osm = json.loads((places_dir / "station-osm.json").read_text(encoding="utf-8"))
    by_ref = {f["ref"]: f for f in st_osm["features"]}
    assert {"n11", "n13", "n15", "n17", "n19", "n21", "n23", "w1"} <= set(by_ref)

    f11 = by_ref["n11"]["accessibility"]
    assert f11["wheelchair"] == "yes" and f11["step_free"] == "yes" and f11["usable"] is True
    assert f11["door"] == "sliding" and f11["automatic_door"] == "yes" and f11["kerb"] == "flush"
    assert f11["opening_hours"] == "Mo-Su 04:30-22:30" and f11["opening_hours_source"] == "station"

    f13 = by_ref["n13"]["accessibility"]
    assert f13["wheelchair"] == "no" and f13["step_free"] == "no" and f13["step_count"] == 18
    assert f13["kerb"] == "raised"

    f15 = by_ref["n15"]["accessibility"]
    assert f15["wheelchair"] == "unknown" and f15["step_free"] == "unknown"
    assert f15["door"] == "hinged" and f15["automatic_door"] == "no"
    assert f15["opening_hours"] == "Mo-Su 05:00-21:30" and f15["opening_hours_source"] == "explicit"

    assert by_ref["n17"]["accessibility"]["usable"] is False
    assert by_ref["n19"]["accessibility"]["usable"] is False
    assert by_ref["n21"]["accessibility"]["step_free"] == "no"


def test_unmapped_tags_gap_and_invalid_opening_hours():
    """Verify non-schedule placeholders like opening_hours=yes are rejected and unmapped entrances stay unknown."""
    assert A.valid_opening_hours("yes") is None
    assert A.valid_opening_hours("unknown") is None
    assert A.valid_opening_hours("Mo-Su 10:00-21:00") == "Mo-Su 10:00-21:00"
    assert A.valid_opening_hours("24/7") == "24/7"

    unk_ent = A.node_attrs({"entrance": "yes"})
    assert unk_ent is not None
    assert unk_ent.wheelchair == A.UNKNOWN
    assert unk_ent.access == A.ACCESS["yes"]
    assert unk_ent.opening_hours is None

    sub_ent = A.node_attrs({"railway": "subway_entrance", "wheelchair": "limited", "step_count": "6"})
    assert sub_ent is not None
    assert sub_ent.wheelchair == A.WHEELCHAIR["limited"]
    assert sub_ent.steps == A.YES and sub_ent.step_count == 6


CAMPUS_TOURISM_OPL = """
n1 v1 x121.0400 y14.5800
n2 v1 x121.0430 y14.5800
n3 v1 x121.0430 y14.5830
n4 v1 x121.0400 y14.5830
n5 v1 x121.0440 y14.5800
n6 v1 x121.0460 y14.5800
n7 v1 x121.0460 y14.5820
n8 v1 x121.0440 y14.5820
n10 v1 x121.0410 y14.5815
n11 v1 x121.0420 y14.5815
n12 v1 x121.0445 y14.5810
n13 v1 x121.0455 y14.5810
w1 v1 Tamenity=university,opening_hours=Mo-Sa%20%06:00-22:00 Nn1,n2,n3,n4,n1
w2 v1 Ttourism=museum,opening_hours=Tu-Su%20%09:00-18:00 Nn5,n6,n7,n8,n5
w10 v1 Thighway=footway Nn10,n11
w11 v1 Thighway=footway Nn12,n13
"""


def test_campus_and_tourism_venue_hours_do_not_force_outdoor_paths_indoor():
    """Campus and tourism venues propagate hours at INFERRED_HIGH without marking outdoor paths indoor."""
    _, _, tiles = _build_opl("campus_tourism", CAMPUS_TOURISM_OPL)
    campus_path = _way_attrs(tiles, 10)[0]
    assert campus_path.opening_hours == "Mo-Sa 06:00-22:00"
    assert A.prov_of(campus_path.provenance, "opening_hours") == A.INFERRED_HIGH
    assert campus_path.structure == A.STRUCTURE["none"]

    museum_path = _way_attrs(tiles, 11)[0]
    assert museum_path.opening_hours == "Tu-Su 09:00-18:00"
    assert A.prov_of(museum_path.provenance, "opening_hours") == A.INFERRED_HIGH
    assert museum_path.structure == A.STRUCTURE["none"]


EXTRA_VENUES_OPL = """
n1 v1 x121.0500 y14.5900
n2 v1 x121.0520 y14.5900
n3 v1 x121.0520 y14.5920
n4 v1 x121.0500 y14.5920
n5 v1 x121.0530 y14.5900
n6 v1 x121.0550 y14.5900
n7 v1 x121.0550 y14.5920
n8 v1 x121.0530 y14.5920
n10 v1 x121.0505 y14.5910
n11 v1 x121.0515 y14.5910
n12 v1 x121.0535 y14.5910
n13 v1 x121.0545 y14.5910
n14 v1 x121.0560 y14.5910
n15 v1 x121.0570 y14.5910
w1 v1 Tbuilding=hospital,amenity=hospital,opening_hours=24/7 Nn1,n2,n3,n4,n1
w2 v1 Tbuilding=public,opening_hours=Mo-Fr%20%08:00-17:00 Nn5,n6,n7,n8,n5
w10 v1 Thighway=corridor,indoor=yes Nn10,n11
w11 v1 Thighway=footway Nn12,n13
w12 v1 Thighway=corridor,entrance=emergency Nn14,n15
"""


def test_hospital_public_building_and_emergency_corridor_restrictions():
    """Hospital and public buildings propagate hours; emergency corridor way sets access=no."""
    _, _, tiles = _build_opl("extra_venues", EXTRA_VENUES_OPL)
    hosp = _way_attrs(tiles, 10)[0]
    assert hosp.opening_hours == "24/7"
    assert A.prov_of(hosp.provenance, "opening_hours") == A.INFERRED_HIGH

    pub = _way_attrs(tiles, 11)[0]
    assert pub.opening_hours == "Mo-Fr 08:00-17:00"
    assert pub.structure == A.STRUCTURE["indoor"]
    assert A.prov_of(pub.provenance, "opening_hours") == A.INFERRED_HIGH

    emerg_way = _way_attrs(tiles, 12)[0]
    assert emerg_way.access == A.ACCESS["no"]


CONFLICTING_SKYWALK_OPL = """
n1 v1 x121.0600 y14.5700
n2 v1 x121.0610 y14.5700
n3 v1 x121.0610 y14.5720
n4 v1 x121.0600 y14.5720
n5 v1 x121.0640 y14.5700
n6 v1 x121.0650 y14.5700
n7 v1 x121.0650 y14.5720
n8 v1 x121.0640 y14.5720
n10 v1 x121.0605 y14.5710
n11 v1 x121.0610 y14.5710
n12 v1 x121.0620 y14.5710
n13 v1 x121.0630 y14.5710
n14 v1 x121.0640 y14.5710
n15 v1 x121.0645 y14.5710
n20 v1 x121.0620 y14.5705
n21 v1 x121.0630 y14.5705
w1 v1 Tshop=mall,name=West%20%Mall,opening_hours=Mo-Su%20%10:00-21:00 Nn1,n2,n3,n4,n1
w2 v1 Tshop=mall,name=East%20%Mall,opening_hours=Mo-Su%20%06:00-23:00 Nn5,n6,n7,n8,n5
w10 v1 Thighway=corridor,indoor=yes Nn10,n11
w11 v1 Thighway=footway,bridge=yes,layer=1,covered=yes,name=Link%20%Skywalk Nn11,n12,n13,n14
w12 v1 Thighway=corridor,indoor=yes Nn14,n15
w13 v1 Thighway=steps Nn12,n20
w14 v1 Thighway=steps Nn13,n21
"""


def test_skywalk_linking_two_venues_with_different_hours_keeps_span_unknown():
    """A skywalk way linking two venues with different opening_hours does not overwrite untagged middle spans."""
    _, _, tiles = _build_opl("conflicting_skywalk", CONFLICTING_SKYWALK_OPL)

    spans = []
    for t in tiles.values():
        for e in t.edges:
            if e[5] == 11:
                spans.append((e[6], t.attrs[e[3]]))
    spans.sort(key=lambda item: item[0])
    assert len(spans) == 3

    # Spans entering each mall keep that mall's schedule.
    assert spans[0][1].opening_hours == "Mo-Su 10:00-21:00"
    assert spans[2][1].opening_hours == "Mo-Su 06:00-23:00"
    # The middle span, between two stairs to the street, takes neither mall's hours.
    assert spans[1][1].opening_hours is None
