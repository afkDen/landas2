# ARCHITECTURE — landas2 (LANDAS v1.0)

> Starts from `SPEC.md`, `docs/RESEARCH.md`, `docs/CAPABILITIES.md`.
> Every choice here is logged with evidence and rejected options in `docs/DECISIONS.md`; ADRs below cover the ones
> that are expensive to reverse. Use these choices for implementation and security review.

## 1. Shape in one paragraph

A static-first app. Everything a walker needs (map, routing, search, guidance, offline) runs **in the browser** from
static files: a Vite + React SPA on Vercel, and map tiles, routing-graph tiles and search shards built from
OpenStreetMap by a scheduled pipeline and published to **GitHub Pages** of this same repo. Routing is a custom A*
over a tiled pedestrian graph in a **Web Worker**, identical online and offline. A thin **community backend**
(Vercel Functions in `sin1` + Neon Postgres/PostGIS + Vercel Blob) holds only what needs other people: reports,
votes, photos, stations, mapathons, roles, the LGU console and the end-to-end-encrypted Hatid mailbox. If the
backend is down, map, routing, search, guidance and offline keep working. A Capacitor Android shell wraps the same
web app for screen-off guidance.

```
          ┌───────────── GitHub Actions (weekly + on demand) ─────────────┐
 Geofabrik PH PBF ─► pyosmium graph build ─► graph tiles (.bin)            │
 Protomaps daily ──► pmtiles extract ──────► basemap.pmtiles (PH z0–14)    │──► GitHub Pages (static data, CORS, ranges)
 PBF ─► Planetiler YAML profile ───────────► pedestrian.pmtiles (z14–16)   │      afkden.github.io/landas2/data/v{n}/…
 PBF + PSGC ─► search shards; coverage.json; area-pack manifests           │
 NOAH (HF mirror) ─► flood.pmtiles (Tier 1–2)                              │
          └────────────────────────────────────────────────────────────────┘
 Browser / installed PWA / Capacitor APK
   React UI ── MapLibre GL (pmtiles://) ── Router worker (A*) ── Search worker ── Guidance engine
   Service worker (app shell) · OPFS (downloaded area packs) · IndexedDB (queue) ? localStorage (profiles, display)
        │ (only for community features)
        ▼
 Vercel Functions sin1 (/api/*) ── Neon Postgres 18 + PostGIS 3.6 (branches: production / preview / dev)
                                └─ Vercel Blob (photos: private until approved) · Web Push (VAPID) · Open-Meteo
```

## 2. Stack (one line of why each; versions checked on npm 2026-12-13, the scaffold pins exact versions)

| Layer | Choice | Why |
|---|---|---|
| Language | TypeScript 6.0 (strict; TS 7 is not yet supported by typescript-eslint, revisit later) everywhere in the app; Python 3.12 in `pipeline/` | One type system front to back; pyosmium is the fastest open OSM reader with a Windows wheel |
| Build | Vite 8 | Fast, boring, first-class Vercel support; no SSR weight we do not use |
| UI | React 19 + React Router 8 (data routers, lazy routes) | Mature a11y ecosystem; lazy routes keep the console and community code out of the walker's first load |
| Components | Own design-system components from `DESIGN.md` tokens; Radix-style primitives only where they save real a11y work (dialog, popover, tabs) | Full control of touch targets, focus and contrast; no default-template look |
| Map | MapLibre GL JS 6.22 + `pmtiles` 4.5 protocol | Open vector renderer; PMTiles = one static file per layer served by HTTP ranges, works offline from OPFS |
| Basemap data | Protomaps daily build, cut to the Philippines z0–14 (311 MB measured), overzoomed above | Maintained daily, no build cost; we restyle it to the brand |
| Pedestrian layer | Our own Planetiler 0.11 YAML profile → `pedestrian.pmtiles` | Protomaps drops kerb/incline/surface/lit; we need them, with three states, to style by the active profile |
| Map-tile pipeline | Planetiler 0.11.2 (Java 25, Temurin in CI) + go-pmtiles CLI 1.31.2 (`extract`, `verify`); Python `pmtiles` 3.8.2 and `PyYAML` 6.0.3; brand assets encoded with `sharp` 0.35.6 (rendered mascot, dev only) | JDK, jar and CLI live in gitignored `pipeline/tools/` locally and are downloaded with SHA-256 pins in `.github/workflows/data-build.yml` |
| Routing | Custom A* in a Web Worker (Comlink 4) over our binary graph tiles | Per-person hard limits and three-state data at query time (OSRM/CH cannot); same code online/offline; no server |
| Search | Prebuilt sharded index (MiniSearch 7) + PSGC gazetteer, in a worker | Works offline per area pack; no public Nominatim (bans autocomplete) |
| i18n | Paraglide JS 3 (compile-time messages; `en` only in v1.0) | Every string lives in `messages/en.json` (a lint rule bans hardcoded UI text) so another locale is a file, not a rewrite (AC24) |
| PWA | vite-plugin-pwa 2 (injectManifest, Workbox) | Our own service worker with precache + runtime rules; we control pack storage |
| Local storage | OPFS for area packs (pmtiles + graph + search); IndexedDB (`idb` 8) for queued pins and localStorage for profiles and display settings | OPFS handles hundreds of MB with random access; IDB for queued data. Read active limits synchronously before routing |
| Voice | Web Speech API after a voice test → recorded clip pack (CC0, where available) → earcons + haptics (Vibration API) + large text | English device voices are widely available; the ladder never leaves a walker silent and blind |
| Android | Capacitor 8.7 (`@capacitor/core`, `@capacitor/android`) + one app-owned plugin, `LandasGuidance` (a foreground service with location, Android TextToSpeech with audio focus, and vibration) | Browsers stop geolocation for hidden pages (W3C); screen-off guidance needs a native shell (AC29). One small own plugin replaced three community plugins so voice language, audio focus and the notification text stay under our control |
| API | Vercel Functions (Node, Web-standard `Request`/`Response` handlers in `api/`), region `sin1` | Already on the maintainer's Vercel; Singapore is next to Neon `ap-southeast-1` |
| Database | Neon Postgres 18 + PostGIS 3.6 via `@neondatabase/serverless` 1.2 + Drizzle ORM 0.45 / drizzle-kit migrations | Owner-created free account; branches per environment; PostGIS for jurisdictions, proximity checks and k-anonymous grids |
| Auth | Passkeys (`@simplewebauthn/server` 14 + browser) + one-time recovery codes; signed HttpOnly session cookies | No passwords, no email provider account; phishing-resistant |
| Files | Vercel Blob: `landas2-photos` (public, approved photos only) and `landas2-private` (uploads awaiting moderation) | Already created in `sin1`; private until a moderator approves |
| Push | Web Push with VAPID (`web-push` 4) | Free, no provider account; Hatid overdue/arrival notices and opt-in "one of your reports changed" messages |
| Scheduled server work | Vercel Queues (`@vercel/queue` 0.12): each Hatid share leaves itself a delayed message for the next moment something is due. A GitHub Actions sweep every 5 minutes is the safety net | GitHub starts scheduled runs late, so the sweep alone cannot tell a contact on time |
| Weather | Open-Meteo, called only from `/api/weather` on a coarse 0.1° grid, cached 15 min per cell (stale up to 3 h on failure), shared budget of 8,000 upstream calls a day; moderator/LGU overrides in `weather_overrides` | Users' positions never reach a third party; per-IP limits not hit |
| Photo privacy | Client-side: canvas re-encode (drops EXIF/GPS), MediaPipe Tasks Vision 1.5 face detector (`@mediapipe/tasks-vision`), manual blur brush required before upload | Nothing un-blurred ever leaves the phone |
| Tests | Vitest 5 (units, router golden tests), Playwright 1.66 + `@axe-core/playwright` 4.14 (phone 390×844 + desktop 1440×900 projects), Lighthouse CI 0.17, pytest for the pipeline; `tsx` 4.23 runs the `db:*` scripts and the local API server | Every AC is checked in a real browser at both sizes with saved evidence |
| CI/CD | GitHub Actions: CI → Vercel prebuilt deploys (already live); data pipeline → Pages; APK → GitHub Releases | All free on a public repo |

