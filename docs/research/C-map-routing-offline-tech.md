# Research track C: map, routing, offline and platform technology

> Research date: 2026-12-13
> Siblings: track A (users, accessibility, law, comparables), track B (Philippine data sources). This file stays on technology.
> Method: Every number below is tagged: **[V]** verified directly (npm, GitHub API, curl, a page I opened), **[S]** stated by an opened source, **[E]** my estimate with the method shown, **[M]** from memory and NOT verified (requires confirmation). Nothing marked [E] or [M] may be used as a fact in a spec or an acceptance threshold without the spike named next to it.
> No installs, no app code, no commits were made. One-off scratch (npm pack of three packages for size checks) lives outside the repo.

## 0. Decision questions

| # | Question (an answer changes the stack, the spec or the schedule) | Answered in |
|---|---|---|
| Q1 | Which map renderer and tile format, and where can a ~1 GB tile file live for free with no new account? | §1 |
| Q2 | How do we style the pedestrian network so fit is never conveyed by colour alone, and what does a screen-reader user get instead of the canvas? | §2 |
| Q3 | Which routing engine can apply per-user hard filters and dynamic costs (night, rain, hazards) offline in the browser and nationwide online, without a server we cannot host for free? | §3 |
| Q4 | What search/geocoding works with no paid API, offline, in English and Filipino? | §4 |
| Q5 | Is a pure PWA enough for "pocket mode" (screen off, voice, haptics, location)? | §5 |
| Q6 | What gives bilingual voice guidance that is free, legal to redistribute and works offline? | §6 |
| Q7 | Can faces, plates and EXIF be handled on-device with redistributable models? | §7 |
| Q8 | What backend can run reports, Hatid and the console on Vercel Hobby with no new account, and what must stay static? | §8 |
| Q9 | Can a monthly national pipeline run on free CI? | §9 |
| Q10 | Which front-end stack gives the best chance at the Lighthouse gates on a mid-range Android? | §10 |
| Q11 | Which code licence fits ODbL and CC BY-SA? | §11 |

## 1. Summary of recommendations (one screen)

| Area | Recommendation | Main reason | Confidence |
|---|---|---|---|
| Renderer | MapLibre GL JS (v6.22.0, 2026-12-10), loaded lazily | The only open vector renderer with data-driven line patterns/dasharrays; no key | High |
| Tile format | PMTiles (single-file, range requests), custom Planetiler profile with a LANDAS pedestrian layer | Protomaps basemap schema has no incline, surface, lit or kerb attributes | High |
| Tile/data host | A public GitHub repo's **GitHub Pages** site (CORS `*`, range works, [V]) for files under 1 GB total; jsDelivr (files ≤ 20 MB) as a chunk mirror; OpenFreeMap only as an online-only fallback basemap | GitHub Releases has no CORS [V]; Vercel Hobby cannot take 1 GB; Hugging Face needs a new account | Medium-high |
| Routing | Custom tiled pedestrian graph (binary, typed arrays) + A* in a Web Worker; same code online and offline; **no routing server** | Valhalla/GraphHopper/OSRM need a server we cannot run free; per-request cost functions defeat precomputed shortcuts | Medium-high |
| Search | Static sharded index (MiniSearch-class) built in the pipeline, per-area packs for offline; Photon/Nominatim public servers are not usable for production autocomplete | Nominatim policy forbids autocomplete [V]; Photon planet index is 95 GB [S] | High |
| Platform | PWA first for foreground and "screen-on pocket" guidance; **Capacitor wrapper** (free MIT background-geolocation plugin + native TTS) is the only route to true screen-off guidance; TWA adds nothing for that | Geolocation updates are only for visible, fully active documents (W3C spec [S]) | High on the spec fact; medium on the Android field behaviour (needs a device spike) |
| Voice | Layered: Web Speech (`fil-PH`/`en`) when a real voice exists → volunteer-recorded CC0 clips for the closed instruction set → non-speech cues + haptics + text | No free redistributable Filipino TTS model exists: Piper has none [V], MMS-TTS is CC-BY-NC [V], eSpeak NG has none [S] | High |
| Photo privacy | BlazeFace/MediaPipe face detector + a permissive plate detector (OpenCV LPD_YuNet candidate) + manual blur tool + canvas re-encode; no AGPL/GPL YOLO weights | Licence hygiene; false negatives are privacy leaks so a manual step is mandatory | Medium |
| Backend | Core fully static/client-side; community features on Vercel Functions + one Marketplace Postgres (an decision, see §8); keep handlers host-portable | Hobby cron is once a day [S]; WebSockets are beta and capped at 300 s [S] | Medium |
| Pipeline | GitHub Actions public-repo runners (4 vCPU / 16 GB / 14 GB SSD, free [S]); Planetiler for tiles, pyosmium for the graph | Fits a 617 MB PH extract [V] | Medium-high |
| Front end | Vite 8 + React 19 (or Preact) SPA, `vite-plugin-pwa` 2.0 `injectManifest`, i18n compiled messages | MapLibre alone is ~455 kB gzip [V]; the framework is the smaller lever; SW control matters most | Medium (needs the Lighthouse spike) |
| Licence | AGPL-3.0-or-later for code; ODbL for published derived data; CC BY-SA for Mapillary-derived media; CC0 for recorded voice clips | Network copyleft keeps hosted forks open; compatible with attribution duties | Medium (not legal advice) |

## 2. Findings

### 2.1 Basemap and tiles (Q1)

**F1.1 PMTiles + Protomaps basemap builds.** The Protomaps v4 daily builds are planet files of roughly 120 GB at zoom 0–15 [S: docs.protomaps.com/basemaps/downloads, 2026-12-13]; "each additional zoom level roughly doubles the size". The `pmtiles extract` CLI cuts a region by `--bbox` or `--region` GeoJSON and `--maxzoom`; a 0–maxzoom extract "makes minimal I/O or network requests" [S: docs.protomaps.com/pmtiles/cli]. A city example: Berlin at full zoom was 88 MB transferred for an 84 MB archive; capped at zoom 6 it was 813 kB [S: third-party tutorial found by search, single source, not opened in full]. `@protomaps/basemaps` is at 5.7.2 (2026-03-10) and `pmtiles` JS at 4.5.0 (2026-08-10), 20 kB raw / 8 kB gzip [V: npm view, npm pack].

**F1.2 Size of a Philippines extract: not measured.** Geofabrik's `philippines-latest.osm.pbf` is 616,900,722 bytes, last modified 2026-12-13 [V: curl HEAD]. Applying the planet ratio (120 GB tiles per ~75–80 GB PBF [M]) and the Berlin ratio (~1:1 [M]) gives **[E] 0.6–1.2 GB for z0–15** and **[E] 80–150 MB for z0–12** (each level roughly doubles). I did not run `pmtiles extract --dry-run` because it needs the CLI binary (a download I did not take without the maintainer's say-so). A spike settles it in minutes.

**F1.3 The Protomaps basemap cannot carry the pedestrian model.** Its roads layer exposes `kind_detail` values `sidewalk`, `crossing`, `pedestrian`, `steps` and attributes `oneway`, `is_bridge`, `is_tunnel`, `ref`, `network`... but **not** surface, incline, width, kerb, tactile paving, lit, covered, wheelchair [S: docs.protomaps.com/basemaps/layers]. The brief needs all of those on every segment (AC2, AC8). So the pedestrian layer must be our own tile layer from a custom Planetiler profile (Planetiler 0.11.2, Apache-2.0, 2026-12-08 [V]) or tilemaker (v3.2.0, 2026-08-29 [V]), while the context basemap (water, land, roads, labels) can follow the Protomaps layer recipe.

**F1.4 Free hosted tiles.** OpenFreeMap: no key, no registration, no limits on views or requests, no cookies; code MIT; funded by donations and Cloudflare [S: github.com/hyperknot/openfreemap]. Its ToS: no automated collection except offline downloads of at most 3,000 tiles and 50 MB each, four parallel requests, a unique User-Agent; "no SLA", may stop at any time [S: openfreemap.org/tos]. Required attribution: "OpenFreeMap © OpenMapTiles, Data from OpenStreetMap" [S]. The OSM Foundation tile server forbids offline use and bulk prefetch [S: operations.osmfoundation.org/policies/tiles, 2026-12-13]. So hosted tiles are a **fallback for online browsing only**, never the offline source and never the carrier of our pedestrian attributes.

