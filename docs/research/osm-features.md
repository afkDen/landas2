# OSM features, walking attributes and map views: what to add, with licences and tile policies

Written 2026-12-16. Measured numbers come from our own extract (`data/raw/philippines-latest.osm.pbf`, Geofabrik file of 2026-12-13, 616,900,722 bytes). Estimates are marked **[E]**. Claims from search summaries I did not read in full are marked **[summary]**. This file builds on, and does not repeat, `B-ph-data-sources.md` (sources, licence compatibility, transit and flood data) and `C-map-routing-offline-tech.md` (tiles, hosting limits, accessible styling).

## 1. Decision questions

1. Which OSM attributes exist in the Philippines in enough quantity to be worth drawing or showing? (Section 3)
2. Which map views can LANDAS offer without breaking offline use, the ODbL, a third party's tile policy or the walker's privacy? (Section 4)
3. In what order, and how, should the views be built? (Section 5)
4. How does a style picker keep base maps, overlays and the walker's needs apart, without overwhelming anyone? (Section 6)
5. How does each new display show "not known" differently from "confirmed"? (Section 7)

## 2. Method and limits

Script: `scripts/research/osm_feature_coverage.py` (pyosmium 4.4.0, one pass over the PBF, 930 s on this machine). Run it from the app root:

```
pipeline/.venv/Scripts/python scripts/research/osm_feature_coverage.py data/raw/philippines-latest.osm.pbf out.json
```

- A way is **walkable** when the app's own `graph.attrs.edge_kind()` returns a kind, so the denominators match what the router sees. Walkable ways: Philippines 1,474,223 (road kinds 1,273,230; dedicated footway-type kinds 200,993); Metro Manila box 162,075 (132,834 road; 29,241 dedicated); Cebu City box 14,605 (12,184; 2,421).
- Regions are lon/lat boxes, not admin polygons (they include water and hills). Metro Manila = W120.90 S14.34 E121.14 N14.79. Cebu City = W123.84 S10.27 E123.93 N10.37 (the "Cebu City core" box of research B). A way belongs to a region by its first node.
- "Road" share denominators include service roads and tracks, so they are lower than research B's primary..residential ratios (e.g. Cebu road sidewalk key: 7.65% here against 11% there). Both are right for their denominator.
- Absolute counts are objects carrying the key (any value). They are an upper bound on usable data: values such as `sidewalk=separate` or `surface=unpaved` count the same as `yes`.
- Not measured: whether the tag is correct, or how old it is. OSM "unknown" is the absence of a tag; a missing tag is never read as "no".

## 3. Attribute coverage (measured) and what the app does with it

Counts: nodes / ways nationally. Shares: tagged walkable ways over the stated population, Philippines, Metro Manila box, Cebu City box. "Use" is read from `pipeline/maptiles/props.py`, `pipeline/graph/attrs.py`, `pipeline/places/kinds.py` and `docs/data-attribution.md`.