Declined (from `docs/CAPABILITIES.md` and research; nothing below depends on them): Next.js, Expo/React Native,
payments, paid TTS/voice generation, Supabase, a routing server (Valhalla/OSRM/GraphHopper — Valhalla only as an
optional CI oracle), public Nominatim/Photon, Overpass at runtime, Mapillary (needs an owner token), any chart library
(MapLibre heatmap + hand-built SVG charts with table twins), marketing site.

## 3. Modules (repo layout)

```
src/
  app/          shell, router, providers, error boundaries, layout (phone bottom sheet / desktop side panel)
  ui/           design-system components and tokens (from DESIGN.md), icons, focus and motion utilities
  i18n/         Paraglide project (messages/en.json; more locales later), number/date/distance formats
  map/          MapLibre setup, styles (light/dark/night/high-contrast), pmtiles protocol + OPFS source, layers, legend,
                coverage badge, keyboard pan/zoom, inspect segment/place
  profiles/     standards.json (bp344_2024, bp344_1983, ada_2010), base profiles, custom limits, profile store (on-device)
  routing/      worker entry, graph tile reader/cache, A*, cost model, route diversity (up to 3), explain/why-not,
                passability summary, no-route analysis, avoid overrides
  search/       worker, shard loader, ranking, PSGC gazetteer, aliases
  guidance/     navigation state machine, position filter, speed model, prompt planner (English, from message files), voice ladder, earcons,
                haptic rhythms, pocket view, off-route + hazard reroute, arrival + post-trip questions
  offline/      area catalogue, size preview, download manager (OPFS), storage manager, low-data mode, sync queue
  modes/        night (sunrise/sunset, NOAA), rain (weather + overrides), reported floods as closures, problems people
                reported (reports.ts: closure / cost / warning per kind and profile, kept per coarse cell), pass-through venue hours;
                store.ts (clock, map place, /api/weather answer, walker switches), ModeStatus.tsx (status chips, More info, switches)
  reports/      quick pin, full report, photo pipeline (EXIF strip, face detect, blur brush), lifecycle, votes, my reports
  places/       place pages, stations (LRT-1, LRT-2, MRT-3), facility status, venue manager, rest stops and stops
  hatid/        AES-GCM crypto, share/revoke, walker publisher, public viewer, push opt-in
  community/    mapathons, audit tasks, guided offline audit checklist, OSM suggestion export
  console/      LGU/PDAO console: busy-area map (5-people rule), barriers and repairs, CSV/PDF evidence, admin (roles, areas,
                problem kinds, activity log); links to the moderator queue in src/reports; server side in server/console
  trust/        coverage and freshness, data sources and licences, privacy notice, safety notice, about
  platform/     Capacitor bridges with web fallbacks (geolocation, TTS, haptics, keep-awake, share)
  lib/          shared pure utilities (geo math, units, binary readers, time)
api/            Vercel Functions: thin handlers that validate input (zod) and call server/
server/         db client, auth (passkeys, sessions, recovery), RBAC, audit log, rate limiting, domain services
db/             Drizzle schema, SQL migrations, seed (demo jurisdictions and clearly marked demo accounts)
pipeline/       Python (pyosmium) graph + coverage + search builders, Planetiler YAML profile, pack builder, tests
android/        Capacitor project (generated, committed)
tests/          e2e/ (Playwright), a11y/, perf/ (Lighthouse CI), fixtures/ (small OSM extracts, graph tiles)
docs/           BRIEF, RESEARCH, DECISIONS, CAPABILITIES, DESIGN refs, evidence/<ACn>/…, walkthroughs/
```