**F1.5 MapLibre GL JS.** v6.22.0, published 2026-12-10, ES-module only, separate worker file `maplibre-gl-worker.mjs` [V: gh api, npm, docs.maplibre.org]. Measured from the npm tarball: `maplibre-gl.mjs` 1,130,566 B (304,610 gzip) + worker 524,620 B (150,483 gzip) + css 71,387 B (10,130 gzip) = **~465 kB gzip** [V: npm pack + gzip -9]. I found no published benchmark of GL JS frame rates on mid-range Android; one 2025 ICA abstract reports GL JS slower than Leaflet/OpenLayers/Mapbox GL for large line/polygon datasets (hardware unstated) [S: ica-abs.copernicus.org/articles/10/14/2025, snippet only]; the May 2026 MapLibre newsletter says recent pre-releases bring performance work [S: maplibre.org/news/2026-06-03]. Real-device measurement is a spike.

**F1.6 Raster alternative (Leaflet + raster tiles) is rejected.** Raster cannot restyle per profile, cannot draw data-driven patterns, and the only free global raster source (OSM) forbids offline use and prefetch [S]. Self-rendered raster for the whole country is larger than vector.

**F1.7 Where a ~1 GB file can live, with the limits I could verify.**

| Host | Account needed beyond owner's GitHub/Vercel? | Size limit | Browser range+CORS | Verdict |
|---|---|---|---|---|
| GitHub Pages (public repo, deployed by Actions) | No | Published site ≤ 1 GB; repo "recommended" ≤ 1 GB; soft 100 GB/month bandwidth; not for commercial SaaS [S: docs.github.com Pages limits] | `Access-Control-Allow-Origin: *`, `Accept-Ranges: bytes`, 206 on a ranged GET [V: curl against protomaps.github.io] | **Primary** for files and totals under 1 GB |
| GitHub Releases assets | No | < 2 GiB per asset, 1,000 assets, no total/bandwidth cap [S: docs.github.com about-releases] | Redirect to `release-assets.githubusercontent.com` returns 206 with `Accept-Ranges` but **no `Access-Control-Allow-Origin`** on a GET with an Origin header, and an OPTIONS preflight returns 405 [V: curl 2026-12-13, planetiler.jar asset] | Not usable from the browser; usable as CI artefact archive and for non-browser download |
| jsDelivr over GitHub/npm | No | Files over 20 MB on GitHub not served; packages over 150 MB not served by default [S: jsdelivr README] | `access-control-allow-origin: *`, range supported [V: curl on an npm file] | Good mirror for chunked graph/search files ≤ 20 MB; pin to tags (branch caching) |
| Vercel static (Hobby) | No (already assumed) | CLI upload of source files ≤ 100 MB [S: vercel.com/docs/limits]; Fast Data Transfer 100 GB, Fast Origin Transfer 10 GB, 1 M CDN requests/month [S: vercel.com/docs/plans/hobby] | not tested | Fine for the app shell; **not** for GB files |
| Vercel Blob (Hobby) | Created in the same Vercel account | 1 GB storage, 10 GB transfer, 10 k simple ops; blobs over 512 MB are never cached; at the cap Blob stops for 30 days [S: vercel.com/docs/vercel-blob/usage-and-pricing, 2026-09-23] | not tested | Rejected: one national file would consume all storage |
| Hugging Face dataset repo | **Yes: new HF account** | "Best-effort" free public storage; single file hard cap 500 GB [S: hf.co/docs/hub/storage-limits] | `Access-Control-Allow-Origin` echoed, `Accept-Ranges`, 206 via CloudFront-style CDN [V: curl on a public dataset file] | Technically the best fit; fails the "no new account" rule. Keep as an owner-approved optional mirror |
| Cloudflare R2, S3-compatible buckets | Yes | n/a | Protomaps recommends R2 (no bandwidth fees) [S: docs.protomaps.com/pmtiles/cloud-storage] | Out of scope under the no-new-account rule; documented as the upgrade path |

Consequence: (1) **No single national z0–15 PMTiles file on the free baseline unless the measured size is < ~900 MB**; design for tiers instead: one national file at z0–12 (E 80–150 MB) plus separate z13–15 "area packs" per Tier 1 and Tier 2 area, each cut with `pmtiles extract --bbox`, all inside a 1 GB Pages site (or split across two data repos). (2) The custom pedestrian layer should drop buildings and other bulk below z15 to keep packs small. (3) Publish area packs with a manifest (id, bbox, bytes, sha256, data date) so "see size before download" (AC13) is a manifest read, not a HEAD request. (4) Record in DECISIONS.md: "tile host = GitHub Pages in a separate public data repo; hard-limit watch at 800 MB; fallback = HF mirror needing the maintainer".

### 2.2 Accessible map styling (Q2)

