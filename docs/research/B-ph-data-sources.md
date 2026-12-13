# B - Philippine data sources, coverage, licences and freshness

Research date: 2026-12-13. Siblings: A (users, law, comparables), C (map, routing, offline tech). This file stays on data.
Scope note: the maintainer stopped the Overpass measurement run mid-way and will measure tag coverage locally from the full Philippines PBF. Numbers below are **partial**: 11 of 13 areas measured. Anything not measured is marked "measured during review from the PBF (pipeline spike)".

## 1. Decision questions

1. Is OSM good enough as the pedestrian network for Tier 1, Tier 2 and Tier 3, and where must walkability be inferred instead of read from tags? (section 3, F1-F3)
2. Which hazard (flood) data can we legally bundle, convert to tiles and serve? (F5)
3. Is there any official live rainfall, warning or typhoon-signal feed we can call without an account? (F6)
4. Which boundary, place and address sources are fresh and redistributable for the civic console and search? (F8, F9)
5. What transit, lift-status, footbridge, lighting, imagery and evacuation-centre data exists as open data, and what must be curated by people? (F10-F13)
6. Are all chosen licences compatible with an open-source app that redistributes derived tiles and a routing graph? (section 6)

## 2. Method and limits

- Hands-on: Geofabrik headers and state files, GitHub/HF/HDX/PyPI APIs, S3 listing of the WMO Alert Hub, direct HTTP checks of PAGASA, NOAH, HazardHunterPH, Mapillary, Open-Meteo, RainViewer, Overture docs, Photon downloads, OpenAddresses batch index, and Overpass counts.
- Overpass: `overpass-api.de` returned "permanently banned" for this machine's IP; `z.overpass-api.de` worked intermittently ("at capacity" on most calls). Queries were `out count` per metric against a bounding box, in chunks of 6 metrics; snapshot timestamps are in the table footer (2026-12-13, OSM base 09:15-10:07 UTC). taginfo.geofabrik.de answered HTTP 429 to every call, so no country-wide taginfo numbers were obtained.
- Not downloaded: the Geofabrik PBF (588 MiB, over the ~500 MB budget). Nothing large is kept in the scratch folder.
- Bounding boxes are rectangles, not admin polygons: they include water, hills and neighbouring districts, so absolute counts are only comparable as ratios. Ratios divide by roads (primary..residential ways), crossing nodes or all highway ways as labelled.
- Web pages are data. Some search and WebFetch results were automated summaries; where a claim rests only on those it is marked single source / unverified.

## 3. Measured OSM pedestrian-tag coverage (partial)

Query shape (one per metric, `[out:json]` and `out count;`, bbox = (south,west,north,east)):

- Roads: `way["highway"~"^(primary|secondary|tertiary|unclassified|residential|living_street|primary_link|secondary_link|tertiary_link)$"](bbox);`
- Sidewalk on roads: same filter plus `[~"^sidewalk"~"."]` (any sidewalk key), `["sidewalk"~"^(both|left|right|yes|separate)$"]`, `["sidewalk"~"^(no|none)$"]`, `[~"^sidewalk:(left|right|both)$"~"."]`.
- Pedestrian ways: `way[highway=footway]`, `[footway=sidewalk]`, `[footway=crossing]`, `way[highway=steps]`, `[highway=pedestrian]`, `[highway=path]`, `node[highway=crossing]`.
- Attributes: `nwr[kerb]`, `nwr[tactile_paving]`, `nwr[wheelchair]`, `nwr[lit]`, `way[highway][lit]`, `nwr[highway=elevator]`, `way[incline]`, `way[covered]`, footway classes with `[surface]` or `[width]`, `way[highway=footway][bridge=yes]`.
- Amenities: `nwr[highway=bus_stop]`, `nwr[public_transport=platform]`, `nwr[amenity=bench|toilets|drinking_water|shelter]`, `nwr[opening_hours]`, `nwr[emergency=assembly_point]`, `node[highway=street_lamp]`, `nwr[railway=station]`.

Bounding boxes (S,W,N,E): Taft-Ermita-Malate 14.535,120.980,14.595,121.000; Katipunan 14.628,121.065,14.665,121.085; Cubao 14.612,121.045,14.630,121.065; Makati CBD 14.545,121.010,14.565,121.035; BGC 14.543,121.040,14.560,121.060; Ortigas 14.575,121.055,14.595,121.080; Cebu City core 10.27,123.84,10.37,123.93; Iloilo City 10.68,122.52,10.74,122.60; Baguio 16.38,120.55,16.44,120.62; Bacolod 10.62,122.92,10.72,123.00; Cagayan de Oro 8.44,124.60,8.52,124.69.

**Not obtained: Metro Manila overall, Davao City core, country-wide totals, and the "who is mapping" split (OSM PH community vs HOT vs corporate mappers). All of these: measured during review from the PBF (pipeline spike).**

### Measured counts (partial, 2026-12-13)