| Attribute | National nodes / ways | Share (PH, MM, Cebu) and population | Use today | Verdict |
|---|---|---|---|---|
| `sidewalk`, `sidewalk:*` | 3 / 40,711 | 2.8%, 14.9%, 7.7% of walkable road ways; present-value 2.2%, 11.6%, 7.1%; `no`/`none` 0.6%, 3.2%, 0.6% | graph and tiles (`sidewalk_state`) | used |
| `footway=sidewalk` ways | 0 / 6,782 | MM 2,747, Cebu 293 ways | graph kind `sidewalk` | used |
| `width` | 360 / 39,457 | 1.9%, 3.1%, 0.4% of walkable ways | width plus `est_width` and `maxwidth:physical` | used, very thin data |
| `surface` | 1,138 / 433,711 | 25.0%, 31.5%, 50.9% of walkable ways (dedicated 25.0%, 22.8%, 24.9%) | surface class and state | used |
| `smoothness` | 299 / 31,896 | 1.5%, 2.4%, 1.7% | raw prop only, no state | partly used |
| `incline` | 90 / 5,729 | 0.34%, 0.77%, 0.34% of walkable; 43% of steps ways | per-mille plus state; DEM fills gaps in 3 areas | used |
| `wheelchair` | 14,069 / 10,076 | ways: 0.4%, 2.0%, 0.2%; dedicated ways 2.6%, 10.7%, 0.7%; named places 1.6% (MM 3.1%, Cebu 1.0%); 1,297 relations | graph, tiles, stops and toilets | used on ways and stops; unused on named places and building entrances |
| `kerb` | 5,893 / 192 | 10.9% of crossing nodes nationally (MM 25.7%, Cebu 6.6%) | kerb and state | used |
| `kerb:height` | 154 / 50 | tiny | `kerb_mm` | used, too thin to rely on |
| `tactile_paving` | 7,286 / 5,501 | 17.5% of crossing nodes (MM 33.8%, Cebu 7.4%); 22.0% of crossing ways (MM 30.5%, Cebu 2.2%) | tactile and state | used |
| `crossing=*` | 31,456 / 4,290 | 85.7% of crossing nodes carry a type; 47.9% of crossing ways | graph and tiles | used |
| `crossing:markings` | 16,974 / 2,509 | 47.1% of crossing nodes (MM 47.7%, Cebu 30.7%) | read | used |
| `crossing:signals` | 1,263 / 48 | 3.5% of crossing nodes (MM 7.1%) | read | used |
| `crossing:island` | 2,392 / 329 | 6.6% (MM 7.9%) | `crossing_island` | used |
| `traffic_signals:sound` | 511 / 77 | 1.3% of crossing nodes (MM 2.9%); signal nodes with sound: 30 of 3,426 | `audible` on points | used, almost no data |
| `traffic_signals:vibration` | 474 / 60 | 1.3% (MM 2.8%) | not read | unused |
| `highway=steps` | 66 / 7,212 | 7,011 walkable step ways (MM 2,404, Cebu 107) | kind `steps`, bad state | used |
| `step_count` | 13 / 886 | 12.2% of step ways (MM 4.8%, Cebu 3.7%) | `step_count` | used |
| handrail (`handrail*`) | 130 / 2,111 | 25.9% of step ways (MM 29.8%, Cebu 8.4%) | `handrail` | used |
| `ramp:wheelchair` | 0 / 159 | 2.0% of step ways | `ramp` | used |
| `ramp=*`, `ramp:stroller` | 4 / 483; 0 / 45 | 6.2% of step ways (MM 9.4%) | not read | unused |
| `highway=elevator` | 266 / 22 | MM 154 nodes, Cebu 0 | elevator kind and state | used |
| `conveying=*` (escalators, moving walkways) | 1 / 185 | 2.4% of step ways (MM 4.0%) | `conveying` in graph | partly used (not drawn as its own mark) |
| `lit` | 1,616 / 49,147 | 2.8%, 16.5%, 6.9% of walkable ways (roads 3.0%, 18.8%, 8.1%; dedicated 1.6%, 6.1%, 0.4%) | `lit` and lamp dots | used |
| `highway=street_lamp` | 12,475 / 16 | MM 2,489, Cebu 12 | not read (and must not become `lit`) | unused, correctly |
| `covered` | 1,487 / 12,955 | 0.7%, 2.1%, 3.2% (dedicated 2.0%, 4.8%, 11.8%) | `covered` | used |
| `building=roof` | 36 / 30,649 | MM 4,394 | not read | unused |
| `tunnel=building_passage` | 0 / 1,212 | MM 731 | only as `structure` | partly used |
| `opening_hours` on walkable ways | 21,348 / 5,433 (all objects) | 13 walkable ways nationally | read for access on ways | used; negligible on ways. On named places: 7.2% (MM 10.7%, Cebu 10.1%), already used by `src/modes/opening-hours.ts` |
| `access=*`, `foot=*` | 60,153 / 182,097; 2,304 / 26,976 | access 2.2%, 9.8%, 5.9%; foot 1.3%, 2.5%, 1.7% | edge rules (`edge_kind`) | used |
| `entrance=*` | 11,434 / 17 | MM 3,618, Cebu 100; `wheelchair` on 16.7% of entrance nodes (MM 18.6%, Cebu 13.0%) | stations only (`pipeline/places/build.py`) | partly used |
| `door=*`, `automatic_door` | 2,134 / 1; 90 / 0 | negligible | not read | unused, not worth it |
| `toilets:wheelchair` | 119 / 96 | 14.9% of toilets carry a wheelchair value (MM 16.6%, Cebu 10.3%) | `step_free` for toilets | used |
| `amenity=bench`, `bench=yes` | 2,465 / 101; 475 / 808 | stops with a bench: 16.9% (MM 29.2%, Cebu 4.8%) | rest stops | used |
| `amenity=shelter`, `shelter=yes` | 1,387 / 1,931; 999 / 457 | stops with a shelter: 23.2% (MM 33.2%, Cebu 10.6%) | rest stops, stop cover | used |
| `amenity=drinking_water` | 215 / 3 | MM 55, Cebu 5 | rest stops | used, very thin |
| `natural=tree`, `tree_row` | 287,634 / 3,574 | MM 27,532 trees, Cebu 6,405 | not read (shade comes only from `shelter_type`) | unused |
| `highway=cycleway` | 0 / 647 | 303 walkable (MM 96, Cebu 5) | graph kind `cycleway` | partly used |
| `cycleway*` or `bicycle=designated` | 168 / 12,864 | 0.8%, 3.6%, 3.8% of walkable ways | `cycleway` only to classify | partly used |
| `amenity=bicycle_parking` | 1,085 / 53 | MM 702, Cebu 20 | not read | unused |
| `highway=bus_stop` | 9,370 / 18 | 10,085 stops incl. platforms (MM 4,336, Cebu 578); name 91.9%, network 61.2%, wheelchair 1.7%, tactile 0.6%, `ref` 0.4% | stops layer | used |
| `railway=station/halt` | 81 / 84 | MM 108 | stations | used |
| `railway=subway_entrance` | 65 / 0 | MM 62 | stations and entrances | used |
| `railway=train_station_entrance` | not measured separately | n/a | stations and entrances | used |
| route relations | n/a | 1,633 public-transport route relations: bus 1,423, light_rail 6, subway 2, train 14, share_taxi 78, ferry 109, jeepney 2; 464 route masters; 504 stop areas; `from` and `to` on about 88% of them | none | unused |
| `building=*` | 7,008 / 11,996,149 | 11.99 million building ways | footprints in the base map | used |
| `building:levels` | 343 / 93,541 | 0.78% of buildings (MM 2.0%, Cebu 3.0%); 700 relations | not read | unused |
| `indoor=*`, `level=*` | 2,812 / 4,708; 16,943 / 4,907 | 0.09% and 0.13% of walkable ways | `indoor` only as `structure` | partly used, no indoor maps |

