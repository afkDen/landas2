# Research — landas2 (LANDAS)

> Synthesis during review of four parallel research tracks, 2026-12-13.
> The detailed evidence (dated sources, confidence tags, rejected options) lives in the track files; this page holds
> the conclusions and their consequences. Decisions taken from them are logged in `docs/DECISIONS.md`.

| Track | File | Scope | Sources |
|---|---|---|---|
| A | `research/A-users-accessibility-law-comparables.md` | Users, eyes-free guidance, profile thresholds, PH law, comparable products, safe-walk, trust | ~80 URLs, 94 evidence rows |
| B | `research/B-ph-data-sources.md` | OSM coverage measured in 11 PH areas, flood/weather, boundaries, places, transit, imagery | 45-source catalogue, 28 evidence rows |
| C | `research/C-map-routing-offline-tech.md` | Renderer, tiles, hosting, routing engines, search, PWA limits, TTS, photo privacy, stack, licence | 74 evidence rows |
| D | `research/D-community-backend.md` | Database, Hatid realtime, auth, photos, Vercel limits, owner steps | ~56 evidence rows |

## 1. What the research changed (the ten conclusions that matter most)

1. **Wheelchair routers lose to Google Maps when they trust bad data.** Tannert, Kirkham & Schöning (INTERACT 2019)
   found dedicated wheelchair routers no more likely than Google Maps to give accessible routes; they detoured around
   barriers that did not exist (A §5.1). → Every attribute is *known-ok / known-bad / unknown*; hard limits exclude
   only known-bad (plus unknowns in "cautious" mode); unknowns are shown, costed and listed. SPEC AC5, AC6.
2. **The Philippine accessibility numbers in the brief are out of date.** The NCDA-hosted *Amended IRR of BP 344*
   (DPWH–DOTr, posted August 2024) sets ramps at 1:20 (1:15 for short ramps), curb ramps 1:15, walkways 1500 mm,
   cross-gradient 1:100, dropped lip ≤ 19 mm; 1:12 and 1.20 m are the 1983/ADA values (A §3). It applies to new
   construction. → A versioned `standards.json` (`bp344_1983`, `bp344_2024`, `ada_2010`) with a source label on every
   limit; the console says "benchmark", never "violation". The scanned IRR PDF is still to be OCR'd (open risk).
3. **A browser cannot guide with the screen off.** The W3C Geolocation spec delivers positions only to visible
   documents; Wake Lock and Vibration also stop when hidden (C §2.5). A TWA does not change that. → PWA for
   screen-on guidance (AC11, AC12) and a **Capacitor Android build** with a foreground-service location plugin and
   native TTS for true pocket mode (new AC29), APK on GitHub Releases.
4. **No free, redistributable Filipino TTS model exists** (Piper has none, MMS-TTS is non-commercial, eSpeak NG none;
   C §2.6). Android's Google TTS does list Filipino. → Voice ladder: device speech after an onboarding voice test →
   recorded clips for the closed instruction set (when volunteers record them, CC0) → earcons + haptic rhythms +
   large text. Taglish vs formal Filipino has no evidence either way (A §2.6) → register is a setting.
5. **No routing server can be hosted for free, and precomputed engines cannot apply per-person limits.** OSRM bakes
   costs in; Valhalla/GraphHopper need servers; OsmAnd rejected contraction hierarchies for the same reason (C §2.3).
   → Custom tiled pedestrian graph (typed arrays) + A* in a Web Worker, identical online and offline; Valhalla only as
   a CI cross-check oracle.
6. **Public geocoders forbid our use.** Nominatim bans autocomplete; Photon's planet index is 95 GB (C §2.4). →
   Static sharded search index built by the pipeline: a national gazetteer (PSGC barangays, cities, stations,
   landmarks) always cached, plus per-area packs for offline search.