| Metric (OSM objects in bbox) | Taft-Ermita-Malate | Katipunan | Cubao | Makati CBD | BGC | Ortigas | Cebu City core | Iloilo City | Baguio | Bacolod | Cagayan de Oro |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Roads primary..residential (ways) | 1977 | 886 | 712 | 1406 | 1023 | 914 | 7619 | 3751 | 3614 | 5939 | 4948 |
| ...with any sidewalk* key | 852 | 323 | 327 | 771 | 690 | 394 | 855 | 455 | 141 | 132 | 254 |
| ...sidewalk=both/left/right/yes/separate | 687 | 229 | 259 | 613 | 361 | 298 | 601 | 344 | 9 | 121 | 207 |
| ...sidewalk=no/none | 141 | 31 | 21 | 23 | 68 | 16 | 55 | 80 | 21 | 9 | 47 |
| ...sidewalk:left/right/both keys | 24 | 63 | 47 | 135 | 267 | 80 | 213 | 31 | 111 | 2 | 0 |
| highway=footway (ways) | 902 | 783 | 191 | 737 | 1049 | 519 | 1833 | 974 | 2870 | 242 | 402 |
| footway=sidewalk (ways) | 113 | 64 | 49 | 182 | 376 | 122 | 293 | 180 | 718 | 6 | 15 |
| footway=crossing (ways) | 215 | 41 | 55 | 291 | 359 | 176 | 496 | 188 | 415 | 31 | 44 |
| highway=crossing (nodes) | 639 | 229 | 213 | 548 | 579 | 490 | 1283 | 499 | 665 | 194 | 207 |
| highway=steps | 136 | 96 | 51 | 112 | 76 | 87 | 111 | 54 | 1131 | 18 | 48 |
| highway=pedestrian | 76 | 20 | 3 | 1 | 66 | 7 | 99 | 230 | 24 | 8 | 31 |
| highway=path | 31 | 52 | 3 | 8 | 59 | 17 | 470 | 104 | 803 | 59 | 329 |
| highway=elevator | 26 | 0 | 9 | 1 | 8 | 0 | 0 | 10 | 10 | 0 | 0 |
| kerb=* (any object) | 141 | 145 | 63 | 433 | 764 | 100 | 97 | 188 | 69 | 27 | 14 |
| tactile_paving=* | 417 | 157 | 115 | 254 | 1052 | 186 | 107 | 43 | 216 | 20 | 29 |
| wheelchair=* | 833 | 309 | 229 | 666 | 1577 | 393 | 252 | 143 | 180 | 45 | 57 |
| lit=* (any object) | 1759 | 478 | 677 | 1450 | 1558 | 712 | 1043 | 816 | 196 | 216 | 396 |
| highway ways with lit=* | 1648 | 462 | 672 | 1425 | 1541 | 680 | 1023 | 805 | 175 | 215 | 330 |
| all highway ways | 5865 | 3183 | 1902 | 3373 | 3006 | 3134 | 17518 | 7658 | 10866 | 8357 | 7913 |
| footway/path/pedestrian/steps with surface=* | 182 | 143 | 53 | 249 | 590 | 150 | 618 | 145 | 2366 | 31 | 167 |
| footway/path/pedestrian with width=* | 36 | 18 | 4 | 4 | 18 | 4 | 20 | 3 | 108 | 7 | 2 |
| ways with incline=* | 82 | 30 | 13 | 69 | 26 | 33 | 52 | 7 | 1076 | 3 | 31 |
| ways with covered=* | 249 | 67 | 75 | 83 | 22 | 111 | 522 | 194 | 322 | 56 | 97 |
| footway + bridge=yes (footbridges) | 21 | 29 | 9 | 26 | 17 | 21 | 49 | 25 | 84 | 6 | 32 |
| highway=bus_stop | 250 | 81 | 119 | 112 | 39 | 36 | 574 | 235 | 267 | 274 | 142 |
| public_transport=platform | 289 | 78 | 131 | 122 | 42 | 39 | 587 | 278 | 230 | 298 | 131 |
| amenity=bench | 233 | 151 | 0 | 9 | 24 | 8 | 25 | 139 | 100 | 1 | 24 |
| amenity=toilets | 58 | 44 | 8 | 11 | 20 | 20 | 42 | 61 | 93 | 16 | 12 |
| amenity=drinking_water | 14 | 13 | 0 | 0 | 0 | 0 | 5 | 3 | 3 | 1 | 5 |
| opening_hours=* | 649 | 157 | 160 | 584 | 245 | 309 | 602 | 376 | 606 | 149 | 186 |
| amenity=shelter | 30 | 34 | 2 | 10 | 4 | 7 | 22 | 45 | 191 | 10 | 19 |
| emergency=assembly_point | 0 | 0 | 0 | 1 | 0 | 2 | 0 | 2 | 0 | 0 | 0 |
| highway=street_lamp | 43 | 357 | 0 | 0 | 10 | 8 | 12 | 0 | 138 | 0 | 5 |
| railway=station | 10 | 4 | 4 | 3 | 2 | 3 | 0 | 0 | 0 | 0 | 0 |
| named shop/amenity objects | 3299 | 1178 | 1214 | 2103 | 1152 | 1173 | 4351 | 2568 | 3559 | 1225 | 1566 |

Derived ratios

| Ratio | Taft-Ermita-Malate | Katipunan | Cubao | Makati CBD | BGC | Ortigas | Cebu City core | Iloilo City | Baguio | Bacolod | Cagayan de Oro |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Roads with any sidewalk key / roads | 43% | 36% | 46% | 55% | 67% | 43% | 11% | 12% | 4% | 2% | 5% |
| Roads with a sidewalk=present value / roads | 35% | 26% | 36% | 44% | 35% | 33% | 8% | 9% | 0% | 2% | 4% |
| Separately mapped sidewalk ways per road way | 0.06 | 0.07 | 0.07 | 0.13 | 0.37 | 0.13 | 0.04 | 0.05 | 0.20 | 0.00 | 0.00 |
| Crossing nodes per road way | 0.32 | 0.26 | 0.30 | 0.39 | 0.57 | 0.54 | 0.17 | 0.13 | 0.18 | 0.03 | 0.04 |
| Ways with lit=* / all highway ways | 28% | 15% | 35% | 42% | 51% | 22% | 6% | 11% | 2% | 3% | 4% |
| Footway-class ways with surface / (footway+steps+ped+path) | 16% | 15% | 21% | 29% | 47% | 24% | 25% | 11% | 49% | 9% | 21% |
| tactile_paving per crossing node | 0.65 | 0.69 | 0.54 | 0.46 | 1.82 | 0.38 | 0.08 | 0.09 | 0.32 | 0.10 | 0.14 |
| kerb=* per crossing node | 0.22 | 0.63 | 0.30 | 0.79 | 1.32 | 0.20 | 0.08 | 0.38 | 0.10 | 0.14 | 0.07 |