Readings that change the plan:

- **Metro Manila is mapped; the rest is not.** Road sidewalk keys: 14.9% in Metro Manila, 7.7% in Cebu City, 2.8% nationally. Lighting: 16.5% / 6.9% / 2.8%. Tactile paving on crossings: 33.8% / 7.4% / 17.5%. Anything that needs a tag to switch on will be blank outside Metro Manila and a handful of cities.
- **Surface is the best-covered walking attribute** (25% nationally, 51% in Cebu City) because roads carry it. Width (under 2%) and incline (under 1%) are almost empty; incline needs the DEM, width stays "not checked".
- **Trees are the biggest unused dataset**: 287,634 tree nodes nationally, 27,532 in Metro Manila. Shade is a real walking need in a hot country. A tree is a point of evidence for shade, never proof of a shaded path, and an empty area means "not mapped", not "no shade".
- **Public-transport route relations exist and are unused**: 1,423 bus and 78 share-taxi relations. Jeepney routes (the main mode) are nearly absent as relations (2). B's transit research (F10-F13) applies: GTFS and operator data, not OSM, is the likely source for jeepneys.
- **Audible and vibrating crossing signals are nearly absent** (30 of 3,426 signal nodes; 481 crossing nodes). Show them where they exist; say "not known" everywhere else.
- **Elevators and escalators** are few (266 elevator nodes, 185 conveying ways) but exact where mapped, and mostly at stations and footbridges.

## 4. Map views: assessment

Policy dates: each source below was opened on 2026-12-16 unless marked.