Route map (React Router, lazy): `/` map home · `/search` · `/plan` · `/go` (navigate) · `/report/new`, `/report/:id` (a report from the server; a pin still on this phone redirects), `/report/pin/:id` (finish a saved pin),
`/me/reports` · `/place/:id`, `/station/:id` · `/hatid/new`, `/h/:id` (public viewer, no account) · `/offline`, `/offline/new` ·
`/profiles`, `/settings` · `/signin`, `/signin/recovery`, `/account` · `/community`, `/community/new` (organiser), `/community/review` (moderator), `/mapathon/:id`, `/audit/:taskId` · `/console/*` (role-gated) ·
`/about/coverage`, `/about/data`, `/privacy`, `/safety`. Public trust pages are prerendered at build for SEO.

## 4. Data model

### 4.1 Static data (published by the pipeline; versioned path `data/v{n}/`)

Published names: `basemap.pmtiles.gz`, `pedestrian.pmtiles.gz`, `flood.pmtiles.gz` as logical archive keys (see ADR-2), stored on GitHub Pages in 8 MiB byte-identical parts (`<name>.pmtiles.gz.parts/<offset>.gz`, with `parts` metadata in `latest.json`); `latest.json` has
`path`, `manifest`, `packs_index`, `archive_suffix`, `archives`, `parts`, `previous`.
The app resolves archive URLs and split layouts in `src/map/archives.ts` (`PartsSource`, `archiveRangeReader`): `latest.json` first, then the flat local layout of the dev and e2e servers
(`/data/basemap.pmtiles`, checked by its PMTiles header). Saved offline areas keep storing the logical archive path and whole-archive byte offsets in OPFS; `src/sw.ts` maps incoming `.parts/<offset>.gz` range reads back to those offsets. The data root is `VITE_DATA_BASE_URL` (production and Lighthouse builds:
`https://afkden.github.io/landas2`), else `/data`. `scripts/publish-site.mjs` and `scripts/data-check.mjs` fail loudly if any national archive part, graph tile, coverage file, `places/stops.json`, or listed `search/` shard is missing or corrupt. On a first visit the home shows `MapPreview` (a country outline mask,
`public/map/philippines-land.svg`, built by `scripts/build-map-preview.mjs`) and loads the map chunk only when the walker reaches
for the map; see DECISIONS 2026-12-14.

| File | Contents | Size (measured / budget) |
|---|---|---|
| `basemap.pmtiles` | Protomaps PH extract z0–14 with OSM building polygons replacing generalized shapes at z14 before offline extraction; those z14 buildings carry `height` / `min_height` (3 m per level where height is missing, listed in `inferred`; `docs/DATA.md`) | 447.2 MiB measured 2026-12-20 (+0.4 MB for heights), cap 480 MiB within the existing 950 MiB site budget |
| `pedestrian.pmtiles` | layers `ways`, `areas`, `points` with raw values and `<attr>_state` ok/bad (absent = unknown), plus z16-only street detail (lanes, speed, one way, carriageway width and surface, per-side sidewalk detail, crossing markings and signal detail) and layers `street` (lamps, signals, entrances, benches, shelters, picnic tables, trees) and `road_areas` (`area:highway`); z14–16; contract in `pipeline/maptiles/props.py`, every property in `docs/DATA.md` | 288.7 MB (275.3 MiB) measured 2026-12-20, budget 300 MiB (was 163.4 MB at z12–15; docs/DECISIONS.md 2026-12-20) |
| `graph/{z}/{x}/{y}.bin` + `graph/tiles.json` | routing graph tiles, z12 grid split to z13+ where dense (format in ADR-3, `docs/graph-format.md`) | 81.8 MB measured by graph (§7) |
| `search/gazetteer.json.gz` + `search/{z}-{x}-{y}.json.gz` | gzip columnar JSON. The gazetteer is national (regions, provinces, cities and towns, Manila districts, rail stations, curated landmarks, the place-word table, spelling shortcuts, stopwords, shard list `[z,x,y,bytes,count,sha16]`). Shards are an adaptive quadtree z8–z13 of names (`name`, `name:tl`, `alt_name`), PSGC barangays and OSM places with kind, plain area label and position (search, `pipeline/search/`) | 9.71 MB measured search (gazetteer 52 KB, 209 shards, max 141 KB) / budget 60 MB |
| `coverage.json` | per city/barangay: tier, share of roads with sidewalk data, lit, crossings, checked level, extract date | < 1 MB (columnar tables) |
| `coverage-areas.json` | simplified city outlines keyed by the `coverage.json` city ids (delta-encoded rings, holes kept), fetched only when city boxes overlap at the map centre; format in `docs/graph-format.md` | 662 KB raw / 242 KB gzip measured (publish fails above 2 MB) |
| `packs/{id}.json`, `packs/index.json` | 36 area packs (Metro Manila + 17 LGUs + 18 Tier 2 cities): per-area basemap/pedestrian/flood archives plus graph-tile references, each file with exact bytes and SHA-256 | manifests < 1 MB published; the per-pack archives (368.4 MB after detailed building outlines, up from 283.9 MB; largest Metro Manila 68.8 MB) are a build output, not published |
| `manifest.json` | every published file with bytes and SHA-256, `data_version` (monotonic, YYYYMMDDHHMM), sources and extract date | < 100 KB |
| `flood.pmtiles` | NOAH 5/25/100-year flood hazard (layers `flood_5yr`, `flood_25yr`, `flood_100yr`, `Var` 1–3), Tier 1–2 city boxes, z13–14, ODbL with attribution in metadata | 83.4 MB measured tiles (budget 120 MB) |
| `stations.json` | curated LRT-1/LRT-2/MRT-3 stations, entrances, facilities (seed; live status from API) | < 1 MB |
| `places/stops.json` | national rest stops and transit stops (columnar JSON from `pipeline/places/`) | 1.1 MB measured / budget 5 MB |
| `standards.json` | versioned limits with sources (bp344_2024 default) | < 50 KB |