Snapshot timestamps: Taft-Ermita-Malate 2026-12-13T09:30:34Z; Katipunan 2026-12-13T09:36:45Z; Cubao 2026-12-13T09:45:55Z; Makati CBD 2026-12-13T09:15:08Z; BGC 2026-12-13T09:22:15Z; Ortigas 2026-12-13T09:53:06Z; Cebu City core 2026-12-13T10:07:16Z; Iloilo City 2026-12-13T10:01:06Z; Baguio 2026-12-13T09:37:47Z; Bacolod 2026-12-13T09:55:06Z; Cagayan de Oro 2026-12-13T09:45:55Z

### What the numbers say

- Metro Manila business districts are well mapped for pedestrians. Sidewalks appear both as tags on roads and as separate `footway=sidewalk` ways: BGC has 0.37 separate sidewalk ways per road way, Makati CBD 0.13, Taft-Ermita-Malate 0.06.
- Sidewalk keys on roads cover 36-67% of road ways in the Manila corridors (Katipunan 36%, Taft 43%, Ortigas 43%, Cubao 46%, Makati 55%, BGC 67%), but only 2-12% in the Tier 2 boxes (Cebu City core 11%, Iloilo 12%, Baguio 4%, Bacolod 2%, Cagayan de Oro 5%).
- `sidewalk=no/none` is rare everywhere (23-141 per Manila corridor), so a missing tag means "unknown", not "no sidewalk" and not "has sidewalk".
- Crossing nodes: 0.26-0.57 per road way in Manila corridors, 0.03-0.18 in Tier 2 boxes. Tactile paving and kerb tags are strongest in BGC (1.82 and 1.32 per crossing node) and weak in Tier 2 (0.08-0.32 tactile; kerb 0.07-0.38).
- Lighting: `lit=*` on 42-51% of highway ways in Makati CBD and BGC, 15-35% in other Manila corridors except Ortigas 22%, and 2-11% in Tier 2 boxes. `highway=street_lamp` nodes are near zero except Katipunan (357) and Baguio (138): lit is a road attribute, not a lamp inventory.
- Surface, width, incline: `surface=*` on 9-49% of footway-class ways; `width=*` on fewer than 110 footway ways in any box (4 in Makati CBD); `incline=*` is common only in Baguio (1,076 ways, a hilly city). Width and incline for hard filters must be derived (DEM, defaults by class) or collected by audits.
- Lifts: `highway=elevator` is 26 in Taft-Ermita-Malate, 8 in BGC, 10 in Baguio and 0-1 in most other boxes; station-level lift status is not in OSM at useful quality.
- `opening_hours` on 150-650 objects per box, against 1,100-4,350 named shops/amenities.
- Rest stops: benches are common in Taft (233) and Katipunan (151) but near zero in Makati CBD (9); drinking water is almost absent (0-14).
- Footbridges (`footway` + `bridge=yes`): 17-29 per Manila corridor, 84 in the Baguio box (includes ordinary bridges).

## 4. Findings

**F1. OSM Philippines extract is large, fresh and needs no key.** Geofabrik `philippines-latest.osm.pbf` is 588 MiB (616,900,722 bytes by Content-Length), last modified 2026-12-13 00:21 UTC with data to 2026-12-12 21:21 UTC; `.osc.gz` change files are listed (state sequence 4998, timestamp 2026-12-12T21:21:21Z). There is no sub-regional extract below country level, so city cuts are ours. Geofabrik also offers experimental Shortbread vector tiles (497 MB) and shapefile/GPKG (1.3-1.4 GB), which we do not need. BBBike has no Philippine city in its pre-built list and custom extracts need an emailed request. Protomaps publishes a daily world PMTiles build (2026-12-13, about 140 GB, version 4.15.2) from which a Philippines extract can be cut, but that basemap schema does not keep footway, kerb, tactile or incline detail.
Consequence: pipeline input is the Geofabrik PBF plus diffs (AC2). Build pedestrian layers with our own tile job; use Protomaps only as an optional basemap source. A run downloads about 600 MB, not each user. Record the extract timestamp (state.txt) on the coverage page.

**F2. Sidewalk tagging is Manila-deep and thin elsewhere, so walkability must be inferred, with confidence labels.** See section 3: Manila business corridors have sidewalk keys on about 36-67% of roads, Tier 2 boxes on 2-12%; even the best area has a third of roads untagged.
Consequence: routing needs three states per segment: mapped sidewalk (high confidence), mapped no-sidewalk, unknown (inferred from road class, urban density and neighbours, low confidence). For the wheelchair profile, unknown must count as unmet for hard limits unless the walker opts in. The coverage page (AC3) must show the share of roads with sidewalk keys per city. Final per-tier numbers come from the PBF measurement.

**F3. Mapper community.** OSM Philippines Inc. is a membership non-profit; weekly WeMap sessions, AlayData events in Metro Manila, the #OSMPHarin2024 party at UP Diliman, and HOT Philippines buildings work in Quezon City with the UP Resilience Institute (single-source search summaries of OSM diaries and wiki pages; wiki.openstreetmap.org refused connections from this machine). No evidence of corporate (Grab) edits in the Philippines was found. A 2025 Mapillary blog post describes an OSM PH advocate capturing micro-scale infrastructure.
Consequence: mapathon partners (AC18) are OSM PH Inc. and UP groups. The per-user split is not in the public PBF (Geofabrik strips user names and changeset IDs), so "who is mapping" cannot be measured from it: the maintainer should treat it as unmeasured.