| View | Data and Philippine quality | Licence and attribution | Self-host as PMTiles on static hosting | Size and cost | Verdict |
|---|---|---|---|---|---|
| Standard street | Protomaps daily build of OSM (already shipped, z0-14, 446.7 MiB). Roads and buildings good in cities; building footprints 11.99 million ways | ODbL 1.0; "© OpenStreetMap contributors" (already in data-attribution) | Yes, shipped | already inside the 950 MiB site budget | Have it. Keep one hand-built style from our tokens |
| Accessibility / wheelchair | Our pedestrian archive (`ways`, `areas`, `points`) with `<attr>_state` ok/bad, absent = unknown | ODbL | Yes, shipped (163.4 MB) | none extra | Have it; improve the drawing of crossings, steps, ramps and entrances (Section 7) |
| Public transport | Stops and stations shipped from OSM. Route relations: 1,633, bus-heavy, jeepney near zero | ODbL | Yes: route lines as a small layer in an existing archive | **[E]** under 5 MB for 1,633 lines; no new host | Add route lines in the transit overlay. Jeepney needs another source (research B) |
| Cycling | 647 `highway=cycleway` ways, 12,864 ways with cycleway tags, 1,085 bicycle parking nodes (702 in Metro Manila) | ODbL | Yes, as a layer in the pedestrian archive | **[E]** a few MB | Low value for a walking app; later, small overlay, Metro Manila first |
| Walking | Our pedestrian network is the walking map; `footway`, `path`, `pedestrian`, `steps` | ODbL | Yes, shipped | none | This is the default view, not an extra |
| Terrain / elevation | Copernicus GLO-30 (already pinned and used for Manila, Cebu City and Baguio; research B and `docs/data-terrain.md`). Incline tag exists on only 0.34% of walkable ways | Copernicus WorldDEM-30 licence, two notices to keep with derived products (`docs/data-terrain.md`) | Yes: hillshade as raster PMTiles, slope as a classed raster or vector overlay, contours as vector. Mapterhorn publishes terrain as PMTiles, extractable by bounding box with the `pmtiles` CLI; its attribution page lists the licences per dataset (read as summary only) | **[E]** hillshade at z12 for the whole land area is about 3,000 tiles (about 50-90 MB at 15-30 kB each), z13 adds about four times as many. A city area is under 10 MB. Contours at 5 m or 10 m for cities: tens of MB. Needs a spike to confirm | Build for the existing three DEM areas first, as "Slope" (walker need) and "Hills" (hillshade). Never present a DEM slope as a measured street slope |
| Night / street lighting | `lit` on 2.8% of walkable ways nationally, 16.5% in Metro Manila. 12,475 lamp nodes, but mostly Katipunan and Baguio | ODbL | Yes, shipped (lamp dots) | none | Have it. Keep "unknown is never dark" (DESIGN section 11). Do not infer `lit` from lamp points |
| Rain / flood / hazard | Project NOAH flood layers, Tier 1-2 city boxes, shipped (83.4 MB) | ODbL via the pinned mirror; credit Project NOAH, UP NOAH Center, PAGASA | Yes, shipped | none | Have it. Landslide and storm-surge hazard layers: unresearched here (see unknowns) |
| High contrast / low vision | Same data, different style | none extra | n/a | none | Not a layer: it is the Display setting (`data-contrast="high"`). Keep it out of the layers panel |
| Satellite / aerial | No licensed, offline-capable Philippine-wide source found (below) | varies; all non-OSM | **No**, for every source found | Sentinel-2 style imagery at 10 m cannot show a footpath, so is useless for walking | Do not build. At most, link out |

### 4.1 Third-party tile and imagery policies

None of the sources below is recommended for embedding. The reason is stated for each.