Area packs: for each named area the pipeline cuts small PMTiles archives from the national files with
`pmtiles extract --bbox` (basemap, pedestrian, flood) and lists the national graph tiles that meet the bbox. The
manifest gives every file's exact size and SHA-256, so the app can show the download size first (AC13) and check what
it stored. Only the national files and the manifests are published:
the device assembles a pack from range requests into OPFS, so packs cost no extra space on Pages (Decision,
`docs/DECISIONS.md` 2026-12-14).

### 4.2 Three-state attributes (the core contract between pipeline, map and router)

Every pedestrian attribute is `known-ok`, `known-bad` or `unknown` **relative to a profile**, computed from raw values
that keep an explicit unknown: `incline` (‰, unknown), `width` (cm, unknown), `kerb` (raised/lowered/flush/unknown +
height mm), `steps`, `surface` (class), `smoothness`, `crossing` (marked/unmarked/signals/unknown, island),
`tactile_paving` (yes/no/unknown), `lit` (yes/no/unknown), `covered` (yes/no/unknown), `sidewalk` (separate/
both/left/right/no/unknown), `elevator`, `opening_hours`, `flood_susceptibility` (0–3). Inferred values (e.g.
sidewalk likely on a primary road in a dense area) carry `source = inferred` and a confidence; they never count as
known for hard limits.

### 4.3 Postgres (Neon; Drizzle schema in `db/schema.ts`; all geometry EPSG:4326)