**F4. OpenSidewalks is the right graph model; its text licence forbids derivatives.** Version 0.3 released 2026-01-27 (0.2: 2024-01-30; 0.1: 2023-08-11). The LICENSE file is Attribution-NoDerivatives 4.0 (GitHub shows NOASSERTION). Core entities are Nodes, Edges and Zones; adjacent entities are Points, Lines, Polygons; fields include incline, width, surface, tactile paving, `crossing:markings`, opening hours; dataset metadata can carry `dataSource` with the ODbL for OSM-derived data. The schema says it is "largely compatible" with OSM data and ships a JOSM preset, mapping guides and a `taginfo.json`. Tooling: `python-osw-validation` 0.5.2 on PyPI (licence field empty; unverified), TDEI portal validation jobs, TaskarCenterAtUW repositories (several GPL-3.0, many NOASSERTION), AccessMapWebapp (NOASSERTION, pushed 2025-06-26). A maintained OSM-to-OSW converter was not located (GitHub search was rate-limited): unverified.
Consequence: use OSW entity and field names as the internal graph vocabulary (edge/node split, crossings as separate edges, kerbs at edge endpoints). Do not copy or modify the spec text into the repo; link to it. Treat TDEI/AccessMap code as study material until its licence is clear.

**F5. Flood hazard: NOAH is the only nationwide flood layer and it is licensed ODbL (mirror evidence).** `bettergovph/project-noah-hazard-maps` on Hugging Face: licence ODbL (dataset card and `NOAH_License.pdf`, which says the downloadable Project NOAH products are ODC-ODbL, redistribution and adaptation allowed with attribution, derivatives under ODbL); created 2026-01-16, last modified 2026-04-11; about 23 GB of province-level shapefile ZIPs (Flood 5/25/100-year, Landslide, Storm Surge SSA1-4); 8,948 downloads. Prebuilt PMTiles: combined 4.8 GB; flood_5yr 486 MB, flood_25yr 563 MB, flood_100yr 969 MB (zoom 0-14, attribute `Var` 1/2/3 = low/medium/high by depth and velocity); landslide 2.7 GB; storm surge about 60-66 MB each. Sample ZIP sizes: Cebu 103 MB, Davao del Sur 75 MB, Benguet 48 MB; `TawiTawi.zip` is empty; a Metro Manila 100-year ZIP exists. Model basis: FLO-2D, 24-hour rainfall per municipality, LiDAR only for 18 major river basins. The official noah.up.edu.ph is a JavaScript app (Mapbox) and a search summary says it is in beta; I could not read a licence statement there, so the licence claim rests on the mirror PDF plus one search summary.
Consequence: use NOAH flood (5/25/100-year) as a static susceptibility layer, not live flood status. Cut per tier (Metro Manila and Tier 2 provinces first) into our own PMTiles under ODbL with attribution to Project NOAH and its contributors, and a UI caveat ("modelled, may be outdated, not current water level"). Active floods come from user reports (AC9). Pin the mirror commit and ask the maintainers to confirm the licence.

**F6. No usable open official live weather feed from PAGASA.** pagasa.dost.gov.ph serves bulletins as web pages (tropical cyclone advisory, weather advisory, flood information) with no documented API, RSS or JSON. The WMO Alert Hub bucket has the prefix `ph-pagasa-en/` but its newest objects are dated 2019-10 (no 2020-2026 keys), so that CAP feed is dead. panahon.gov.ph is a map app calling undocumented `ws.panahon.gov.ph` and `stratosphere.panahon.gov.ph` endpoints with no published terms. Unofficial parsers (npm `pagasa-parser`) scrape the bulletin page. A CGIAR/IRRI report reviews a PAGASA API for agro-advisories (account-based; not verified). FOI requests for PAGASA, MMDA and LTFRB data show up as denied or unpublished. MMDA flood: no public feed found; Pasig-Marikina-Tullahan water levels are on a PAGASA web map that also lists MMDA stations (no export seen).
Consequence: the live rain and typhoon modes must not depend on PAGASA. Use Open-Meteo for rain, treat official warnings as a moderator/area override (already in the spec) plus a "check PAGASA" link-out, and log "owner to ask PAGASA/DOST-ASTI for feed access". No client-side scraping.

**F7. Open-Meteo and RainViewer cover rainfall without a key, with licence limits.** Open-Meteo free API: no key; 10,000 calls/day, 5,000/hour, 600/minute; non-commercial use only; data CC BY 4.0 with attribution; server code AGPL-3.0 and self-hostable. A Manila call returned `minutely_15` precipitation, but the docs list native 15-minute models only for regions in Europe and North America, so the PH 15-minute series is most likely interpolated from hourly global models, not a radar nowcast (inference, medium confidence). RainViewer: public Weather Maps API, no key, free for personal, educational and small community use, attribution mandatory, no SLA, 5-minute refresh; a z6 tile fetch returned HTTP 200 (1.4 KB, no rain visible), so PH radar coverage is not proven.
Consequence: call Open-Meteo from our backend (coarse grid, cached 15 minutes) so users' positions are not sent to a third party and per-IP limits are not hit. State "non-commercial" in the README or self-host. RainViewer is an optional radar overlay later.

**F8. Boundaries: COD-AB geometry with PSGC codes via the faeldon releases.** HDX/OCHA "Philippines - Subnational Administrative Boundaries": CC BY-IGO, modified 2026-12-08, data period 2018-03-26 to 2024-04-01, admin 0-4 (barangay), SHP 114 MB, GeoJSON 116 MB, prepared by OCHA from NAMRIA and PSA shapes; the current files follow the PSGC of late 2023. `faeldon/philippines-psgc-shapefiles` (MIT code, CC BY-IGO geometry) v1.0.1 released 2026-11-07, updated to PSGC 3Q 2026 with documented edits (some new barangays plotted from law text and marked approximated); barangay shapefile ZIP 200 MB, CSV 3.4 MB. `faeldon/philippines-json-maps` (MIT, pushed 2026-12-07), PSGC 3Q 2026: TopoJSON low 3.8 MB, medium 5.8 MB, high 23.6 MB; GeoJSON high 93.8 MB. `altcoder/philippines-psgc-shapefiles` is archived at 4Q 2023. PSA's PSGC page returned HTTP 403 to scripted fetches, so PSGC tables come through faeldon (which records PSA source URLs and checksums). The brief's note that FOI requests for official shapefiles were declined was not independently verified.
Consequence: ship the faeldon TopoJSON (medium) and PSGC CSV for jurisdiction codes and search names; attribute "OCHA, NAMRIA, PSA (CC BY-IGO)"; show new barangays as approximate where marked. Add a build check against `manifest.json` ("2026-3q").

