# Philippine data source integration matrix

Research date: 2026-12-16. Builds on [B-ph-data-sources.md](B-ph-data-sources.md) (2026-12-13), which holds the OSM tag counts, the full source catalogue and the licence-compatibility table. This file does not repeat them. It scores every candidate on the nine decision columns, picks what to build, defers the rest, and lists what only the owner can unlock. It is a research reading of public pages, not legal advice.

## 1. Decision questions

1. Which free source can add real value for walkers without an account, a paid plan or a licence we cannot ship?
2. Which of those can be bundled into offline packs and an open-source repo, so guidance still works with no signal?
3. Which sources would leak a walker's position if the app called them directly?
4. Are the sources LANDAS already uses still safe to keep?
5. What is blocked behind an account, money or outreach (owner-reserved)?

## 2. How to read the scores

Each cell is 0 to 3, where 3 is best for LANDAS. A question mark means unknown or unverified. Columns:

| Col | Meaning (3 = best) |
|---|---|
| Cov | Philippine coverage and accuracy |
| Lic | Licence and redistribution: can it sit in an offline pack and an open-source repo |
| Com | Commercial-use limits (3 = none; LANDAS is non-commercial today, so a limit costs less, but forks and LGU deployments may differ) |
| API | API limits and cost (3 = no key, generous, free; 0 = no API or paid) |
| Off | Offline compatibility (3 = can be baked into a pack) |
| Fresh | Freshness and reliability |
| Priv | Privacy (3 = nothing about a walker leaves the device or reaches a third party; 1 = a direct call would reveal position) |
| Up | Long-term upkeep (3 = automated, stable format; 0 = manual or fragile) |
| Ben | Real benefit for walkers, wheelchair users, blind walkers, seniors, caregivers, commuters and LGU officers |

"Opened" in the evidence column means the page itself was read on 2026-12-16. "Search" means the claim rests on a search-result summary of that page and is single-source. Anything not read at all is marked unverified.

## 3. Scoring matrix

### 3.1 Transit

| Source | Cov | Lic | Com | API | Off | Fresh | Priv | Up | Ben | Verdict |
|---|---|---|---|---|---|---|---|---|---|---|
| OSM bus stops, platforms, stations and route relations (from the pipeline PBF) | 2? | 3 | 3 | 3 | 3 | 3 | 3 | 2 | 3 | Build |
| DOTC/Sakay GTFS (also on Mobility Database mdb-1106, Transitland `f-wdw-manila`, TUMI data hub) | 1 | 0 | 1 | 3 | 2 | 0 | 3 | 0 | 2 | Reject |
| GTFS-Realtime for the Philippines | 0 | - | - | - | - | - | - | - | - | None exists in anything found |
| Official 2025-26 GTFS from DOTr, LTFRB or LRTA | 0 | - | - | - | - | - | - | - | - | None found; only FOI requests |
| LRT-1, LRT-2, MRT-3 station and lift status from operators | 2 | 1 | 1 | 1 | 2 | 1 | 3 | 0 | 3 | Curate by hand (existing) |
| EDSA Busway and Carousel stations | 2 | 3 via OSM | 3 | 3 | 3 | 2 | 3 | 2 | 3 | Fold into the OSM transit layer |
| Ferries (MARINA, operators) | 1 | ? | ? | 0 | 2 | ? | 3 | 1 | 1 | Defer |
| Transitland and Mobility Database as hosts | 1 | 1 | 1 | 2 | 2 | 0 | 3 | 1 | 1 | Reference only (they mirror the 2013 feed) |

Evidence and notes:

- The Mobility Database entry lists LTFRB, MARINA, Manila LRT Authority and MRT Corporation, with the sakayph GitHub repository as the producer URL; it fetches daily but the data is the 2013 challenge feed. Transitland's active version appears to date from 2020. The TUMI hub copy is marked updated 2024-04-23, from a 2013 World Bank release (Search, 2026-12-16: [Mobility Database](https://mobilitydatabase.org/feeds/mdb-1106), [Transitland](https://www.transit.land/feeds/f-wdw-manila), [TUMI hub](https://hub.tumidata.org/dataset/gtfs-manila)).
- Licence of the feed is the DOTC Developer License Agreement: limited, revocable, non-assignable (B, F10; read 2026-12-13 from `LICENSE.md` in [sakayph/gtfs](https://github.com/sakayph/gtfs)). Not redistributable.
- No newer official feed turned up. Public FOI requests ask for exactly this: [FOI: GTFS data for all public transportation](https://foi.gov.ph/requests/gtfs-data-for-all-public-transportation-in-the-philippines), [FOI: GTFS for transportation routes](https://foi.gov.ph/requests/gtfs-for-transportation-routes), and a DOTr "EDSA Busway Data" listing dated 2025-06-21 that is a request, not a dataset (Search, 2026-12-16).
- Lift status for LRT-2 is published as images; MRT-3 outages come as advisories; no LRT-1 feed (B, F11, 2026-12-13, Search).
- The OSM route-relation count for Metro Manila jeepney and UV Express is still unmeasured. The OSM wiki was unreachable again on 2026-12-16 (connection timed out), so the community description of those routes stays unverified. First step is a pipeline count.

### 3.2 Government and civic data

| Source | Cov | Lic | Com | API | Off | Fresh | Priv | Up | Ben | Verdict |
|---|---|---|---|---|---|---|---|---|---|---|
| PSGC from PSA (existing) | 3 | 2 | 3 | 3 | 3 | 2 | 3 | 3 | 2 | Keep |
| HDX COD-AB boundaries, faeldon builds (existing) | 3 | 3 | 3 | 3 | 3 | 2 | 3 | 3 | 2 | Keep |
| data.gov.ph (now gov.ph/data) | 1? | 2 | 2 | 2 | 2 | 1? | 3 | 1 | 1 | Watch; no walkable dataset identified |
| NAMRIA Geoportal (WMS layers) | 2 | 0 | 0 | 2 | 0 | ? | 3 | 1 | 2 | Link-out; needs written permission |
| MMDA open data (flood, footbridges, traffic) | 1 | 0 | 0 | 0 | 0 | ? | 3 | 0 | 2 | Defer; nothing published |
| LGU portals (Quezon City, Makati) | ? | ? | ? | ? | ? | ? | 3 | ? | 2 | Unverified; not opened |

Evidence and notes:

- PSA's statistical datasets are described as Open Data under CC BY (Search, 2026-12-16: [PSA OpenSTAT terms](https://openstat.psa.gov.ph/Terms)). The PSGC workbook needs a PSA acknowledgement, already in [data-attribution.md](../data-attribution.md).
- The national portal is reported to have moved from data.gov.ph to gov.ph/data, with a default of "free and without restriction unless stated otherwise" and per-dataset licences in the metadata (Search, 2026-12-16: [OGP commitment PH0059](https://opengovpartnership.org/members/philippines/commitments/PH0059), [PSA open data portal slides](https://psa.gov.ph/sites/default/files/ncs-manuscripts-powerpoint/4.8.6%2520Open%2520Data%2520Portal%2520Trends%2520and%2520Imperatives%2520.pdf)). Corrects B, F14, which could not read any catalogue. Whether a useful pedestrian dataset sits there is unmeasured; a human browse of gov.ph/data is the cheapest check.
- NAMRIA and MMDA findings stand from B (F12, F14, 2026-12-13): no licence text, no export.
- Quezon City and Makati portals were not opened in this pass: unverified.

### 3.3 Weather, hazard and environment

| Source | Cov | Lic | Com | API | Off | Fresh | Priv | Up | Ben | Verdict |
|---|---|---|---|---|---|---|---|---|---|---|
| Open-Meteo rain (existing, `server/weather`) | 2 | 2 | 1 | 2 | 1 | 2 | 3 | 3 | 3 | Keep, with the hardening below |
| Open-Meteo heat, humidity, UV (extension of the same call) | 2 | 2 | 1 | 2 | 1 | 2 | 3 | 3 | 3 | Build |
| Open-Meteo air quality (CAMS global, 0.4 degree, about 45 km) | 1 | 2 | 1 | 2 | 1 | 2 | 3 | 3 | 2 | Build as a city-level notice only |
| PAGASA bulletins and iHeatMap | 3 | 0 | 0 | 0 | 0 | 3 | 3 link-out | 1 | 3 | Link-out only |
| RainViewer radar | 1? | 1 | 1 | 2 | 0 | 3 | 1 | 2 | 1 | Defer |
| NOAH flood 5/25/100-year (existing) | 2 | 2 | 3 | 3 | 3 | 1 | 3 | 2 | 3 | Keep; confirm licence |
| NOAH landslide and storm surge (same mirror, same licence) | 2 | 2 | 3 | 3 | 3 | 1 | 3 | 2 | 3 | Build |
| GeoRiskPH and HazardHunterPH | 3 | 0 | 0 | 0 | 0 | ? | 3 link-out | 1 | 3 | Link-out only |
| PHIVOLCS (earthquake, volcano, fault lines) | ? | ? | ? | ? | ? | ? | ? | ? | 1 | Unverified; not opened |
| OpenAQ | 1? | 2 | 1 | 1 | 1 | 2 | 3 | 2 | 1 | Defer (needs a key, an account) |
| DENR-EMB air stations | ? | ? | ? | ? | ? | ? | ? | ? | 1 | Unverified; not opened |
| IQAir, WAQI | ? | 0? | 0? | 0 | 0 | 2 | ? | 1 | 1 | Defer (keyed, unverified terms) |

Evidence and notes:

- Open-Meteo terms, opened 2026-12-16 ([terms](https://open-meteo.com/en/terms)): free tier is under 10,000 calls a day, 5,000 an hour, 600 a minute, plus a 300,000 a month cap in the pricing table; limits apply per IP and per application, and shared hosts such as Vercel and Netlify "may trigger limits sooner". Non-commercial follows the Creative Commons reading: private or non-profit sites and apps with no subscriptions or ads qualify, voluntary donations are allowed; ads and subscriptions are commercial. Data is CC BY 4.0. The [licence page](https://open-meteo.com/en/licence) (opened 2026-12-16) gives the credit line "Weather data by Open-Meteo.com", placed next to any display of the data, and the AGPL-3.0 server code.
- New against B (F7): the monthly cap and the shared-host warning. LANDAS calls from Vercel with a self-imposed 8,000 a day (ARCHITECTURE.md, weather row), 80% of the daily cap. `server/weather/open-meteo.ts` already reads `OPEN_METEO_URL`, so a self-hosted or alternate endpoint is a configuration change.
- The [air quality docs](https://open-meteo.com/en/docs/air-quality-api) (opened 2026-12-16) list `uv_index`, `uv_index_clear_sky` and `pm2_5`. The global CAMS composition forecast is 0.4 degrees, 3-hourly, updated every 12 hours; the 0.1 degree set is Europe only. The page offers Non-Commercial, Commercial and Self-Hosted tiers, and requires a CAMS credit plus an Open-Meteo reference. It does not list the Philippines. Whether air quality calls share the forecast call budget is not stated: unverified.
- Heat: PAGASA's categories are Caution 27-32, Extreme Caution 33-41, Danger 42-51 and Extreme Danger 52 and above (degrees C), from the iHeatMap launch notice (Search, 2026-12-16: [PAGASA press release 174](https://pagasa.dost.gov.ph/press-release/174), [Manila Bulletin, 2025-04-07](https://mb.com.ph/2025/4/7/pagasa-launches-i-heat-map-for-real-time-heat-index-monitoring)). iHeatMap is a web map with hourly gridded forecasts, not an API; a Tribune item dated 2026-11-18 says localised heat index is now public at src.panahon.gov.ph ([Tribune](https://tribune.net.ph/2026/11/18/public-can-now-track-local-heat-index-through-pagasas-iheatmap)). No data terms or API found. Corrects B, F6: PAGASA does have a public heat product, but it is link-out only.
- NOAH: the pinned mirror carries ODbL (B, F5, 2026-12-13). A secondary source also says the website's hazard maps are downloadable under ODbL as shapefiles, and the official "know your hazards" page still carries a beta disclaimer (Search, 2026-12-16: [NOAH hazard level page](https://noah.up.edu.ph/know-your-hazards)). No first-party licence page was found, so the licence is two secondary sources, not an official statement.
- OpenAQ terms, opened 2026-12-16 ([terms](https://docs.openaq.org/about/terms)): programmatic access needs a registered account and API key (one per person, name and a non-disposable email); using the hosted API to build a product that competes with its core offering is prohibited; users must credit the original data sources. Philippine station counts were not found: unverified.
- RainViewer and PAGASA bulletins: unchanged from B (F6, F7).

### 3.4 Elevation

| Source | Cov | Lic | Com | API | Off | Fresh | Priv | Up | Ben | Verdict |
|---|---|---|---|---|---|---|---|---|---|---|
| Copernicus GLO-30 (existing) | 3 | 2 | 3 | 3 | 3 | 3 | 3 | 3 | 2 | Keep; extend the tile list per city |
| NASADEM (SRTM-derived) | 3 | 3? | 3 | 3 | 3 | 1 | 3 | 2 | 1 | Defer (redundant) |
| UP DREAM/Phil-LiDAR DTM, NAMRIA IfSAR | 3 | 0? | 0? | 1 | 2 | 2 | 3 | 0 | 3 | Defer; outreach |

Evidence and notes:

- GLO-30 licence terms and notices are already carried in [data-terrain.md](../data-terrain.md); not re-read in this pass, so the licence stays as previously verified (2026-12-16 date in that doc).
- NASA policy says data from NASA-led missions is CC0 unless marked otherwise, and USGS says there are no restrictions on LP DAAC data (Search, 2026-12-16: [Earthdata data use policy](https://www.earthdata.nasa.gov/learn/use-data/data-use-policy), [USGS EROS data use](https://www.usgs.gov/centers/eros/science/usgs-eros-archive-data-use-and-citation)). The NASADEM product page itself was not found: unverified. NASADEM is a refinement of the year-2000 SRTM, so it adds no accuracy over GLO-30 and nothing for sidewalk-scale slope.
- UP DREAM says its DTMs and DSMs are obtained by a request in the LiPAD portal, with a registration form every requester must fill; the page says LiPAD is under maintenance and requests go through Google Forms. Only the Taal area (20 km around the crater) is published as open data. An IfSAR request to NAMRIA was routed to a formal letter to the Administrator (Search, 2026-12-16: [DREAM product samples](https://dream.upd.edu.ph/products/product-samples/), [Taal open data](https://dream.upd.edu.ph/news/up-tcagp-releases-taal-open-lidar-data/), [FOI IfSAR Cebu](https://foi.gov.ph/requests/request-for-ifsar-data-for-cebu-province-dtm-dsm)). Licence terms and 2026 status unverified.

### 3.5 Addresses, places and knowledge bases

| Source | Cov | Lic | Com | API | Off | Fresh | Priv | Up | Ben | Verdict |
|---|---|---|---|---|---|---|---|---|---|---|
| OSM names, places and POIs (existing) | 2 | 3 | 3 | 3 | 3 | 3 | 3 | 3 | 3 | Keep |
| Wikidata (labels, aliases, coordinates, OSM links) | 2? | 3 | 3 | 2 | 3 | 2 | 3 | 3 | 2 | Build (small) |
| Overture Places | 1? | 3 | 3 | 3 | 3 | 2 | 3 | 2 | 1 | Defer (value in PH unmeasured) |
| Overture Addresses | 0? | ? | ? | - | - | - | 3 | - | - | Defer (theme is alpha; no PH evidence) |
| OpenAddresses | 0 | - | - | - | - | - | - | - | - | Reject (no PH source, B) |

Evidence and notes:

- Wikidata structured data is CC0, no attribution needed; text in other namespaces is CC BY-SA 4.0 (opened 2026-12-16: [Wikidata:Licensing](https://www.wikidata.org/wiki/Wikidata:Licensing)). It is the only source here that can be bundled with no obligations at all. Philippine item coverage and the share of OSM objects carrying a `wikidata` tag are not measured: pipeline count needed.
- Overture: the latest release notes found are 2026-08-19.0 with schema 1.18.0, where the addresses theme is still alpha. Country refresh lists seen for 2026 name Canada, Poland, Spain, Austria, the US, Latvia and Finland, not the Philippines (Search, 2026-12-16: [release notes 2026-08-19](https://docs.overturemaps.org/blog/2026/08/19/release-notes/), [2026-02-18](https://docs.overturemaps.org/blog/2026/02/18/release-notes/)). The search summary was truncated before the per-release address sections, so "no Philippine addresses" is not proven. B's Overture Places licence list (CDLA Permissive, Apache, CC0 by provider) stands (B, F9).

### 3.6 Imagery and street level

| Source | Cov | Lic | Com | API | Off | Fresh | Priv | Up | Ben | Verdict |
|---|---|---|---|---|---|---|---|---|---|---|
| Wikimedia Commons (station and landmark photos) | 1? | 1 | 2 | 3 | 1 | 1 | 3 | 1 | 1 | Defer (per-file licences, weight) |
| Mapillary | 1? | 1 | 2 | 1 | 0 | 2 | 1 | 2 | 2 | Defer; owner account |
| Panoramax | ? | 1 | 2 | 2 | 0 | ? | 1 | ? | 2 | Defer; no PH instance found |
| KartaView | ? | 1 | ? | 1 | 0 | ? | 1 | ? | 1 | Defer; owner account |

Evidence and notes:

- Mapillary: user content is CC BY-SA unless indicated otherwise, per the Terms of Use dated 2024-02-15; a 2024 forum thread confirms no licence change; the API changelog shows entries to 2026-06-26 and a new rule that bounding-box queries must be under 0.01 degrees square. No 2026 licence change found (Search, 2026-12-16: [Mapillary legal](https://mapillary.com/legal), [API docs](https://www.mapillary.com/developer/api-documentation)). Access needs a developer token (B, F13). CC BY-SA cannot merge into the ODbL tables (B, section 6).
- Panoramax: most public instances use CC BY-SA 4.0; the federation catalogue is marked "Mixed" licence per picture; no Philippine instance or coverage was found in the instance list; one OSM wiki page says development was suspended as of May 2026, not confirmed elsewhere (Search, 2026-12-16: [instances](https://explore.panoramax.fr/instances), [OSM wiki](https://wiki.openstreetmap.org/wiki/Panoramax)).
- KartaView: images CC BY-SA 4.0, service owned by Grab, API key needs an email account, rate limits undocumented (Search, 2026-12-16: [OSM wiki](https://wiki.openstreetmap.org/wiki/KartaView), [Bellingcat toolkit](https://bellingcat.gitbook.io/toolkit/more/all-tools/kartaview)). Current terms not opened.
- Any direct client call to an imagery tile or API sends the viewer's area to a third party, which is why Priv is 1. A server proxy could hide the user, but the images cannot be cached for offline under a share-alike licence without the attribution burden.
- Wikimedia Commons licence is per file (CC BY, CC BY-SA, public domain); not opened in this pass: unverified for Philippine station photos.

### 3.7 Accessibility and community

| Source | Cov | Lic | Com | API | Off | Fresh | Priv | Up | Ben | Verdict |
|---|---|---|---|---|---|---|---|---|---|---|
| OpenSidewalks schema (vocabulary only, existing) | - | 1 (CC BY-ND text) | 3 | 3 | 3 | 3 | 3 | 3 | 2 | Keep as model, link only |
| Wheelmap and accessibility.cloud | 1? | ? | ? | 1 | 1 | 2 | 1 | 2 | 2 | Defer (account token; mostly OSM-derived) |
| Project Sidewalk | 0? | ? | ? | ? | - | - | - | - | - | Unverified; no Philippine deployment found |

Evidence and notes:

- accessibility.cloud gives developers a token on login; its data comes through a "harmonized" layer; the older Wheelmap API required a key tied to an OSM account (Search, 2026-12-16: [HERE article](https://360.here.com/accessibility-cloud-berlin), [GitHub README](https://github.com/sozialhelden/accessibility-cloud/blob/master/README.md)). The terms file (`terms-for-signup.md`) was not retrieved. Wheelmap's place data is itself largely OSM `wheelchair=*`, so LANDAS gets the same information straight from the PBF without a token.
- OpenSidewalks licence per B, F4 (2026-12-13).
- Project Sidewalk Philippine deployment: none found, but the search did not target it directly: unverified.

### 3.8 Essential facilities

| Source | Cov | Lic | Com | API | Off | Fresh | Priv | Up | Ben | Verdict |
|---|---|---|---|---|---|---|---|---|---|---|
| OSM `hospital`, `clinic`, `pharmacy`, `police`, `fire_station`, `shelter`, `emergency=assembly_point` (existing PBF) | 2? | 3 | 3 | 3 | 3 | 3 | 3 | 3 | 3 | Build |
| DOH National Health Facility Registry and HFSRB lists | 3? | ? | ? | 1 | 2 | ? | 3 | 1 | 2 | Defer; terms not stated |
| PNP and BFP station lists | ? | ? | ? | 0 | - | - | 3 | 0 | 2 | Unverified; OSM instead |
| DSWD, OCD and LGU evacuation centres | 1 | 0 | 0 | 0 | 2 | 1 | 3 | 0 | 3 | Defer; LGU outreach |

Evidence and notes:

- The DOH HFSRB data page (opened 2026-12-16: [sites.google.com/doh.gov.ph/hfsrbdata](https://sites.google.com/doh.gov.ph/hfsrbdata/)) lists four categories (Hospital, Covid Lab, Primary Care Facility, Ambulatory Surgical Clinic), shows only "Copyright HFSRB Data Management Unit", and gives no licence, file format or coordinates. The NHFR download page was not reachable by search. The PhilHealth data repository framework says its open data will be shared freely with attribution, but that governs a different system (Search, 2026-12-16: [PhilHealth NHDR framework](https://www.philhealth.gov.ph/about_us/NationalHealthDataRepositoryFramework03282022.pdf)). Without coordinates and an explicit licence, the registry is a verification list at best.
- Evacuation-centre and station-list status unchanged from B (F13, 2026-12-13). OSM shelters are mostly bus shelters in practice (B, F13), so the facility layer must filter by tag.

## 4. Chosen integrations

At most six, ordered by value over effort. Build size: S is up to about 2 days, M about 3 to 6 days, L longer. All items respect the existing rule that a walker's position never reaches a third party.

| # | Integration | Why | User benefit | Size |
|---|---|---|---|---|
| 1 | **Heat, UV and air notice through the existing Open-Meteo path.** Add temperature, humidity and UV to the same coarse-cell call; compute an estimated heat index and map it to PAGASA's four categories; fetch CAMS air quality on its own coarse grid, cache it for hours, and show it only as a city-level notice. Label the heat value "estimated, not PAGASA's official reading" and link out to PAGASA iHeatMap. | No new account, no new vendor, already proxied. Heat is a real route-choice factor (shade, rest stops, departure time, B4). | Seniors, caregivers, wheelchair users, commuters at noon. | S-M |
| 2 | **OSM transit layer: stops, platforms, stations, jeepney, bus, UV and busway relations, in the pipeline.** Step-free status stays unknown unless tagged or curated. First measure the Metro Manila and Cebu relation counts. | Zero licence risk, offline, already in the PBF; no usable open GTFS exists. | Commuters, anyone planning a first and last mile. | M |
| 3 | **Essential facilities layer from OSM** (hospital, clinic, pharmacy, police, fire station, evacuation shelter, assembly point), filtered by tag, packaged per area. Add `wheelchair` and opening hours where tagged. | Free, bundled offline, high value in emergencies and typhoons. | Everyone, especially caregivers, seniors and typhoon mode; LGU officers see gaps. | S-M |
| 4 | **NOAH landslide and storm surge layers** from the pinned mirror, cut to Tier 1-2 city boxes like flood. | Same source, same licence, same pipeline as the flood layer already shipping. | Typhoon mode, coastal and hillside walkers. | S-M (tile budget check; the national landslide archive is 2.7 GB, so cut tightly) |
| 5 | **Wikidata enrichment of search**: aliases, Tagalog and Cebuano labels, landmark types from OSM objects carrying a `wikidata` tag. | CC0, no attribution, tiny, offline. | Finding "the old market" or a landmark by the name people actually use. | S |
| 6 | **Station and lift curation workflow** (existing `stations.json`): moderators transcribe operator advisories (LRTA lift images, MRT-3 notices) with a source link and a "last confirmed" date; unknown stays unknown. | No machine-readable feed exists, so people are the only path. Fits the Unknown-first rule. | Wheelchair users, seniors, caregivers. | S |

## 5. Hardening the sources already in use

- **Open-Meteo:** add a provider note to docs: the non-commercial condition holds only while LANDAS has no ads or subscriptions; a fork or LGU deployment with either must self-host (AGPL-3.0) or buy the commercial plan. Add a call-count alarm below 8,000 a day, because the terms warn that shared hosts (Vercel) can hit limits sooner, and the monthly 300,000 cap is the tighter ceiling for a 36-area deployment. Keep the 3-hour stale fallback.
- **NOAH:** keep, but record on the data page that the licence rests on the mirror's licence file and secondary sources, and that the official site is labelled beta.
- **Copernicus GLO-30:** extend the tile list when new area packs ship; keep both notices.
- **PSGC and COD-AB:** no change.

## 6. Deferred

| Source | Reason |
|---|---|
| DOTC/Sakay GTFS and its mirrors | Revocable licence, 2013 data. |
| GTFS-Realtime | None exists. |
| Ferries | No open data located; OSM ferry routes can come later with item 2. |
| data.gov.ph, MMDA, LGU portals, NAMRIA | No machine-readable walking dataset found; NAMRIA has no licence text. A human browse of gov.ph/data is worth one hour. |
| PAGASA bulletins and iHeatMap | No API or data terms; link-out only. |
| GeoRiskPH, HazardHunterPH | Terms forbid republishing; link-out only. |
| PHIVOLCS, DENR-EMB, LGU portals | Not opened this pass: unverified. |
| RainViewer | Radar coverage over the Philippines not proven; direct tile fetches reveal the viewed area. |
| OpenAQ, IQAir, WAQI | Account or key required; air quality is already covered by item 1 at city level. |
| NASADEM | Redundant against GLO-30 and older. |
| DREAM LiDAR and NAMRIA IfSAR | Request process and licence unknown; would transform slope accuracy if obtained. |
| Overture Places and Addresses | Places value unmeasured; addresses alpha and no Philippine evidence. |
| OpenAddresses | No Philippine source. |
| Wikimedia Commons | Per-file licences and image weight. |
| Mapillary, Panoramax, KartaView | Accounts or tokens; share-alike licences cannot merge into ODbL tables; uneven coverage; Panoramax has no Philippine instance found. |
| Wheelmap and accessibility.cloud | Token needed; mostly the same OSM tags we already read. |
| Project Sidewalk | No Philippine deployment found (unverified). |
| DOH NHFR and HFSRB | No licence, format or coordinates stated. |
| PNP and BFP station lists | Not found; OSM covers them. |
| DSWD, OCD and LGU evacuation centres | FOI-only or outdated; needs LGU contact. |

## 7. Owner-reserved: needs an account, money or outreach

Listed only. None of these were acted on.

| Item | What is needed | Why it matters |
|---|---|---|
| Mapillary developer token | Developer account | Street-level images for hard-to-map areas |
| KartaView API key | Account and email | Same |
| accessibility.cloud token | Account | Wheelmap-style accessibility points |
| OpenAQ API key | Account and registered email | Station-level air quality |
| WAQI or IQAir keys | Account, possibly paid | Same |
| Open-Meteo commercial or self-hosted plan | Payment or a server | Needed if LANDAS or a fork ever carries ads, subscriptions or exceeds the free caps |
| Cloudflare R2 or any other hosting upgrade | Account (already in ARCHITECTURE.md as reserved) | Only if the 1 GB static limit is outgrown |
| PAGASA feed access (heat, warnings, signals) | Outreach to PAGASA or DOST-ASTI | Official live warnings and the heat product's data |
| LRTA, LRMC, DOTr introductions | Outreach | Lift status, station facility tables, GTFS |
| UP DREAM LiPAD request and NAMRIA IfSAR letter | Registration form and formal letter | LiDAR DTM for sidewalk-scale slope |
| DOH HFSRB, DSWD, OCD and LGU lists | Outreach | Facility and evacuation-centre lists with licences |
| Project NOAH licence confirmation | Outreach to the UP NOAH Center | Replace the mirror-based licence claim with a first-party one |
| NAMRIA 1:10,000 flood WMS permission | Outreach | Higher-resolution flood hazard |

## 8. Corrections to earlier research (B-ph-data-sources.md)

- F6: PAGASA does have a public heat-index product (iHeatMap, launched April 2025; a 2026-11-18 news item reports a localised public version). Still no API or terms; link-out only.
- F7: Open-Meteo also has a 300,000 a month cap, and its terms warn that Vercel-style shared hosts may hit limits sooner than the stated daily cap. The data is CC BY 4.0, the credit line is "Weather data by Open-Meteo.com" placed next to the data.
- F14: the national open data portal is reported to have moved to gov.ph/data, with an open-by-default policy and per-dataset licences. B could not read a catalogue; neither could this pass.
- F10: the Mobility Database and Transitland do list a Manila GTFS feed, but it is the 2013 challenge data under the revocable DOTC licence, so the finding stands.
- F13: no Mapillary licence change in 2026; new bounding-box limit under 0.01 degrees square.

## 9. Unknowns left and what would settle them

1. Count of OSM jeepney, bus, UV and busway relations in Metro Manila and Cebu. Settle: pipeline measurement from the PBF.
2. Share of Philippine OSM objects with a `wikidata` tag, and Overture Places and Addresses coverage. Settle: one pipeline spike each.
3. Whether the Open-Meteo air quality endpoint shares the forecast call budget, and whether `uv_index` is available in the forecast `current` block. Settle: read the forecast docs and a counted test during the first build step.
4. PHIVOLCS, DENR-EMB, Quezon City and Makati portals, Wikimedia Commons licences for Philippine station photos. Not opened in this pass.
5. First-party NOAH licence statement. Settle: owner outreach.
6. OSM wiki pages (Philippines data sources, jeepney routes) were unreachable from this machine on 2026-12-16; claims about OSM community import rules stay single-source from B.