7. **Big static data cannot live on Vercel Hobby** (100 MB upload cap). GitHub Releases lacks CORS; **GitHub Pages
   serves ranges with CORS** (measured, C §2.1). → App on Vercel; tiles, graph, search shards and voice clips in a
   separate public data repo served by GitHub Pages (≤ 1 GB), national z0–12 plus area packs; a manifest lists size,
   checksum and data date per pack.
8. **Hatid can be private by construction.** AES-GCM per session, key only in the link's URL fragment (never sent to
   servers); the server stores ~132-character ciphertext it cannot read (D §F4, measured). → AC20 rewritten; Web
   Push (VAPID, no account) for overdue/arrival alerts; Nostr ephemeral events as a no-server fallback transport.
9. **A real community backend needs one external Postgres.** Vercel Blob allows 2,000 writes/month on Hobby;
   Marketplace installs create provider accounts anyway (D §F1–F2). → Neon Postgres + PostGIS (Singapore, free,
   never paused), signed up directly by the maintainer; Supabase as swap target.
10. **A mobility profile is sensitive personal information** (health; age for seniors) under RA 10173 §3(l)
   (A §4.1). → Profiles on-device by default; separate explicit consent to sync; console never sees trips or Hatid
   data; heatmap cells need ≥ 5 distinct reporters (no PH rule exists; k < 10 is weak for trajectories, so trips
   never enter the console at all, A §4.6).

## 2. Users and design consequences (track A)

- **Barriers that matter most in PH:** stairs-only footbridges and lifts at only one station entrance (EDSA busway,
  LRT/MRT walkthroughs), sidewalks blocked by vendors, poles and parked vehicles, uncovered manholes, floods
  (with a real leptospirosis risk). → First-class "stairs-only crossing" and entrance-level step-free model; fast-decay
  obstruction reports; flood avoidance for everyone with a plain health note.
- **Eyes-free guidance:** the most common error for blind users is turning too early/late; GPS is ±10 m in cities.
  → Prompts timed in seconds from measured speed, coarse distance buckets, landmark anchoring, crossing templates
  that state what is known and unknown ("crossing ahead, no signal recorded"), silence between prompts, 5–6 haptic
  patterns that differ by rhythm and duration (not intensity), a practice screen.
- **Screen readers cannot use a map canvas.** → A non-visual twin for every map fact: route as steps, nearby list,
  "describe this area", keyboard pan/zoom, polite live region for guidance, assertive only for hazards.
- **Trust in crowd data:** Project Sidewalk shows liberal capture + independent verification works; "no kerb ramp"
  labels had 20.5% precision without training. Waze-style decay with physically-nearby "still there". → Two-stage
  reporting, coarse severity, examples in the report flow, rewards for verified accuracy, leaderboards opt-in only, no
  streaks.
- **Safe-walk evidence is thin** (apps make people feel safer; effectiveness unmeasured). → Hatid copy says "lets
  someone know where you are", never "protects you"; grace periods, snooze, battery-aware updates, "last update
  4 min ago".
- **Hotlines:** 911 (EO 56 s.2018; 117 is superseded); 8888 is complaints only. Others in a config with
  `verified_on` dates.
- **Comparables:** no Philippine pedestrian accessibility app was found. Google's "wheelchair accessible" option is
  for transit in six named cities, not PH walking. AccessMap's profile sliders (4–20 %) are a pattern to borrow.

## 3. Technology consequences (tracks C and D)