**F9. Places and search: OSM first, Overture optional, no address dataset.** Overture's latest release is 2026-11-18.0 (STAC). Places licences by provider: CDLA Permissive 2.0 (Meta, Microsoft), Apache 2.0 (Foursquare), CC0 (AllThePlaces); Transportation and Base themes are ODbL (WebFetch summary of the attribution page). The page does not mention the Philippines; PH place counts and quality were not measured here (measured during review in a spike if wanted). OpenAddresses: the batch index (5,350 jobs, 73 country prefixes) has no `ph` source. Photon prebuilt Philippines database `photon-db-ph-250720.tar.bz2`, 350 MB, dated July 2025 (17 months old, ODbL) at download1.graphhopper.com. Nominatim's public policy: absolute maximum 1 request/second, periodic app requests count as bulk and are discouraged; no autocomplete. `name:tl` coverage: measured during review from the PBF (pipeline spike). PSGC supplies official barangay names; informal names ("Taft", "Cubao", "EDSA") need OSM names plus a small curated alias table.
Consequence: build our own search index from OSM names (`name`, `name:tl`, `alt_name`) plus PSGC names, shipped per area for offline (AC4). Keep Overture Places as an optional, separately licensed table behind a flag until a spike shows PH value. Use the Photon PH dump for prototyping only. The public Nominatim/Photon servers are not production dependencies.

**F10. Transit: no open, current, redistributable GTFS for Metro Manila.** `sakayph/gtfs` (pushed 2023-07-27): GTFS for jeepney, bus and train released by DOTC for the 2013 Philippine Transit App Challenge; routes.txt has 1,717 data rows and stops.txt 4,858; its licence is the DOTC "Developer License Agreement and Terms of Use" (limited, non-exclusive, non-assignable, revocable). Government route datasets (LTFRB, DOTr) appear only as FOI requests. OSM has jeepney/UV Express route relations for Metro Manila (OSM wiki page exists but I could not open it; count: measured during review from the PBF). Cebu BRT: partial operations began 2026-03-13 with 3 stations; remaining 13 stations targeted for 2028; the World Bank flagged completion risk (news). EDSA Busway: 23 stations, 18 operational elevators at six stations (May 2025), steep-ramp criticism, three stations rehabilitated October 2026 with tactile paving (news). PNR/NSCR: no confirmed 2026 service status found.
Consequence: v1.0 does stop and station awareness only: OSM `highway=bus_stop`, `public_transport=platform`, `railway=station` (counts in section 3) plus a hand-curated station dataset for LRT-1, LRT-2, MRT-3 and, where possible, the EDSA Busway and Cebu BRT. Do not bundle the DOTC GTFS. Default stop step-free status to unknown.

**F11. Rail lift status is manual data.** LRTA publishes the LRT-2 list of elevators and escalators under maintenance as images (post dated 2026-07-14, two images without alt text; not machine-readable). MRT-3 outages arrive as DOTr advisories in the news (July and August 2026; Kamuning, Buendia, Magallanes, Guadalupe, Boni and Shaw Boulevard affected during heavy rain). No LRT-1 (LRMC) machine-readable lift feed was found, and no official open station facility table.
Consequence: the station page model (AC17) is curated by volunteers and venue managers with "last confirmed" dates and the Unknown fallback already in the spec. Seed from OSM station tags and a manual survey; moderators may transcribe LRTA image lists with a source link. Owner action: introductions to LRTA, LRMC, DOTr.

**F12. Footbridges, lighting, night.** MMDA reported 107 footbridges built as of December 2017 (Inquirer) and 133 by June 2023 (Wikiwand summary); MMDA FOI releases exist (for example pedestrian counts on new EDSA footbridges 2019-2023) but no open inventory file was found. OSM holds footbridges as `footway`+`bridge=yes`. No LGU streetlight inventory is published (a DOE FOI request on LGU solar streetlights suggests it must be requested). VIIRS Nighttime Lights (Earth Observation Group): many products under CC BY 4.0, 15 arc-second grid (about 500 m), monthly composites limited by cloud cover in the tropics. A search summary of the OSM Philippines data-import page says Philippine "public domain" government data can exclude commercial use, so LGU imports need case-by-case permission (single source, wiki unreachable).
Consequence: night routing uses OSM `lit=*` plus open places from `opening_hours`, and shows "lighting unknown" for most of Tier 2 and 3 (lit on 2-11% of ways). VIIRS at 500 m cannot say which sidewalk is lit: at most a coarse prior later, never a per-segment value. No LGU imports without written permission and an OSM import plan.

**F13. Mapillary and evacuation centres.** Mapillary: user content under CC BY-SA (Terms of Use); `graph.mapillary.com` returned "Invalid OAuth 2.0 Access Token" and `tiles.mapillary.com` HTTP 403 without a token; tokens come from a developer account (we cannot create one). PH coverage is uneven (a 2025 ISPRS paper finds Google Street View more consistent in Metro Manila); counts were not measurable without a token. Evacuation centres: no open national list; DSWD/OCD master lists appear only as FOI requests; a 2019 ISPRS study says no centralised database of Metro Manila ECs exists; HDX has old sets (Typhoon Ruby 2015 CC BY-IGO; Washi 2015; Zamboanga 2013); OSM has `amenity=shelter` (2-191 per box, mostly bus shelters in practice) and `emergency=assembly_point` (0-2 per box); the PhilAWARE data model on the OSM wiki defines evacuation-centre tagging (single source).
Consequence: Mapillary is "use later with an owner-created token", as a separate CC BY-SA layer that never merges into ODbL tables. Typhoon-mode evacuation: v1.0 shows OSM assembly points and has an LGU-curated import path (source and date on every centre); the maintainer or LGUs must supply official lists.