| Source | What the policy says | Date and link | Decision |
|---|---|---|---|
| OSM Foundation tile server | Interactive viewing only. Offline use, "download for offline" and pre-seeding are not permitted. Apps need a distinct User-Agent. Best effort, no SLA. Attribution must be visible | 2026-12-16, https://operations.osmfoundation.org/policies/tiles/ | Do not use. We self-host our own tiles |
| OpenFreeMap (hosted OSM vector tiles) | No key, no limits on views; automated collection allowed only up to 3,000 tiles and 50 MB per offline download; no SLA (from research C, F1.4) | 2026-12-13 in C, https://openfreemap.org/tos | Online fallback only; carries none of our pedestrian data |
| Esri World Imagery | Item terms: not intended for exporting tiles for offline; separate "for Export" layer, capped at 100,000 tiles. ArcGIS Online terms: no systematic harvesting of basemap tiles **[summary]**. A third-party app (Gaia GPS) removed offline downloads of it in January 2025 **[summary]**. I could not read the product terms text itself (PDF and item page returned no text) | 2026-12-16, https://www.esri.com/content/dam/arcgisonline/docs/tou_summary.pdf and https://support.esri.com/en/technical-article/000014855 | Blocked for offline and for pre-fetch. Online embedding would need a reading of the full terms and breaks offline-first and privacy. Do not embed |
| Maxar / Vantor open data (typhoon events) | Event-based imagery, CC BY-NC 4.0 per the 2022 Megi post and the AWS registry; a November 2025 Philippines post says only "Creative Commons 4.0" **[summary]**; commercial users must buy the data | 2026-12-16, https://registry.opendata.aws/maxar-open-data/ and https://vantor.com/blog/open-data-activation-typhoons-fung-wong-and-kalmaegi-philippines-and-vietnam/ | Event areas only, non-commercial. Not a base map. Skip |
| OpenAerialMap | Uploader grants OAM the right to license the imagery as CC BY 4.0, credit "Open Imagery Network contributors"; the original copyright holder stays. Per-item metadata is inconsistent: some items carry CC BY-NC 4.0 or SA. OAM has moved to imagery.hotosm.org | 2026-12-16, https://openaerialmap.org/legal and https://community.openstreetmap.org/t/orthophotos-licensed-under-cc-inoam-should-not-be-used-directly-in-osm/112492 | Patchy, drone-sized coverage. Could serve individual pilot areas after a per-item licence check. Not a national layer |
| EOX Sentinel-2 cloudless | Non-commercial use CC BY-NC-SA 4.0; commercial use needs an EOX licence; credit "EOxCloudless ... (Contains modified Copernicus Sentinel data year)"; sub-licensing to others needs a separate agreement. Self-hosting is not addressed | 2026-12-16, https://cloudless.eox.at/documentation/license | NC and share-alike clash with a public, redistributable app. 10 m is too coarse to walk by. Skip |
| Copernicus Sentinel data (raw) | "Free, full and open" is my recollection; I could not read the legal notice PDF. Needs a 10 m mosaic built by us and clouds are heavy in the Philippines | 2026-12-16, https://sentinels.copernicus.eu/documents/247904/690755/Sentinel_Data_Legal_Notice (unread) | Not worth building; too coarse for footpaths |
| MapTiler | Free account limited to the free-tier quota; "you may not produce commercial derivative works"; may not redistribute products to others; no explicit caching or offline clause found | 2026-12-16, https://www.maptiler.com/terms/ | Not needed. No offline right is stated, so do not embed |
| Mapbox | Offline: at most 750 tile packs, counted in monthly users; data may not be preloaded, bundled or redistributed; per-API caching rules in each API page **[summary]**. ToS page itself did not state offline terms | 2026-12-16, https://docs.mapbox.com/ios/maps/overview/offline/ and https://www.mapbox.com/legal/tos | Not compatible with a static, redistributable offline app. Do not embed |
| Thunderforest | Tiles may be cached on devices for offline use; bulk download, pre-caching and scraping need a paid plan (Small Business or up); caching proxies prohibited; free plan limits unspecified; credit Thunderforest and OpenStreetMap | 2026-12-16, https://www.thunderforest.com/terms/ | Paid key and a third-party request per tile. Not needed; our own cycling overlay is enough |
| Google Maps Platform | Service-specific terms allow caching only for named data types for fixed periods; tile prefetch rules not confirmed in my reading **[summary]** | 2026-12-16, https://cloud.google.com/maps-platform/terms/maps-service-terms | Not an option for an open, offline app. Do not embed |
| NAMRIA Geoportal | Open-data inventory (March 2025): 3,251 datasets open, 237 conditional, 1 restricted, 16 not indicated. Download terms require acknowledging NAMRIA. Some agreements limit use to non-commercial purposes. The OSM wiki flags non-commercial and government-work terms as incompatible with ODbL | 2026-12-16, https://geoportal.gov.ph/gpresources/GP_DataInventory.pdf and https://namria.gov.ph/faq.aspx; OSM wiki page timed out when I tried it | Per-layer review needed. Use only for reference (checking data) unless a layer states an open licence. PhilGIS not read in this pass |

Consequences:

- Everything the app draws comes from files we publish. That keeps offline guidance, the CSP, and the "no third-party requests carry a walker's location" promise intact. A third-party tile host would put the walker's position and IP address in someone else's log and would need a CSP and privacy notice change.
- Satellite imagery is the one view in the owner's list that fails the test "legally and technically appropriate". Record it as declined for now, with the reasons above.

## 5. Recommended order and approach

1. **Re-shape the layers panel** (Section 6). No new data, high user value, small build.
2. **Slope and hills from GLO-30** for the three DEM areas, then widen as more DEM tiles are pinned. Slope as an overlay classed to the profile limits; hillshade as a calm optional base. Needs a size spike first.
3. **Transit routes** as lines in the existing transit overlay (bus first), each labelled with its network and `from`/`to`; no jeepney claims.
4. **Shade from trees and covered walkways**: one "Shade" overlay that combines `covered=yes` ways, bus-stop shelters (already in) and mapped trees as small dots. Copy: "Trees and roofs people have mapped. Empty does not mean no shade."
5. **Richer crossing, step and entrance marks**: audible/vibrating signal badge, step count and handrail text, ramp and escalator marks, entrance with `wheelchair`.
6. **Place sheets**: step-free line for any named place with a `wheelchair` value (5,213 named places nationally) plus entrance and toilet; "Not known" otherwise.
7. **Cycling overlay** (small, Metro Manila first). Last, optional.
8. **Satellite**: do not build.