| Area | Decision input | Source |
|---|---|---|
| Renderer | MapLibre GL JS 6.22 (~465 kB gzip, lazy-loaded after the shell) | C §2.1 |
| Tiles | PMTiles; custom Planetiler profile adding a pedestrian layer with incline/surface/width/kerb/lit/covered/tactile; context basemap after the Protomaps recipe | C §2.1 |
| Hosting | App on Vercel (sin1); static data on GitHub Pages data repo; OpenFreeMap only as an online fallback basemap | C §2.1, D §F8 |
| Routing | Tiled graph, A* in a Worker, penalty-and-rerun for alternatives, overlays for hazards/floods/lifts/night/rain merged at query time | C §2.3 |
| Search | Static shards, MiniSearch-class, normalisation and Filipino aliases (Brgy/Barangay, Kalye/St, Lungsod ng X) | C §2.4 |
| Front end | Vite + React 19 SPA with `vite-plugin-pwa` (injectManifest); Preact only if a Lighthouse spike shows ≥ 8 points; Paraglide compile-time i18n (missing Filipino string fails the build) | C §2.10 |
| Photos | On-device: downscale, orient, face (MediaPipe BlazeFace) + plate detection as assist, manual blur brush, canvas re-encode strips EXIF; publish only after moderation | C §2.7, D §F6 |
| Backend | Vercel Functions (Web-standard handlers), Neon Postgres + PostGIS, Postgres roles per use, append-only audit log, Blob for photos | D §4 |
| Auth | Passkeys (WebAuthn); staff by invite code + passkey; stable hostname fixed before the first passkey | D §F7 |
| Pipeline | GitHub Actions public runners (4 vCPU, 16 GB, 14 GB SSD) monthly; Planetiler + pyosmium; build fails if published data > 900 MB | C §2.9 |
| Licence | AGPL-3.0-or-later code; ODbL-1.0 derived data; CC0 voice clips; CC BY 4.0 docs | C §2.11 |

## 4. Philippine data sources (track B)

**Measured OSM coverage (Overpass, 2026-12-13, 11 areas; B §3).** Roads with any sidewalk key: Manila corridors
36–67 % (BGC 67, Makati 55, Cubao 46, Taft–Ermita–Malate 43, Ortigas 43, Katipunan 36); Tier 2 boxes 2–12 % (Iloilo 12,
Cebu 11, Cagayan de Oro 5, Baguio 4, Bacolod 2). `sidewalk=no` is rare everywhere, so a missing tag means *unknown*.
`lit=*` on 15–51 % of ways in Manila, 2–11 % in Tier 2. `width=*` almost absent (≤ 110 footways per area); `incline=*`
common only in hilly Baguio. Lifts (`highway=elevator`) 0–26 per area. Tactile paving and kerbs strongest in BGC.
→ Walkability must be **inferred with confidence labels** outside mapped corridors; width and incline for hard limits
must come from defaults by way class, a DEM or audits, never assumed; lighting is "unknown" for most of Tier 2–3.
Metro Manila-wide and national figures come from the PBF spike.

| Need | Source chosen | Licence | Notes |
|---|---|---|---|
| Pedestrian network, names, POIs | Geofabrik PH PBF (daily) + change files | ODbL | 617 MB; our own pipeline |
| Basemap tiles | Protomaps daily build, cut to PH | ODbL | **measured during review:** PH z0–12 78 MB, z0–14 311 MB, z0–15 740 MB; Metro Manila z15 52 MB; Cebu z15 6.8 MB |
| Graph vocabulary | OpenSidewalks 0.3 (Nodes/Edges/Zones, crossings as edges, kerbs at endpoints) | spec CC BY-ND: implement, link, never copy | |
| Flood susceptibility | Project NOAH 5/25/100-year flood via the bettergovph Hugging Face mirror | ODbL (mirror PDF; confirm with maintainers) | static layer with a "modelled, not current water level" caveat; cut per tier |
| Live rain | Open-Meteo, called from our backend on a coarse cached grid | CC BY 4.0 data; free API non-commercial | PAGASA has no open feed (WMO CAP feed dead since 2019) → official warnings are a moderator override + link-out |
| Boundaries & PSGC | faeldon/philippines-json-maps + psgc-shapefiles (PSGC 3Q 2026) on HDX COD-AB | CC BY-IGO geometry, MIT code | jurisdictions for the console, barangay names for search |
| Stops & stations | OSM bus stops/platforms/stations + a hand-curated LRT-1/LRT-2/MRT-3 (+ EDSA Busway, Cebu BRT) dataset | ODbL / ours | DOTC/Sakay GTFS rejected (revocable licence, 2013 data); lift status is manual (LRTA posts images) |
| Night | OSM `lit=*` + `opening_hours` | ODbL | VIIRS (500 m) rejected as a per-segment proxy |
| Search | OSM names + PSGC + a small curated alias table | ODbL | Overture Places later behind a flag; OpenAddresses has no PH data |