**F14. Government portals are not a data source today.** data.gov.ph loads a page titled "Open Data Philippines" with no readable catalogue from a scripted fetch; geoportal.gov.ph (NAMRIA) is a map app listing WMS layers (Flood Hazard 1:10,000, Safe Open Spaces NCR, Active Faults) with no licence text found (`/terms` and `/about` return 404); HazardHunterPH (GeoRiskPH) says all rights are reserved and forbids republishing, copying or redistributing, with advanced features for partner accounts only; philgis.org, gisserver.namria.gov.ph, philgeos.gov.ph and opendata.dost.gov.ph did not connect; mgb.gov.ph returned 403 to scripts.
Consequence: no v1.0 feature may depend on NAMRIA, MGB or GeoRisk data. Offer link-outs ("check HazardHunterPH"). Ask the maintainer whether to request written permission for the 1:10,000 flood WMS later.

## 5. Source catalogue

Verdict: use / use later / reject. Access "none" means no key or account. Sizes as of 2026-12-13.

| # | Source | URL | Licence (as found) | Freshness | Coverage | Size | Access | Verdict |
|---|---|---|---|---|---|---|---|---|
| 1 | Geofabrik PH PBF | https://download.geofabrik.de/asia/philippines-latest.osm.pbf | ODbL 1.0 (OSM) | modified 2026-12-13 00:21Z; data to 2026-12-12 21:21Z | whole PH | 588 MiB | none | **use** (pipeline input) |
| 2 | Geofabrik change files | https://download.geofabrik.de/asia/philippines-updates/ | ODbL | seq 4998, 2026-12-12 21:21Z | whole PH | small per diff | none | **use** (refresh) |
| 3 | Geofabrik Shortbread tiles | https://download.geofabrik.de/asia/philippines.html | ODbL; "experimental" | 5 h before check | PH | 497 MB | none | reject (own tiles for pedestrian tags) |
| 4 | Geofabrik shp/gpkg | same page | ODbL | 5 h before check | PH | 1.3 / 1.4 GB | none | reject (redundant) |
| 5 | Protomaps daily planet | https://build.protomaps.com/ | ODbL data; schema 4.15.2 | 2026-12-13 | world | about 140 GB | none | use later (basemap only) |
| 6 | BBBike extracts | https://download.bbbike.org/osm/bbbike/ | ODbL | n/a | no PH city; custom needs email | - | email | reject |
| 7 | Overpass public API | https://z.overpass-api.de/api/interpreter | ODbL | minutes | any bbox | - | none; our IP banned on the main host; "at capacity" | reject for pipeline (ad hoc only) |
| 8 | taginfo Geofabrik PH | https://taginfo.geofabrik.de/asia:philippines/ | ODbL | n/a | PH | - | none; HTTP 429 to us | use later (unverified) |
| 9 | HOT exports on HDX | https://data.humdata.org/dataset/hotosm_phl_roads | ODC-ODbL | 2026-12-03 | PH roads and others | roads GPKG 317 MB, PMTiles 166 MB | none | reject (no pedestrian detail; redundant) |
| 10 | OpenSidewalks Schema 0.3 | https://github.com/OpenSidewalks/OpenSidewalks-Schema | CC BY-ND 4.0 (spec); data ODbL if OSM-derived | 0.3 on 2026-01-27 | schema | small | none | **use** (model, link only) |
| 11 | python-osw-validation | https://pypi.org/project/python-osw-validation/ | not stated | 0.5.2 | validator | small | none | use later (licence check) |
| 12 | TDEI / AccessMap code | https://github.com/TaskarCenterAtUW | mixed GPL-3.0 / NOASSERTION | pushes to 2026-12 | tools | - | none | use later (study) |
| 13 | NOAH hazard maps (HF mirror) | https://huggingface.co/datasets/bettergovph/project-noah-hazard-maps | ODbL (card and NOAH_License.pdf) | modified 2026-04-11 | 81 provinces; flood 5/25/100-year | about 23 GB SHP; PMTiles 4.8 GB (flood 0.49/0.56/0.97 GB) | none | **use** (cut per tier) |
| 14 | NOAH official site | https://noah.up.edu.ph | not found on page (SPA, beta) | unknown | PH | - | none | use later (confirm licence) |
| 15 | HazardHunterPH / GeoRiskPH | https://hazardhunter.georisk.gov.ph | all rights reserved; no republish | unknown | PH | - | basic none; advanced partner account | reject (link-out only) |
| 16 | NAMRIA Geoportal | https://www.geoportal.gov.ph | not found | unknown | WMS incl. flood 1:10,000 | - | none (viewer) | use later (permission needed) |
| 17 | MGB geohazard | https://mgb.gov.ph | not checked (403) | unknown | PH | - | unknown | reject for now (unverified) |
| 18 | PAGASA website | https://pagasa.dost.gov.ph | no open licence seen | live | PH | - | none, no API | reject (scraping) |
| 19 | WMO Alert Hub ph-pagasa-en | https://alert-hub.s3.amazonaws.com/?prefix=ph-pagasa-en/ | terms not opened | last object 2019-10 | PH | - | none | reject (dead) |
| 20 | panahon.gov.ph | https://www.panahon.gov.ph | not stated | live | PH | - | undocumented endpoints | reject until permission |
| 21 | pagasa-parser (npm) | https://npmjs.com/package/pagasa-parser | not verified | unknown | scraper | - | none | reject (fragile) |
| 22 | PAGASA/MMDA water-level map | https://pasig-marikina-tullahanffws.pagasa.dost.gov.ph/water/map.do | not stated | live | Pasig-Marikina-Tullahan | - | none, no export seen | use later (link-out) |
| 23 | Open-Meteo | https://api.open-meteo.com | data CC BY 4.0; free API non-commercial; code AGPL-3.0 | live; PH 15-min likely interpolated | global | JSON | none | **use** (rain forecast) |
| 24 | RainViewer | https://api.rainviewer.com/public/weather-maps.json | free for personal, educational, small community use; attribution | 5-min | radar; PH coverage not proven | tiles | none | use later |
| 25 | HDX COD-AB PHL | https://data.humdata.org/dataset/cod-ab-phl | CC BY-IGO | modified 2026-12-08; data to 2024-04 | admin 0-4 | SHP 114 MB; GeoJSON 116 MB | none | **use** (upstream) |
| 26 | faeldon psgc-shapefiles | https://github.com/faeldon/philippines-psgc-shapefiles | MIT code; data CC BY-IGO | v1.0.1 2026-11-07 (PSGC 3Q 2026) | admin 0-4 | brgy ZIP 200 MB | none | **use** (build) |
| 27 | faeldon json-maps | https://github.com/faeldon/philippines-json-maps | MIT code; data CC BY-IGO | 3Q 2026; pushed 2026-12-07 | admin 0-4 | topo 3.8 / 5.8 / 23.6 MB | none | **use** (app boundaries) |
| 28 | altcoder shapefiles | https://github.com/altcoder/philippines-psgc-shapefiles | MIT | 4Q 2023, archived | admin | 3.3 GB (LFS) | none | reject (superseded) |
| 29 | geoBoundaries | https://github.com/wmgeolab/geoBoundaries | NOASSERTION on GitHub | pushed 2026-11-23 | global | - | none | reject (not needed) |
| 30 | PSA PSGC | https://psa.gov.ph/classification/psgc | not verified (403) | quarterly | codes | - | none | use via faeldon |
| 31 | Overture Places | https://docs.overturemaps.org | CDLA Permissive 2.0 / Apache 2.0 / CC0 by provider | release 2026-11-18.0 | PH counts not measured | Parquet | none | use later (enrichment) |
| 32 | Overture Transportation/Base | same | ODbL | 2026-11-18.0 | PH | - | none | reject (duplicates OSM) |
| 33 | OpenAddresses | https://batch.openaddresses.io | per source | live | no PH source in 5,350 jobs | - | none | reject |
| 34 | Photon PH DB | https://download1.graphhopper.com/public/extracts/by-country-code/ph/ | ODbL | 2025-07-20 (stale) | PH | 350 MB | none | use later (prototype) |
| 35 | Nominatim public | https://nominatim.openstreetmap.org | ODbL; policy 1 req/s | live | PH | - | none | reject for production |
| 36 | OSM names and POIs (from #1) | from #1 | ODbL | as #1 | PH | - | none | **use** (search) |
| 37 | Sakay.ph / DOTC GTFS | https://github.com/sakayph/gtfs | DOTC Developer License (limited, revocable); repo NOASSERTION | data 2013, pushed 2023-07 | Metro Manila, 1,717 routes / 4,858 stops | about 5 MB | none | reject (licence, age) |
| 38 | OSM jeepney/UV route relations | OSM wiki Metro_Manila/Jeepney_and_UV_Express_routes | ODbL | live | Metro Manila (count unmeasured) | - | none | use later (measure first) |
| 39 | LRTA/DOTr/LRMC lift status | https://www.lrta.gov.ph/12036-2/ | not stated; images | 2026-07-14 post | LRT-2 | images | none | reject (manual curation) |
| 40 | MMDA footbridges | foi.gov.ph (titles only) | none published | 2017/2023 counts | EDSA etc. | no file | FOI | reject (OSM instead) |
| 41 | VIIRS Nighttime Lights | https://eogdata.mines.edu/products/vnl/ | CC BY 4.0 for many products | monthly/annual | world, about 500 m | rasters | not checked | reject as lighting proxy |
| 42 | Mapillary API | https://www.mapillary.com/developer/api-documentation | CC BY-SA (Terms of Use) | live | uneven in PH | - | token from developer account | use later (owner account) |
| 43 | Evacuation centres | FOI / HDX / OSM | HDX sets CC BY-IGO (2015); others none | 2013-2015 | partial | small | none | reject official; use OSM only |
| 44 | data.gov.ph | https://data.gov.ph | not found | unknown | catalogue not readable | - | none | reject for now |
| 45 | OSMF Produced Work guideline | https://osmfoundation.org/wiki/Licence/Community_Guidelines/Produced_Work_-_Guideline | n/a | - | - | - | - | reference |

## 6. Licence compatibility with an open-source app that serves derived tiles

| Licence | Obligation | Fit for LANDAS |
|---|---|---|
| ODbL 1.0 (OSM, NOAH, HOT, Photon) | Attribution; share-alike on derivative databases; a produced work (map image) requires the underlying database to be published (as read in the OSMF guideline) | Compatible: repo, pipeline, routing graph and tiles are open. Keep ODbL datasets in separate, labelled layers. User-report content stays outside the OSM-derived database. |
| CC BY-IGO 3.0 (COD-AB boundaries) | Attribution with IGO terms | Compatible as a separate attributed layer; mixing into an ODbL database is generally accepted for CC BY, flag for legal review. |
| CC BY 4.0 (Open-Meteo data, VIIRS) | Attribution | Compatible. Open-Meteo's free API is non-commercial only. |
| CDLA Permissive 2.0 / Apache 2.0 / CC0 (Overture Places) | Notice for CDLA and Apache | Compatible; keep as a separate table. |
| CC BY-SA 4.0 (Mapillary content) | Share-alike on adaptations | Not combinable into ODbL tables; separate layer under CC BY-SA, or do not redistribute. |
| CC BY-ND 4.0 (OpenSidewalks text) | No derivatives of the spec text | Implement the schema; do not publish a modified copy of the spec. |
| MIT (faeldon code) | Notice | Compatible. |
| DOTC Developer License; HazardHunterPH terms | Limited and revocable / no redistribution | Not compatible with open redistribution. |

This is a research reading of licence texts, not legal advice; track A owns the legal review.

## 7. Evidence table

| Claim | Source | Date | Confidence |
|---|---|---|---|
| PH PBF is 588 MiB, data to 2026-12-12 21:21Z, change files published | download.geofabrik.de/asia/philippines.html; HEAD request; philippines-updates/state.txt | 2026-12-13 | high |
| Geofabrik strips user names and changeset IDs from public extracts | same page text | 2026-12-13 | high |
| Public Overpass is unusable for automated work (IP ban on overpass-api.de; capacity errors) | own calls | 2026-12-13 | high |
| Sidewalk key coverage on roads 36-67% in Manila corridors, 2-12% in Tier 2 boxes | Overpass counts, section 3 | 2026-12-13 | medium (bbox sampling, partial) |
| OpenSidewalks 0.3 released 2026-01-27; LICENSE file is CC BY-ND 4.0 | GitHub README table and LICENSE | 2026-12-13 | high |
| NOAH data is ODbL; 5/25/100-year flood; PMTiles sizes | HF dataset card, NOAH_License.pdf, HF API | modified 2026-04-11; read 2026-12-13 | medium-high (mirror only) |
| NOAH hazard class uses depth and velocity; FLO-2D; LiDAR for 18 basins only | HF card | 2026-12-13 | medium (single source) |
| WMO Alert Hub PAGASA CAP feed ends 2019-10 | S3 listing of the alert-hub bucket | 2026-12-13 | high |
| No PAGASA open API/RSS found | pagasa.dost.gov.ph, panahon.gov.ph source, web search | 2026-12-13 | medium (absence of evidence) |
| Open-Meteo free tier limits and non-commercial condition | open-meteo.com/en/terms | 2026-12-13 | high |
| Open-Meteo native 15-minute data only in some regions | open-meteo.com/en/docs region table | 2026-12-13 | medium (PH inferred) |
| RainViewer free for small community use, attribution required, no key | rainviewer.com/api.html | 2026-12-13 | high |
| COD-AB PHL licence CC BY-IGO, modified 2026-12-08 | HDX CKAN API | 2026-12-13 | high |
| faeldon releases follow PSGC 3Q 2026 | repo README, manifest.json, releases API | 2026-11-07 | high |
| Overture release 2026-11-18.0; Places provider licences | stac.overturemaps.org; docs.overturemaps.org/attribution | 2026-12-13 | medium-high (WebFetch summary) |
| OpenAddresses has no Philippines source | batch.openaddresses.io/api/data (5,350 jobs) | 2026-12-13 | high |
| Photon PH DB 350 MB dated 2025-07 | download1.graphhopper.com listing | 2026-12-13 | high |
| Nominatim public policy: 1 req/s, bulk discouraged | operations.osmfoundation.org/policies/nominatim | 2026-12-13 | high |
| DOTC GTFS licence is limited and revocable | LICENSE.md in sakayph/gtfs | 2026-12-13 | high |
| LRT-2 outage list is published as images | lrta.gov.ph/12036-2 (WebFetch) | 2026-07-14 post | medium |
| MRT-3 elevator outages July and August 2026 | news (Tribune, DZRH) via search | 2026-08-09 | medium (news) |
| Cebu BRT partial operations 2026-03-13, 3 stations | Philstar, BusinessWorld via search | 2026-03 | medium |
| EDSA Busway 18 elevators at six stations (May 2025) | news via search | 2025-05 | medium |
| VIIRS VNL 15 arc-second, CC BY 4.0 for many products | eogdata.mines.edu/products/vnl | 2026-12-13 | high |
| Mapillary needs a token; user content CC BY-SA | HTTP 403 test; Mapillary terms | 2026-12-13 | high |
| HazardHunterPH forbids republishing | hazardhunter.georisk.gov.ph/terms-of-use | 2026-12-13 | high |
| PH gov "public domain" may exclude commercial use | OSM wiki Philippines/Data_import via search summary | unknown | low (single, unopened) |
| No national evacuation-centre database; lists outdated | ISPRS 2019 via search summary; FOI listings | 2019 | medium-low |

## 8. Rejected or deferred sources (with why)

DOTC/Sakay GTFS (revocable licence, 2013 data); HazardHunterPH (no redistribution); PAGASA scrapers and the WMO CAP feed (dead since 2019); panahon.gov.ph undocumented endpoints; BBBike (no PH city); public Overpass and Nominatim as production dependencies; HOT roads exports (redundant); altcoder shapefiles (superseded); geoBoundaries and Overture Transportation (redundant); OpenAddresses (no PH data); VIIRS as a per-segment lighting proxy (500 m); LGU streetlight data and MMDA footbridge inventory (not published); official evacuation lists (FOI only).

## 9. Open risks and unknowns

1. Coverage numbers are partial. Missing: Metro Manila overall, Davao City core, country totals, `name:tl`, jeepney route relations, contributor split: measured during review from the PBF (pipeline spike). The contributor split needs per-object user data that Geofabrik public extracts do not carry.
2. NOAH licence rests on the mirror and one search summary. Settle: email Project NOAH or read the site's download page in a browser.
3. Open-Meteo is non-commercial and its PH 15-minute series is probably interpolated. Settle: spike comparing it with a RainViewer frame during a rain event; plan self-hosting.
4. No official warning or typhoon-signal feed. Settle: owner asks PAGASA/DOST-ASTI for access; until then moderators set the area override.
5. Mapillary needs a token (owner account) and PH coverage is unmeasured.
6. Overture Places value in the Philippines is unmeasured. Settle: one Parquet spike on a bounding box.
7. CC BY-IGO into ODbL, and CC BY-SA (Mapillary) separation, need track A's legal read.
8. Station and lift data are manual; no machine-readable official source. Settle: owner introductions to LRTA, LRMC, DOTr.
9. wiki.openstreetmap.org was unreachable from this machine, so several community claims are single-source search summaries.
10. Overpass counts use rectangular boxes with water and hills (Baguio, Cebu, Taft): use ratios, not absolute counts.