**F2.1 Style-spec support.** `line-dasharray` is data-driven in GL JS from 5.8.0 (not in MapLibre Native), arrays only via `["literal", …]`; `line-pattern` is data-driven in GL JS from 0.49.0 and needs power-of-two sprite images; both zoom-expression evaluation is integer-zoom only; `line-offset` and `line-width` are data-driven [S: maplibre.org/maplibre-style-spec/layers, 2026-12-13]. So fit classes can be encoded as width + dash/pattern + a symbol label simultaneously, driven by a feature-state or a tile attribute.
**F2.2 Contrast.** WCAG 2.2 SC 1.4.11 requires 3:1 for graphics needed to understand content; the page does not mention maps but the principle applies to route lines against the basemap [S: w3.org/WAI/WCAG22/Understanding/non-text-contrast]. Colour-blind-safe palettes (Okabe-Ito class) [M, no source opened] should be validated with the `dataviz` validator in the design task.
**F2.3 Screen readers.** A WebGL canvas is not accessible. Guidance found: always provide a non-map equivalent (list/table of locations, directions), keep `role="application"` out because it suspends reading mode, use `role="dialog"` for rich popups, test keyboard-only and with a screen reader [S: NPS/NPMap, Minnesota IT, mgifford maps guide, Azure Maps docs; all opened only as search snippets, medium]. The maplibre-gl-js issue tracker shows no open accessibility item at the time of reading (only #7574 docs curation) [S: github.com/maplibre/maplibre-gl-js/issues, 2026-12-13], i.e. no upstream fix is coming; we own it.

Consequence: map is a visual layer; every map fact needs a DOM twin: "Nearby" list (features within N m, sorted, with attributes), route step list, segment inspector panel reachable by keyboard, `aria-live="polite"` region for guidance and `assertive` only for hazards. Style fit by three channels (colour-blind-safe colour, width, dash/pattern) plus inspector text. Add an automated check that no style layer uses colour as the only property that varies by fit class.

### 2.3 Pedestrian routing engines (Q3)

**F3.1 Engines compared.**

| Engine | Pedestrian/wheelchair support | Runs in browser? | Free to host for LANDAS? | Verdict |
|---|---|---|---|---|
| Valhalla 3.9.3 (2026-11-17) [V] | Pedestrian costing with `type` foot/blind/wheelchair, `walking_speed` 5.1 default, `step_penalty`, `elevator_penalty`, `use_hills`, `sidewalk_factor`; `max_grade` not documented on the page I opened [S: valhalla.github.io route api-reference] | **No WASM build found**; official Node bindings exist, bundling issues with WASM noted by Ferrostar [S, search] | No: needs a server and tile set | Reject as runtime; **use as CI cross-check oracle** (run a sample of routes in the pipeline and compare costs) |
| GraphHopper 11.1 (2026-09-29, Apache-2.0) [V] | Foot/wheelchair profiles; custom models via JSON (`speed`, `priority`, areas) per request, slower than CH [S: docs.graphhopper.com custom-model] | 2014 TeaVM proof only, not maintained [S: graphhopper.com blog 2014] | No (Java server) | Reject as runtime |
| OSRM v26.11.0 (2026-11-01, BSD-2) [V] | Foot profile is Lua, fixed at preprocessing (MLD/CH); no per-request weights beyond excludes | No | No | Reject: dynamic costs impossible |
| BRouter (MIT; the nrenner repo last pushed 2021, the active fork is abrensch/brouter, v1.7.10 2026-07-17 [V]) | Profiles are scripts evaluated at query time; segment files | JVM/Android, not browser | Server needed | Reject (idea worth borrowing: profile script at query time) |
| AccessMap unweaver (nbolten/unweaver, last push 2023-02-16 [V]) | Config-driven dynamic cost routing on OpenSidewalks | Python server | No | Reference design only; stale |
| pgRouting | SQL on PostGIS | No | No | Reject |
| Custom tiled graph + A* in a Worker | Whatever we encode | **Yes** | **Yes** (static files) | **Recommended** |

**F3.2 How others do client-side routing.** OsmAnd computes on the device with its own Highway-Hierarchy scheme and falls back to plain A* "for highly customised profiles"; it rejected contraction hierarchies because 10+ routing parameters make shortcut precomputation explode, regional downloads need whole-network CH, and updates are heavy [S: docs.osmand.net/blog/fast-routing]. Routable Tiles research finds bandwidth the main bottleneck for client-side route planning [S: media.ccc.de sotm2019 talk, snippet]. A GitHub project (`brx`) runs A* in a Worker with a service-worker cache [S: snippet, unverified quality]. Generic JS A*: `ngraph.path` 1.6.1 (2025-11-18) [V], but a purpose-built typed-array graph will be faster and lighter than an object graph [E].
**F3.3 Why contraction hierarchies are wrong here.** AC5–AC9 need hard limits and costs that change per user and per minute (night, rain, flood pins, lift status). CH/MLD bake one cost into shortcuts. Hard filters only *remove* edges, which is cheap on a plain graph; dynamic costs just multiply edge costs at relax time. A* with a good heuristic over a pedestrian graph of city size is fast enough in a Worker [E, to be benchmarked].
**F3.4 Graph size estimate (the pedestrian-walkable subset: footways, sidewalks, crossings, steps, paths, pedestrian streets, and roads walkable without a sidewalk).**
Method: the whole PH PBF is 617 MB [V]. I could not count ways: the public Overpass server rejected the request ("permanently banned" for this IP, [V]) and a second instance returned an error; a local `osmium`/`pyosmium` count was not run because nothing may be installed in this task. Estimates, low confidence:
- Whole PH: **[E] 4–10 M nodes after dropping degree-2 geometry nodes into polylines, 5–12 M directed-collapsed edges**. At 16–24 B per edge (two u32 node ids, u16 length decimetres, u8 flags, u8 incline/width/surface classes, u16 cost class, optional u32 geometry offset) that is **[E] 80–290 MB raw, 25–90 MB brotli** for the country. Geometry for the map comes from the vector tiles, not the graph; only route-line geometry for the chosen path is fetched.
- Metro Manila (dense, ~7–9 % of PH edges by population density [M]): **[E] 0.4–1.0 M edges, 6–20 MB raw, 2–7 MB compressed**.
- Search/gazetteer: see §2.4.
Consequence: the whole-country graph fits in a GitHub Pages site as ~150–400 graph tiles; Metro Manila is small enough to download in one go on slow data. A spike must replace these estimates with counts from the real PBF before the architect fixes tile sizes (target: each graph tile 0.3–1.5 MB compressed).
**F3.5 Recommended routing architecture.**
1. Pipeline builds `graph tiles` (z13 grid ≈ 4.9 km at the equator [M]) with per-edge typed attributes (length, incline class, width class, kerb height class, surface class, lit, covered, step flag, crossing type, tactile paving, wheelchair tag, confidence class, source ids) plus node tiles for barrier/elevator nodes; adjacency stored per tile with border node ids shared across tiles.
2. Client Worker loads tiles on demand along the search corridor (bounding ellipse of start/target), caches them in IndexedDB/OPFS, runs bidirectional A* with the profile's **hard filter** (edge removed) and **soft cost** function; dynamic layers (hazards, floods, lift status, night/rain multipliers) are separate small overlay tiles/JSON merged at query time.
3. Up to three distinct routes via penalty-and-rerun (increase cost of edges used by route 1 by a factor, re-run) plus "plateau"-style checks; "why not this way?" is answered by re-evaluating the filter on a named edge.
4. **No routing server.** Long trips (> ~15–20 km walking) are out of v1 pedestrian scope; for them show distance and plan in legs or refuse honestly. If the corridor has not been downloaded, the client downloads graph tiles over the network at query time (Pages/jsDelivr) rather than calling a server. A coarse "arterial skeleton" level (E 5–15 MB nationwide) can be added later for long trips by running A* on the skeleton first and refining in tiles (OsmAnd's hierarchy idea, without per-profile shortcuts).
5. Offline reroute is the same Worker on cached tiles, so AC12's "rerouting inside the downloaded area" falls out of the design.
6. Use Valhalla (pedestrian/wheelchair) in CI as an independent oracle on ~200 sampled OD pairs per city to catch gross routing errors and to give the persona walkthrough a baseline "mainstream routing" comparison.
Rejected: server routing (cannot be hosted free); CH/MLD; WASM Valhalla (does not exist as a maintained build; building it is a research project).

### 2.4 Search and geocoding (Q4)

**F4.1 Public Nominatim is not available for our use.** Policy: max 1 request/second absolute; **no autocomplete**; no systematic queries; results must be cached; apps must be switchable off; "no-code, low-code, or vibe-coding platforms must not build in the public API as a generic geocoding or place search service" [S: operations.osmfoundation.org/policies/nominatim, 2026-12-13]. **F4.2 Photon** public demo is "okay … very occasional searches"; self-hosting needs Java 21+, planet index ~95 GB growing ~10 %/year, ≥ 64 GB RAM recommended; Apache-2.0; 1.3.0 (2026-08-07) [S: github.com/komoot/photon; V release]. **F4.3 Pelias** MIT, Elasticsearch 7/8, multiple importers; sizing not documented on the page [S: github.com/pelias/pelias]. Neither Photon nor Pelias can be hosted on Vercel Hobby (250 MB uncompressed function, 2 GB RAM [S: vercel.com/docs/functions/limitations, 2026-08-24]).
**F4.4 Client index options.** MiniSearch 7.2.0 (2025-09-16) and FlexSearch 0.8.212 (2025-09-06) [V npm]; official SQLite WASM 3.55.0 for FTS5 over OPFS (2.5 MB unpacked) [V npm; capability from vendor docs, not opened]. Prefer plain JS index shards: no WASM cost, easy to cache.
**F4.5 Design.** Pipeline emits (a) a *national gazetteer-lite* (cities/municipalities, barangays keyed by PSGC, stations, major landmarks, ~42,000 barangays [M]) of an estimated **[E] 3–8 MB brotli**, always cached at install; (b) per-area *POI/street packs* sharded by the first two normalised characters, one file per shard per area; downloaded with the area (offline search = AC4). Normalisation: lowercase, NFD diacritic stripping (Muñoz→munoz), collapse punctuation, expand/alias `Brgy/Bgy/Barangay`, `St/Street/Kalye/Calle`, `Ave`, `Blvd`, `Rd/Daan`, `Sto./Sta./San`, `Pook`, `Purok`, "Lungsod ng X"/"X City", "Bayan ng X"; keep `name`, `name:tl`/`name:fil`, `name:en`, `alt_name`, `old_name`, `official_name` as separate search fields; Filipino bigram/prefix tolerant (e.g. "may"/"mayn" for "Maynila") by edge n-grams, not stemming [aliases and tag habits from general knowledge; the OSM wiki Philippines page could not be fetched, connection refused; verify with the Philippine OSM community]. Consequence: AC4 is met with static files only; online detail search for places outside downloaded areas is an on-demand shard fetch; a self-hosted Photon/Pelias is a documented non-baseline option. OSMF geocoding guideline: a geocoder on modified OSM data that is used publicly triggers share-alike for that database, not for each result; storing individual results is fine [S: osmfoundation.org Geocoding guideline] so publishing the index under ODbL satisfies it.

### 2.5 PWA capabilities on Android Chrome and the TWA/Capacitor question (Q5)

**F5.1 Location in the background.** The W3C Geolocation spec: position updates are "exclusively for fully-active visible documents"; hidden documents wait [S: w3.org/TR/geolocation §6.5, 2026-12-13]. MDN does not promise background updates [S]. Practitioner and bug-tracker evidence agrees that Chrome Android stops delivering updates when the tab is not current or the screen is off (Mozilla bug 1482733 text; Progressier note; W3C device-apis discussion threads, all via search snippets) [S, medium]. **F5.2 Wake Lock** is released automatically when the page is hidden and can be rejected under battery saver; must be re-requested on visibility change [S: MDN Screen Wake Lock]. So the PWA can keep guiding only while the screen is on and the page is visible. **F5.3 Vibration**: `vibrate()` returns false when the document is not visible, needs sticky user activation, pattern ≤ 10 entries, entry ≤ 10,000 ms; any visibility change aborts running vibration [S: w3.org/TR/vibration]. **F5.4 Speech.** `speechSynthesis.speak()` without user activation errors (Chrome M70/M71 change, Android the main target of the abuse) [S: blink-dev thread dated 2018-09-14, old; recheck]. Whether speech continues with the screen off on Chrome Android is **not established** by any source I found (search returned only iOS and unrelated results); treat as unknown and spike on a real phone. **F5.5 Storage.** Chrome: an origin may use up to 60 % of disk, `estimate()` always reports 60 % of disk, only IndexedDB and Cache API are counted, default is best-effort/LRU eviction unless persistent storage is granted; OPFS recommended for file content; "installed PWAs" are exempt from Safari's 7-day cap [S: web.dev/articles/storage-for-the-web]. A 100–500 MB offline area is far below quota on a phone with several GB free; the risk is eviction, so request `navigator.storage.persist()` at first download and show the status. **F5.6 Background and periodic sync** (Chromium-only, installed PWA) could not be verified (Chrome docs page 404 at the URL tried): use as progressive enhancement only; the baseline is "flush the queue on `online`, on `visibilitychange`, and on app start" [M]. **F5.7 Install criteria** (Chrome): HTTPS, `name`/`short_name`, 192 px and 512 px icons, `start_url`, `display` standalone/fullscreen/minimal-ui, no `prefer_related_applications`, plus user engagement (a tap and ~30 s) [S: web.dev/articles/install-criteria]. The page does not say a service worker is required; AC12 requires one anyway.
**F5.8 TWA.** A TWA renders the PWA in the user's Chrome ("same behavior as a regular browser"), requires Chrome ≥ 72 and Digital Asset Links; Bubblewrap 1.28.1 (2026-12-01, Apache-2.0) generates it and its repo contains `LocationDelegationFeature` and notification delegation code [S: developer.chrome.com TWA overview; V gh api tree]. Delegation only moves the *permission prompt* to Android; the page is still a Chrome tab subject to the visibility rule. TWA gives Play distribution and an icon, **not** pocket mode.
**F5.9 Capacitor.** Capacitor 9.2.0 (2026-12-11) [V]. `@capacitor-community/background-geolocation` (MIT, repo pushed 2026-12-08, v2.0.0 for Capacitor 9) runs an Android **foreground service with a mandatory notification**, needs `POST_NOTIFICATIONS` on Android 13+, minimum SDK 26; open issues include updates halting after ~5 minutes (#89) and WebView HTTP throttling after ~5 min in the background [S: github.com/capacitor-community/background-geolocation]. `transistorsoft/capacitor-background-geolocation` (MIT repo) requires a purchased licence for **release** builds [S] → rejected (paid). A native TTS plugin can use the OS engine with `fil-PH` and keeps speaking with the screen off (standard Android TextToSpeech behaviour [M]).
**Decision.** A pure PWA is enough for: map, planning, foreground turn-by-turn with the screen on (wake lock, dimmed "pocket view" that locks touch and shows large text), voice while the page is visible, haptics while visible. A pure PWA is **not** enough for the brief's "phone in a pocket, screen off" guarantee. Therefore: build the guidance engine against two ports (`LocationSource`, `SpeechSink`/`HapticSink`) with web implementations first; schedule a Capacitor wrapper (same web build, community MIT plugin, native TTS, foreground service) as the Android "pocket mode" release; publish the APK as a GitHub Release asset (needs no store account; Play Store would need a paid developer account [M]). Android sideload/developer-verification changes in 2026 are reported [M]: verify before promising APK-only distribution. Do not ship a TWA unless Play distribution of the plain PWA is wanted.
Consequence for SPEC: AC11/AC12 stay PWA-testable ("screen on, page visible, offline"); add an explicit AC for pocket mode scoped to the Capacitor build, and say in the UI that screen-off guidance needs the app build. The first Phase-2 task is an on-device spike measuring: location events with screen off in Chrome Android PWA, TTS and `<audio>` with screen off, vibration with screen on/dim.

### 2.6 Text-to-speech and recorded clips (Q6)

**F6.1 Android.** Google Text-to-speech lists "Filipino (Philippines)" among supported languages (TalkBack help, ©2026) [S: support.google.com/accessibility/android/answer/11101402]; users install voice data per language [S, older help text]. **F6.2 Chrome Android quirks.** The voice list is an unfiltered list of languages including ones whose pack is not installed; picking one whose pack must be downloaded silently falls back to an English voice; the user may need to choose a default voice per region; names use underscores [S: readium.org/speech/docs/WebSpeech.html]. So `getVoices()` cannot prove a Filipino voice will speak. **F6.3 Free offline TTS models.** Piper's `voices.json` lists 191 voices across 65 locales and **none for fil/tl/ceb** [V: huggingface.co/rhasspy/piper-voices, 2026-12-13]; the original `rhasspy/piper` is archived (last release 2023-11-14) and development moved to `OHF-Voice/piper1-gpl`, GPL-3.0 [V gh api]. `facebook/mms-tts-tgl` exists (145 MB fp32 safetensors) but is **CC-BY-NC-4.0** [V: HF API], non-commercial and not freely redistributable under an OSI-style open project; eSpeak NG (GPL-3.0, release 1.52.0 2024-12-12) lists no Filipino/Tagalog [S: docs/languages.md]. sherpa-onnx (2.0.4, 2026-12-09) can run VITS/Piper/MMS/Kokoro models in WASM but ships no Filipino model I could verify [S: k2-fsa.github.io]. Google Cloud TTS has `fil-PH` Standard/WaveNet/Neural2 voices (10) [S: docs.cloud.google.com/text-to-speech/docs/voices] but needs a Cloud billing account → violates the rules.
**F6.4 Recorded clips.** The instruction set is a closed grammar: turn left/right/slight/sharp/keep, cross at light/zebra/unmarked crossing, steps up/down (n), ramp, kerb up/down, lift, escalator, distance bands, "arrived", "off route", hazard-ahead classes, mode changes, reroute prompts. Estimated **[E] 250–400 clips per language, ~3–6 s each, ~1–2 MB per language with Opus at 24 kbps**. Street names remain dynamic and must come from TTS (or be shown as text/beep when no voice exists). Legal and free generation: have volunteer speakers (owner and community, with a written CC0 release per speaker) record them; commit under CC0 with a `VOICES.md` attribution-optional note; do not use outputs of services whose terms we have not read.
Consequence: voice stack = (1) Web Speech with an explicit "test voice" step in onboarding (speak a sentence, ask "did you hear Filipino?"; store the result) → (2) recorded EN/FIL clips for the grammar, played via `<audio>`/Web Audio, with street names spoken by TTS if available or shown on screen → (3) earcons + distinct haptic patterns + large text. Add a recording task and a clip manifest to the task graph before the Navigate epic; do not wait for a TTS model.

### 2.7 On-device photo privacy (Q7)

**F7.1 Faces.** MediaPipe Face Detector uses BlazeFace short-range, 128×128 input, 2.94 ms CPU / 7.41 ms GPU on a Pixel 6 (vendor figures) [S: developers.google.com/edge/mediapipe/solutions/vision/face_detector]; `@mediapipe/tasks-vision` 1.4.0 (2026-12-12) loads `blaze_face_short_range.tflite` on the web [V npm; S docs]. The page does not state the model's licence; the model card is reported to carry Apache-2.0 [M]: **verify before bundling**. Short-range is tuned for faces within ~2 m; street photos have small faces → also run on 2× tiles or use the full-range model, with a manual blur brush for misses. **F7.2 Plates.** Candidates found: OpenCV Zoo `LPD_YuNet` (folder carries an Apache-2.0 LICENSE; weights licence unverified) [S: huggingface.co/opencv/opencv_zoo, snippet]; `open-image-models` YOLOv9 ONNX plate detectors (weights reportedly MIT but the YOLOv9 reference code is GPL-3.0) [S: snippet, unverified]; `lpreditor` is GPL-3.0 [S]. Avoid YOLO-family weights unless the licence is explicit. Runtime: `onnxruntime-web` 1.31.1 (2026-11-12) [V], or the MediaPipe object detector. **F7.3 EXIF.** Re-encoding through `canvas` (or `createImageBitmap` + `OffscreenCanvas`) drops all metadata; apply orientation first [M, standard behaviour; test in the spike]. `piexifjs` is unmaintained (2022-06-23) [V], not needed.
Consequence: pipeline: pick/capture → downscale to ≤ 1600 px long edge → orient → detect faces and plates (WASM/WebGPU in a Worker, lazy-loaded only when the user adds a photo) → show preview with detected boxes already blurred and a brush to add more; **the Share button stays disabled until the user confirms the preview** → canvas re-encode (JPEG/WebP) → upload. Treat detectors as assist, not guarantee: moderation view only shows blurred images; unblurred original never leaves the device. Model licences are a gate in the capability plan (T-technical review); if no plate model has a clean licence, ship v1 with manual plate blur and an automatic "possible plate" hint only.

### 2.8 Backend and hosting (Q8)

**F8.1 What Vercel Hobby gives** (all [S: vercel.com docs, pages dated 2026-07..11]): Functions 2 GB / 1 vCPU, max duration 300 s, 250 MB uncompressed bundle, request and response bodies 4.5 MB (streamed responses exempt); 1 M function invocations, 4 CPU-hours active CPU, 360 GB-hrs memory, 100 GB Fast Data Transfer, 10 GB Fast Origin Transfer, 1 M CDN requests per month; 100 deployments/day; **cron jobs once per day with ±59 min precision**; Hobby teams exceeding limits are paused for ~30 days and "a paused Hobby team doesn't resume on its own". **F8.2 Terms.** The Hobby plan is for personal, non-commercial use (Vercel ToS wording as summarised by search; fair-use guidelines page opened but the policy text sections were empty in the fetch) [S, medium]; a paused open-source data-viz project is reported in the Vercel community forum [S: community.vercel.com thread, snippet]. A public-benefit open-source civic app is probably acceptable, but LGU officers using a console is a grey zone: ask Vercel (support) or accept portability risk. **F8.3 Databases.** Marketplace storage (Neon, Prisma Postgres, Supabase, AWS Aurora Postgres; Upstash Redis) is provisioned from the Vercel dashboard/CLI with credentials injected as env vars and "unified billing"; `vercel install neon --billing-plan free` appears in the docs [S: vercel.com/docs/marketplace-storage, 2026-09-17]. Whether it creates a separate provider-side account is not stated; I would treat it as "a new provider relationship created through Vercel" → **decision, log in DECISIONS.md**. Vercel's own Global Config allows 50,000 reads but only 250 writes/month on Hobby [S] → unusable for reports. Blob 1 GB shared with nothing else is fine for blurred photos at ~150 kB each ≈ 6,000 photos [E] before the cap. **F8.4 Realtime.** Vercel Functions now support WebSockets (public beta, Fluid compute) with connections closed at max duration (300 s on Hobby) and a need for Redis to fan out; SSE is bounded the same way and `EventSource` reconnects with `Last-Event-ID` [S: vercel.com/kb/guide/do-vercel-serverless-functions-support-websocket-connections]. Hatid at 10-second polling with 5 s CDN micro-caching is cheaper and simpler: a sender updates every 10 s, each viewer polls every 10 s = 360 invocations/viewer-hour [E]; 1 M invocations/month ≈ 2,700 viewer-hours before pause [E]. **F8.5 Scheduling.** With once-a-day cron, hazard expiry must be computed at read time from `expires_at`; Hatid "overdue" cannot be a cron job: compute lazily on viewer poll and via the sender's last check-in; for contacts who are not polling, an external scheduler is needed (GitHub Actions `schedule` with a documented minimum interval [M], best-effort) or push notifications from the sender's app only while it runs. Say so honestly in the Hatid spec (AC20).
Consequence: architecture split — **Static plane** (free, no server): app shell, map tiles, graph, search shards, voice clips, area manifests, station pages' static data, coverage reports. **Dynamic plane** (small, replaceable): auth, reports, confirmations, Hatid, console, moderation, exports, audit log. Write the dynamic plane as standard Request/Response handlers (Web-standard `fetch` API style) behind a thin adapter so it can move to Cloudflare Workers/Node/Docker unchanged. Keep every dynamic feature failing soft: if the server is unreachable or paused, the static plane (navigate, offline, search, local profiles, queued pins) keeps working.

### 2.9 Data pipeline tooling (Q9)

Versions [V]: Planetiler 0.11.2 (Apache-2.0, 2026-12-08), tilemaker v3.2.0 (2026-08-29), osmium-tool v1.19.0 (2026-01-18), pyosmium v4.4.0 (2026-12-10), osm2pgsql 2.3.1 (2026-07-05), tippecanoe 2.79.0 (2025-07-24). GitHub-hosted `ubuntu-latest` on a public repo: 4 vCPU, 16 GB RAM, 14 GB SSD; "free and unlimited on public repositories" [S: docs.github.com runners reference, 2026-12-13]. Public GitHub Pages: 10 builds/hour soft limit (not applicable to custom Actions workflows) [S]. Source extract: Geofabrik daily `philippines-latest.osm.pbf` 616,900,722 B [V]. **Plan:** `Actions (monthly cron + manual)` → download PBF → verify extract timestamp → `planetiler` with a custom profile (context + pedestrian layers) → `pmtiles extract` per tier/area → pyosmium (or a small Rust/Python tool) builds the graph tiles, search shards, coverage statistics, manifest → run Valhalla oracle samples → publish to the data repo's Pages branch. Windows development: Planetiler runs anywhere with the required JDK (version requirement not verified; check its README); osmium-tool has no official Windows build I verified, so use pyosmium wheels or WSL/Docker locally; CI is Linux so the pipeline is defined there first. Artefact storage: Actions artefacts for intermediates (retention default not verified [M]), final files only in the Pages site (≤ 1 GB) with older versions kept as GitHub Release assets for reproducibility (not browser-served). Consequence: every output carries `data_date` (extract timestamp) shown in the UI (AC3); the pipeline must fail the build if output total > 900 MB.

### 2.10 Front-end stack (Q10)

Versions [V: npm view, 2026-12-13]: Next.js 16.5.1; React 19.3.1; Preact 11.3.0; Svelte 5.61.0; Solid 2.0.5; Vite 8.4.2; `vite-plugin-pwa` 2.0.0 (2026-10-03) which wraps `workbox-build` 7.4.1 and lists React/Svelte/Solid/Preact/SvelteKit/Astro integrations [S: vite-pwa-org.netlify.app]; `@serwist/next` 9.6.0 (2026-11-25), recommended by the Next.js docs for service-worker offline caching, with the docs also offering an experimental `useOffline` hook [S: nextjs.org/docs/app/guides/progressive-web-apps, last updated 2026-11-23]; `@inlang/paraglide-js` 3.5.1 (compile-time messages) and `i18next` 27.2.12.
Weight perspective: MapLibre ≈ 465 kB gzip [V] dwarfs any framework; I did not measure framework bundles (React/Preact numbers are [M]: ~45–55 kB vs ~4–5 kB gzip core). The performance levers that matter on a mid-range Android: render the shell and list UI before the map; load MapLibre, the pedestrian layer and detectors lazily; keep the main-thread work for routing zero (Worker); avoid hydration (SPA or static prerender); budget JS ≤ 200 kB gzip before the map chunk [E target].
Options: (A) **Vite + React 19 SPA** (+ prerendered static trust/coverage pages): full control of the service worker, no SSR runtime, best accessibility component ecosystem (React Aria/Radix); (B) Vite + Preact (via compat only if needed): smaller, slight library-compat risk; (C) Svelte 5/SvelteKit static: smallest runtime, compile-time i18n fits, smaller accessible-component ecosystem; (D) Next.js 16 static export + Serwist: familiar on Vercel, but the SSR/RSC machinery is unused, service-worker integration is a third-party plugin, and Server Actions are lost with static export [S: Next docs] → rejected for the app, acceptable for a separate marketing site.
Recommendation: **A, with a day-one Lighthouse spike on a throttled Moto-G-class profile comparing A and B (same map, same pages); pick B only if the spike shows ≥ 8 Lighthouse performance points**. i18n: Paraglide (compile-time, type-safe keys → build fails on a missing Filipino string, directly serves AC24) with `Intl` for numbers/dates/plurals [Paraglide benefits from vendor docs not opened: medium]. Use `injectManifest` so the service worker is our own code (area downloads, range handling, update flow).

### 2.11 Open-source licence (Q11)

OSMF community guidelines (opened): rendered **raster** images are usually Produced Works; the test is intent — if the output is meant for extracting the original data it is a database, and publishing a Produced Work obliges the underlying (or altered) database to be available (ODbL 4.6) [S: osmfoundation.org Produced Work guideline]. Vector tiles, our routing graph and our search shards are plainly extractable data, i.e. **Derived Databases → must be published under ODbL** with OSM attribution; individual geocoding results are insubstantial extracts and may be combined with other data without share-alike, but bulk aggregation into a general geodatabase triggers share-alike [S: Geocoding guideline]. A Collective Database guideline page was not found (404). Mapillary: images CC BY-SA 4.0, attribution "Title by username, CC-BY-SA, link", dataset-specific exceptions possible; the legal status of API-derived detections is unclear in the sources I found [S: help.mapillary.com, mapillary.com/legal (effective 2024-02-15), snippets] → publish Mapillary-derived photos with attribution and under CC BY-SA, keep detections as hints that humans confirm before they enter the ODbL graph. AGPL-3.0: network use obliges source offer; whole work under AGPL; separate aggregated works unaffected [S: choosealicense.com]. Code licence is independent of data licence; data files get their own LICENSE (ODbL 1.0) and `ATTRIBUTION.md`.
Recommendation: **code AGPL-3.0-or-later** (keeps hosted forks/LGU deployments open, consistent with civic intent; compatible with MIT/BSD/Apache dependencies, incompatible with GPL-2-only and with CC-BY-NC models), **data ODbL-1.0**, **recorded voice CC0-1.0**, **docs/design CC BY 4.0**. Alternative MIT/Apache-2.0 is acceptable if the maintainer wants maximal adoption by LGUs/vendors; the cost is closed hosted forks. Not legal advice; ask the maintainer to pick between AGPL and Apache-2.0 (Decision recorded in DECISIONS.md; I recommend AGPL).

## 3. Consolidated architecture proposal (for the architect)

```
GitHub Actions (monthly)            Static data repo (GitHub Pages, ≤ 1 GB)             Client (PWA, Vite)
Geofabrik PH PBF  ───────►  tiles/ph-z0-12.pmtiles           ◄── range reads ──  MapLibre + pmtiles protocol
  planetiler (ctx + ped)     tiles/areas/<id>-z13-15.pmtiles ◄── area download ──  OPFS (persist())
  pyosmium graph build       graph/<z13 tile>.bin.br         ◄── on-demand/area ──  Routing Worker (A*, profiles)
  search shards              search/<area>/<shard>.json.br   ◄── on-demand/area ──  Search Worker (MiniSearch-class)
  Valhalla oracle (tests)    voice/{en,fil}/*.opus + manifest                        Guidance engine (ports: Location, Speech, Haptic)
  manifest + data_date       manifest.json (sizes, sha256, bbox, date)               IndexedDB queue (pins) ─► Dynamic plane (Vercel Functions + Postgres):
                                                                                       reports, Hatid, console, moderation (host-portable handlers)
Optional wrapper: Capacitor (same build) for screen-off pocket mode (foreground-service location + native TTS)
```

## 4. Size and limit numbers (one table)

| Item | Number | Tag | Source |
|---|---|---|---|
| Geofabrik PH PBF | 616,900,722 B, modified 2026-12-13 | V | curl |
| Protomaps planet z0–15 | ~120 GB | S | docs.protomaps.com |
| PH basemap z0–15 | 0.6–1.2 GB | E | ratio, §2.1 |
| PH basemap z0–12 | 80–150 MB | E | halving per level |
| Whole-PH pedestrian graph | 25–90 MB brotli (80–290 MB raw) | E | §2.3, spike needed |
| Metro Manila graph | 2–7 MB brotli | E | §2.3 |
| MapLibre 6.22.0 | ~465 kB gzip (main 305 + worker 150 + css 10) | V | npm pack |
| pmtiles 4.5.0 | 20 kB raw / 8 kB gzip | V | npm pack |
| GitHub Pages | site ≤ 1 GB, 100 GB/month soft, 10 builds/h soft | S | docs.github.com |
| GitHub Release asset | < 2 GiB each, 1,000 per release | S | docs.github.com |
| jsDelivr | GitHub file ≤ 20 MB, package ≤ 150 MB | S | jsDelivr README |
| Vercel Hobby static upload (CLI) | 100 MB | S | vercel.com/docs/limits |
| Vercel Hobby functions | 2 GB RAM, 300 s, 250 MB, 4.5 MB bodies | S | vercel.com/docs/functions/limitations |
| Vercel Hobby usage | 1 M invocations, 100 GB FDT, 10 GB FOT, 4 CPU-h | S | vercel.com/docs/plans/hobby |
| Vercel Hobby cron | once/day, ±59 min | S | vercel.com/docs/cron-jobs/usage-and-pricing |
| Vercel Blob Hobby | 1 GB, 10 GB transfer, 512 MB cache cap | S | vercel.com blob pricing |
| Chrome storage | origin ≤ 60 % of disk, evict LRU unless persisted | S | web.dev |
| OpenFreeMap offline downloads | ≤ 3,000 tiles and 50 MB each, 4 parallel | S | openfreemap.org/tos |
| Nominatim public | 1 req/s, no autocomplete | S | OSMF policy |
| Photon planet index | ~95 GB, ≥ 64 GB RAM | S | github.com/komoot/photon |
| GH Actions runner (public) | 4 vCPU / 16 GB / 14 GB SSD, free | S | docs.github.com |
| Voice clips | 250–400 per language, 1–2 MB Opus | E | §2.6 |
| MMS-TTS tgl | 145 MB, CC-BY-NC-4.0 | V | HF API |

## 5. Options rejected (and why)

| Option | Reason |
|---|---|
| Leaflet + raster tiles | No data-driven patterns, no profile restyle, OSM tile policy forbids offline/prefetch |
| Server routing (Valhalla, GraphHopper, OSRM, pgRouting) as the runtime | Cannot be hosted on Vercel Hobby or any free no-account host; OSRM cannot take per-request weights |
| Contraction hierarchies / MLD in the client | Precomputed shortcuts conflict with per-user hard limits and live costs (OsmAnd reached the same conclusion) |
| Valhalla WASM | No maintained build found |
| Public Nominatim or Photon for production search | Policy forbids autocomplete / occasional use only |
| Self-hosted Photon or Pelias | 95 GB index, 64 GB RAM; not free-hostable |
| Piper / eSpeak NG / MMS-TTS for Filipino | No Filipino voice (Piper, eSpeak) or non-commercial licence (MMS) |
| Google Cloud TTS for clips | Billing account required |
| GitHub Releases as the browser tile host | No CORS headers |
| Vercel Blob / static for the national tiles | Hobby limits |
| Hugging Face as baseline host | New account; kept as optional owner-approved mirror |
| TWA as the pocket-mode answer | Same Chrome visibility rule; adds only distribution and permission delegation |
| Transistorsoft background geolocation | Release builds need a paid licence |
| Next.js app router for the whole app | Unused SSR/RSC weight, third-party SW integration; fine for a marketing page |
| YOLO/AGPL/GPL plate detectors | Licence conflict unless weights are explicitly permissive |

## 6. Consequences for spec, design and architecture (actionable list)

1. SPEC: add "tile/data hosting = static, no server; tile packs are tiered" under Constraints; replace "AC1 whole-Philippines smooth map" wording with "national z0–12 plus area packs z13–15; zooming past the downloaded/hosted depth shows an honest 'no detail here yet' state".
2. SPEC: AC11/AC12 are PWA-testable only for screen-on guidance; add AC "Pocket mode (screen off) in the Capacitor build"; add AC for voice fallback ladder and the recorded clip set (EN+FIL); AC13 sizes come from the manifest.
3. SPEC/AC9: dynamic layers (rain, floods, hazards, lifts) are overlay tiles/JSON merged at query time; weather data fetch must work from the client or from a static snapshot, since cron is daily.
4. DESIGN: map accessibility contract (DOM twin for every map fact, three-channel fit encoding, aria-live rules), pocket view (dim, touch-lock, large text).
5. ARCHITECTURE: two planes, ports/adapters for Location/Speech/Haptic, routing Web Worker, custom Planetiler profile with pedestrian layer, pipeline as the first build task (map and data first), manifest + checksums.
6. CAPABILITY PLAN (technical review): verify licences of BlazeFace model, LPD_YuNet weights; evaluate `pmtiles` CLI/Planetiler install in CI only; Capacitor plugin pinning; confirm Paraglide.
7. DECISIONS to log: host (GitHub Pages data repo), routing (custom A*), search (static shards), PWA-then-Capacitor, voice ladder, front-end stack (pending Lighthouse spike), licence (owner picks AGPL vs Apache-2.0), database via Marketplace (owner approval).

## 7. Evidence table

| # | Claim | Source (URL) | Date | Confidence |
|---|---|---|---|---|
| 1 | Protomaps planet build ~120 GB, z0–15, size doubles per zoom | https://docs.protomaps.com/basemaps/downloads | read 2026-12-13 | High (vendor doc) |
| 2 | `pmtiles extract` flags (bbox, region, maxzoom, overfetch), source must be clustered | https://docs.protomaps.com/pmtiles/cli | read 2026-12-13 | High |
| 3 | Protomaps roads layer lacks surface/incline/lit/kerb | https://docs.protomaps.com/basemaps/layers | read 2026-12-13 | High |
| 4 | Protomaps+MapLibre usage, flavors, glyph/sprite hosting, attribution | https://docs.protomaps.com/basemaps/maplibre | read 2026-12-13 | High |
| 5 | Storage providers for PMTiles; GitHub Pages mentioned; R2 recommended | https://docs.protomaps.com/pmtiles/cloud-storage | read 2026-12-13 | High |
| 6 | OpenFreeMap: no key/limits, MIT, attribution | https://github.com/hyperknot/openfreemap | repo pushed 2026-12-11 | High |
| 7 | OpenFreeMap ToS: offline ≤ 3,000 tiles/50 MB, no SLA | https://openfreemap.org/tos/ | read 2026-12-13 | High |
| 8 | OSM tile server forbids offline use and prefetch | https://operations.osmfoundation.org/policies/tiles/ | read 2026-12-13 | High |
| 9 | MapLibre GL JS v6.22.0 (ESM only, worker file) | https://maplibre.org/maplibre-gl-js/docs/ ; GitHub release API | 2026-12-10 | High |
| 10 | MapLibre dist sizes (305+150+10 kB gzip) | npm `maplibre-gl@6.22.0` tarball, measured here | 2026-12-13 | High (measured) |
| 11 | No open MapLibre accessibility issues; none upstream | https://github.com/maplibre/maplibre-gl-js/issues?q=accessibility | 2026-12-13 | Medium |
| 12 | Style spec: line-dasharray data-driven ≥ 5.8.0; line-pattern data-driven | https://maplibre.org/maplibre-style-spec/layers/ | read 2026-12-13 | High |
| 13 | WCAG 2.2 1.4.11 non-text contrast 3:1 | https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html | read 2026-12-13 | High |
| 14 | Map a11y: non-map alternatives, avoid role=application | https://www.nps.gov/maps/web/accessibility ; https://mgifford.github.io/ACCESSIBILITY.md/examples/MAPS_ACCESSIBILITY_BEST_PRACTICES.html ; https://learn.microsoft.com/en-au/azure/azure-maps/map-accessibility | search 2026-12-13 | Medium (snippets) |
| 15 | MapLibre performance work in pre-releases; academic comparison slower | https://maplibre.org/news/2026-06-03-maplibre-newsletter-may-2026/ ; https://ica-abs.copernicus.org/articles/10/14/2025/ica-abs-10-14-2025.pdf | 2026-06 / 2025 | Low-medium |
| 16 | GitHub Pages limits (1 GB, 100 GB/mo, no commercial SaaS) | https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits | read 2026-12-13 | High |
| 17 | GitHub Pages serves ACAO * and range (test) | `curl` on https://protomaps.github.io/PMTiles/ | 2026-12-13 | High (measured) |
| 18 | Release assets: < 2 GiB, no total cap | https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases | read 2026-12-13 | High |
| 19 | Release assets: 206 but no ACAO, OPTIONS 405 | `curl` on github.com/onthegomap/planetiler release asset | 2026-12-13 | High (measured; GitHub may change) |
| 20 | jsDelivr 20 MB file / 150 MB package limits | https://raw.githubusercontent.com/jsdelivr/jsdelivr/master/README.md | read 2026-12-13 | Medium-high |
| 21 | Hugging Face limits (best-effort public, 500 GB/file) and CORS/range test | https://huggingface.co/docs/hub/storage-limits ; `curl` on public dataset file | 2026-12-13 | High |
| 22 | Vercel Hobby limits (100 MB CLI upload, 100 cron, etc.) | https://vercel.com/docs/limits | page 2026-09-16 | High |
| 23 | Vercel Hobby included usage and pause behaviour | https://vercel.com/docs/plans/hobby ; https://vercel.com/docs/limits/fair-use-guidelines | pages 2026-11-12 | High |
| 24 | Vercel Functions limits (2 GB, 300 s, 250 MB, 4.5 MB) | https://vercel.com/docs/functions/limitations | page 2026-08-24 | High |
| 25 | Hobby cron once/day ±59 min | https://vercel.com/docs/cron-jobs/usage-and-pricing | page 2026-07-15 | High |
| 26 | Vercel Blob Hobby 1 GB/10 GB; 512 MB cache cap | https://vercel.com/docs/vercel-blob/usage-and-pricing | page 2026-09-23 | High |
| 27 | Marketplace Postgres/Redis provisioned from Vercel, unified billing | https://vercel.com/docs/marketplace-storage | page 2026-09-17 | High (separate-account question open) |
| 28 | Vercel WebSockets beta, 300 s cap on Hobby, SSE bounded | https://vercel.com/kb/guide/do-vercel-serverless-functions-support-websocket-connections | read 2026-12-13 | Medium-high |
| 29 | Hobby = personal/non-commercial per ToS | https://vercel.com/terms ; https://community.vercel.com/t/vercel-hobby-plan-paused-for-open-source-project-nivo/32898 | search 2026-12-13 | Medium |
| 30 | Valhalla 3.9.3 and pedestrian costing options | https://valhalla.github.io/valhalla/api/route/api-reference/ ; https://github.com/valhalla/valhalla | 2026-11-17 | High (release), medium (options page) |
| 31 | No Valhalla WASM found; Node bindings only | https://valhalla.github.io/valhalla/README_nodejs ; https://stadiamaps.github.io/ferrostar/web-getting-started.html | search 2026-12-13 | Medium (absence of evidence) |
| 32 | GraphHopper 11.1 (Apache-2.0); custom model JSON | https://docs.graphhopper.com/openapi/custom-model ; https://github.com/graphhopper/graphhopper | 2026-09-29 | High |
| 33 | GraphHopper in browser via TeaVM (2014) | https://www.graphhopper.com/blog/2014/05/04/graphhopper-in-the-browser-teavm-makes-offline-routing-via-openstreetmap-possible-in-javascript/ | 2014-05-04 | Medium (old) |
| 34 | OSRM v26.11.0 BSD-2 | https://github.com/Project-OSRM/osrm-backend | 2026-11-01 | High |
| 35 | BRouter active fork v1.7.10 | https://github.com/abrensch/brouter | 2026-07-17 | Medium |
| 36 | unweaver last push 2023-02-16 | https://github.com/nbolten/unweaver | 2023-02-16 | High |
| 37 | OsmAnd on-device routing; CH rejected; A* fallback for custom profiles | https://docs.osmand.net/blog/fast-routing | read 2026-12-13 | High |
| 38 | Routable Tiles: bandwidth bottleneck | https://app.media.ccc.de/v/sotm2019-at-1876-client-side-route-planning-preprocessing-the-openstreetmap-road-network-for-routable-tiles | 2019 | Medium |
| 39 | ngraph.path 1.6.1 | npm registry | 2025-11-18 | High |
| 40 | Nominatim public policy (1 rps, no autocomplete) | https://operations.osmfoundation.org/policies/nominatim/ | read 2026-12-13 | High |
| 41 | Photon: public demo occasional, 95 GB index, Apache-2.0, 1.3.0 | https://github.com/komoot/photon | 2026-08-07 | High |
| 42 | Pelias MIT, Elasticsearch, importers | https://github.com/pelias/pelias | read 2026-12-13 | Medium-high |
| 43 | MiniSearch 7.2.0, FlexSearch 0.8.212, sqlite-wasm 3.55.0 | npm registry | 2025-09 / 2026-12 | High |
| 44 | Geolocation spec: updates only for fully active visible documents | https://www.w3.org/TR/geolocation/ | read 2026-12-13 | High |
| 45 | Chrome Android stops watch in background (field reports) | https://bugzilla.mozilla.org/show_bug.cgi?id=1482733 ; https://progressier.com/pwa-capabilities/geolocation | search 2026-12-13 | Medium |
| 46 | Wake Lock released on hidden/battery saver | https://developer.mozilla.org/en-US/docs/Web/API/Screen_Wake_Lock_API | read 2026-12-13 | High |
| 47 | Vibration API conditions | https://www.w3.org/TR/vibration/ | read 2026-12-13 | High |
| 48 | speechSynthesis needs user activation (M70/71) | https://groups.google.com/a/chromium.org/g/blink-dev/c/WsnBm53M4Pc | 2018-09-14 | Medium (old) |
| 49 | Storage quotas, persist, OPFS | https://web.dev/articles/storage-for-the-web | read 2026-12-13 | High |
| 50 | Chrome install criteria | https://web.dev/articles/install-criteria | read 2026-12-13 | High |
| 51 | TWA overview: same behaviour as browser, Chrome ≥ 72 | https://developer.chrome.com/docs/android/trusted-web-activity/overview | read 2026-12-13 | High |
| 52 | Bubblewrap 1.28.1, Apache-2.0, location delegation feature exists | https://github.com/GoogleChromeLabs/bubblewrap | 2026-12-01 | High |
| 53 | Capacitor 9.2.0; community background-geolocation MIT, foreground service, issues | https://github.com/capacitor-community/background-geolocation ; npm @capacitor/core | 2026-12-11 / 2026-12-08 | High (readme), medium (issues) |
| 54 | Transistorsoft needs paid licence for release builds | https://github.com/transistorsoft/capacitor-background-geolocation | read 2026-12-13 | High |
| 55 | Google TTS lists Filipino (Philippines) | https://support.google.com/accessibility/android/answer/11101402?hl=en | ©2026 | High |
| 56 | Chrome Android voice-list quirks, English fallback | https://readium.org/speech/docs/WebSpeech.html | read 2026-12-13 | Medium-high |
| 57 | Piper voices.json: no fil/tl; piper archived, piper1-gpl GPL-3.0 | https://huggingface.co/rhasspy/piper-voices ; https://github.com/OHF-Voice/piper1-gpl | 2026-12-13 | High (measured) |
| 58 | MMS-TTS tgl CC-BY-NC-4.0, 145 MB | https://huggingface.co/facebook/mms-tts-tgl | model 2023-09-01 | High (API) |
| 59 | eSpeak NG language table has no Filipino | https://github.com/espeak-ng/espeak-ng/blob/master/docs/languages.md | read 2026-12-13 | Medium-high |
| 60 | sherpa-onnx TTS families, WASM | https://k2-fsa.github.io/sherpa/onnx/tts/index.html | read 2026-12-13 | Medium |
| 61 | Google Cloud TTS fil-PH voices (paid, account) | https://docs.cloud.google.com/text-to-speech/docs/voices | read 2026-12-13 | High |
| 62 | MediaPipe BlazeFace short-range, 128×128, latency | https://developers.google.com/edge/mediapipe/solutions/vision/face_detector | read 2026-12-13 | Medium (vendor numbers; licence unstated) |
| 63 | Plate detector candidates and licences | https://huggingface.co/opencv/opencv_zoo/tree/70423c2047b10a38a07f4549b245aa362febaf06/models/license_plate_detection_yunet ; https://github.com/lprsoft/lpreditor | search 2026-12-13 | Low-medium |
| 64 | GitHub runner specs for public repos, free | https://docs.github.com/en/actions/reference/runners/github-hosted-runners | read 2026-12-13 | High |
| 65 | Tool versions (Planetiler 0.11.2, tilemaker 3.2.0, osmium-tool 1.19.0, pyosmium 4.4.0, osm2pgsql 2.3.1) | GitHub releases API | 2026-12-13 | High |
| 66 | Geofabrik PH PBF 616,900,722 B | https://download.geofabrik.de/asia/philippines-latest.osm.pbf (HEAD) | 2026-12-13 | High |
| 67 | Next.js PWA guide, Serwist recommendation, static export caveat | https://nextjs.org/docs/app/guides/progressive-web-apps | 2026-11-23 | High |
| 68 | vite-plugin-pwa 2.0.0 + Workbox, framework list | https://vite-pwa-org.netlify.app/guide/ ; npm | 2026-10-03 | High |
| 69 | Framework versions (React 19.3.1, Preact 11.3.0, Svelte 5.61.0, Solid 2.0.5, Vite 8.4.2, Next 16.5.1, i18next 27.2.12, Paraglide 3.5.1) | npm registry | 2026-12-13 | High |
| 70 | OSMF Produced Work guideline | https://osmfoundation.org/wiki/Licence/Community_Guidelines/Produced_Work_-_Guideline | read 2026-12-13 | High |
| 71 | OSMF Geocoding guideline | https://osmfoundation.org/wiki/Licence/Community_Guidelines/Geocoding_-_Guideline | read 2026-12-13 | High |
| 72 | Mapillary CC BY-SA, attribution format, API-derived terms unclear | https://help.mapillary.com/hc/en-us/articles/115001770409-CC-BY-SA-license-for-open-data ; https://mapillary.com/legal | search 2026-12-13 | Medium |
| 73 | AGPL-3.0 conditions | https://choosealicense.com/licenses/agpl-3.0/ | read 2026-12-13 | High |
| 74 | Overpass public instance rejected this client (no size counts) | `curl` to overpass-api.de, overpass.private.coffee | 2026-12-13 | High (what happened) |

## 8. Open risks and unknowns (each with the cheapest way to settle it)

| # | Unknown / risk | Cheapest check |
|---|---|---|
| U1 | Real size of PH z0–15 and z0–12 PMTiles and of Metro Manila packs | `pmtiles extract --dry-run` on a Protomaps build (CLI download needs the maintainer's OK), or a Planetiler run on the PBF in CI |
| U2 | Real node/edge counts and graph tile sizes (§2.3 numbers are estimates) | pyosmium counting pass on the 617 MB PBF (minutes) |
| U3 | Whether Chrome Android keeps location, TTS, `<audio>` or vibration alive with the screen off, in an installed PWA and in a TWA | 1-day device spike on a real mid-range phone; record in `docs/evidence/` |
| U4 | Whether Filipino Google TTS voice is installed by default and works offline on typical Philippine phones | Same spike plus a short survey in mapathon groups |
| U5 | Licences: BlazeFace weights, LPD_YuNet weights, any YOLO-ONNX plate model | Read model cards and LICENSE files in the capability task |
| U6 | Plate/face detector recall on Philippine street photos (small, dense scenes) | 100-photo test set of own pictures with CC0 consent; measure recall before enabling auto-blur |
| U7 | GitHub Pages ToS stance for a civic open-source app serving 1 GB of data and ~100 GB/month | Read Pages terms/ToS once more at task time; keep the jsDelivr and HF mirrors ready |
| U8 | Vercel Hobby acceptability for LGU console use; Marketplace DB account creation; pause risk | Ask Vercel support; decision; keep handlers portable |
| U9 | Hatid overdue alerts with no per-minute scheduler | Design spike: lazy evaluation + GitHub Actions schedule (documented minimum interval to be verified) |
| U10 | Android 2026 developer-verification rules for sideloaded APKs | Check Google's current policy page before choosing GitHub-Release-only distribution |
| U11 | MapLibre frame rate with the pedestrian layer on mid-range Android | Benchmark page with real tiles on a throttled device, record FPS and long tasks |
| U12 | Framework bundle sizes (React vs Preact vs Svelte) and Lighthouse effect | Same-map prototype in two stacks, Lighthouse mobile run |
| U13 | Filipino/Taglish tokenisation list (OSM Philippines wiki unreachable during research) | Extract top name tokens from the PH PBF and review with the PH OSM community |
| U14 | A* performance on a 1 M-edge graph in a Worker on low-end CPUs, and quality of "three distinct routes" | Prototype on Metro Manila graph with the Valhalla oracle as reference |
| U15 | GitHub Actions: `schedule` minimum interval, artefact retention, job timeout (not fetched) | Read docs when writing the workflow |

## 9. Receipt

- Questions answered: 11 (Q1–Q11). Distinct sources opened or measured: ~75 (74 evidence rows).
- Three findings that change the plan most: (1) Geolocation, Wake Lock and Vibration are tied to a visible document, so screen-off pocket guidance needs a Capacitor foreground-service build, not a PWA or TWA; (2) a 1 GB tile file cannot live on Vercel Hobby, GitHub Releases has no CORS, so the free no-account route is a GitHub Pages data repo with tiered tile packs and a custom pedestrian layer; (3) no free redistributable Filipino TTS exists, so voice must be a ladder ending in volunteer-recorded CC0 clips plus haptics and text.