| Table | Key columns | Notes |
|---|---|---|
| `users` | id uuid, handle (pseudonym), locale, trust, created_at, deleted_at | no real name, no email, no phone |
| `passkeys` | user_id, credential_id, public_key, counter, transports | |
| `sessions` | id_hash, user_id, kind (web/native), recovery, created_at, last_seen_at, expires_at, reauth_at | cookie (or Android bearer) holds the raw id; DB holds a SHA-256 |
| `auth_challenges` | id, purpose (register/login/reauth/add_passkey/native), challenge, user_id, data, expires_at | added in account: single-use passkey challenges and the Android one-time code (no extra cookie) |
| `recovery_codes` | user_id, code_hash, used_at | |
| `roles` | user_id, role (moderator, venue_manager, lgu_officer, organiser, admin), psgc_code, granted_by, granted_at | jurisdiction-scoped |
| `jurisdictions` | psgc_code, name, level, parent, geom MultiPolygon | from faeldon PSGC 3Q 2026 |
| `reports` | id, reporter_id, category, tier (temporary/permanent), status (open/unconfirmed/held/pending/verified/cleared/rejected/merged), geom Point, segment_key, note, created_at, expires_at, verified_at, closed_at, merged_into, trusted_origin, revision, update_unseen | segment_key = stable OSM way id + offset; `revision` guards concurrent votes; rules in `src/reports/rules.ts` |
| `report_votes` | report_id, user_id, kind (still_there/cleared/confirm), weight, distance_m, created_at | unique (report, user); only counted votes are stored; trigger `report_votes_not_own` refuses the reporter |
| `photos` | id, report_id, private_key, public_url, status (pending/approved/rejected), width, height, bytes, content_type | one non-rejected photo per report; private Blob until approved; `hidden_at` set when flags hide it |
| `photo_flags` | photo_id, flagger (keyed hash of the account or daily IP key), reason, weight | one per photo per flagger; hides at weight 2 from 2+ people (`server/reports/flags.ts`) |
| `report_push` | user_id, endpoint, p256dh, auth | opt-in only; fixed payload, no report id or place; deleted with the account |
| `segment_checks` | segment_key, user_id, question, answer, distance_m, created_at | post-trip micro-validation |
| `repairs` | report_id, psgc_code, status (scheduled/resolved), officer_id, note, updated_at | officer plans (`scheduled`) and says work is done (report back to `pending`, `updated_at` is the mark); only walkers' "fixed" answers after the mark clear the report and set `resolved` (server/reports/votes.ts) |
| `stations` / `facilities` | station: line, name, osm_ref, geom; facility: kind, label, status, planned_until, updated_by, updated_at | stale status → unknown |
| `venues` | osm_ref, hours_override, accessible_entrance geom | venue manager edits |
| `mapathons` / `audit_tasks` / `audits` | area geom, organiser; task segment_key (`w{way}:{fromSeq}-{toSeq}`) + status (open, one, agreed, disputed, resolved); answers jsonb (`{kind:'check', client_id, answers}` per person, `{kind:'decision'}` for a moderator's ruling) | the first two checks decide: agree → agreed, differ on a definite answer → disputed → moderator; a third person is refused |
| `hatid_sessions` | id (128-bit random), owner_id, ciphertext, iv, updated_at, deadline_at, grace_s, snooze_until, status, expires_at | **latest ciphertext only, no history; deleted at end** |
| `hatid_push` | session_id, endpoint, p256dh, auth | deleted with the session |
| `hatid_ended` | id (the share's), reason (arrived, stopped, expired), ended_at, name_ciphertext, purge_at | **no owner, position or route; kept 24 h after the end** so the contact reads "Ana arrived at 6:42 pm"; purged by the Hatid sweep and daily retention |
| `weather_overrides` | psgc_code or geom, mode (rain/typhoon/flood), source, set_by, until | moderator/LGU |
| `rate_limits` | key, window_start, count | Postgres token bucket (no Redis account) |
| `sync_consents` | user_id (PK), version, consented_at, last_sync_at | the yes to backup of needs and places (AC5); deleting it deletes every item |
| `synced_items` | (user_id, kind profile/place/shortcut, item_id), rev, body bytea (AES-256-GCM), updated_at | compare-and-set by `rev`; `body` null marks a deletion; no console or snapshot grant |
| `audit_log` | id bigserial, actor_id (no FK), role, action, target, details jsonb, at, prev_hash, hash | append-only: `app_rw` INSERT only; triggers reject UPDATE/DELETE/TRUNCATE for every role and fill a SHA-256 chain; reads via `audit_log_page()`/`audit_log_verify()` |

Postgres roles: `app_rw` (functions), `console_ro` (console reads through k ≥ 5 views only), `snapshot_ro` (exports).
Mobility profiles and saved places stay on the device unless the walker turns on backup on that device
(`/account/backup`, `src/sync/`, `server/me/sync.ts`; docs/DECISIONS.md 2026-12-20). Trips are never stored. Console busy areas come from a fixed 0.0025° grid (a square belongs to the area its centre falls in) and show only
squares with ≥ 5 distinct people (reporters above the trust floor plus counted confirmers), rounded to 5, plus the count
of hidden squares (server/console/rules.ts). The database applies the same rule: console reads run as `console_ro`
through `console_heatmap()` and `console_barriers_v` only, limited to the officer's areas named per transaction in
`app.psgc_scope` (migration 0009; docs/DECISIONS.md 2026-12-20, "Console reads on the console role").

## 5. Interfaces

**Router worker (Comlink, `src/routing/`):** the main thread uses only `createRouter({ dataBaseUrl })` from
`client.ts` → `route({ from, to, profile, avoid? }, { signal? }) → RouteResult`
(`{ routes: Route[≤3], unreachable?: NoRoute, error?: 'no_data_at_start' | 'no_data_at_destination' | 'too_far' }`);
`explainSegment({ way, seq, at }, profile, avoid?) → SegmentExplanation | null`;
`explainPoint(at, profile, avoid?)` (crossings, curbs, gates within 25 m); `whyNot({ way, seq, at }, profile, avoid?)
→ { verdict: blocked | avoided_by_you | costlier | fits, reasons, explanation }`. A part of a street is keyed by
(OSM way id, index of its first node in the way). Personal avoid overrides are `street | segment | point` and stay on
the device. The modes add `closure` (cause `flood`: every profile; cause `report`: a problem people reported that stops
this profile) and `penalty` (a reported problem the profile should go around when it can: each street part within the
radius costs `extraM` more). `src/modes/reports.ts` builds both from GET /api/reports; the table of which kind does what
for which profile is in docs/DECISIONS.md ("Reports in routes"). A `Route` has geometry, steps (with issues), points (crossings, curbs, barriers), distance, duration (profile
speed), `headline` and `reasons` (message keys), passability summary, `unknowns[]`, `checkedLevel`
(well / partly / not), and the internal `_rankScore` and `_confidence`. Fields starting with `_` order routes only
and are never rendered. `NoRoute` = reasons, named blockers (check, location, known or unchecked), the closest
reachable point and `hopefulWouldWork`. All walker text is a message key from `messages/*.json`; the only params are
`count` and `streetName`. Pure and deterministic; golden-tested in Node on the Malate–Ermita and Cebu fixtures
(`src/routing/engine.test.ts`, `api.test.ts` over a MessageChannel).

**Search worker** (`src/search/worker.ts`, Comlink; client `getSearch()` in `src/search/client.ts`):
- `init(config)` and `ready()`.
- `search(query, { near?, bbox?, limit? }, id)` returns `{ query, results, incomplete, offline, id, stale, ms }`.
  Each result is `{ id, name, kind, area, lon, lat, fromDevice, approx }`. An answer to an older query comes back with
  `stale: true`, and the UI drops it.
- Every file is read through one seam, `readDataFile(path, { baseUrl })` in `src/search/data.ts`, in this order:
  1. OPFS `landas-data/<path>`
  2. Cache API cache `landas-data`
  3. the network

  `storeDataFile` and `removeDataFile` write and delete; offline's area downloads use them. Offline, only stored shards
  answer, and `incomplete` / `offline` say so; the UI then shows "From your downloaded area" on results.
- The search UI (`src/search/SearchBox.tsx`) follows the WAI-ARIA APG editable combobox with list autocomplete:
  `aria-activedescendant`, Arrow keys, Enter, Escape (first closes the list, then clears the field), a polite count
  announcement after a pause in typing, and recent places in localStorage `landas:search:recent`.

**Offline (`src/offline`, service worker `src/sw.ts`):** an area download is planned, then stored, then served.
- `planArea(choice)` (`plan.ts`, `pmtiles-plan.ts`) walks the national archives' PMTiles directories by Range reads and lists
  the exact byte ranges the map reads for the box (header and root, metadata, leaf directories, tiles), joined into blocks;
  plus graph tiles (box + about 2 km), search shards, `coverage.json` and `coverage-areas.json`. Its `bytes` is the size shown before downloading.
- `downloadArea(plan)` (`download.ts`) writes blocks to OPFS `landas-areas/<area>-<time>/<layer>-<n>.bin`, whole files to
  `landas-data/<path relative to the data root>` (the seam `readDataFile` reads), then the record to IndexedDB
  `landas-offline.areas` (`db.ts`). `removeArea(id)` deletes blocks and the files no other area lists.
- The service worker answers archive Range reads from saved blocks (206), whole data files from OPFS, and `latest.json`
  without signal with the newest saved area's copy (`serve.ts`); map, router and search read the same URLs as online.
- Other archive Range reads go to the network first; an exact 206 is kept (as a 200 keyed by URL and range, at most
  600 reads of up to 1 MiB, oldest out first) and answered only when the network fails (`range-cache.ts`). Glyph `.pbf`
  ranges and the sprite JSON and PNG are in the build precache, so labels and icons draw on a first visit made offline.
- Problems people reported (GET /api/reports per 0.1° cell) are kept in localStorage `landas.reports.v1`, one answer
  per cell with the time it arrived. A finished area download asks for every cell of the area's box (at most 36) and
  marks them kept until the area is removed; other cells are dropped after a week (at most 48 cells). A temporary report
  leaves one lifespan (rules.ts) after the server last listed it, so the map and router drop it on their own offline;
  the map summary, legend and walk say "may be out of date" when the answer is older than 30 minutes or the phone is
  offline (`src/modes/store.ts`).
- Reports made without signal wait in the IndexedDB outbox (`outbox.ts`, `client_id` per report) and are sent by the page on
  start, on `online` and after each pin (`src/app/offline/OfflineStatus.tsx`); low-data mode is `low-data.ts`.
- Screens: `/offline` (saved areas, remove, "Test without signal", low-data switch), `/offline/new` (city, barangay or a box
  drawn on the map, size, progress), `/report/new` (the one-tap pin, `QuickPin.tsx`).

**Guidance engine:** event-driven state machine (`idle → previewing → navigating ⇄ rerouting → arrived`), input =
position fixes (web Geolocation or the Capacitor plugin through `platform/`), output = prompts (text, voice, earcon,
haptic pattern) timed by measured speed.

**HTTP API (`/api/*`, JSON, zod-validated, RBAC on every handler, audit log on every privileged write):**
`auth/register|login|reauth|passkeys/{options,verify}`, `auth/recovery`, `auth/recovery-codes`, `auth/logout`, `auth/logout-all`, `auth/native/{code,token}`, `me` (GET, DELETE), `me/export`, `cron/retention`, `reports` (list by bbox, create, get), `reports/:id/votes`,
`reports/:clientId/photo` (PUT raw JPEG/WebP, checked, private Blob only), `me/reports` (the reporter's own reports in plain states, with an "Updated" flag) + `me/reports/seen`, `me/report-push` (POST, DELETE, `/check`; opt-in messages), `reports/:id` (GET one report in plain states; exact id only), `photos/:id/flags` (POST, public, always 202), `moderation/queue|photos/:id|reports/:id` (photo proxy, approve/reject, verify/reject; audited), `moderation/reports/:id/merge` and `moderation/photos/:id/flags` (merge a duplicate, keep or take down a flagged photo; audited), `checks` (post-trip), `stations` + `facilities`,
`venues`, `mapathons` (GET active list, POST organiser/admin; GET `/:id` public with the caller's own checks marked; GET `/:id/results` owner or admin, finished streets only), `audits` (POST one person's check, replay-safe by client id), `moderation/audits` (GET differing answers without who gave them, POST `/:taskId` decision), `hatid` (create, `PUT /:id/pos` ciphertext, `GET /:id` viewer poll,
`POST /:id/push`, `POST /:id/heartbeat`, `DELETE /:id`), `weather?cell=` + `weather/overrides` (POST/GET, `DELETE /:id`; moderator or LGU officer in scope, fresh passkey; server/weather), `console/areas` + `console/areas/:code` (busy squares, hidden count, barriers; `?category=`) + `console/repairs` (POST schedule or done) + `console/areas/:code/export.csv|export.pdf` (10 a day), all `lgu_officer` or admin in scope and audited, `admin/roles` (GET list) + `admin/jurisdictions` (GET search),
`moderation/queue`, `admin/roles|jurisdictions|audit-log`. Errors use RFC 9457 problem+json with a plain `detail`
from `messages/en.json` and a stable `code`. Built in account: all of `/api/*` is one Vercel Function
(`api/[...path].ts`) routing through `server/http/router.ts`, where every route declares its policy, body schema and
rate limits; `api/health.ts` stays separate. Local runs and e2e use `npm run serve:local` (dist + vercel.json headers
+ API). Vercel runs the functions as native ES modules, so every relative import in `api/`, `server/` and `db/`
carries `.js`, and one rewrite sends every `/api/` path except health to the catch-all. CI loads the compiled functions
with plain Node (`scripts/check-functions.mjs`), and each production deploy ends with a read-only API smoke test.

**Hatid crypto:** the walker's device creates a random AES-GCM-256 key; the share link is `/h/{id}#k={base64url key}`
(the fragment never reaches the server). Positions are encrypted on the device and `PUT` as ciphertext (overwriting the
last one). The walker's name is also sealed on its own (label `name`) and kept, still sealed, with the 24-hour note of
how the share ended. The server sees only the session id, timing and deadline — needed to send overdue push messages — never
positions.

**Map home** (`src/map`):

```
Map home (src/map, map)
  HomePage.tsx   route component: profile chip, checked badge (+More info, data-disclosure="more"), layers card,
                 legend, notices, search entry (Link to /search, "/" shortcut). Desktop: 360–400 px left panel.
  MapView.tsx    owns the MapLibre Map. Style from style.ts; theme/contrast/layer changes = setStyle(diff);
                 profile changes = setGlobalStateProperty. Sets data-idle on [data-testid=map] for tests.
  style.ts       buildStyle(): ≤45 layers (pedestrian ≤12), palette read from tokens.css CSS variables.
                 Reported problems: geojson source `reports`, layers report-plate (luyang triangle, outline until
                 confirmed, filled after) and report-glyph (the kind's sprite glyph); reported-flood area circles.
  ReportCard.tsx tap (or "Nearby" list) → short summary: kind, roughly where, still there or not, what it means
                 for this walker's routes, offline note, link to /report/:id, More info.
  fit.ts         profile → global state; BLOCKED/UNKNOWN/FIT expressions mirroring src/routing/cost.ts.
  coverage.ts    coverage.json (columnar cities) → areaAt(lon, lat); when boxes overlap, loads
                 coverage-areas.json once and picks the city whose outline holds the point.
  data-url.ts    VITE_DATA_BASE_URL (default /data); asset base for /glyphs and /sprites.
Data: {dataBase}/basemap.pmtiles (z0–14), pedestrian.pmtiles (z14–16), flood.pmtiles (z13–14), coverage.json.
Dev/e2e: server/dev/data-files.ts serves data/build under /data with Range (Vite plugin apply:'serve' + serve:local).
Static assets: public/fonts (woff2 + OFL), public/glyphs (SDF PBFs, scripts/build-glyphs.mjs).
```

## 6. Architecture decision records

**ADR-1 Static-first, backend optional.** Map, routing, search, guidance and offline must never depend on the API or
Neon. *Reversal cost:* high (would make the app fragile on slow networks and cost money to host routing).

**ADR-2 Static data on GitHub Pages of this repo** (deployed by `actions/deploy-pages`, never committed to git),
versioned `data/v{n}/` with an immutable layout and a `latest.json` pointer. Measured: Pages serves CORS `*`, `Accept-Ranges: bytes` and 206, but compresses
`application/octet-stream` responses (so `.pmtiles`, `.bin`) when the client accepts gzip, which corrupts range reads, and fetches the entire static object into its edge cache on a cold miss (10.4 s for 163 MB, 17.1 s for 311 MB). Each
national archive is therefore published as 8 MiB `.gz` parts (`<name>.pmtiles.gz.parts/<offset>.gz`, application/gzip, never re-encoded or accompanied by a monolithic copy) described by `latest.json` (`archives` + `parts`), alongside `graph/`, `search/`, `places/stops.json`, `coverage.json`, `coverage-areas.json` and `packs/` manifests. Pages answers `OPTIONS` with 405: data fetches must be plain GETs with only a `Range` header. One
full split version (~772 MiB across ~86 parts plus graph, search, stops and coverage) fits inside the 950 MB publish cap below Pages' 1 GB site limit; each deploy replaces `data/v{n}/`, and a failed build or check never deploys. Soft bandwidth limit 100 GB/month. *If outgrown:* Cloudflare R2 (needs a new paid/external account — reserved).

**ADR-3 Routing graph format.** Tiles on a z12 grid (≈ 9.7 km); a z12 tile that would exceed the size budget is
replaced by its four z13 children, recursively (graph: 40 of 4,417 tiles, from 8 Metro Manila z12 tiles plus one each
in Baguio and Cagayan de Oro; `graph/tiles.json`
lists what exists). Per tile: header (magic `LNDG`, version, z/x/y, extract date), string table (NFC names,
opening hours), deduplicated 40-byte attribute records with explicit unknowns per §4.2 and 2-bit provenance
(explicit / inferred low, medium, high) per attribute, nodes (int 1e-7 degrees, delta-coded; ghosts for edges that
cross the border, with OSM node ids and home tiles to stitch), edges (way id, seq, from, to, length dm, attribute,
name), shape points (delta-coded); all columnar LEB128 varints, little-endian, gzip files decoded with
`DecompressionStream`. The router loads tiles lazily along the A* frontier and keeps an LRU cache. Exact layout:
`docs/graph-format.md` (round-trip tested in Python and in TypeScript against the same fixture tile).

**ADR-4 Profiles and standards as data.** `standards.json` versions (`bp344_2024` default, `bp344_1983`, `ada_2010`);
profiles reference a version; every limit shown in the UI carries its source. Changing a number never needs code.

**ADR-5 Privacy boundaries.** On-device by default (profiles, routes, history); server stores the minimum (§4.3);
Hatid is E2E; the console only ever reads k ≥ 5 aggregates; audit log is append-only. Threat model threat analysis refines this
before any backend code ships.

**ADR-6 Licences.** Code AGPL-3.0-or-later; derived data ODbL-1.0 (attribution on map and `/about/data`); recorded
voice CC0; docs CC BY 4.0; OpenSidewalks spec linked, never copied.

## 7. Measured sizes (pipeline spike, Geofabrik extract of 2026-12-13)

Basemap (Protomaps build 2026-12-13, `pmtiles extract --dry-run`, measured): Philippines z0–12 **78 MB**, z0–14
**311 MB**, z0–15 740 MB; Metro Manila z15 **52 MB**; Cebu City z15 **6.8 MB**. Decision: publish PH z0–14 and overzoom.
Routing graph (`pipeline/spike_graph_size.py`, 2026-12-13 extract, measured): walkable ways 1.47 M; after
contraction to decision vertices **2.37 M vertices, 2.86 M edges, 17.4 M shape points, ~123 MB raw** nationally
(Metro Manila: 245 k vertices, 307 k edges, ~9 MB raw). Expected ~40–60 MB brotli with delta-coded shapes.
Decision: well under the 250 MB line, so **the whole national graph ships as z12 tiles on Pages** (no per-pack-only
Tier 3). graph budget: national graph ≤ 120 MB compressed, any single z12 tile ≤ 400 KB compressed, Metro Manila
≤ 15 MB compressed. **Built by graph (same extract, measured):** 2.43 M vertices, 2.94 M edges, 13.1 M shape
points; **81.8 MB gzip nationally**, **largest tile 276 KB**, **Metro Manila 6.0 MB**, p95 tile 59 KB, 4,417 tiles
(10 dense z12 tiles in Metro Manila, Baguio and Cagayan de Oro split to 40 z13 tiles, ADR-3); `coverage.json` 616 KB (162 KB gzip); build ~5 min on the
dev PC. OSM coverage (`pipeline/spike_coverage.py`, and per city in `coverage.json`) is summarised in
`docs/DECISIONS.md` (spike and graph entries).

**Map tiles built by tiles (2026-12-12 extract, Protomaps build 20261213, `npm run pipeline:tiles`, measured):**
basemap **311.2 MB** (z0–14), pedestrian **163.4 MB** (z12–15, 204,155 tiles; z15 = 88.4 MB of it), flood **83.4 MB**
(z13–14, Tier 1–2), 36 area packs **283.9 MB** of archives (largest Metro Manila 47.6 MB; Quezon City 20.7 MB; Davao
City 26.2 MB; Cebu City 8.8 MB). Full build 10.5 min cold on the dev PC (Planetiler 4 threads), peak disk 3.9 GB under
`data/build/tiles/`; every archive passes `pmtiles verify`. Runner (measured, ubuntu-latest 4 vCPU / 15 GB / 145 GB
disk): full weekly build and deploy 8 min 48 s (best) to 16 min (slow Geofabrik day); disk used grew about 3 GB (peak not sampled);
published site 611 MB of the 1 GB limit (basemap 311.2, pedestrian 163.4, flood 83.3, graph 81.7 + 4,417 files, coverage 0.6).

**Search index** (search, 2026-12-12 extract + PSGC 2Q 2026): 574,509 places. Size 9,709,456 B total: gazetteer 52,343 B
  and 209 shards (max 141,473 B, p50 38,450 B, p95 121,661 B). Build time 152.3 s, of which OSM read 110.4 s.

## 8. Performance budgets (mid-range Android, slow 4G, 4× CPU)

- Initial JS ≤ 300 KB gzip excluding MapLibre (≈ 230 KB gzip, loaded in parallel); console, community, Hatid viewer,
  reports-photo code are lazy chunks. Fonts per `DESIGN.md` budget, `font-display: swap`, subset to Latin Extended (Filipino place names: ñ, accented vowels).
- Map usable < 5 s first visit, < 2 s repeat (service-worker shell + cached style, sprites, glyphs, low-zoom tiles).
- Router: first route in a city < 1.5 s on the throttled profile; graph tile ≤ 300 KB compressed.
- Lighthouse mobile gates: perf ≥ 90, a11y ≥ 95, best practices ≥ 95, SEO ≥ 90 (public pages).

## 9. Environments and secrets

`data.yml` weekly (Sun 19:17 UTC) and on demand; `npm run data:check` verifies the live URL; the artifact
`landas-data-<run>` keeps the per-pack archives for 7 days.

Vercel Production ↔ Neon `production`, Preview ↔ Neon `preview`, local dev ↔ Neon `dev` (`vercel env pull`). Secrets
(never printed or committed): `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `BLOB_READ_WRITE_TOKEN`, `BLOB_PRIVATE_READ_WRITE_TOKEN`,
`DATABASE_URL_APP`, `DATABASE_URL_CONSOLE`, `DATABASE_URL_SNAPSHOT` (§11.8; written by `npm run db:roles`),
`AUTH_SECRET`, `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY`, `HATID_SIGNING_SECRET`, `CRON_SECRET` — generated during review
or the backend task straight into Vercel env. Public config: `VITE_DATA_BASE_URL` (Pages data root). Server config (not secret): `APP_ORIGINS`, the comma-separated
origins allowed to make state-changing calls and to be the passkey origin (the deployment's own Vercel URLs are added
automatically); `OPEN_METEO_URL` (optional, the forecast endpoint; default the public one); `WEATHER_UPSTREAM` (`fixture` answers
"dry" without calling the weather service; the local server sets it unless `live`).

## 10. Testing and evidence

Unit: router (golden routes on a Malate/Ermita fixture and a Cebu fixture, three-state behaviour, no-route analysis),
cost model, prompt planner, crypto, graph reader round-trip. Pipeline: pytest on small OPL fixtures + a Metro Manila run
in CI. E2E: Playwright phone (390×844, touch) and desktop (1440×900) projects; axe on every main screen; offline tests
with the network cut mid-route. `npm run evidence` saves per-AC screenshots under `docs/evidence/AC{n}/`. Manual
TalkBack/NVDA passes and persona walkthroughs are written up in `docs/walkthroughs/`.

## 11. Changes adopted from the threat model (threat analysis, `docs/THREAT_MODEL.md` §7) — these override §4–§9 where they differ

1. **Deploy workflow hardened now** (done 2026-12-13): production deploys only for `push`-triggered CI on this repo's
   `main`; actions pinned by commit; Vercel CLI pinned; the token never in the build step. A `production` GitHub
   environment is added when the repo turns public (scaffold/release).
2. **Console reads a daily precomputed aggregate** (`console_cells`), never live tables; officers see verified
   barriers only, never raw reports.
3. **`segment_checks` has no `user_id`**: duplicates use a salted daily hash. `report_votes.user_id` is nulled 30 days
   after a report closes. These rows are trip traces.
4. **Moderators see a per-report alias**; "reveal reporter history" is a separate audited action.
5. **Kill switch / read-only mode** in Vercel Edge Config (free on Hobby): stops new reports, votes or Hatid at once.
6. **Android sign-in** happens on the live site inside the app (changed 2026-12-21), with passkeys tied to it by
   `/.well-known/assetlinks.json`, or in the browser where the phone's WebView cannot use them.
7. **Hatid table adds** `write_token_hash`, `last_seq`, `route_ciphertext`, `viewer_count`; sessions are capped at 12 h;
   unknown, expired and revoked ids return the same 404.
8. **One connection string per Postgres role**: `DATABASE_URL_APP` (app_rw), `DATABASE_URL_CONSOLE` (console_ro),
   `DATABASE_URL_SNAPSHOT` (snapshot_ro); the Neon owner role (`DATABASE_URL_UNPOOLED`) is used only for migrations.
9. **Neon `preview` and `dev` branches are reset to schema + seed data** and never copied from production once real
   users exist. They were branched from an empty production on 2026-12-13, so they hold no user data.
10. **Signed data manifest**: `data/v{n}/manifest.json` lists SHA-256 per file; versions are immutable; the app verifies
    packs before use and refuses to downgrade the data version. The pipeline blocks a publish when safety attributes
    change unusually (diff gate).
11. **A daily retention job** (Vercel Workflow + GitHub Actions fallback) is a named component: it applies the
    retention table in `docs/THREAT_MODEL.md`.
12. **Private photos only through an authenticated proxy**; the server rejects uploads that still carry EXIF/GPS; the
    moderator screen re-runs face detection and blocks approval while a face is unblurred.

## Package references

The interface mounts with `react-dom` and navigates with `react-router`. Map rendering uses `maplibre-gl`. The offline shell uses `workbox-precaching` and `workbox-routing`. A new version starts when the app opens or when a person returns to it, and only while no open tab holds a walk, a form or a download (`src/app/update.ts`, `src/app/update-rules.ts`, `src/sw.ts`). Passkey registration and authentication use `@simplewebauthn/browser`. The server uses `drizzle-orm` for PostgreSQL and includes `@vercel/blob` for object storage. Keep the database owner role for migrations. APP_ORIGINS lists the origins allowed to call the API and initiate passkey operations.