All pipeline additions follow the existing property contract: a raw value, a `<attr>_state` of ok or bad only from an explicit value, and absence meaning unknown.

## 6. Design notes: a map style picker

### 6.1 What the app has now

`HomePage.tsx` opens a card from the layers button (`aria-expanded`) with four checkboxes (street details, flood areas, rest stops, stops and stations) and an offline link. `MapStatus.tsx` shows a bar with the profile, rain, night and area-checked items and opens a sheet with `Legend.tsx`, which lists only what is switched on. `style.ts` builds the whole style from tokens; theme and contrast are Display settings. There are no base-map choices and no previews, and the profile ("what fits you") lives elsewhere.

### 6.2 Reference pickers

Opened on 2026-12-16.

| Product | What it does well | What to avoid | Source |
|---|---|---|---|
| Apple Maps | One button at top right, one choice among a few map types (Explore, Driving, Transit, Satellite on iPhone); the type changes what is drawn and what the sheet offers; availability varies by region and the control says so | Names changed between iOS versions | https://support.apple.com/en-mide/guide/iphone/iph10d7bdf26/299 |
| Google Maps | Splits "Map type" (Default, Satellite) from "Map details" (Terrain, Traffic, Transit, Biking, Street View, Air quality...) in the same panel opened from a Layers button | The details list has grown long | https://support.google.com/maps/answer/3092439 |
| Organic Maps | Few modes: outdoors style, dark mode, trail layers, contours, public transport; all offline; open source | Layers appear as separate toggles, not grouped | https://organicmaps.app/ |
| OsmAnd | Several named rendering styles (default, touring, topo, nautical, winter) chosen under "Map style", plus separate overlays and underlays | Technical menu depth, "Configure map" with dozens of switches | https://docs.osmand.net/docs/user/map/map-styles |
| Komoot | One layers icon; combine one base map, one sport-specific map and optional heatmaps | The three-slot layout needs words for each slot | https://support.komoot.com/hc/articles/10194649347098 |
| Felt | Four built-in basemaps (Standard, Light, Dark, Satellite) with one basemap per map; everything else is a layer with its own opacity; labels can be hidden for a calmer look | Basemap cannot be recoloured or dimmed | https://help.felt.com/layers/basemaps |

The common pattern: exactly one base, a few optional details, one small button, a name and a picture for each choice.

### 6.3 Recommended structure

One bottom sheet (phone) or side card (desktop) from the existing layers button, three clearly named groups, in this order. A fourth thing, "what fits you", is not in the picker; it stays in Profiles and is shown by a line at the top ("Showing streets for: Wheelchair. Change") so the walker's needs are never mixed with map decoration.

1. **Map look** (choose one; large cards with a preview picture and one plain sentence):
   - *Streets* (default): "The usual map."
   - *Hills* (once built): "Shows slopes and high ground."
   - Later, if ever, *Photos*: a link out, not a card (Section 4).
   Light, dark, night and high contrast are **not** here; they are the Display setting and respond to the system. The sheet shows a single line "Colours and contrast: Display settings" as a link.
2. **Show on the map** (checkboxes, each with an icon, a plain name and a one-line "what it shows, what it does not know"):
   - Street checks (on by default; the fit layer)
   - Bus and train stops
   - Bus routes
   - Places to rest and shade (benches, shelters, toilets, water, covered walkways, trees)
   - Street lights
   - Slopes
   - Flood estimate
   - Bike lanes
   Group the last three under "More" (collapsed) so the first view has five rows at most.
3. **Downloads**: the existing offline link, with the size of each overlay's data when it is not on the device yet. A layer whose data is missing offline is disabled with the reason ("Download this area to use it offline"), not hidden.

Defaults: Streets, Street checks on, everything else off. Modes already turn things on (Night turns street lights on, Rain turns the flood estimate on): the picker shows those rows as on with a small "Turned on by Night mode" note and does not let the walker's saved choice be overwritten silently.

### 6.4 Previews

- Use real picture thumbnails of one fixed Philippine street corner (for example an intersection in Manila with a crossing and a footbridge), generated at build time from the same style code in light, dark and high-contrast variants, stored as small WebP files in the app shell. They work offline and cost nothing at run time. Do not render live mini-maps (each would start a map instance on a mid-range phone).
- A preview picture for an overlay shows its mark only (lamp dots, a bench, a stop), drawn from the same symbols as the map and the legend, so the legend and the picker agree.
- Every preview has text alternatives; the picture never carries meaning alone.

### 6.5 Never overwhelm