**Rejected:** HazardHunterPH/GeoRisk (all rights reserved: link-out only), NAMRIA/MGB layers (no licence found),
scraping PAGASA or panahon.gov.ph, public Nominatim/Photon in production, Mapillary for v1.0 (needs an owner-created
token; CC BY-SA must stay a separate layer). Evacuation centres: no open national list → OSM assembly points plus an
LGU-curated import path with source and date on every entry.

## 5. Open risks (consolidated; owner of each in brackets)

1. OCR and confirm the 2024 BP 344 IRR figures, including footbridges [architect task].
2. Real sizes of national tiles, graph and search shards [pipeline spike on the downloaded PBF].
3. Screen-off TTS, location and vibration on real Android hardware for the Capacitor build [engineer spike; owner's
   phone useful but not required — emulator first].
4. Neon free compute (100 CU-hours) under Hatid load [monitor; Nostr transport switch].
5. Vercel Hobby "non-commercial" wording for LGU console use [owner, when an LGU partner appears].
6. Licences of the face/plate detection weights [technical review].
7. First-hand voices of Filipino PWD users (forums unreachable to research tools) [persona walkthroughs; interviews
   when the maintainer can arrange them].
8. Filipino prompt wording quality [native review of the ~60-phrase prompt table; owner or volunteers].
9. Official data access: PAGASA/DOST-ASTI warnings and typhoon signals; LRTA/LRMC/DOTr lift status; LGU evacuation
   centre lists [owner contact — reserved]. Until then: moderator overrides, manual curation, OSM.
10. NOAH ODbL licence rests on the mirror's PDF [confirm with the maintainers; pin the mirror commit].

## Key sources (all accessed 2026-12-13; full evidence tables in each track file)

| Claim it supports | Source |
|---|---|
| 2024 amended IRR of BP 344 (ramps 1:20, walkways 1500 mm) | https://ncda.gov.ph/wp-content/uploads/2024/08/amended-IRR-BP-344-Official-Gazette.pdf |
| Mobility/health data is sensitive personal information | https://lawphil.net/statutes/repacts/ra2012/ra_10173_2012.html |
| Magna Carta for PWDs | https://lawphil.net/statutes/repacts/ra1992/ra_7277_1992.html |
| Pedestrian wayfinding for blind walkers | https://www.w3.org/WAI/RD/2014/way-finding/paper5 |
| Protomaps basemap builds and layer schema | https://docs.protomaps.com/basemaps/downloads · https://docs.protomaps.com/basemaps/layers |
| PMTiles CLI extracts and range-request hosting | https://docs.protomaps.com/pmtiles/cli · https://docs.protomaps.com/pmtiles/cloud-storage |
| MapLibre GL JS rendering | https://maplibre.org/maplibre-gl-js/docs/ |
| Valhalla (CI oracle only) | https://github.com/valhalla/valhalla |
| Background geolocation for screen-off guidance | https://github.com/capacitor-community/background-geolocation |
| Geofabrik Philippines extract (pipeline input) | https://download.geofabrik.de/asia/philippines-latest.osm.pbf |
| OpenSidewalks schema 0.3 | https://github.com/OpenSidewalks/OpenSidewalks-Schema |
| Project NOAH flood hazard (ODbL mirror) | https://huggingface.co/datasets/bettergovph/project-noah-hazard-maps |
| Open-Meteo rain forecasts | https://api.open-meteo.com |
| PSGC boundaries 3Q 2026 | https://github.com/faeldon/philippines-json-maps |
| Neon free plan and Singapore region | https://neon.com/pricing · https://neon.com/docs/introduction/regions |
| Vercel limits | https://vercel.com/docs/limits/fair-use-guidelines |
| Passkeys | https://simplewebauthn.dev/docs/ |