- No more than eight overlay rows in total, five visible on first open. Count chip on the button when something beyond the default is on ("2 more details on").
- Radio group for the map look, checkboxes for details, each target at least 44 px, labels visible, the legend (`Legend.tsx`) showing only what is currently on, as today.
- One-line announcements ("Street lights on") in an `aria-live="polite"` region, as the app does for other state changes.
- "Reset to the usual map" at the bottom.
- No technical words (no "PMTiles", "OSM", "DEM", "relation") in labels; sources live behind "More info" and in the data credits page.

## 7. Unknown never shows as accessible

Every proposed display follows the existing rule: absent property means unknown, an explicit value earns a state, and unknown gets its own mark that is not a lighter "ok". The channels below are redundant on purpose (shape, text and, where needed, pattern), as in DESIGN section 3.

| Display | Confirmed | Not known (distinct) |
|---|---|---|
| Slope (DEM) | "Steeper than your limit" or "within your limit" is shown only where the DEM covers the street, labelled "estimated from height data", with a different mark from tagged `incline` (a tagged value keeps the existing solid style; the estimate gets a dotted edge and the word "estimated"). The estimate never raises a street to "Fits you". Outside DEM tiles: nothing drawn | No colour and no line outside coverage; the status sheet says "Slope not checked here" |
| Hills (hillshade) | Decoration only; it makes no claim about a walking surface, and the sheet says so | Not applicable |
| Bus routes | Line drawn where a route relation exists, label from `network`, `from`, `to`. Step-free boarding appears only if `wheelchair` is set on the stop | Stop without `wheelchair`: "Step-free boarding not known" (not "step-free"). No route line means "no route drawn", not "no service" |
| Shade (covered, trees) | Roofs from `covered=yes` as a solid mark. Trees as small dots in a different colour and shape from roofs, captioned "mapped trees" | Empty area is "not mapped"; the legend says empty does not mean no shade; `covered=no` is shown as a known "not covered" only on streets where explicitly tagged |
| Street lights | Unchanged: lamp dots on explicit `lit=yes`. `lit=no` is a known "not lit" (no dots, with the explicit state in the street sheet) | No tag: nothing, and never "dark". Lamp nodes never turn into `lit=yes` |
| Crossing marks | Signals, markings, island, tactile, kerb and audible/vibrating shown as individual facts with words ("Sound signal"), each only if tagged | Untagged fact: "Not known", shown in the street sheet in a dashed-edge row; the crossing is never summarised as "accessible" from one fact. Audible signals in particular are almost always unknown (30 of 3,426 signal nodes) |
| Steps, ramps, escalators, elevators | Step count and handrail written out when tagged ("12 steps, handrail"); ramp (`ramp:wheelchair=yes`) and escalator marks drawn; elevator state from `wheelchair` if present | Steps with no count: "Steps (number not known)". Elevator with no `wheelchair` tag: "Lift (access not known)". "Working" status of a lift is never implied by OSM |
| Entrances and places | "Step-free entrance" only from `entrance=*` or the place with `wheelchair=yes` (or `designated`); `limited` and `no` shown as such | No `wheelchair` tag (98.4% of named places): "Not known", with a "Tell us" action. Never a green check |
| Toilets | `toilets:wheelchair` yes / limited / no (14.9% of toilets nationally) | "Not known" for the other 85% |
| Opening hours | Shown only from `opening_hours` and checked against the clock (existing `opening-hours.ts`) | No value: "Hours not known"; never "open" |
| Street checks and coverage | Unchanged: "Fits you", "Likely fine", "Blocked", "Not checked yet" | Unchanged; the plain street is the ground |
| Bike lanes | Drawn only where tagged; labelled as lanes, not as "safe for walking" | Absence is "not mapped" |

A test the style and the sheet code can run: for each new overlay layer, a street or place with no source tag must produce no state mark and must produce the "Not known" or "Not checked yet" wording in the non-visual twin (list, street sheet).

## 8. Ranked recommendations

Ranked by walker value, data that actually exists, and a realistic build. Effort: S small, M medium, L large.

| Rank | Item | Value | Data in the PH (measured) | Build | Notes |
|---|---|---|---|---|---|
| 1 | Layers panel in three groups, with previews and defaults | High | n/a | S-M | No new data; fixes the "flat list of checkboxes" problem; prerequisite for the rest |
| 2 | Slope and Hills from GLO-30 | High | `incline` is 0.34% of walkable ways, so DEM is the only broad source; DEM pinned for 3 areas | M-L | Estimated, labelled as such; size spike first. DEM measures the top surface (including buildings and trees), which can bias slope estimates (stated from general knowledge, not checked here) |
| 3 | Step-free and "not known" on named places, entrances and toilets | High | wheelchair on 5,213 named places, 2,060 entrance nodes, 332 toilets | M | Mostly Metro Manila; other cities near empty (Cebu 55 named places) |
| 4 | Crossing, step, ramp, escalator and elevator marks with plain text | High | tactile 33.8% of Metro Manila crossings; handrail 26% of steps; step_count 12%; audible 30 signals | M | Mostly display work; data is already in the archive |
| 5 | Shade overlay (covered ways, shelters, trees) | Medium-high | 287,634 trees; covered on 12,955 ways | M | Trees are a weak proxy; wording matters |
| 6 | Bus routes in the transit overlay | Medium | 1,423 bus relations; 2 jeepney | M | Misleading if it implies full coverage; label as "mapped routes" |
| 7 | Bike lanes overlay | Low | 647 cycleway ways; 702 bicycle parking in Metro Manila | S | After the above |
| 8 | Building levels and indoor | Low | 0.78% of buildings; 4,708 indoor ways | L | No useful coverage; skip |
| 9 | Satellite or aerial | None now | no compatible source | n/a | Do not build; blocked by policy and coarse resolution |

## 9. Unknowns and cheapest ways to settle them

| Unknown | Cheapest way |
|---|---|
| Real size of hillshade, slope and contour PMTiles for the Philippines | Spike: build z10-13 hillshade for the three DEM areas, then extrapolate; check the Mapterhorn extract for the same box |
| Exact Mapterhorn licence mix for the Philippines | Read `mapterhorn.com/attribution` (I only had the front page, and the data page returned 404) |
| Esri, Mapbox, Google and Sentinel full terms | I only reached summaries; a legal read is needed before any future embedding. The decision here (do not embed) does not depend on them |
| Landslide, storm-surge and fault hazard data from PHIVOLCS or NOAH | Next research pass; not covered here |
| Whether tree nodes are real shade (mass-mapping, stale imports) | Sample 50 tree nodes in Metro Manila against recent photos, or compare with building footprints |
| `railway=train_station_entrance` count, and PhilGIS terms | Add a key to the script and re-run (about 15 minutes); read PhilGIS terms |
| OSM wiki page on Philippine government data licences | Retry the fetch; the server timed out |
| Whether measured gaps outside Metro Manila are lack of data or lack of features | Field walk of a Cebu sample, or the community audit tool in the app |

## 10. Evidence index

| Source | Date | Used for |
|---|---|---|
| `data/raw/philippines-latest.osm.pbf`, `scripts/research/osm_feature_coverage.py` | 2026-12-16 | all counts in Sections 3 and 8 |
| https://operations.osmfoundation.org/policies/tiles/ | 2026-12-16 | OSM tile policy |
| https://www.thunderforest.com/terms/ | 2026-12-16 | Thunderforest terms |
| https://www.maptiler.com/terms/ | 2026-12-16 | MapTiler terms |
| https://www.mapbox.com/legal/tos and https://docs.mapbox.com/ios/maps/overview/offline/ | 2026-12-16 | Mapbox terms (summary) |
| https://support.esri.com/en/technical-article/000014855, https://www.esri.com/content/dam/arcgisonline/docs/tou_summary.pdf | 2026-12-16 | Esri World Imagery (summary) |
| https://openaerialmap.org/legal | 2026-12-16 | OAM licence |
| https://registry.opendata.aws/maxar-open-data/ | 2026-12-16 | Maxar open data licence (summary) |
| https://cloudless.eox.at/documentation/license | 2026-12-16 | EOX cloudless licence |
| https://geoportal.gov.ph/gpresources/GP_DataInventory.pdf, https://namria.gov.ph/faq.aspx | 2026-12-16 | NAMRIA open-data inventory (summary) |
| https://protomaps.com/blog/mapterhorn-terrain/ , https://mapterhorn.com/ | 2026-12-16 | terrain tiles as PMTiles, bbox extract (summary) |
| https://docs.protomaps.com/basemaps/themes | 2026-12-16 | five Protomaps flavors (light, dark, white, grayscale, black) (summary) |
| Apple, Google, Organic Maps, OsmAnd, Komoot, Felt pages in Section 6.2 | 2026-12-16 | picker references |
| `docs/research/B-ph-data-sources.md`, `docs/research/C-map-routing-offline-tech.md`, `docs/data-terrain.md`, `docs/data-attribution.md`, `DESIGN.md` sections 3 and 11 | read 2026-12-16 | existing decisions |
