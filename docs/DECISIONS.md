# Decision log — LANDAS (landas2)

> Design decisions, why, with sources, and what was rejected. Newest first.
> Architecture decisions are summarised here and detailed in `ARCHITECTURE.md` / `docs/adr/`.

## 2026-12-21

**The Android app opens the live site instead of a copy of it.** The first build carried the pages inside the phone at
`https://localhost`, where Capacitor answers every `/api` address with the app's own start page. Reported problems,
weather, sending, sign-in and Hatid could not work, and nothing said so. *Choice:* `server.url` is
`https://landas2.vercel.app`. Address, cookie, CSP and origin checks are then the website's own, and fixes reach the app
without a new APK. Capacitor 8.7.1 adds its bridge as a document start script, for the site and the app's own error page
only (`Bridge.java`, `MessageHandler.java`); it leaves site requests to the network and the service worker
(`WebViewLocalServer.java`), so a restart without signal opens from the service worker. Every other address opens in the
browser. The one bundled page, `android/shell/index.html`, shows when the first start has no signal. The Android workflow
proves all of this on an emulator against the live site.
*Passkeys:* the phone's WebView makes them in the app's name (`androidx.webkit`), tied to the site by
`/.well-known/assetlinks.json`. Android then reports the app's certificate as the origin, so the server accepts exactly
that one beside its own; challenge, site id and screen lock checks are unchanged. Where the WebView is too old, the
sign-in page offers the browser instead. The `androidx.credentials` libraries in Google's guide are left out: the WebView
asks the phone itself, and they add closed code.
*Cost:* places and areas saved in version 1.0 belong to its old address and do not carry over; the first start of 1.1
needs signal.
*Rejected:* keeping the bundle and opening the API to its origin (sign-in, Hatid and sending would still have to leave the
app, and each fix would wait for a new APK).

**One poor location reading no longer stops the directions.** A reading less exact than 25 m is ignored while the last
good one is under 15 seconds old, in the engine and in the Android service; after that the walk turns weak as before. The
service uses network readings only when satellite ones stop, and asks for readings while the walker stands still.

**A way that ends short of the place says so.** Ways end on the nearest usable street, up to 250 m away. From 30 m, the
plan, the voice and the last screen give the distance instead of "You've arrived". Under 30 m is the usual step from
street to door.

**Hatid check-ins wake themselves.** GitHub ran the five-minute sweep with gaps of 2 h 44 min to 6 h 12 min, so a
contact whose page was closed was usually not told when the walker's phone died. *Choice:* each share leaves itself a
delayed message on Vercel Queues for its next due moment (`server/hatid/wake.ts`), and the private function
`api/queues/hatid.ts` sends what is due and leaves the next message. It holds the share's id and nothing else. The sweep
stays as a safety net and now tells contacts before it deletes a share that ran out. *Why:* messages can wait up to
7 days, the free plan includes a million queue calls a month, and it needs no new account
(vercel.com/docs/queues, /pricing). A share uses about five. *Known limit:* Vercel Queues is in beta.
*Rejected:* another scheduler (a new account), a GitHub job that never ends (not what it is for), functions that wait
and call themselves (paid by the minute, stopped as loops).

**The map home opens with a picture of the map, and the live map takes over from it.** A first visit scored 50 to 55
in Lighthouse mobile (gate 90): the largest paint came at 6.3 to 7.4 s and the page was blocked for about a second.
*Choice:* (1) `index.html` shows an AVIF of the exact start view, one per theme and contrast, for phone and for wide
screens; the live map fades in over it at its first full draw. `scripts/build-map-still.mjs` makes the pictures from
the real style: **run it again whenever the map style, the start view or its map data change**, or the hand-over jumps.
They are cached when used, not precached. A saved view, a shared link or low-data mode never shows it. (2) The map starts by itself
once the picture is on the glass. (3) "Near this spot" is final at first render, from the bundled stations; walking
minutes, coverage, weather, reports and the offline copy wait for the map's first draw, at most 8 s
(`src/app/quiet.ts`). (4) Only the active language loads first, the other follows (`src/i18n/split-messages.ts`);
scripts are grouped (62 requests to 27); `latest.json` is read once. (5) Shader programs link beside the page
(`src/map/link-ahead.ts`): asking the driver whether a program is ready had been 60 % of the map's blocking time. This
leans on MapLibre internals, so the version stays pinned and the code steps aside if they change.
*Numbers* (medians): performance 51 to 99, 98 without a GPU as on CI; largest paint 2.04 s; blocking time 81 ms; layout
shift 0; accessibility still 100. Table and film frames: `docs/evidence/redesign2/speed`.
*Rejected:* tap to load the map (a map app should show its map); a stored snapshot of the walker's last view (a private
place kept as a picture, for a small gain over a quiet ground); prerendering the whole home as HTML (two copies of the
screen to keep equal); a fixed list of shaders to build ahead (goes stale with each style change); lowering the gate.

## 2026-12-20

**Street-level map data: pedestrian tiles to z16 with lanes, signals, lamps, entrances, trees and road areas; z12–13
dropped; budget 300 MiB (round 2 SCREENS "Data needed").** The round 2 map draws the street (sidewalks, zebras, kerbs,
lamps, lanes) and says in plain words what is mapped, so the tiles now carry what that needs, with the same rule as the
rest of the layer: a value only from an explicit tag that parses, absent otherwise, estimates named in `inferred`.
*What was added* (every property and its states in `docs/DATA.md`; contract in `pipeline/maptiles/props.py`, YAML
generated by `profile.py`, 141 Planetiler fixtures in `npm run pipeline:test`): on `ways`, roads get `lanes`,
`lanes_forward/backward`, `turn_lanes(_forward/_backward)`, `road_width` (carriageway `width`; `est_width` is listed in
`inferred`), `road_surface`, `maxspeed` (km/h, numeric only), `oneway` (roundabouts count as one way by definition) and
per-side sidewalk `surface`, `width`, `smoothness`, `kerb`; crossing ways and nodes get `crossing_markings` (the
documented patterns, `;`-stacked), `crossing_signals`, `button`, `audible`, `vibration`, `countdown`; sidewalks get
`street_name` from `is_sidepath:of:name`. New layer `street`: street lamps, junction traffic signals (with the signal
detail), entrances (`entrance`, `wheelchair`, `door`, `automatic_door`, `level`, `name`, `ref`), benches (`backrest`,
`covered`), shelters (`shelter_type`), picnic tables, trees and tree rows. New layer `road_areas`: `area:highway`
polygons with `surface`. Basemap z14 buildings (our `buildings.yml`, which replaced Protomaps' z14 footprints without
any height, so 3D always fell back to 7 m) get `height` (whole metres; `building:levels` × 3 m where `height` is
missing, listed in `inferred`) and `min_height` (`min_height`, else `building:min_level` × 3 m). The street detail is
written **only in z16 tiles** (attribute and feature `min_zoom`), so z14–15 tiles stay as they were.
*Rows not available, and why:* parent road name on sidewalks: no `is_sidepath:of:name` and no sidewalk in a `street` or
`associatedStreet` relation in Metro Manila or Cebu City (counted below), Planetiler's YAML cannot read relation
membership, and matching a sidewalk to the nearest parallel road is a guess (it fails at corners, service roads and
dual carriageways), so only the explicit tag is read; per-side sidewalk width, smoothness and kerb: supported, but 0
tagged ways in either box; implicit speed zones (`PH:urban`): the code is not a number in the tag, left out;
`traffic_signals:sound=walk/locate`: read as unknown to match the router (`graph/attrs.py`), which reads only yes/no.
*Measured* (extract 2026-12-12; local build on the dev PC, same commands as the workflow; per-zoom bytes from the
archive directory): `pedestrian.pmtiles` **163.4 MB (z12–15) → 304.3 MB (z12–16) → 288.7 MB (z14–16)**: z14 58.9,
z15 86.1 (was 88.4; no longer the max zoom, so Planetiler simplifies it a little more), z16 142.6 MB (413,870 tiles;
`ways` 150.7 MB raw, `street` 7.9, `points` 5.2, `road_areas` 0.03). Metro Manila pack: pedestrian 10.5 → 16.7 MB,
whole pack 68.8 → 75.1 MB (+9 %); Cebu City pack: pedestrian 1.76 → 2.69 MB, whole pack 9.6 → 10.5 MB. A z16 tile at
Taft Avenue × United Nations Avenue is 8.6 KB (gzip); a phone-sized view needs about six, so browsing cost per view is
unchanged in practice. `basemap.pmtiles` 468.55 → 468.93 MB (+0.08 %) with heights, under its 480 MiB budget.
`publish-site.mjs` dry run: **891.8 MiB of the 950 MiB site budget** (archives 802.0, graph 78.1, search 9.3).
Tag counts (Metro Manila box / Cebu City box): roads 187,412 / 22,793, with `lanes` 50,726 / 4,159, `maxspeed` 20,464 /
2,136, `oneway` 34,737 / 3,299, `turn:lanes` 2,610 / 117, `width` 4,947 / 46; crossing nodes 12,056 / 1,451, with
`crossing:markings` 5,560 / 454, `button_operated` 2,605 / 50; street lamps 2,643 / 12; entrances 3,630 / 112; trees
23,774 / 7,276; `area:highway` 39 / 2; buildings with only `building:levels` 28,945 / 964 (with `height` 3,079 / 272).
*Budget and why:* the binding limit is GitHub Pages' 1 GB site (our 950 MiB line), not the phone: a pack grows by
about 7 MB for Metro Manila (about a minute more at 1 Mbps, once, usually on Wi-Fi) and per-view reads stay a few KB.
The pedestrian budget goes from 170 MiB to **300 MiB** (275.3 MiB measured, 9 % growth room); the site keeps 58 MiB
under its line. If OSM growth eats that, the next lever is in this entry's rejected list (drop z14 once no layer reads
it: −59 MB).
*z12–13 dropped:* no layer in the app (`src/map/street.ts` and the round 2 lab draw pedestrian layers from z14–15) or
the offline planner reads them; they cost 15.6 MB. The map style's pedestrian source should say `minzoom: 14,
maxzoom: 16` (until it does, MapLibre stops at z15 tiles and the pmtiles protocol answers z12–13 with empty tiles).
*Rejected:* keeping z12–15 and overzooming (the brief's "sharper corners and kerb placement" needs z16, and the lanes,
signal and street layers would land in z15 tiles that every zoom-15 view downloads); detail attributes at every zoom
(+ bytes in tiles that never show them); a coarser z16 simplification (`tolerance_at_max_zoom` 0.25 px ≈ 0.6 m would
shift kerbs and crossings visibly at z19, against Standing Rule 13); dropping bare roads from z16 (they are what the
inspect card opens on a plain street, a product change); dropping z14 now (today's app still reads it; −59 MB when the
round 2 style no longer does); guessing sidewalk names from the nearest road; speed limits from zone codes; Protomaps'
`levels × 3 + 2 m` height (the brief asks for 3 m per level; z13 and below keep Protomaps' own values).
*Sources (accessed 2026-12-20):* Planetiler custom map YAML (geometry types incl. `polygon_point_on_surface`,
attribute `min_zoom`, no relation membership): https://github.com/onthegomap/planetiler/blob/main/planetiler-custommap/README.md ·
Protomaps buildings height formula: https://github.com/protomaps/basemaps/blob/main/tiles/src/main/java/com/protomaps/basemap/layers/Buildings.java ·
taginfo value counts for `crossing:markings`, `crossing:signals`, `button_operated`, `traffic_signals:sound`,
`traffic_signals:vibration`, `traffic_signals:countdown`, `area:highway`, `entrance`, `door`, `automatic_door`,
`shelter_type`, `backrest`, `sidewalk:*:kerb`, `is_sidepath:of:name`: https://taginfo.openstreetmap.org/ · OSM wiki
`Key:crossing:markings` (values may be stacked with `;`): https://wiki.openstreetmap.org/wiki/Key:crossing:markings ·
OSM wiki pages for `lanes`, `turn:lanes`, `maxspeed`, `oneway`, `junction`, `sidewalk`, `building:levels`,
`is_sidepath` (https://wiki.openstreetmap.org/wiki/Key:lanes and siblings) timed out from this machine on 2026-12-20;
the parsers follow taginfo's real values and the tag formats already used by `graph/attrs.py`. GitHub Pages limits:
https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits. The routing graph is unchanged
(`pipeline/graph/` not touched).

**Hatid tells the contact how a walk ended (persona walkthrough, finding 10; THREAT_MODEL H1, H2, H4, H8).** Arrival
deleted the share, so a caregiver following from another browser read only "This walk is no longer shared." and was
never told the walker arrived. Now ending a share (arrived, stopped by the walker, "stop all") deletes the row in one
statement that also writes a note to the new table `hatid_ended` (migration 0011): the share id, the reason, the end
time, the walker's name sealed with the link key, and `purge_at`. The Hatid sweep writes an `expired` note when it
removes a share that ran out of time. The note has no owner, position, route or distance; the database caps `purge_at`
at 24 hours after the end, and the Hatid sweep (every 5 minutes) and the daily retention job delete it then. The
viewer's existing `GET /api/hatid/:id` answers an ended id with `{ ended: { reason, at, name } }`; the page opens the
name with the key in its link and says "Tatay arrived at 6:42 pm.", "Tatay stopped sharing the walk at 6:42 pm." or
"Sharing ended at 6:42 pm.". The walker's phone now seals the display name on its own at start (label `name`), next to
the route, because the route (which holds the destination) must still be deleted at the end; shares started by older
phones have no name box and read "Arrived at 6:42 pm.". An ended id cannot be reused for a new share while its note
exists, so a link holder with an account cannot take over a just-ended link. The walker's arrived screen says
"Hatid (safe-walk sharing) is off. People with your link now see that you arrived." Location data is deleted on the
same schedule as before (tested in `server/hatid/hatid.db.test.ts`; seen in two browsers in `tests/e2e/hatid.spec.ts`).
*Why 24 hours:* long enough for a contact who reads the arrival message the next morning, short against H8 (the note is
not linked to any account). *Rejected:* keeping the session row with location columns cleared (it carries `owner_id`
and timing, and every live-share query would need an "ended" filter); a column on `hatid_push` (contacts who never
turned on messages would still see nothing); sending the name with the end request (the sweep ends expired shares with
no walker present); a plain-text name (the server must not learn it); the same 404 for ended shares as before (the
caregiver problem itself). *Left as it was:* "Sign out everywhere" and account deletion end shares without a note.

**Console reads on the console role, scoped in the database (AC21, AC25; THREAT_MODEL C1, C2, C4, C5, §6.7; supersedes
"Console reads before the console views" below).** Migration 0009 gives `console_ro` three things beyond
`jurisdictions`: the view `console_barriers_v` (verified barriers and their latest repair: kind, rounded point, dates
only, approved public photo, barangay; no reporter, vote, walker note or exact time), the definer function
`console_heatmap(area, kind)` (the busy-area grid with the 5-people rule, rounding to 5 and the fixed window applied
inside the database, plus the count of hidden squares), and the helper `console_scope()`. The server names the officer's
areas per transaction in `app.psgc_scope` (`'*'` for an admin, else area numbers), set with `set_config(..., true)`
in the same Neon batch as the read, so it never leaks to another request on a pooled connection. With the setting missing
or malformed the view returns nothing and the function refuses: a query that forgets the scope fails closed. The view is
`security_barrier`, so a caller's WHERE cannot see rows outside the scope. All console reads (`server/console/data.ts`)
now take `ctx.consoleDb()`; sessions, rate limits, audit rows and repair writes stay on `app_rw`. Repairs are
exposed through the barrier view's repair columns rather than a separate `console_repairs_v`: the console only ever reads
the latest repair of a barrier it can see. Tests: `server/db-grants.test.ts` reads every table and view in the schema as
`console_ro` and expects permission denied on all but `jurisdictions` and `console_barriers_v`, and checks the only
definer function it may run is `console_heatmap`; `server/console/console.db.test.ts` proves two demo jurisdictions
cannot see each other's rows whatever the query asks. That grant test found the audit chain trigger function executable
by PUBLIC (harmless: a trigger function cannot be called directly); migration 0010 revokes it and the append-only
trigger function from PUBLIC (PostgreSQL checks EXECUTE on a trigger function only when the trigger is created).
Also: a barrier walkers confirm again after an officer marks it done no longer pays its reporter the verification trust
bonus a second time (`server/reports/votes.ts`). *Rejected:* row-level security on base tables (the role would need
SELECT on `reports` and `report_votes`, which hold identities); a SQL view for the grid (it cannot take the area and
kind as parameters, and filtering a grouped view from outside would let a caller choose the window).
Source: PostgreSQL 17 docs, CREATE VIEW (security_barrier), CREATE FUNCTION (SECURITY DEFINER, search_path),
set_config, CREATE TRIGGER (privileges); Neon serverless driver docs (batch runs as one transaction).
Applied: Neon `dev`. Listed for `preview` and `production` before the next push (docs/OPERATIONS.md, step 2).

**Console reads before the console views (AC21; THREAT_MODEL C5, §6.7).** The console API (`server/console/`) runs its
reads on the API connection (`app_rw`) for now, because the `console_ro` role still has SELECT on `jurisdictions` only
and adding the views (`console_heatmap_v`, `console_barriers_v`, `console_repairs_v`) is a migration. Every console
query selects aggregates or infrastructure facts only: no reporter id, handle, alias, vote, walker note, exact time, trip
or Hatid column appears in any SELECT list, and the response and export types have no such field. A database test
proves the `console_ro` grants hold nothing but `jurisdictions` and the planned views, and that it is refused on users,
reports, votes, repairs, photos, roles, Hatid, segment checks and the audit log; another proves no account id or handle
appears in any console response, CSV or PDF. The view migration (exact SQL in the console hand-over) then moves the
reads to `DATABASE_URL_CONSOLE` without changing a caller. *Rejected:* running DDL on the dev branch outside a
migration (schema drift); holding the console back until the views exist (AC21 would stay unproven in a browser).

**The busy-area grid (AC21; THREAT_MODEL C1-C3).** One fixed grid for everyone: squares of 0.0025° from (0, 0), about
270 m in Metro Manila; a square belongs to the area its centre falls in, so neighbouring areas never share one. A square
is shown only when at least 5 different people support it: reporters whose trust is not negative plus people whose
"still there" or "confirm" answer counted. The rule runs after the problem-kind filter. Shown counts are rounded to the
nearest 5 (never below 5); held-back squares are counted ("3 more areas have too few reports to show") and never added
to anything. The window is fixed (the twelve calendar months before this one plus this month) and ends at the start of
today in Manila, so one new report cannot be watched appearing; every view and export is audited. Shading is one hue at
three fixed steps with a key and a list beside the map (the list is the non-visual twin). Sources: L. Sweeney,
"k-anonymity" (title shortened), IJUFKS 10(5), 2002; A. Hundepool et al., *Statistical Disclosure
Control*, Wiley 2012, ch. 5 (rounding and threshold rules for tables); THREAT_MODEL C1-C3. *Rejected:* client-chosen grid
sizes or time ranges (differencing), exact counts (differencing between overlapping areas), a continuous kernel heatmap
(smears single reports into visible colour).

**Repair steps with walker confirmation (AC21).** A confirmed lasting barrier (a permanent report in `verified`) moves
"no plan" → "repair planned" (a `repairs` row, status `scheduled`, the officer's own short note) → "walkers are
checking" (the officer says the work is done: the report returns to `pending`, the repair row's time is the mark) →
"fixed" only through walkers. Reuses the report loop: the report page and post-walk questions already ask about
`pending` lasting problems, and `nextState` already clears one at 2 weight from 2 people. `server/reports/votes.ts` now
counts only answers given since the latest repair change, so the confirmations that verified the barrier cannot outvote
the walkers who check the repair, and it marks the repair `resolved` in the same transaction that clears the report.
If walkers say it is still there, the report returns to `verified` and the officer sees "Walkers say it is still there"
and can try again. No officer action reaches "fixed". *Rejected:* an officer "Resolved" button with a later check (the
spec requires walker confirmation), a new repair status column (schema change not needed).

**Console evidence export: a small text-only PDF writer in the app, no library.** The file needs only the standard
Helvetica faces, lines of text and a footer on every page (label, date, file number). `server/console/pdf.ts` writes PDF
1.4 with WinAnsi text (Filipino ñ included), no fonts, images, links, actions or forms (THREAT_MODEL C6 "draws text only"),
tested for valid cross-references and absence of active content. *Rejected:* PDFKit (MIT, maintained; its text uses the
same 14 standard fonts, but it brings fontkit, linebreak, png-js and crypto-js into the serverless function for features
not used; docs read via Context7, /foliojs/pdfkit), jsPDF (browser-first; 2025 advisories in its image handling), a print
stylesheet (the label and file number could be cropped and the server could not audit the file). CSV: UTF-8 with BOM,
every cell quoted, formula characters prefixed with an apostrophe. Both carry "BP 344 benchmark evidence (not a
compliance certificate)" at the top and bottom. Exports are limited to 10 a day per person.

**Demo areas for testing the console.** Test and evidence runs make their own areas with numbers starting 97-99 (no real
place has these), names ending "(test)", `is_demo` true, and delete them with every account and report afterwards. No
real office or official is named anywhere. The console shows "Demo area with test data" on such areas and in exports.

**Community mapathons and street checks: split on the phone, two people per street, files for humans.** An organiser
draws a box (at most about 2 km across, 120 streets); the browser splits it into short pieces from the same graph tiles
the router uses (`src/community/split.ts`), so no server-side map data is needed and the task keys are stable:
`w{way}:{fromSeq}-{toSeq}`, pieces of at most 300 m, pieces under 15 m dropped. Volunteers answer one question at a time
(sidewalk, ground, curbs, ramps, crossings, lighting, things in the way; "I'm not sure" always offered); answers are kept
in their own IndexedDB store (`landas-community`) as they go and sent when the phone is online, so a walk with no signal
still counts. The first two people decide a street: the same definite answers make it agreed; a definite difference goes
to a moderator, who picks one of the two given answers or leaves it unchecked; "not sure" never causes a dispute. This
uses the existing `mapathons`, `audit_tasks` and `audits` tables and grants without change (status is a text column;
the moderator's ruling is an `audits` row of kind `decision`). Organisers export two MapRoulette task files (newline-
delimited GeoJSON, one Feature per OSM way, `id` = `way/N`): tag fixes as cooperative `setTags` operations, only when
every piece of the way was checked and agreed and the whole way lies in the area; everything else (curbs, crossings,
obstacles, part-of-way facts) as places for an editor to look at. LANDAS never writes to OpenStreetMap: no OSM API,
OAuth or credentials anywhere, enforced by `tests/unit/no-osm-writes.test.ts`. Sources: MapRoulette task files,
https://learn.maproulette.org/documentation/task-files/ and cooperative challenges,
https://learn.maproulette.org/documentation/creating-cooperative-challenges/ (read 2026-12-20); OSM Automated Edits code
of conduct, https://wiki.openstreetmap.org/wiki/Automated_Edits_code_of_conduct ; keys `sidewalk`, `smoothness`, `lit`,
`kerb`, https://wiki.openstreetmap.org/wiki/Key:sidewalk . *Rejected:* an osmChange file (needs current element versions
and full node lists the graph does not carry, and invites uploading without review); writing to OSM through the API
(automated edits need community discussion and an account LANDAS does not hold); server-side splitting (needs the graph
on the server); majority of three (more walking per street for little gain; a moderator settles the rare differences).

**Profile and saved-place backup: off by default, its own yes, per device.** A mobility profile is sensitive personal
information (health, RA 10173 §3(l)); processing it needs consent that is specific and freely given (§13(a), §3(b)).
So backup is a separate screen, `/account/backup`, reached from the account page and from Settings, never from sign-in.
It names exactly what is kept (each saved set of needs with its limits, saved places, home and work), what never is
(location, walks, recent trips), that it is health information, who can see it, and how to stop. The wording follows
docs/VOICE.md §8.4 ("Back up your profiles…", "It stays on this phone unless you say yes") extended to places; "sync" is
a banned word, so the feature is called backup everywhere a walker looks. The yes is recorded per account
(`sync_consents`, with the text version `backup-1`; a changed text is refused with 409 until the new one is shown), and
switched on per device: signing in on a second device shows "Backup is already on for your account on another phone"
and still asks. Sources: Data Privacy Act of 2012, https://privacy.gov.ph/data-privacy-act/ (§3(b), §3(l), §12, §13);
NPC Circular 2023-04 on consent, https://privacy.gov.ph/ . *Rejected:* turning backup on at sign-in or with account
creation (bundled consent); a checkbox inside the account form; per-item choices (more decisions than a tired senior
can make in five seconds, and partial backups confuse what each phone shows).

**Backup conflicts: per-item revision, compare-and-set, the losing change kept as a copy.** Each profile, place and
home/work slot is one row with a revision. A device sends the revision it started from; the server writes only if it is
still current, otherwise it answers with the current version. The device then keeps the server version under the
original and its own as "Name (copy)" (unique, within 32 characters), and the copy becomes the profile in use on that
device if the original was. An edit always beats a deletion, in both directions; the profile in use on a device is
never removed by another device (a hard limit must never silently change mid-walk); an item the server lost (no
deletion marker) is sent again, never deleted locally. A saved place is the place itself, so two versions of one place
id are one place. A home or work slot that lost is kept as a saved place. Why this and not a field-level merge: a
profile's limits only make sense together (a slope limit chosen with a speed for one person); merging fields from two
edits could make a profile neither person chose. Last-writer-wins alone would drop a change silently. Sources: CouchDB
conflict handling (keep both revisions, let the app choose), https://docs.couchdb.org/en/stable/replication/conflicts.html;
Dropbox "conflicted copy" pattern, https://help.dropbox.com/organize/conflicted-copy. Pure logic and tests:
`src/sync/merge.ts`, `src/sync/merge.test.ts`; server CAS: `server/me/sync.ts`, `server/me/sync.db.test.ts`.

**Backup offline queue: the difference from the last agreed state.** Each device keeps, with its on switch, the
revisions and bodies it last agreed with the server. What it must send is always the difference between that and what
it holds now, so changes made without signal survive reloads and go on the next `online`, visibility or app start,
serialised like the report outbox (`src/offline/outbox.ts`). Requests are split under the API's 16 KB body limit.
*Rejected:* an IndexedDB journal of individual edits (more moving parts, and replaying a journal against a moved server
state needs the same diff anyway).

**Backup at rest and retention.** Bodies are AES-256-GCM ciphertext under a key derived from `AUTH_SECRET`
(HMAC label `landas.sync.at-rest.v1`), bound to user, kind and item id, so the database, its backups and any role see
sizes and revisions only. A row that cannot be read after a key change is replaced by the next device write (devices
keep their own copy). `console_ro` and `snapshot_ro` get no grant (migration 0008, tested); nothing is logged or
audited. Retention: a backup no device used for 13 months is deleted with its consent; deletion markers go after 90
days (a device offline longer may bring an item back rather than lose one). Turning backup off deletes the consent and,
by cascade, every item, and the screen says so; account export lists the backup; account deletion removes it.
*Rejected:* end-to-end encryption with a passkey PRF key (not on every authenticator yet, and a lost passkey would lose
the backup), storing bodies as jsonb (readable by anyone with the owner role or a backup).

## 2026-12-19

**Report loop: a public page per report.** `/report/:id` now reads one report from the server (GET /api/reports/:id,
exact id only, the same snapped place and plain states as the map read, no reporter, no times) and asks a nearby person
"Is it still there?" with two equal buttons, "Still there" and "Cleared", both secondary. Equal weight on purpose: a
heavier "yes" button would nudge answers, and the post-trip question already uses the same pair (DESIGN.md §6 allows at
most one primary; the question is the screen's one task). The page checks distance before sending (50 m plus the 25 m
the public grid can move a point) so a far-away walker hears why at once; the server still applies proximity, trust
weight and the self-vote ban (server/reports/votes.ts). A pin still saved on the phone keeps its old address: the page
looks in the outbox first and redirects to `/report/pin/:id`. Ids are both UUIDs, so the shape cannot tell them apart.
*Rejected.* A separate `/report/server/:id` path (the map and shared links should use the short one); showing vote
counts (Standing Rule 11).

**Report loop: telling the reporter.** A state change (counted vote, moderator decision, photo decision, merge) sets
`reports.update_unseen` on the report and every pin merged into it; My reports shows a calm "Updated" pill once and
clears it after showing. Messages are a separate, explicit opt-in under My reports ("Tell me when my reports change"),
reusing the Hatid VAPID keys and push allow-list. The payload is a fixed marker; the sentence in the reporter's language
is stored on the phone (Cache Storage) and the service worker reads it, so no server text, place or id reaches a lock
screen (THREAT_MODEL R13). At most 6 messages a day per person, TTL 12 h, normal urgency. Expiry by time is not a
"change" (it would message everyone hours later for nothing). Sources: MDN Push API and Notifications permission
guidance (https://developer.mozilla.org/en-US/docs/Web/API/Push_API), web.dev "Permission UX"
(https://web.dev/articles/push-notifications-permissions-ux: ask only after a user action that explains the value).
*Rejected.* Asking for notification permission on first visit or after sending a report (the permission prompt without
context is the pattern web.dev warns against); putting the hazard kind in the payload.

**Moderator merge.** The queue lists "Maybe the same problem": live reports of one kind within 60 m
(`DUPLICATE_M`) that the automatic merge (25 m / 15 m) did not join, newest first. The moderator picks the one to keep.
Rules, the same as the automatic merge: the duplicate becomes `merged` into the kept report, pins that had joined the
duplicate are re-pointed (no chains, no loops; a merged or closed report can never be kept or merged again); votes move
one per person, an existing answer on the kept report wins, the kept report's reporter never gets one; the duplicate's
reporter counts as one "still there" only if the normal vote rules allow it (within 50 m, an account with a say);
one photo stays, an approved one before one waiting for review, otherwise the kept report's own; the dropped photo is
marked rejected and its file deleted (the retention job retries a failed delete). The kept report's state is worked
out again with `nextState`, trust changes are capped as for votes, and `moderation.report_merge` is written to the audit
log in the same transaction with the kept id, the number of votes moved and what happened to the photo.
*Rejected.* Letting the moderator pick any two reports by id (a typo merges unrelated problems; the pair list is
scoped and checked server-side for kind and distance).

**Photo flags.** Anyone can flag a public photo with one of four reasons. Weight 1 from an account a day old with trust
not below 0, 0.5 from a signed-out browser (daily IP key) or a new account; the photo hides at weight 2 from at least
two flaggers, until a moderator keeps it (flags cleared) or takes it down (public file deleted). Hiding is the safe
direction for photo abuse, so the bar is low, but one person alone can never hide a photo. 20 flags a day per IP key
and per account; the endpoint always answers 202 and nothing lists photos or flags (THREAT_MODEL R12).
*Rejected.* A plain count of 3 flags (signed-out browsers are cheap to repeat; weights make established accounts
count more); removing a photo on flags alone (a brigade could erase good evidence).

**Hatid safe walk goes live: what the server keeps and what it never sees.** The walker's device picks a 128-bit
session id and a 256-bit AES-GCM key; the key travels only in the link fragment (`/h/<id>#k=<key>`), which browsers
never send to a server. Route, destination, name and every position are sealed on the device with additional data
`landas-hatid:v1:<id>:<label>` (label `route` or `pos:<seq>`), so a sealed position cannot be moved to another share or
replayed under another sequence number. `hatid_sessions` holds one row per active share: the latest sealed position,
the sealed route, the arrival time and grace, check-in timing columns, a hashed write token and up to 20 hashed viewer
ids (for the "2 people are following" line; no IP addresses). Ending a share deletes the row and its push rows; a sweep
deletes anything past `expires_at`. There is no endpoint that lists shares (tested). *Why the device picks the id:* the
route is sealed before the first request, and its additional data needs the id. A clash or someone else's id returns
409. *Rejected:* a server-made id (needs a second round trip before the route can be sealed); keeping a position trail
(not needed to follow a walk; more to leak).

**Hatid check-ins: ask the walker first, then tell contacts.** Timing lives in `src/hatid/rules.ts`, shared by the
server and the viewer. Stopped in one place (within 30 m) for 10 minutes: the walker gets "Are you OK?". Not there by
the arrival time plus grace (default 10 minutes): the walker is asked. Contacts are told only if the walker does not
answer within 5 minutes. "I'm OK" quiets questions for 15 minutes; "Add 15 minutes" moves the arrival time; "Tell my
contacts now" tells them at once. No fix for a minute (tunnel, GPS gap) clears stillness instead of counting it, and
under 2 minutes of stillness is never reported (crossings, red lights), so a gap or a light cannot raise an alarm. Each
message is claimed with a conditional UPDATE, so two triggers cannot send it twice. Shares end at the earlier of 6
hours or 1 hour after arrival time plus grace (tighter than the 12 hour cap in the threat model). *Rejected:* a "no
signal for N minutes" alert to contacts (phones lose signal in Manila constantly; it would cry wolf); telling contacts
with no walker question first (false alarms erode trust, docs/research/D-community-backend.md).

**Hatid triggers on Vercel Hobby: three paths, no paid scheduler.** Vercel Hobby cron runs at most once a day
(https://vercel.com/docs/cron-jobs/usage-and-pricing), too slow for a 5-minute answer window. Chosen: (1) every walker
update and every viewer poll checks that share; (2) any Hatid request runs a global sweep at most once a minute per
instance; (3) `.github/workflows/hatid-sweep.yml` calls `GET /api/cron/hatid` with `CRON_SECRET` every 5 minutes. GitHub
documents that scheduled runs can be delayed under load and are disabled after 60 days without repository activity
(https://docs.github.com/actions/writing-workflows/choosing-when-your-workflow-runs/events-that-trigger-workflows#schedule),
which is why paths 1 and 2 exist and why the open viewer also works out lateness itself when it cannot reach the
server. The workflow prints only the HTTP status, because the reply holds counts of active shares and run logs may be
public. *Rejected:* Vercel Workflow sleeps (the threat model listed them; they add a new product and its own usage limits, and the three paths above need nothing new); an external cron service (a new
account, owner-reserved); Upstash QStash (account).

**Hatid push: fixed templates, names filled in on the contact's device.** Push uses `web-push` 4.0.0, already a
dependency (MPL-2.0, maintained by the web-push-libs group, no new package added). The
payload is always `{v, sid, kind, beatAt, deadlineAt}`: no name, place or position, because the server cannot read
them. When a contact turns on messages, the page saves the walker's name and destination for that share in the
contact's own IndexedDB; the service worker reads them to write "Ana got to Quiapo Church", and falls back to a plain
sentence with no names. Endpoints must be https on an allowlisted push host (FCM, Mozilla, Apple, Windows), at most 5
contacts and 2 walker devices per share, and 10 subscriptions per hour per IP. Dead endpoints (404, 410) are deleted
on send. The walker's own device can subscribe too ("Get a message if Hatid needs you to check in"), so the check-in
question reaches a locked phone. *Rejected:* sending names in the payload (server would hold plaintext); a new push
library.

**Moderator photo review: count only faces that still show.** *Problem.* On the moderator screen BlazeFace runs
again on the covered photo and still finds a face-shaped blur inside the 24 px cover, so every photo read "faces
found" and approval was blocked. *Choice.* `src/reports/photo/covered.ts` measures fine detail on the middle half of
each found box: the luminance residual against a 6 px block bilinear low-pass, divided by (standard deviation + 1).
A box below 0.1 counts as covered. *Measured on the e2e portrait:* covered face as the moderator receives it (WebP)
0.055; uncovered face 0.23 to 0.30; at quarter brightness 0.21 to 0.28; softened threefold 0.15 to 0.21; as a 20 px
face 0.42 to 0.55. Boxes too small to measure count as visible (fail safe). The moderator still ticks the check
before approving; this only stops a false "face found". *Rejected:* a higher detector threshold (misses real faces in
dim photos); comparing with the walker's cover mask (the server never keeps it).

**One photo per merged report, and the walker is told when theirs was not kept.** When two people pin the same
problem, the second pin joins the first report, which keeps one photo. The upload reply used to be 409 in both cases
(a repeat of the walker's own upload after a lost reply, and someone else's photo already kept), and the phone
treated both as sent, so the second walker read "Your photo will show after a person checks it" when it never
would. The private path now starts with the first 16 hex characters of the pin's submission key (a hash of account
and pin id, already stored on the report; the private store is never public), so the server can tell the two apart:
a repeat stays 409 `bad_request` (sent), someone else's photo is 409 `photo_exists`, and the done screen says "Your
report was sent. The photo couldn't go with it." *Rejected:* an uploader column on `photos` (a migration for one
check), keeping several photos per report (more moderation work for the same problem).

**Destructive moderator actions ask first; copy pass on the report screens.** Reject photo and reject report show an
inline "Reject this photo? It will be deleted." with "Reject photo" and "Keep it" (web interface guidelines:
confirm destructive actions; inline, not a modal, so focus stays in the item). Failed queue loads offer "Try again".
Copy follows `landas-plain-copy`, `plain-language-design` and `ux-copy`: active voice ("We didn't use your photo"),
specific buttons, every error names the next step ("Your pin is still saved. Try again soon."), loading text sets
the wait ("This takes a few seconds."), the middle-dot fact strings became one fact per line. *Deviations from
`web-design-guidelines`, by `docs/brand/VOICE.md`:* sentence case instead of Title Case, no ellipsis character in
loading text. The sent screen shows the turtle once (the side note) and its title is "Report sent", not the leftover
"Finish your report".

**Test data stays out of the dev database.** A unit test left one anonymised pending photo row per run (332 had piled
up and filled the moderation queue past its 30-item page); it now removes its report. The real-photo e2e test deletes
every blob it made (private and public), its reports and both accounts, with each blob delete bounded to 15 s so a
stalled request cannot eat the cleanup time; the walking test removes only rows its own walker sent, because the
phone and desktop runs pin the same street at once.

**Problem reports end to end: one-tap pin, finish after arrival, covered photos, lifecycle, post-trip questions.**
*Choice.* During guidance the pin button saves place and time on the phone with one tap and a short buzz; nothing is
spoken and no dialog opens, so the next direction is never cut off. After arrival the walker finishes each pin in
three steps (what was in the way, an optional photo with a required check, send). Rules shared by phone and server
live in `src/reports/rules.ts`; the server is the authority (`server/reports/votes.ts`, `server/moderation/routes.ts`).
*Rejected.* A voice pin through the Web Speech API: in Chrome, recognition runs on a remote server, so the walker's
voice and surroundings would leave the phone (MDN, SpeechRecognition:
https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition). A dialog during guidance (it covered the next
step and needed a second tap).

**Report lifecycle numbers.** Temporary problems go live at once and expire after flooding 3 h, blocked sidewalk 6 h,
street light 24 h, construction 72 h (unchanged from the earlier closure work). A counted "still there" moves the
expiry to one lifespan from that answer, capped at 10 lifespans from the report. A "cleared" answer ends a report
from a new reporter at once and needs 2 from different people for a report from a trusted account or a verified one,
and only while clears outweigh recent "still there" answers. Lasting problems (broken surface, no curb ramp) change
the map only when a moderator verifies them or confirmations reach weight 2 from at least 2 people. Same-kind live
reports within 25 m (temporary) or 15 m (lasting) merge into the first, and the second pin counts as a confirmation.
Answers count only from within 50 m of the report. Pins can be finished for 30 days.
*Why.* Short lifespans keep stale warnings off the map; the "two clears for a trusted report" rule stops one person
erasing a real warning; the merge radii are below a typical block face so two different problems on one street stay
apart. Sources: THREAT_MODEL R2 (Sybil and self-confirmation),
SPEC AC15, the lifespans already set for flood closures (2026-12-16).
*Rejected.* Fixed thresholds without weights (a burst of brand-new accounts could clear or confirm anything).

**Trust weights.** A vote weighs 0 for accounts under 24 hours old or with negative trust (answer thanked, nothing
stored), 0.5 under trust 5, 1 from 5 to 49, 1.5 from 50. Trust rises by 1 when someone else confirms a new
reporter's report, 2 when the community verifies a lasting problem, 3 when a moderator does, and falls by 5 when a
moderator rejects one; gains are capped at 5 a day per account. Reporters can never vote on their own report: the API
ignores it and a database trigger (`report_votes_not_own`, migration 0005) refuses it even if code were bypassed.
Ignored answers leave no row, so an ignored answer is not a record of where someone walked.
*Rejected.* Showing walkers any score or count (Standing Rule 11); trust only from account age (cheap to farm).

**Report photos: face detector and cover.** Photos are decoded on the phone with orientation applied, drawn on a
canvas (at most 1600 px), searched for faces by MediaPipe Tasks Vision 1.5.0 with the BlazeFace short-range model
(Apache-2.0; https://ai.google.dev/edge/mediapipe/solutions/vision/face_detector, arXiv:1907.05047) on the full frame
plus overlapping 2 x 2 tiles (3 x 3 from 1000 px) so distant faces are found, at MediaPipe's default confidence 0.5.
Found faces are padded and covered; the walker must then look, can paint more cover with a pointer or the keyboard,
and must tick "I checked" before the photo is used. Moderators see the photo through an authenticated proxy, the
console re-runs the face search and blocks approval while a face is found or the search fails.
The cover is the photo shrunk to 24 px on its long edge and stretched back, composited through the mask: only a few
blurred colours remain, which cannot be sharpened back. A light blur or mosaic can be reversed or recognised by a
trained model (McPherson, Shokri, Shmatikov 2016, "Defeating Image Obfuscation with Deep Learning", arXiv:1609.00408).
Measured in the e2e test on a public-domain portrait: fine detail in the face falls below 30 % of the original.
*Licence plates.* No automatic plate detector: the vetted option (OpenCV Zoo LPD_YuNet) is trained on Chinese plates
and adds several MB; plates are covered with the brush, which the check text names ("face or plate number").
*Threshold.* 0.3 was tried first and covered the moon, a helmet and a flag in the test portrait; 0.5 found the face
alone. The walker's check and the moderator's second search stay as the safety net.
*Rejected.* The browser FaceDetector API (behind a flag, Chrome only); TensorFlow.js BlazeFace (larger runtime,
older detector weights); onnxruntime-web with YuNet face detection (larger, no maintained JS wrapper).

**MediaPipe dependency and its telemetry.** `@mediapipe/tasks-vision` 1.5.0, exact pin, Apache-2.0, maintained by
Google. Its wasm (about 13.8 MB raw, 2.7 MB brotli) and the 230 KB model are self-hosted (`/vendor/mediapipe/`,
`/models/`), loaded only when a walker adds a photo, and never precached by the service worker. The package's NOTICE
says it posts usage metrics to a Google endpoint; the face search refuses every fetch, XHR and importScripts to
another origin before MediaPipe loads, and the site CSP (`connect-src 'self'`) blocks it again. The photo never
leaves the worker.

**What the server accepts.** Photos go through the API (`PUT /api/reports/:clientId/photo`), never with a client
Blob token. The server walks every JPEG marker or WebP chunk and refuses EXIF, XMP, ICC, comments, animation, bytes
after the image, any other type, more than 300 KB or edges outside 64 to 1600 px, then stores the photo in the
private Blob store only. Chrome writes an sRGB colour profile into canvas WebP, so the phone drops container extras
losslessly before saving (`src/reports/photo/strip.ts`; WebP container spec,
https://developers.google.com/speed/webp/docs/riff_container). Approval copies the photo to the public store under a
new random name and deletes the private copy; rejection deletes it at once; both are audited. Without
`BLOB_PRIVATE_READ_WRITE_TOKEN` uploads fail closed with a plain message and nothing falls back to the public store.
One photo per report (a partial unique index).
*Rejected.* Client uploads with a signed token (the server could not check the bytes before storage).

**Post-trip questions.** After arrival, signed in and online, the phone asks at most two yes/no questions about live
reports within 30 m of the walk, problems still waiting for a check first, never about the walker's own pins. The
walk stays in memory, thinned to one point every 8 m, and is dropped with the screen; only the coarse map cells and
the single recorded point nearest the problem are sent. The server then checks that point against the real place (50
m). Public report places are snapped to a 0.0002 degree grid (at most 16 m off), changed from 0.0004 so a walker who
passed a problem is still asked about it.
*Rejected.* Questions about street attributes (surface, kerbs) without a report: the server has no street geometry
to check that the walker passed it.

**2.5D brand icon masters: the icon's own drawing, inflated, on a family plate, in the pawikan's matte render.**
*Choice.* The 19 icons marked `master25d` (profiles, report categories, rest stops, modes) are rendered headless in
Blender 5.2 by `pipeline/brand/build-icon-masters.mjs` and `icon_master_blender.py`: each icon's 16 px drawing is sampled
into polylines in Chromium, then built as round tubes (round caps and joins as spheres, dots as soft discs) on a matte
plate; the material (roughness 0.88, low specular, light sheen and subsurface), light rig (large warm key upper left,
soft fill, cool rim, top light), shadow catcher and capped soft shadow are the pawikan render's. Plate shape and colour
name the family and keep the state grammar: indigo disc for profiles, luyang triangle with an ink glyph for report
categories (the map's report triangle), jade rounded square for rest stops (the map's place plate), slate disc for
modes with the night moon in lamp amber. One render per theme (light, dark, night, on the v2 grounds), shipped as AVIF,
WebP and a palette PNG fallback at 96 and 192 px; the manifest lists them and `scripts/check-icons.mjs` now fails on
any master that is missing, the wrong size or format, without alpha, or over its byte budget. Five parts render as
solid soft slabs instead of tubes (bench back, tree crown, water drop, toilet tank, cone). Ligtas night's moon takes
the lamp amber so it parts from the walker's head.
*Why.* Building the master from the glyph keeps master and flat glyph one drawing (they cannot drift apart) and every
master reads at 32 px; the plates give strong silhouettes and carry meaning the map already uses. The first pass showed
inflated outlines of the bench back and the tree crown reading as letters (the bench as a Hangul syllable) at 32 px;
solid slabs fixed that. Plate colours were tuned darker after the first render (indigo came out periwinkle, amber
lemon) so the lit result lands near the tokens. Sizes: at most 2.6 KB (WebP 96), 5.8 KB (WebP 192), 1.7 / 3.0 KB
(AVIF), 10.4 KB (PNG); a phone fetches one 2 to 6 KB file per icon shown.
*Rejected.* Modelling each object in 3D (a bench, a toilet as objects: 19 separate 3D objects, drift from the glyphs, weaker
at 32 px); layered SVG soft icons (the brief asks for the render's matte light and shadow, and the turtle's look comes
from Cycles); no plate (glyphs alone lose their silhouette and family at small sizes); an inward curve offset to round
the moon's tips (left stubs; the moons stay tubes, which round them); perspective camera (ortho keeps every master on
one scale and grid).

**Flat glyphs at 1.75 stroke on the 24 master; the 16 master keeps 2.4.** DESIGN section 7 sets 1.75 (Atkinson's stem at
18 px). The 16 px master stays at 2.4 (1.6 screen px); at 1.75 it would draw 1.2 px lines that break up on mid-range
phones. Map sprite strokes are unchanged (they come from the 16 drawing). `build-icons.mjs` now rewrites the
`app_icon_*_aria` keys in `messages/en.json` only when a name changed, in place, so a rebuild no longer reorders the
shared file; `profile-ligtas-night` now carries its committed name "Ligtas night walking" in `icons-def.mjs`.

**The vector v2 turtle is the brand mark; the round 3 render is retired as a mark.** The mark is
`public/icons/mark.svg` with its in-app form `src/ui/Pawikan.tsx`, and every brand surface now uses it: the logo
files, the app icons, the Android launcher layers, the favicon and the inline splash. *Why:* DESIGN v2 (sections 14
and 15) draws the header, favicon and shipped icons with it already, so one mark appears everywhere instead of a vector
turtle in the app and a rendered one on the logo and splash. Its simple drawing (`public/favicon.svg`) still reads as
a turtle at 16 px, where the render turns to mud below 24 px. As vector it scales without a raster inside the logo SVGs
and costs nothing to fetch on the splash. The round 3 Cycles look lives on in the mascot stills and the 2.5D icon
masters, which keep their matte material. *Rejected:* keeping the render as the mark (two turtles on one screen as soon
as the header and splash meet); a mixed state with the render on the logo and splash and the vector everywhere else
(what we had, and the cause of the overwrite on 2026-12-19, caught and restored).

**The v2 lockup, rebuilt by `pipeline/brand/build-logo.mjs` from the vector mark** (the `--force` guard added earlier
today is gone, because the build no longer fights the shipped files). The wordmark is "Landas" in title case, set in
Fraunces 600 (the v2 display face), tracking -0.02. It is outlined from the app's own
`public/fonts/fraunces-latin-wght.woff2`, which is instanced at wght 600 by `pipeline/brand/fraunces_instance.py`
(fontTools) so the outlines match the headings exactly. The tagline "Find a way that fits you" is in Atkinson
Hyperlegible Next Medium, set to the wordmark's width, in `--ink-2`. The colour lockups inline the vector mark with
prefixed ids, so no file carries a raster (light 17.9 KB, compact 11.4 KB). The one-colour lockups and `mark-mono.svg`
use a mark derived from `favicon.svg`, with the flippers and head cut free of the shell by a gap and the trail and eye
knocked out. The app icons keep the cream `#FFF8E8` ground of the shipped ones (any 44%, maskable 32% against the 40%
safe circle, Apple 38%, monochrome 38%). The Android 108 dp layers are built from the same mark: the foreground drops
the ground shadow and its enclosing circle is 62 dp across (monochrome 60 dp), inside the 66 dp safe zone. The splash in
`index.html` is the vector mark plus the outlined wordmark, inline, with no request: 11.2 KB raw, 4.4 KB gzip, against a
30 KB budget. The theme-color is `#F0F0EB` (light) and `#0B1020` (dark) through `media` queries. The logo budgets in
`scripts/check-icons.mjs` were re-baselined to the vector files (colour 24 KB, compact 16 KB, mono 16 KB, mono compact
8 KB, mark 1.5 KB). The check now also fails a colour logo that holds an `<image>`, lacks the `#icon` or `#wordmark`
group, or repeats an id.
*Open:* fontTools (with brotli) is needed only to rebuild the logo and is not yet listed in `pipeline/requirements.txt`.
`<title>LANDAS</title>` in `index.html` and the manifest `theme_color` in `vite.config.ts` still carry v1 values; they
belong to the app shell, not the brand build.

**Construction hazard redrawn as a traffic cone; triangle masters enlarged.** The open peak with one cross bar read as
the letter A at 24 and 32 px. It is now a closed cone body with a flat top on a base slab, with a reflective band that is dropped
at 16 px. That one change also updates the map sprite (same image names, 1x and 2x rebuilt; no missing images in the map
test). In the 2.5D masters the cone's body and base are solid slabs, and the glyphs inside the hazard triangle were
cramped at 32 px: the glyph scale in the triangle went from 0.057 to 0.064 and the plate from R 1.40 to 1.48, so the
glyphs grow by about a tenth while still clearing the bevel. All three themes were re-rendered.

**Contact and logo sheet review (impeccable).** The automated detector found the logo sheet's tab mock cramped (text
against the edge); it is now inset 8 px. A manual pass found invented profile notes on the icon contact sheet; they now
quote the shipped `atlas_needs_*` strings. The clear-space hatch is flagged as repeating stripes; it is kept, because it
is a measuring diagram and not decoration.

**Reports in routes: what each reported problem does, per profile.** The map and the router now use every live report
kind, not only floods (`src/modes/reports.ts`). Each report has one of four effects for the walker's profile: *closed*
(the router never uses a street part within the report's radius, like a reported flood), *avoid* (each street part
within the radius costs 250 m more, so the router goes around it when the detour is short, and the plan warns),
*warn* (the plan card, the walk detail and the guidance screen say it in plain words; routing unchanged) or *none*.
For a confirmed report (temporary: open or verified; lasting: verified, the AC15 "changes the baseline" rule):

| Kind | Wheelchair | Cane & Senior | Blind & Low Vision | Ligtas | Standard |
|---|---|---|---|---|---|
| Flooding | closed | closed | closed | closed | closed |
| Blocked sidewalk | closed | avoid | closed | avoid | warn |
| Construction | closed | avoid | closed | avoid | avoid |
| Broken surface (lasting) | closed | avoid | avoid | warn | warn |
| No curb ramp (lasting) | closed | avoid | warn | none | none |
| Street light out | warn | warn | warn | avoid | warn |

A street light out matters only while the walker's night preference is on (Ligtas, Night mode, or after sunset);
by day it is *none*. A custom profile with a curb limit treats a missing ramp as *closed* whatever its base. A report
nobody else has confirmed yet steps down one level (closed to avoid, avoid to warn), so one new account can never close
a street for anyone (THREAT_MODEL R1-R3); this matches the existing flood rule (only open or verified floods close
streets, server/weather/data.ts). Why these: a blocked sidewalk or works push a walker into the road, which a
wheelchair user cannot do safely past a curb and a blind walker cannot judge (WHO/World Bank World Report on Disability
2011 ch. 6; BP 344 IRR 2024 obstruction clearance, already the source of the wheelchair width limit); cane users and
seniors can step around at a cost (falls risk on uneven ground, CDC STEADI "home and community hazards"); a missing
curb ramp only stops people on wheels (BP 344 dropped-curb rule, the wheelchair kerb limit). Radius per kind: flooding
and construction 40 m (water and works cover a stretch; the flood closure radius already in use), blocked sidewalk
25 m, street light 30 m, broken surface and curb ramp 20 m. Every radius covers the 0.0002° public snap (at most
about 16 m off, server/reports/routes.ts), tested in `reports.test.ts`. 250 m for *avoid*: four times the steps
penalty a cane user already carries (60 m), so a short detour always wins and a long one never hides the destination.
Warnings show a report within its radius plus 10 m of the chosen line, in walking order, at most two on a card face
(all in the walk detail), and the guidance screen shows the next one from 150 m ahead and says it once from 60 m
("Broken sidewalk reported ahead. In 60 m."). No report never means safe: "Why this route?" always ends with "We only
know about problems people reported. A way with no reports may still have some."
*Rejected.* Closing for every report (a sybil or a stale report would cut off whole streets; data-honesty §3 "never
claim more than we know" applies both ways); warnings only (a wheelchair user would be sent to a confirmed blocked
sidewalk and told about it, AC15 asks the route to avoid it); a separate "reported" street state on the map's fit
layer (DESIGN §3 keeps reports as an overlay symbol, and the pedestrian layer budget is 12).

**Reports on the map: expiry, offline and the marks.** GET /api/reports carries no times (R7), so a temporary report
stays on this phone for at most one lifespan (rules.ts LIFESPAN_H) after the server last listed it, and anything the
server stops listing leaves at the next refresh (every 10 minutes while the app is open, at once on reconnect). The
store recomputes each minute, so expired marks leave without a reload. A downloaded area keeps the answers for its
cells (up to 36); offline, the marks stay and the summary, the status sheet and the walk say "You are offline. This may
be out of date." (VOICE §7.4). On the map: a luyang triangle, outlined until someone else confirms it and filled after,
with the kind's glyph (DESIGN §3, the sprite's existing `report-tri`, `report-ring` and `hazard-*` cells), confirmed
drawn larger and on top; street names give way to them. Tap a mark, or pick it from "Nearby" with the keyboard or a
screen reader, for a short summary: the kind, "Near {street}" (the nearest drawn street name) or "Around this spot",
whether people say it is still there, what it means for this walker's routes, and "See the report" (/report/:id).
Layer count 39 → 40 (pedestrian 11, unchanged), budget 45. *Rejected.* Asking the server for an expiry time (it would
let anyone date a report and narrow who sent it, R7; a coarse "ends by" hour would be a fair follow-up, see the
report); MapLibre clustering (counts on a walker screen break Standing Rule 11, and a cell holds at most a few dozen
live reports); a `symbol` per kind with its own colour (colour carries one meaning only: luyang = reported).

**Map style updates while tiles load.** `MapView` waited for `style.load` when `isStyleLoaded()` was false, but that is
also false while a loaded style's tiles are still arriving, and `style.load` does not fire again, so an update made in
that window (reports or floods arriving while the map draws) was dropped. It now waits for `idle`, which always comes.

## 2026-12-18

**Indoor passages follow their opening hours; closing ones trigger a second search.** A mall corridor or skywalk
that inherits trusted hours (mapped, or inferred with high confidence) is open or closed by those hours, so an open
corridor at 14:00 routes and the same corridor at 22:00 does not. Missing, unreadable or low-trust hours still block
when the passage check is on. When any candidate route crosses a passage that closes before the walker would reach
it, the planner searches again with those passages closed and keeps the other routes. Skywalk hours spread along the
way only until the first stair or footway down to the street, and never across a way that joins venues with
different hours. *Rejected:* blocking every indoor node with no hours (too strict; many lobbies are always open) and
spreading hours along the whole way (closed a public street stair with a mall's hours).

**A slope over 5% reads as steep in the route strip.** Each step now carries its mapped slope and ground, using only
values someone tagged. 5% is the ADA running-slope limit for an accessible route without ramp features
(ADA Standards §403.3, 1:20) and the ramp limit in BP 344 (Annex A.1, "not steeper than 1:20"). When a profile has its own slope or
surface check, that check still decides. *Rejected:* guessing slope from terrain data on the strip (30 m terrain is too
coarse for one sidewalk).

**A reroute may lead in straight for up to 80 m.** A walker up to 80 m off the mapped network (inside a plaza, a
parking area, a mall lobby) now gets a straight lead-in to the new route instead of "Can't find another way". 80 m is
about one city block in Cebu and Manila and stays inside the off-route alert distance, so a walker who is truly lost
still gets a fresh route. *Rejected:* no lead-in (the M4 walkthrough failure) and an unlimited one (could draw a line
through a river or a fenced compound).

**Map reads outside saved areas: network first, a small cache only as a fallback.** Exact `206` answers of up to
1 MiB are kept, at most 600 of them, oldest out, and used only when the network fails. Full-file `200` answers and
ranges that do not match are never kept. The cache key carries the byte range as a query parameter because the Cache
API ignores `#` fragments. The icons and lettering the map needs (12 glyph files and the sprite sheets, about
0.45 MiB) are now precached. "Clear this device" already deletes every cache. *Rejected:* caching first (stale tiles
after the weekly data update) and keeping whole files (one archive part is 8 MiB).

**In Low-data mode, and offline with no route to draw, maps are not loaded.** The planner map and the route inset on
the walk page skip MapLibre and every tile read in Low-data mode and draw the route sketch instead. With no route and
no signal, the planner pane shows the turtle and a short hint, so it is never blank.

## 2026-12-16

**Split national map archives into 8 MiB parts on GitHub Pages, and publish stops and search with completeness checks.**
Direct `Range` measurements against `https://afkden.github.io/landas2/` showed why street lines failed to appear within
9 seconds on a first visit: on a cold edge cache miss, GitHub Pages downloads the entire static object before sending the
first byte (`0.6 MB` → `0.4 s`, `83 MB` → `6.3 s`, `163 MB` → `10.4 s`, `311 MB` → `17.1 s`, and ~25 s projected for the
`446.7 MiB` detailed-building basemap; once warm, every file answered in `0.04 s`). Because `latest.json` was also never
publishing `places/stops.json` or `search/` in the weekly workflow, live search returned 404 and stop points were missing.
*Decision:* `scripts/publish-site.mjs` now slices `basemap.pmtiles`, `pedestrian.pmtiles` and `flood.pmtiles` into
byte-identical `8 MiB` chunks (`<name>.pmtiles.gz.parts/<offset>.gz`) without shipping monolithic copies, records
`parts: { bytes, part_bytes, dir }` alongside the existing `archives` keys in `latest.json`, and requires `places/stops.json`
plus `search/gazetteer.json.gz` and every listed shard (verified by size and SHA-256). On the client,
`src/map/archives.ts` (`PartsSource`, `archiveRangeReader`), `src/map/MapView.tsx`, `src/routing/inset.ts` and
`src/offline/plan.ts` translate reads across part boundaries transparently while keeping archive URLs and byte offsets
unchanged for saved areas; `src/sw.ts` maps `.parts/<offset>.gz` reads back to saved OPFS blocks offline.
`.github/workflows/data.yml` now downloads the pinned PSA PSGC 2Q 2026 workbook (verified by SHA-256) and runs both
`places build` and `search build` before publishing; `scripts/data-check.mjs` checks every archive part (`206` + CORS),
graph tile, coverage file, outline file, `places/stops.json` and search shard. Total assembled site stays ~772 MiB under
the 950 MB publish cap and GitHub Pages' 1 GB limit, with zero new accounts or paid hosting.
*Rejected:* (a) external object storage or CDN such as Cloudflare R2 or S3 (requires new accounts or billing);
(b) monolithic `.pmtiles.gz` files (10–25 s cold delay blocks first-visit street rendering); (c) publishing both monolithic
files and split parts (~1.45 GB breaches GitHub Pages' 1 GB limit); (d) dropping detailed z14 building outlines (reduces
map legibility on street views).

**The API loads on Vercel: `.js` on every relative server import, one rewrite for all API paths.** Vercel
compiles each TypeScript file of a function separately, keeps the import paths as written and, because
`package.json` has `"type": "module"`, runs the output as native ES modules. Node ES modules never add a missing
file extension, so `import … from '../server/http/router'` failed in production with `ERR_MODULE_NOT_FOUND` while
tsx, Vite and Vitest (which do guess) hid it locally. The fix adds `.js` to every relative import in `api/`,
`server/` and `db/` (181 imports in 44 files, tests included so the code reads one way). TypeScript resolves
`./router.js` to `router.ts` under our `moduleResolution: "bundler"`, and Vite and Vitest do the same, so
nothing else changes. The four `src/` modules the server uses (`src/modes/grid`, `src/modes/weather-types`,
`src/places/stations-types`, `src/places/status`) import no other files, so they needed no edit; the server
imports them with `.js`. Paths with more than one segment after `/api/` (all of `/api/auth/…`, station status,
cron) never reached `api/[...path].ts`: on this deployment the file matched one segment only, and deeper paths
got the platform's 404. One rewrite,
`/api/((?!health$).*)` → `/api/[...path]`, now sends every API path to the catch-all, which routes by the
original path; `/api/health` stays its own database-free function. The test file `api/health.test.ts` moved to
`server/`, because Vercel turns every source file in `api/` into a function. A new CI check
(`scripts/check-functions.mjs`) compiles the functions the way Vercel does and imports them with plain Node, so
this cannot return unnoticed. It fails on the old code with the production error. The Deploy workflow runs it
against the real build output and then smoke-tests the live API (`scripts/smoke-api.mjs`, see
`docs/OPERATIONS.md`). *Sources:* Vercel, "Using the Node.js Runtime with Vercel Functions" (native ES modules
with `"type": "module"`; one shared entry plus rewrites; TypeScript in `api/`),
https://vercel.com/docs/functions/runtimes/node-js; Vercel, "Rewrites",
https://vercel.com/docs/routing/rewrites; TypeScript, "Modules reference" ("Extensionless relative paths are not
supported in `import` paths in Node.js"; `./a.js` finds `a.ts` and works in every `moduleResolution`),
https://www.typescriptlang.org/docs/handbook/modules/reference.html; the production function log
(`Cannot find module '/var/task/server/http/router' imported from /var/task/api/[...path].js`). *Rejected:*
(b) bundling each function at build time. Vercel builds `api/` itself, so a bundle would need a custom build step
or hand-written Build Output, and the bundler (esbuild) is only in the tree through tsx, an unpinned indirect
dependency. That means more moving parts for the same result. (c) A Vercel setting: none exists. Vercel documents
no option to bundle Node functions or to resolve extensionless ES module imports. Node removed
`--experimental-specifier-resolution=node` in version 19, and dropping `"type": "module"` would change the whole
repository to fix the server. Switching TypeScript to `moduleResolution: "nodenext"` would enforce extensions
but breaks the Vite app's imports; the load check enforces it for the server instead.

**Database connected to Preview and Production (names only).** Applied on Neon `preview` and `production`: all
migrations (23 tables each) and the runtime roles `app_rw`, `console_ro` and `snapshot_ro` with fresh passwords.
Vercel Production now holds `DATABASE_URL_APP`, `DATABASE_URL_CONSOLE`, `AUTH_SECRET`, `CRON_SECRET` and
`APP_ORIGINS`; Preview holds the first four. All are sensitive and unique per environment; nothing was reused from
local development. Preview has no `APP_ORIGINS` because the server adds the deployment's own Vercel URLs. VAPID keys
were not set: no server code reads them yet. `DATABASE_URL_SNAPSHOT` was generated but is kept for GitHub Actions,
not Vercel. Production was redeployed through the Deploy workflow's manual run. Result: the database settings are no
longer the reason the API fails (see the next entry's cause). The Neon `dev` branch was only read. *Rejected:*
the Neon-Vercel integration and storing the owner string as the runtime string (the runtime must never hold schema
rights). *Open:* Vercel asks for owner approval before it deletes `LANDAS_TEST_VAR` (Development only, harmless).
The procedure is in `docs/OPERATIONS.md`.

**Why the live API still returns 500, and what blocks it.** The function logs show the cause is not configuration.
`api/[...path].ts` is built as native ESM and imports `../server/http/router` without a file extension, which Node
refuses (`ERR_MODULE_NOT_FOUND`). Only `/api/health` works because it imports nothing from `server/`. A second
problem: paths with more than one segment after `/api/` (for example `/api/stations/<slug>/status`) return the
platform 404 instead of reaching the catch-all function. Both need a code or build change, made in a follow-up.

**Direction through release.** The owner asked for LANDAS to be carried all the way to a
complete, verified and releasable app, with no stops for routine approvals. Each milestone ends
with verification, a fresh review, fixes, cleanup, green CI and a checkpoint. Work then continues.
Features are reported honestly as working, partial, waiting on something outside the project, or
planned after release. A designed screen or a mock never counts as a working service. Money,
accounts, outside contact, system-wide installs and public release stay with the owner. The full
text is kept with the project's local working notes, outside the repository.

**Detailed building outlines on street views.** The Protomaps daily build simplifies buildings at
zoom 14, the deepest level we serve. Around Cristobal Street that left 75 shapes in a tile where
OpenStreetMap has about 12,800 buildings, so street views looked empty and blocky. The tile build
now runs a small Planetiler profile (`pipeline/maptiles/buildings.yml`) over the same extract. It
then swaps only the zoom-14 `buildings` layer in each tile and keeps every other layer and zoom
byte for byte. The old simplified shapes are removed in the same step, so no building is drawn twice.
Measured tile against source buildings: Cristobal 13,463 / 12,760, Cebu Colon 8,479 / 7,967 and
BGC 20,239 / 19,003. The tiles count is slightly higher because a building on a tile edge appears
in both tiles and multipolygon buildings are included. The basemap grows from 311 MB to 446.7 MiB,
so its cap rises to 480 MiB inside the unchanged 950 MiB site budget. Attribution stays
OpenStreetMap (ODbL), and the extract date, digests and tile count are recorded in the archive
metadata. Rejected: a second building source layered on top of the map, which overlaps the old
shapes and costs another download, and raising the basemap's maximum zoom, which multiplies the
size for every layer.

**English audio fallback.** Use a tested, local device voice first. For offline fallback, ship
[17 static clips](guidance-audio.md) rendered locally from the pinned LJ Speech voice.
The source publisher identifies the voice as public domain. Check the published file digest
against the pinned weights. Only the 259 KB of output travels with the app. No route text
goes to a voice provider. Keep earcons, text and vibration available if audio fails.
The English release decision supersedes the earlier volunteer-only clip plan. Avoid a
full device model download and avoid hosted voice costs and network dependence.

**Release evidence.** Keep the [release checklist](RELEASE.md) tied to end-to-end outcomes. A
screenshot of an account fixture or an intercepted upload cannot demonstrate a live service.
The single-language launch decision still applies to profile settings. Keep English in message
files and defer the language selector until a second language is usable.

**On-device profiles.** Read the [active choice and named profiles](../src/app/active-profile.ts)
together from localStorage so the first route immediately uses the saved limits. A link can
suggest a base profile only before a choice has been saved. Clear the previous walk when
limits change. Keep names out of the routing request. When local storage rejects a write,
keep the choice in memory and tell the walker it only applies to this visit. Use the same
night, rain, opening hours and reported closure rules in the planner and on place pages.

**Profile benchmarks.** Use the [NCDA text](https://ncda.gov.ph/revised-2024-rules-and-regulations-implementing-batas-pambansa-344/)
for the Philippine values. Its Gazette scan stops before Appendix A. Record both the appendix
page and PDF viewer page from the [combined copy](https://vizcodeph.com/wp-content/uploads/2025/01/BP-344_Accesibility-Law_2024_2025-01-09.pdf).
The narrowest gap beside an obstruction (p. 24) differs from the general walkway width (p. 21).
A personal limit cannot certify that a street complies. Keep the earlier study copy and
[US comparison](https://www.ada.gov/assets/pdfs/2010-design-standards.pdf) separate.

**Atlas screens and the vector pawikan.** This entry supersedes earlier choices about the rendered
character, sprite playback, home layout and planner actions. Keep the paper atlas, serif question
and indigo action. Use the static mark in the header and the original shaded SVG for companion poses.
One drawing supports six expressions across themes and can stay still without fetching separate frames.
The old render sizes and playback budgets do not describe this implementation. See
[src/ui/Pawikan.tsx](../src/ui/Pawikan.tsx), [motion rules](../src/ui/turtle.css) and
[the current design](../DESIGN.md).

**Planning and modes.** Give search and planning their own pages so names, cautions and route choices
have room on narrow screens. Both sizes use View walk. Reject Start walking and Send to my phone
while the next screen only offers a route overview. Keep the walking profile and rain and night
preferences in Map status, separate from display theme. A dark screen must never imply a lit route.
See [planning](../src/routing/PlanPage.tsx), [overview](../src/guidance/NavigatePage.tsx) and
[mode controls](../src/modes/ModeStatus.tsx).

**Civic scope.** Describe actions by what another person can actually receive. Hatid offers a reminder,
the checklist stays in the browser and My reports covers waiting pins. The public console shows street
coverage. Reject claims of live tracking, shared audits, repair updates or exports on this evidence.
See [the checklist](../src/community/AuditPage.tsx), [console](../src/console/ConsolePage.tsx)
and [capture review](evidence/atlas/README.md). Broader product goals remain in the specification.

## 2026-12-15

**The checked badge names cities by outline, not by smallest box.**
*Problem.* City boxes in `coverage.json` overlap at every border. Pasig's box `[121.0516, 14.5339, 121.111, 14.6235]`
holds Araneta Center, Cubao and is smaller than Quezon City's, so the badge said "Pasig" there (UX audit P1).
*Choice.* The pipeline writes simplified city outlines to a separate `coverage-areas.json`, keyed by the `coverage.json`
city ids through the same shared selection. Simplification: Douglas-Peucker with topology kept (`shapely.simplify`,
0.0004° ≈ 44 m), snapped to a 1e-4° grid with `shapely.set_precision` so rings stay valid, parts under 2e-7 deg² dropped;
rings are delta-encoded integers, outer ring then holes. `areaAt`: when one box holds the point it settles it; when
several do, the first city by box size whose outline holds the point (even-odd test, so holes count); a point in no
outline takes a city without one, else the smallest box. The file is fetched only when boxes overlap, after the map has
drawn, once, and is saved with every offline area; the badge waits while it loads and falls back to the smallest box if
it cannot be had. It rebuilds alone with `python -m graph outlines <pbf> <outdir>` (about 70 s, boundaries only).
*Why.* Correct at real borders; `coverage.json` stays unchanged and small, so first paint and the badge fetch do not
grow; most views (one box) never download outlines. On 25,000 random points in Metro Manila and Metro Cebu the
simplified outlines agree with the raw boundaries for 99.65 % of points; the rest lie within about 50 m of a border.
Ten "cities" drop out: buildings wrongly tagged `admin_level=6` (rural health units, a birthing home) whose tiny boxes
used to win the smallest-box test.
*Measured (tolerance: raw / gzip).* 0.0002°: 905 / 319 KB. **0.0004° (chosen): 662 / 242 KB.** 0.0006°: 538 / 201 KB.
0.001°: 401 / 154 KB. The publish script fails above 2 MB.
*Rejected.* Outlines inside `coverage.json` (roughly doubles the file every badge needs). Point-in-barangay lookup
(barangay rows have no geometry; only about 5,100 of about 42,000 barangays are mapped). A server lookup (the app is
static and must work offline). Per-tile outlines from the basemap (more requests and code for a one-name answer). A
coarser 0.001° tolerance (saves 87 KB gzip, misnames more points near borders). Visvalingam (not in shapely;
Douglas-Peucker with a distance bound is enough).
*Sources.* Shapely 2 manual, `simplify` and `set_precision` (https://shapely.readthedocs.io/); OSM wiki,
Tag:boundary=administrative (https://wiki.openstreetmap.org/wiki/Tag:boundary%3Dadministrative); the agreement and size
figures above were measured on the 2026-12-12 extract.

**Map honesty with sparse data: unknown streets become the calm base map, and a careful "Likely fine" level joins "Fits you" (details in `docs/design/data-honesty.md`).**
*Problem.* Measured on the built graph (extract 2026-12-12): slope is known on 0 % of walkable length in Makati CBD,
Ermita, Cubao and downtown Cebu City, and clear width on at most 1.1 %. The wheelchair "fits" rule needs both, so it
can never be met: the map showed 0 % fits and 99 % "not checked yet" for every real profile (UX audit P0-4), and all
three art-direction prototypes had to fake the fit lines. Routing was never the issue: unknowns already cost rather than
block, with "Be hopeful" as the default.
*Choice.* (1) "Not checked yet" is drawn as nothing extra: the plain street of the base map. Dashes mean "not checked"
only on a chosen route's line, matching the habi strip. (2) A new "Likely fine" level: no known blocker, paved surface
(explicit or inferred from the road), and a footway, sidewalk, pedestrian street, crossing or a road tagged with a
sidewalk; drawn thinner and lighter than "Fits you"; worded "Likely fine. Paved, with a footpath. Slope and width are
not checked yet." It covers 38 % of Makati CBD, 39 % of Cubao, 30 % of downtown Cebu and 14 % of Ermita. (3) Hard limits
still pass only on explicit values; a "Likely fine" edge only lowers the unknown cost. (4) The free 30 m Copernicus
elevation data is used only to flag "may be steep" (removing "Likely fine"), never to claim a gentle slope: sidewalk
slope needs 1 m or finer elevation data. (5) Audits and mapathons target "Likely fine" streets on popular routes, the
way up to "Fits you".
*Sources.* AccessMap derives incline from elevation data (https://github.com/AccessMap/accessmap-data); GMU thesis on
elevation resolution for sidewalk slope (https://mars.gmu.edu/handle/1920/10295); Copernicus GLO-30 licence
(https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/DEM/resources/license/License-COPDEM-30.pdf);
reference board C2, C4, C5, P6, U14; docs/RESEARCH.md measured coverage. All accessed 2026-12-15.
*Rejected.* Keeping three states (the main promise stays invisible); defaults by road class (no ground truth); claiming
gentle slopes from 30 m elevation data; the words "accessible", "safe" or "wheelchair friendly" for anything unchecked.

**Design system v2: Papel with a night map and the habi strip (owner pick).**
*Choice.* The owner picked from three prototyped directions (`docs/design/directions/`): **A. Papel (paper atlas)** as the
base (light theme, type, components, layout, lockup, mascot placements, motion), **B. Gabi's night map** as the dark and
night themes re-expressed in Papel's type and components (blue-black ground, fit lines that glow softly, lit streets with
amber lamp dots and a faint warm wash, the route as a lit path; Papel's indigo kept as the identity colour in a
night-legible tint `#A3ADFF`), and **C. Habi's strip** as a counted band behind "Why this route?" and later in the guidance
progress bar. `DESIGN.md` is rewritten; tokens in `src/styles/tokens.css` (light, dark, night, high contrast); the screen
rebuild runs in seven waves (`docs/design/rebuild-plan.md`). The fifth map state is "Likely fine" per the entry above:
indigo, thinner and lighter than "Fits you", solid; "not checked yet" is the plain street; dashes only on a chosen route.
*Why.* From the directions comparison and the UX audit: Papel is the clearest for a tired senior or a first-time user in
daylight (16:1 ink on paper, one colour with one meaning) and its desktop planner and two-column account page fixed the
emptiest screens best (audit P1-1, P1-8); Gabi's lamp dots answer the night-shift walker (P1-4) better than any other
idea, while keeping dark-adapted eyes dark; the habi strip answers "how much of this walk is known?" in one glance
without cluttering the card face. Contrast and colour-blind separation computed for every theme (`DESIGN.md` §2): text
AAA except night secondary text (6.9:1) and every map state mark at least 3:1 against land and against the plain street.
*Profile.* The app stays on `balanced-saas`. `craft-max` was considered and rejected: it lowers the performance gate to 75
and best practices to 90 and centres on 3D and WebGL showcase work, wrong for a walking app on mid-range phones. Its one
useful difference (tests on critical paths and core flows only) is already covered by the no-blanket-TDD standing rule,
and the motion skills are already installed. Performance is protected with engineering (fonts and the display face after
first paint, lazy screens, light image formats); a justified design that the CI threshold blocks re-baselines
`lighthouserc.json` with measurements.
*Font budget.* Atkinson Hyperlegible Next unchanged (latin 33,996 B preloaded; latin-ext 19,092 B by `unicode-range`).
Fraunces, weight axis only, self-hosted from `@fontsource-variable/fraunces` 5.3.2: latin 36,444 B, latin-ext 33,500 B
(by `unicode-range` only; ñ is in latin). Never preloaded: fetched only when a title is on screen, `font-display: swap`,
with a Georgia fallback measured in Chromium (`size-adjust` 93.1%, ascent 105.3%, descent 27.9%) so the swap does not
move the layout. First paint carries 34 KB of fonts, as before. Fraunces stays under the board's 40 KB cap for a display
face. Licence SIL OFL 1.1 (`public/fonts/OFL-Fraunces.txt`).
*Sources.* Reference board IDs: W5 Marseille and W3 (one-colour discipline), K3 Alidade Smooth, K4 Felt, K5, K8 Linear
(the basemap recedes), P1 Transit and S22 planner card (timetable numbers; dark mode that keeps route colours readable),
C11 GOV.UK Details (ruled sections, "More info"), P4 and P5 Google sheets (visible Close), P8 Citymapper and P9 Moovit
(plain route names), U12 Carbon and C2 Wheelmap (state in shape, colour and word), U14 (no blur for uncertainty), W1 AP
Transit (one blue, one amber at night; a switch for animation), W6 (a palette that follows the sky), V1 Carbon and V6 Esri
(durations, no bounce on the map). Colour-blind method: Machado, Oliveira and Fernandes (2009). Prototype evidence:
`docs/design/directions/*/shots/`; browser evidence of the tokens on the current screens: `docs/design/system/`.
*Accepted finding.* `impeccable detect` flags Fraunces as an overused face; kept because the owner picked it, held to
titles at one weight, with the system's character carried by the cartography, numbers, lamp dots, strip and turtle.
*Rejected.* Gabi as the whole system (dark-first suits seniors less in tropical daylight, its light map is very blue, the
busiest map of the three, and its display face was over the font cap); Habi soft as the whole system (can tip toy-like,
and its "not checked yet" lines sat at 2.9:1); `craft-max` (above).

**Full UI/UX redesign, grounded in research, before any more screens are built (owner direction).**
*Problem.* The shipped screens read as a blockout: large empty areas (the desktop left panel, the account page), controls
and status chips nobody explains (mode chips, "Partly checked", layer and rain-mode panels), panels that bury the map in
text, buttons of one weight with no clear main action, weak type and hierarchy, no real logo in use, the sea-turtle mascot
absent, and almost no motion. The design and brand skills were barely applied to the real screens.
*Choice.* Pause screen building and run, in order: (1) a dated reference board of award-level map, transit, civic and
accessibility products, type, cartography, mascot and motion systems, and usability research on seniors, low-vision and
first-time map users (`docs/design/reference-board.md`); (2) a UX audit of every current screen at phone and desktop size,
walked as the six personas in Manila and outside it, ending in a prioritised problem list and a new information
architecture; (3) two or three art directions shown as real prototype screens at 390×844 and 1440×900, held for the owner's
pick; (4) DESIGN.md and tokens rewritten for the chosen direction, then the screens rebuilt in waves, each with the anti-slop
review, the component check, browser evidence at both sizes and the five-second test; persona walkthroughs again at the end.
Map data, routing, offline, accounts and backend stay unless the new design needs a change.
*Paused or closed.* The places and stations task was finished at minimal cost: its data, pipeline, schema, API and status
logic are final, its screens are provisional and will be restyled. Trust pages and the mascot component were returned to
the queue without work (none had been done) and, with every other queued screen task (onboarding and profiles, plan,
guidance, reports, Hatid, console, community, non-visual twin, brand icon masters), now wait for the new design system.
Non-UI work (data, routing, backend, privacy) may continue in parallel.

**Three binding rules clarified by the owner (permanent; part of the standing rules).**
1. *"Plain" never means bare.* Plain words, one task per screen and details behind "More info"; never bare, undecorated or
   generic visuals. Craft, typography, illustration, brand and motion are expected. Clutter and jargon remain bugs.
2. *Quality before performance points.* Never weaken design, motion or visual quality to raise a Lighthouse score; solve
   speed with engineering (code splitting, lazy loading, deferring work past first paint, lighter asset formats, the right
   preloads). The app must still feel smooth on a mid-range Android phone on a slow connection. A justified design that the
   CI performance threshold blocks re-baselines `lighthouserc.json`, logged here with measurements. Accessibility stays a
   hard gate.
3. *No blanket TDD.* Tests go where a bug is costly or hard to see: routing engine, data pipeline, privacy and security,
   auth and accounts, offline and sync, pure logic. UI is proven in a real browser (phone and desktop screenshots saved as
   evidence) plus a small set of end-to-end tests for critical flows. No unit tests for presentational components; tests
   that only pin replaced markup are deleted or rewritten. `npm run verify` stays fast. This overrides the "unit tdd" line
   of the `balanced-saas` profile gate for this app.
*Rejected.* Reskinning the current screens (fixes colour, not the empty areas, the missing main actions or the unexplained
settings); continuing the queued screen tasks first (each would be rebuilt).

### Design reference board sources (research gathered; conclusions follow in the art direction)

Evidence is in `docs/design/reference-board.md` (118 rows across six areas, each marked opened or search summary). Main sources, all accessed 2026-12-15:

- *Navigation products.* Google Maps accessible routes and Local Guides (https://blog.google/products/maps/, 2021-04-03); Citymapper, Moovit and Transit release notes (https://blog.transitapp.com/, Transit 6.0, 2025-08-26); NYC MTA app update (2026-03-25); Komoot redesign write-up (2025-09-15); Mapbox Standard style (https://docs.mapbox.com/map-styles/standard/guides/).
- *Accessibility and civic.* GOV.UK Design System (https://design-system.service.gov.uk/); Apple Human Interface Guidelines, markdown pages for sheets, settings, segmented controls and onboarding (https://developer.apple.com/design/human-interface-guidelines/); Project Sidewalk (https://sidewalk.cs.washington.edu/).
- *Awards.* Awwwards collections, maps category and Sites of the Day (https://www.awwwards.com/); CSS Design Awards and FWA could not be retrieved.
- *21st catalogue.* Searches with `find`, one subject per query; the Sites catalogue holds no map, transit or travel products, so only small component patterns apply.
- *Type, maps, mascots, motion.* Fontsource files via jsDelivr (sizes measured in `docs/design/references/font-measurements.md`); Protomaps flavors (https://docs.protomaps.com/basemaps/flavors); OpenFreeMap (https://openfreemap.org/); MapLibre style specification (https://maplibre.org/maplibre-style-spec/); IBM Carbon motion tokens (https://carbondesignsystem.com/elements/motion/overview/, updated 2026-08-12); Material 3 Expressive research summary (search summary only).
- *Usability research.* Yu and Chattopadhyay, "Maps are hard for me", ASSETS 2020; Nielsen Norman Group on tutorials, bottom sheets, icon labels and progressive disclosure (https://www.nngroup.com/); CHI 2026 uncertainty and trust study (https://arxiv.org/abs/2602.00248); DataReportal Digital 2026 Philippines (https://datareportal.com/reports/digital-2026-philippines, published 2025-11-05).

*Not verified.* Official Material 3 spring values, CSS Design Awards and FWA winners, Apple Maps step-free routing, HERE WeGo, Strava, Philippine Android/iOS split and data prices, the Project Sidewalk 2025 page, the ASSETS 2020 DOI, Rive licence and runtime size, any Filipino or Taglish interface-preference study.

## 2026-12-14

**Offline and install: areas are assembled on the phone from the national archives by Range reads, kept in OPFS, and answered by the service worker (SPEC AC12, AC13).**
*Problem.* The per-area map archives are a build output that is not published (they would push the Pages site past its 1 GB
limit), so an area download cannot fetch ready-made files. Checked live on 2026-12-14: `latest.json`, `packs/index.json` and
36 `packs/{id}.json` are published under `data/v202612141143/`; `search/` is not published yet (404), and there are no
barangay packs.
*Choice.* (1) **Plan before downloading.** `src/offline/pmtiles-plan.ts` reads the first 16 KiB of each national archive
(`basemap`, `pedestrian`, `flood` from `latest.json`), then walks the PMTiles v3 directories exactly as the map's reader does
(root, then leaf directories) for every tile of the area at every zoom the archive has, and records the byte ranges the map
will ask for: header and root, metadata, leaf directories, tiles. Neighbouring ranges are joined (gaps up to 32 KiB, blocks up
to 4 MiB). Graph tiles come from `graph/tiles.json` (box plus about 2 km, because the router's search reaches past the box),
search shards from the gazetteer's shard list when search is published, plus `coverage.json`. The size shown before the
download ("Makati: about 7.4 MB") is the sum of what will be fetched, not a guess. (2) **Download** (`download.ts`): plain GETs
with a single `Range` header, three at a time, each block written to OPFS `landas-areas/<area>-<time>/<layer>-<n>.bin`; graph
tiles, shards and shared indexes as whole files under `landas-data/<path relative to the data root>` (the seam search already
reads, `src/search/data.ts`); the IndexedDB record (`landas-offline.areas`, via `idb`) is written last, so a stopped download
leaves nothing. Storage is checked first (`navigator.storage.estimate`) and `persist()` is asked once. Removing an area deletes
its blocks and every whole file no other area lists. (3) **Serve** (`src/sw.ts`, `src/offline/serve.ts`): the service worker
answers the map's own Range reads from the saved block that holds them (206) and whole-file reads (graph, search, coverage)
from OPFS, before the network; `latest.json` is network first and, without signal, the copy saved with the newest area, so the
map asks for the version that is on the phone. Map, router and search code did not change: they read the same URLs. Glyphs and
sprites are cached on first use; the app shell is precached (repeat visits open with no signal). (4) **Areas**: city and Metro
Manila from `packs/index.json` (list shows the pack size as "About 6 MB", the confirm step shows the planned size); a barangay
from search (a box about 1.3 km around its centre, since barangays have no published outline); or a box drawn by moving the map
under a frame (zoom 11 or closer, at most 400 MB). (5) **Reports made without signal** wait in an IndexedDB outbox
(`outbox.ts`) with their own id (`client_id`, so a resend creates one report) and are sent by the page on start, on `online`
and after each new pin; 401/403 keeps them until sign-in, 400/422 drops them, anything else retries later. (6) **Low-data
mode** (`low-data.ts`): on when the browser asks to save data, or by the switch; the home keeps the still preview until the
walker reaches for the map, and `isLowData()` is there so guidance puts text first.
*Measured (live Pages, data version 202612141143, Node 24 fetch):* Makati planned 7.42 MB in 12 requests (basemap 2.30 MB in
15 blocks, pedestrian 1.33 MB in 12, flood 1.59 MB in 6, 12 whole files 2.20 MB: graph tiles with the 2 km margin, graph index,
coverage) against its cut pack's 5.71 MB; Metro Manila 49.0 MB in 21 requests (pack 47.6 MB). Unit tests build small PMTiles archives (root-only and with leaf directories) and serve the real
`pmtiles` reader only from the planned blocks: every tile of the area and the metadata are found, a tile outside is not.
*Why this is right.* No copies on Pages, no extra account or host, and the phone holds the exact bytes the map reads, so the
same map, router and search code works with or without signal. Directory reads cost a few requests and are paid during the size
check. Pages rules hold: plain GET with only `Range` (OPTIONS answers 405), `.bin` graph tiles fetched whole.
*Sources (read 2026-12-14).* PMTiles v3 specification https://github.com/protomaps/PMTiles/blob/main/spec/v3/spec.md · `pmtiles`
4.5 source (`FetchSource.getBytes`, `getHeaderAndRoot`, `deserializeIndex`) in `node_modules/pmtiles/src/index.ts` · MDN
`StorageManager.getDirectory` (Baseline, in pages and background threads) https://developer.mozilla.org/en-US/docs/Web/API/StorageManager/getDirectory ·
MDN `StorageManager.persist` / `estimate` · RFC 9110 §14 (Range, 206, `Content-Range` with `*` length) · Fetch, CORS-safelisted
`Range` https://fetch.spec.whatwg.org/#cors-safelisted-request-header · Workbox 7 routing (custom match and handler functions).
*Rejected.* Publishing the per-area archives (over the 1 GB site limit); a second Pages repo or object storage (another
account); re-encoding a new PMTiles archive per area on the phone (more code, the same bytes); storing tiles by z/x/y behind a
custom map protocol (the map's style and reader would have to change, and the router and search would need their own paths);
Background Sync in the service worker for the outbox (Chromium only, and the page already sees `online`; can be added later);
a fixed size estimate from the pack list alone (barangays and drawn boxes have none, and the national ranges differ from the
cut packs by about 15%).
*Not done here.* Search data is not published on Pages yet, so live search works offline only once it is; guidance and the full
report screens are built later and use these pieces (the area self-test "Test without signal" routes, finds a new way from
beside the route, and searches, all from the phone).

**Night, rain and flood modes: the clock, the weather proxy, overrides, and what the router does with them (SPEC AC9).**
*Night.* Sunrise and sunset come from NOAA's "General Solar Position Calculations" (fractional-year equation of time and
declination, zenith 90.833°), computed on the phone for the place on the map, with Philippine Standard Time (UTC+8, no
daylight saving) as the local day (`src/modes/sun.ts`, no dependency, works offline). Checked against timeanddate.com's Manila
tables for 1/14/21 December and 1/21 June 2026: all within 2 minutes. Night mode sets the router's existing night preference
(unlit streets and quiet minor ways cost more; objective map facts only: `lit=*`, road class, `opening_hours`; never crowd
"safety" scores, per RA 11313 and docs/VOICE.md §9.2), and "Automatic" display turns to Low glare (DESIGN §2).
*Rain.* `GET /api/weather?cell=` (one route in the single catch-all function, not its own `api/weather.ts`: the Hobby plan
caps functions per deployment, ARCHITECTURE §5). The browser snaps its map position to a 0.1° cell (about 11 km) and sends only
the cell id; the server asks Open-Meteo's forecast API (`current=precipitation,rain,showers,weather_code`,
`timeformat=unixtime`) for the cell centre, keeps the answer 15 minutes per cell (the forecast's own 15-minute step), falls back
to an answer up to 3 hours old when the service fails, and counts every upstream call against a shared daily budget of 8,000 in
the Postgres rate-limit table (Open-Meteo's free tier allows 10,000 a day per IP; Vercel IPs are shared). Rain mode at
≥ 0.5 mm/h or a rain/shower/thunderstorm WMO code (61–67, 80–82, 95–99; drizzle 51–57 is not rain mode); "heavy" from
7.5 mm/h, the lower bound of PAGASA's yellow rainfall warning. The CSP already keeps the browser on its own origin (no change).
*Overrides.* Moderators and LGU officers set rain mode for a city or barangay in their jurisdiction for 1–72 hours
(`POST /api/weather/overrides`, fresh passkey, scope from `roles`, audited in the same batch; `DELETE …/:id` ends it early;
`GET` lists active ones in scope). They use the existing `weather_overrides` table: no migration. An override wins over the
reading for any cell its area meets. A walker's own switch wins over both, until the next automatic change (night: next sunrise
or sunset; rain: 3 hours). *Rain routing:* uncovered ground costs +0.5 per metre (+0.25 partly covered), covered ways and
indoor passages are a known fit, underpasses (`tunnel=*`) cost +0.8 because water collects there first.
*Floods.* Active `flooding` reports in and near the cell come with the weather answer; the router turns each into a 40 m
closure (`AvoidOverride` type `closure`) that excludes every street part within it for every profile, with "Avoids reported
flooding" on the card, "Flooding reported here" in Why not, and a named no-route blocker. NOAH susceptibility stays a map layer
labelled "May flood in heavy rain. This is a model, not live water."; rain mode turns it on and raises its hatch (DESIGN §10).
*Pass-through hours.* A small strict `opening_hours` reader (`src/modes/opening-hours.ts`): the forms found on walking ways in
the 2026-12-12 graph (all 7 distinct values on 26 of 2,995,109 edges: `24/7`, `Mo-Su hh:mm-hh:mm`, spans past midnight, day
lists, `off`); anything else is "unknown" and never blocks. A way closed at the walk's time is blocked for everyone.
*Sources.* NOAA GML, General Solar Position Calculations (https://gml.noaa.gov/grad/solcalc/solareqns.PDF); timeanddate.com,
Manila sun tables (https://www.timeanddate.com/sun/philippines/manila); Open-Meteo API docs, terms and licence
(https://open-meteo.com/en/docs, https://open-meteo.com/en/terms, https://open-meteo.com/en/licence: CC BY 4.0, credit "next
to any location Open-Meteo data are displayed", so the credit sits in the rain-mode More info panel); WMO code table 4677 as
used by Open-Meteo; PAGASA rainfall warning system (yellow 7.5–15 mm/h); OSM wiki `Key:opening_hours`, `Key:lit`,
`Key:covered`.
*Rejected.* Calling Open-Meteo from the browser (exposes positions to a third party, breaks the CSP); a weather cache table
(a migration in a shared schema for a cache that 15-minute in-memory entries plus the budget already cover); the full
`opening_hours` npm library (≈100 KB for 26 edges; holidays and sunrise rules need a country calendar we do not have yet);
"safety" scores or crowd ratings at night; showing NOAH susceptibility as current water.
*Gaps (honest).* NOAH susceptibility is not in graph format v1, so rain routing cannot yet prefer flood-safe streets beyond
underpasses (adding it means a spatial join of every edge against the NOAH polygons and a format change: not small). Venue
hours are not propagated from the mall or station polygon to the corridors inside it, so pass-through hours apply to very few
ways. "Open places" along a street at night are not in the graph. Overrides need `jurisdictions` rows, and the dev and
production tables are still empty. The Open-Meteo credit also belongs on the data page, which is still a placeholder.

**The launch splash's inline style is allowed by its hash in the production CSP, and a check keeps the two in step.**
*Found* on the first production deploy after CI went green: Chrome reported "Applying inline style violates ... style-src 'self'"
on https://landas2.vercel.app, so the splash in `index.html` painted unstyled (its wordmark unsized) until the app replaced it.
*Choice.* Keep the splash inline (it must paint before any stylesheet loads) and add its SHA-256 to `style-src` in
`vercel.json`. `scripts/check-csp.mjs` hashes every inline `<style>`/`<script>` in the built `dist/index.html` and fails CI when
the policy lacks one (`--fix` rewrites the hashes); a smoke test fails on any CSP violation logged in the browser (the local
server applies the same headers). *Rejected:* `'unsafe-inline'` (weakens the policy for every page); moving the splash CSS to a
file (one more render-blocking request before the first paint). *Source:* CSP Level 3, hash-source
(https://www.w3.org/TR/CSP3/#grammardef-hash-source); MDN, "CSP: style-src"
(https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Content-Security-Policy/style-src).

**Map home: the map reads its archives from `latest.json`, and a first visit shows a country preview until the walker reaches for the map.**
*Problem.* CI's Lighthouse run scored performance 0.44 and 0.66 (gate 0.90), so nothing deployed. Measured locally (Lighthouse 13.8,
mobile, simulated throttling): the largest paint was the late "The map did not load" notice at 4.8–5.2 s, because the build had no
data root and the app still booted the whole map; against the real published data the score stayed at 0.68–0.76. The map code
(MapLibre, 306 KB gzipped) evaluated as one 260–320 ms task and building the map added 150–250 ms more, about 400 ms of blocking
time in all, more on CI's slower runners. No amount of deferral removes that cost from a first visit.
*Choice.* (1) `src/map/archives.ts` reads `{data root}/latest.json` and uses its `archives` URLs (the published `*.pmtiles.gz`
names), with the flat local layout (`/data/basemap.pmtiles`, checked by its PMTiles header) as the fallback for the dev and e2e
servers; when neither answers, the map is never downloaded and the screen says the map did not load, with Try again.
(2) The map code is its own lazy chunk; the home screen's own code is 15 KB gzipped. (3) **First visit (map never seen in this
browser, no map position in the address):** the home paints the panel, the hints and `MapPreview`, the country's land as one
10 KB (gzipped) outline drawn from our own basemap (`scripts/build-map-preview.mjs`, `public/map/philippines-land.svg`), used as a
CSS mask over the theme's land colour and framed exactly like the map's first view. Touching, scrolling, pressing a key or tabbing
into the map area, or using the map buttons, loads the live map, which draws over the preview at the same place; a Locate tap
made before the map is ready is applied once it is. **Returning visits** (`landas.map.seen.v1`, set once the map has drawn; its
code is then in the service worker and HTTP cache) and addresses with a map position load the live map right after the first
paint. (4) The checked-areas file (168 KB) loads only once the view is close enough to name a town. (5) MapLibre's runtime
style validation is off (`validateStyle: false`): the style is validated against the spec in `style.test.ts`. (6) Production and
Lighthouse builds set `VITE_DATA_BASE_URL=https://afkden.github.io/landas2`; LHCI runs three times (its documented minimum for
stable results). *Result:* local Lighthouse performance 0.94–0.96, accessibility 1, best practices 1, SEO 0.91; blocking time 0–60 ms;
31 map and smoke e2e tests pass, including a new first-visit test (no map code or tiles requested before the walker reaches for
the map). Evidence: `docs/evidence/map/preview/` (phone light and dark, desktop; preview, then live map).
*Why this is right for walkers, not only for the score.* A first-time walker on a slow phone gets a usable screen (search, the
plain hint, the country) at once, instead of sharing the connection with 300 KB of map code and tiles; an installed app or any
return visit is unchanged. This is the facade pattern Lighthouse documents for heavy embeds such as maps.
*Sources.* Chrome for Developers, "Lazy load third-party resources with facades"
(https://developer.chrome.com/docs/lighthouse/performance/third-party-facades); "Lighthouse performance scoring"
(https://developer.chrome.com/docs/lighthouse/performance/performance-scoring); Lighthouse CI configuration, `numberOfRuns`
(https://github.com/GoogleChrome/lighthouse-ci/blob/main/docs/configuration.md); MapLibre GL JS `MapOptions.validateStyle`
(https://maplibre.org/maplibre-gl-js/docs/API/type-aliases/MapOptions/).
*Rejected.* Lowering the performance gate or measuring the desktop preset only (the walker is on a phone); deferring the map by a
timer (still counted as blocking time, and an arbitrary wait for real users); a screenshot per theme and screen size as the
preview (12+ images to keep in step; the mask follows every theme from one file); waiting on fonts before loading the map
(measured: no change).

**Static data published to GitHub Pages: one workflow, one full version, archives served as `.gz`, first runner measurements.**
*Choice.* `.github/workflows/data.yml` (formerly `data-build.yml`, renamed and extended, so there is exactly one weekly build)
runs Sundays 19:17 UTC and on `workflow_dispatch`: tests, OSM extract, graph, tiles and packs, then
`scripts/publish-site.mjs` assembles `_site/` and checks it, `upload-pages-artifact` + `deploy-pages` (both pinned by
commit SHA) publish it, and `scripts/data-check.mjs` (`npm run data:check`) fetches the live URL. Data is never committed.
Live: https://afkden.github.io/landas2/ with `latest.json` -> `data/v{n}/` (`n` = manifest `data_version`).
*Published* (Decision of 2026-12-14): `basemap`, `pedestrian`, `flood` archives, `graph/` (tiles.json + 4,417 tiles),
`coverage.json`, `search/` when built, `packs/index.json`, 36 `packs/{id}.json`, `manifest.json`; about 611 MB of 1 GB. Per-pack
archives (283.7 MB) stay in the workflow artifact `landas-data-<run>` (7 days).
*Failed build never replaces the last good version.* (1) the `deploy` job `needs: build`, so any failed step (tests, extract MD5,
graph, `pmtiles verify`, size, SHA-256 against the manifest, pack manifest cross-checks, budgets) means no deploy and Pages keeps
serving the previous deployment (seen in runs 49234890790 and 49237935630: build failed, deploy skipped);
(2) `publish-site.mjs` reads the live `latest.json` and refuses a `data_version` that does not beat it, and refuses to publish
blind when the live site cannot be read (checked: the local 202612140228 build is rejected against live 202612140838);
(3) `concurrency: data-publish` without cancel-in-progress, so two runs cannot interleave.
*Versions kept: one.* A full version is about 611 MB and Pages allows 1 GB, so a second full version does not fit; each deploy
replaces the previous `data/v{n}/` folder, and `latest.json` carries `previous.data_version`. Clients with older packs must fall back to
`latest.json`. Rejected: keeping two versions (over the limit), a second Pages repo (owner account, splits CORS origins), R2 (owner account).
*Pages per-file limit.* The official limits page states only 1 GB per site, 10 min deploy timeout, 100 GB/month soft bandwidth, and
no per-file limit; the 100 MB figure is the git push limit and does not apply to a workflow deployment. Measured: a 311 MB file
deploys and serves ranges. *But:* Pages compresses responses of unknown file types (`application/octet-stream`, which is what
`.pmtiles` gets) when the browser sends `Accept-Encoding: gzip`, and byte ranges then address the compressed stream, so PMTiles
reads from a browser would be corrupt (`basemap.pmtiles` came back as `Content-Encoding: gzip`, 307,499,659 B instead of
311,240,155 B; a ranged read failed with `Z_DATA_ERROR`). Probe on the live site (3 MB files): compressed = `.pmtiles .bin .dat .br .pbf
.sqlite .pmt .tiles .wasm`; not compressed = `.gz .zip .png .mp4 .pdf .jar .7z .bz2 .xz`. **Fix: the three national archives are
published as `basemap.pmtiles.gz`, `pedestrian.pmtiles.gz`, `flood.pmtiles.gz`** (served as `application/gzip`, raw bytes, `Accept-Ranges:
bytes`, 206). The app must take archive URLs from `latest.json` (`archives.basemap|pedestrian|flood`, `archive_suffix`), never build
`*.pmtiles` names. `manifest.json` still lists the logical names and the real bytes/SHA-256 of the files. Graph tiles are `.bin` and
Pages compresses them again on the fly (they are already gzip); browsers undo that layer transparently, then the app's
`DecompressionStream` reads the inner gzip. Whole-file fetches only, so this is harmless; do not range-read them.
*Other measured Pages behaviour:* `Access-Control-Allow-Origin: *` on all files; `Accept-Ranges: bytes`; `Cache-Control: max-age=600`;
weak ETag; `OPTIONS` answers **405**, so a request must be a plain GET with only a `Range` header (CORS-safelisted; the pmtiles
library does not send `If-Match`, see its source). Adding any custom header to data fetches would fail on Pages.
*Pre-publication review.* Gitleaks 8.30.1 examined 115 commits. The only historical match was a public third-party Mapbox token in a temporary research bundle, since removed. The working directory scan found 20 matches in ignored local files and none in tracked files. Repo made public 2026-12-14 and Pages enabled with the Actions source.
*First real runner numbers (ubuntu-latest, 4 vCPU, 15 GB RAM, 145 GB disk, 87 GB free at start; correct tiles's 14 GB figure):*
final run 49245162761: **8 min 48 s** end to end (build job 8 m 8 s, deploy job 42 s); earlier green-build run 49242086238 took
16 min (Geofabrik download 7 m 13 s instead of 2 m 48 s); tiles projected 25-40 min. Steps (run 49245162761): tests 3 s, OSM extract
download 2 m 48 s (8 parallel ranges + MD5), graph 2 m 38 s, tiles + packs 1 m 53 s (basemap 7 s, pedestrian 126 s in the earlier run,
flood 42 s, packs 4 s), assemble + checks 4 s, artifact uploads 7 s + 20 s, deploy 27 s, live check 9 s. Disk (`df`): used 58 G before,
61 G after the build, so **about 3 GB net** (data/raw 589 MB, data/build/tiles 804 MB, graph 88 MB, `_site` 621 MB); the in-run
peak was not sampled (tiles projected 5.2 GB, which stays a safe upper bound). Memory 15 GB, Planetiler heap 6 GB.
*Problems found and fixed on the way:* the OSM extract from Geofabrik is throttled to 0.35-0.7 MB per connection from runners (one
connection: 25 min for 617 MB), so `scripts/fetch-pbf.sh` fetches 8 ranges at once and checks MD5 (`/asia/philippines-latest.osm.pbf`
now 301-redirects to `/asia/philippines/`); gzip header OS byte differed Linux vs Windows, so the committed tile fixture test failed
on Linux (`graph/fmt.py` now writes byte 255); `maptiles/verify.py` did not strip Planetiler's colour codes on Linux; a workflow
variable named `PLANETILER_VERSION` was read by Planetiler as `--version` (renamed `PT_VERSION`); the first curl had no retry.
*Not decided here:* openstreetmap.fr serves a 710 MB Philippines extract at 17 MB/s (different clip, not the data graph was
measured on); not used.
*Sources (all accessed 2026-12-14):* Pages limits https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits ·
Pages custom workflows https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages ·
actions/upload-pages-artifact v5.0.0 https://github.com/actions/upload-pages-artifact/releases/tag/v5.0.0 · actions/deploy-pages v5.0.1
https://github.com/actions/deploy-pages/releases/tag/v5.0.1 · gitleaks 8.30.1 https://github.com/gitleaks/gitleaks/releases/tag/v8.30.1 ·
Fetch spec, CORS-safelisted request headers (`Range` with a single range)
https://fetch.spec.whatwg.org/#cors-safelisted-request-header · PMTiles JS source (`If-Match` note) `node_modules/pmtiles/src/index.ts`
lines 334 and 408 · Geofabrik download page https://download.geofabrik.de/asia/philippines.html · live probes: runs 49241574775
(compression probe), 49245162761 (final).

**Logo, app icons, favicon and splash: the round 3 render as the mark, an outlined Atkinson wordmark, and a pure-CSS
splash.**

- **Choice.** The mark is the round 3 matte render in the heading pose (the resting pose for the splash and any
  companion use); the round 2 vector style named in the original brief is superseded, since the maintainer chose the
  render. Colour logos embed the render as WebP inside the SVG next to an outlined wordmark (Atkinson Hyperlegible
  Next ExtraBold, +0.02em) and tagline (Medium); one-colour logos, the monochrome icons and every use from 16 to 24 px
  use the simple drawing (`pawikan-16.svg` geometry). Tagline: "Find a way that fits you". App icons are placed by the
  turtle's smallest enclosing circle: maskable at 32% (safe zone 40%; it was about 36%, and the review found the paddle
  tips too close), "any" at 44%, Apple 180 opaque at 38%. Android adaptive layers at 108 dp with the turtle 62 dp across
  inside the 66 dp safe zone, foreground without the soft shadow, plus a monochrome layer for Android 13 themed icons.
  A manifest `monochrome` icon, `favicon.ico` beside `favicon.svg`. Icons are kept out of the service-worker precache.
  The splash is inline HTML/CSS inside `#root`, painted before any script and replaced by React's first render.
  Everything is rebuilt by `node pipeline/brand/build-logo.mjs` from committed files and checked by
  `node scripts/check-icons.mjs`.
- **Why.** One turtle everywhere, the one the maintainer picked. Outlined type keeps the logo independent of web fonts.
  The enclosing-circle placement makes the safe-zone margin exact instead of eyeballed. Android asks for 48 to 66 dp
  logos, clean edges and no outline shadow. Precaching icons costs every first visitor ~78 KB for files the browser
  only fetches at install. A CSS-only splash inside `#root` cannot block the app: nothing waits for it and nothing has
  to remove it.
- **Measured.** Mark raster 256 px tall: AVIF 5.1 KB, WebP 12.7 KB, PNG 14.5 KB → WebP (AVIF fails silently in Safari
  < 16.4 and many design tools; the logo is not on the first-paint path). Logo SVGs: colour 25.5–25.9 KB (compact
  18.8–19.1 KB), one-colour 9.3 KB / 2.6 KB. Icons: 192 any 7.0 KB, 512 any 34.8 KB, maskable 5.0 / 23.5 KB (turtle reach
  31.8% / 31.9%), Apple 5.0 KB, monochrome 2.9 KB; palette quantisation mean error 0.6–0.7 / 255 (unquantised PNGs ~3.5×
  larger). Favicon 706 B SVG, 3.2 KB ICO. Android xxxhdpi foreground 6.4 KB, background 16.4 KB, monochrome 1.9 KB.
  Splash 9.5 KB raw / 6.4 KB gzip; in Chromium at 1.6 Mbps, 150 ms RTT, 4× CPU, no cache, 7 alternating runs with the
  real React 19 runtime: ground painted at ~230 ms vs ~1,560 ms without the splash; the app's first render moved by
  -29 to +18 ms (medians over six sessions), inside the 50–80 ms run-to-run spread; splash gone in every run.
- **Sources (read 2026-12-14).** Android Developers, Adaptive icons,
  https://developer.android.com/develop/ui/views/launch/icon_design_adaptive (108 dp layers, 72 dp visible, 66 dp safe
  zone, logo 48–66 dp, monochrome layer for themed icons, no outline shadows). W3C Web Application Manifest, Working
  Draft 2026-12-04, https://www.w3.org/TR/appmanifest/ (`purpose` any / maskable / monochrome; safe zone a centred
  circle of radius 40%). web.dev, Maskable icons, https://web.dev/articles/maskable-icon. Apple, Safari Web Content
  Guide, Configuring Web Applications,
  https://developer.apple.com/library/archive/documentation/AppleApplications/Reference/SafariWebContent/ConfiguringWebApplications/ConfiguringWebApplications.html
  (`apple-touch-icon`, 180 × 180). Apple HIG, App icons,
  https://developer.apple.com/design/human-interface-guidelines/app-icons (square artwork; the system masks the
  corners). Atkinson Hyperlegible Next, googlefonts/atkinson-hyperlegible-next @ 7925f50f (2025-02-21), SIL OFL 1.1,
  https://openfontlicense.org/.
- **Rejected.** A fully vector logo in the round 2 style (superseded by the maintainer's pick). AVIF or PNG for the logo mark
  (compatibility / size, above). Keeping the rendered mascot placement of the maskable turtle (too close to the safe circle).
  Precaching or further squeezing the icons with a new native optimiser (no app-local tool installed; exclusion saves
  more). Taglines "Walk your way" (idiom; says nothing) and "Safe walking for everyone" (safety claim, banned by VOICE
  9.2); "Accessible walking navigation" (a category label with a technical word). A splash that shows at once (flashes
  on fast starts; VOICE 8.8 says show nothing extra under a second), one that fetches its image (no turtle offline on
  first install, an extra request), and one removed by script (could be forgotten or delay).

**Map home: Map glyphs: self-hosted SDF PBFs generated from the pinned Atkinson Hyperlegible Next TTFs.**

- **Choice.** `scripts/build-glyphs.mjs` downloads the three TTFs (Regular, SemiBold, Italic) from
  github.com/googlefonts/atkinson-hyperlegible-next at commit 7925f50f649b3813257faf2f4c0b381011f434f1, checks each
  file's git blob SHA1, and renders signed-distance glyphs with TinySDF inside Chromium (Playwright). Settings match
  MapLibre's own local renderer: 24 px, buffer 3, radius 8, cutoff 0.25. A small protobuf encoder writes the
  ranges into `public/glyphs/{fontstack}/{range}.pbf`. Ranges shipped: 0-255, 256-511, 7680-7935, 8192-8447
  (Latin, Latin Extended-A/B, Latin Extended Additional for ñ/ẽ-type marks, and punctuation such as the middle dot,
  the dashes and the curly quotes). That is 12 files: 425,953 B raw and 76,807 B gzip. Labels in other scripts fall
  back to `localIdeographFontFamily: 'sans-serif'`.
- **Why.** AC: no third-party font or glyph requests. The map labels use the same face as the UI. No build-time
  native tools are needed (no fontnik/node-gyp), and the output can be reproduced from the pinned source.
- **Rejected.**
  - (a) Protomaps' hosted glyphs (`protomaps.github.io/basemaps-assets`). This is a third-party request, and the
    font would be Noto Sans, not ours.
  - (b) MapLibre `font-faces` / local glyph rendering only. Per-glyph canvas rendering costs main-thread time on
    every new label, and it is still marked experimental.
  - (c) `fontnik` / `build_pbf_glyphs`. These need native builds or Rust toolchains. That is a global-install risk
    under project rules.
- **Sources.**
  - https://github.com/mapbox/tiny-sdf (2026-12-13)
  - https://maplibre.org/maplibre-style-spec/glyphs/ (2026-12-13)
  - https://github.com/googlefonts/atkinson-hyperlegible-next/tree/7925f50f649b3813257faf2f4c0b381011f434f1 (2026-12-13)
  - https://maplibre.org/maplibre-gl-js/docs/API/type-aliases/MapOptions/#localideographfontfamily (2026-12-13)

**Map home: UI fonts: self-hosted woff2 subsets, variable weight.**

- **Choice.**
  - Fonts: `public/fonts/atkinson-hyperlegible-next-latin.woff2` (33,996 B) and `-latin-ext.woff2` (19,092 B).
    These are the Google Fonts CSS2 v7 variable subsets, weight 200–800.
  - CSS: `@font-face` with `unicode-range` and `font-display: swap`, plus a metric-matched local fallback ("Atkinson
    Hyperlegible Next Fallback" on Arial: size-adjust 99.3%, ascent-override 99%, descent-override 31.8%,
    line-gap-override 0%) to limit layout shift.
  - Preload: the Latin file is preloaded from `index.html`, and woff2 is added to the service-worker precache.
  - Licence: `public/fonts/OFL.txt` comes from the pinned repo commit.
- **Rejected.** The Google Fonts CSS link (a third-party request, and the CSP `font-src 'self'` forbids it).
- **Sources.**
  - https://fonts.google.com/specimen/Atkinson+Hyperlegible+Next (2026-12-13)
  - https://web.dev/articles/css-size-adjust (2026-12-13)

**Map home: Tiles through the pmtiles protocol with hand-wired tile URLs.**

- **Choice.**
  - Each source is declared as `tiles: ['pmtiles://{dataBase}/{file}/{z}/{x}/{y}']` with explicit minzoom/maxzoom,
    bounds and attribution. There is no `url: 'pmtiles://…'` TileJSON fetch.
  - `dataBase` comes from `VITE_DATA_BASE_URL` and defaults to `/data`.
  - Dev (Vite plugin `landas-local-data`, `apply: 'serve'`) and `serve:local` (e2e) serve `data/build/tiles/*` and
    `data/build/*` under `/data` with Range support (`server/dev/data-files.ts`, with a path-traversal guard and
    206/416 responses). None of it reaches the production bundle.
- **Why.** The style is ready synchronously (no header round-trip before first paint). The same style works against
  any static host that honours Range, including GitHub Pages.
- **Sources.**
  - https://docs.protomaps.com/pmtiles/maplibre (2026-12-13)
  - https://github.com/protomaps/PMTiles/tree/main/js (pmtiles 4.5.0, 2026-12-13)

**Map home: Fit layer driven by style global state, mirroring the router's cost rules.**

- **Choice.**
  - `src/map/fit.ts` turns the active profile into seven global-state values: fitStairs, fitMaxIncline,
    fitInclineMatters, fitMinWidth, fitSurfaceMatters, fitLitMatters and fitWheelchair.
  - The pedestrian layers filter on `['global-state', …]` expressions that mirror `src/routing/cost.ts`: only a
    known, non-inferred bad value blocks; an inferred value counts as unknown; a detail counts only if the profile
    has a limit or preference for it.
  - A profile change is `map.setGlobalStateProperty`, with no style rebuild and no tile reload.
  - Three channels, never colour alone:
    - Fits: solid line, widest.
    - Blocked: achuete line plus cross-bars (dash 0.25/0.75) and a centre core.
    - Not checked yet: dotted at z14–16, then a hollow double line from z16.
  - High contrast adds an ink casing.
  - Night adds a soft glow under lit ways (night theme only).
  - 22 unit tests check the expressions with the style-spec `featureFilter` against `cost.ts` cases.
- **Rejected.**
  - `setFilter` per profile. It rebuilds the layer filters and re-evaluates on the main thread.
  - Feature-state. It needs feature ids and a pass over every feature.
- **Sources.**
  - https://maplibre.org/maplibre-style-spec/expressions/#global-state (2026-12-13)
  - https://maplibre.org/maplibre-gl-js/docs/API/classes/Map/#setglobalstateproperty (2026-12-13)

**Map home: MapLibre worker loaded from our own origin.**

- **Choice.** `setWorkerUrl()` with the `maplibre-gl/dist/maplibre-gl-worker.mjs?url` import. `.mjs` is served
  as JavaScript by `serve:local`.
- **Why.** MapLibre 6 resolves its worker relative to `import.meta.url`. After bundling, that path is wrong and the
  worker fails to load. It also keeps CSP `worker-src 'self' blob:` honest.
- **Sources.**
  - https://maplibre.org/maplibre-gl-js/docs/API/functions/setWorkerUrl/ (2026-12-13)

**Map home: "How well checked" note at city level only; no coverage fills.**

- **Choice.**
  - The badge reads `coverage.json` cities (bbox, level) and shows the smallest city bbox that contains the map
    centre at zoom ≥ 10: "<City> · Well checked / Partly checked / Not checked yet".
  - The share ("about N in 100 streets") and the update date sit only behind More info.
- **Rejected.**
  - Barangay-level notes: barangays have no bbox in coverage.json.
  - Coverage fill polygons on the map: there are no admin polygons in our tiles, and fills would add clutter
    (Standing Rule 11).
- **Follow-up.** If the pipeline later emits barangay bboxes or polygons, `areaAt` can take them without UI changes.

**Map home: Missing street detail is said in words.**

- **Choice.** At zoom ≥ 14, if pedestrian tiles fail, or roads are drawn but no pedestrian ways are, the notice
  reads "Street details are not ready for this area yet." Between z11 and z14 it reads "Zoom in to see which streets
  fit you."
- **Rejected.** A grey "empty grid" or a coverage hatch.

**Map home: Smaller choices.**

- **Flood layer.** Uses `flood_25yr` only, as a theme-coloured wave hatch, off by default. The credit "Flood map:
  Project NOAH" appears in the attribution only while it is on. One plain legend line is shown: "Floods in heavy
  rain. This is a model, not live water."
- **Kerb and crossing point symbols.** Skipped on the home map. They need icons per state and add clutter; they
  belong on route and "Why?" views (T02x).
- **Night theme.** Never auto-switches on the home map. `auto` follows `prefers-color-scheme` (light/dark). Night
  is chosen in display settings or by the Ligtas night mode.
- **Labels.** Seas and places use `coalesce(name:en, name)`, because the South China Sea label comes through in
  Chinese otherwise. Streets and shops keep the local `name`, as on the sign.
- **Display state.** `src/app/display.ts`: localStorage `landas.display.v1`, overridable by `?theme=` and
  `?contrast=high|normal` (used by evidence and tests).
- **Active profile.** `src/app/active-profile.ts`: localStorage `landas.profile.active.v1`, overridable by
  `?profile=`.
- **Rotation.** Disabled (drag-rotate and touch-rotate) so north stays up for low-vision users and for the legend.

---

**Map home: measured bundle sizes and pan/zoom smoothness (2026-12-14).**

**Bundle sizes** (`npx vite build`, 2026-12-14):

| File | Raw | Gzip |
|---|---|---|
| HomePage-*.js (MapLibre, pmtiles, home UI; lazy route chunk) | 1,159.7 KB | 322.6 KB |
| HomePage-*.css (MapLibre CSS + map.css) | 76.7 KB | 11.7 KB |
| maplibre-gl-worker-*.mjs | 197.1 KB | 150.9 KB |
| index-*.js (shell) | 327.9 KB | 104.2 KB |

The service worker precaches 78 entries (1,809 KiB). The HomePage chunk exceeds Vite's 500 KB warning because
MapLibre itself is about 800 KB minified. It is already split off the shell.

**Pan/zoom smoothness** (full table: docs/evidence/map/perf-panzoom.json; script: perf-panzoom.mjs):

- **Method.** Playwright Chromium with CDP `Emulation.setCPUThrottlingRate`. Measured with rAF intervals plus
  long-task observer during 3 drag-pans and 20 wheel steps. GPU: hardware D3D11 (RTX 3060 Ti); the GPU is not
  throttled.
- **Phone, 390×844 at Manila z15–16, 4× CPU, all themes tested** (light, dark, night with lit glow,
  wheelchair/standard/ligtas_night profiles, DPR 1 and 2): 59.6–60.0 fps, p95 16.8 ms, p99 16.8 ms, 0 frames over
  50 ms, at most one 50 ms long task.
- **Phone, 6× CPU, DPR 2:** 59.5 fps, max 33.4 ms.
- **Desktop, 1440×900, 4× CPU:** 59.5 fps, p95 16.7 ms, max 33.3 ms (two runs). The first run was an outlier on a
  busy machine: 40 fps, p95 66.6 ms, 33 long tasks up to 319 ms, and 11.8 s wall time against 5.5 s normally. It is
  recorded in the JSON.
- **Software GL (SwiftShader, default headless):** 44 fps at 390×844 4×, and 21 fps at 1440×900 4×. This measures
  CPU rasterisation and is not used for the verdict.

---

**search place search: an offline index of OSM names, PSGC places, curated aliases and Filipino place words, split into a
national gazetteer and spatial shards, searched with MiniSearch in a Web Worker (code in `pipeline/search/`,
`src/search/`).**
*Measured* (`python -m search build`, 152.3 s total, of which OSM read 110.4 s): **574,509 places**; national
`search/gazetteer.json.gz` **52,343 B** (1,872 places: regions, provinces, cities and towns, Manila districts, every
LRT-1/LRT-2/MRT-3 station, curated landmarks, plus the place-word table, spelling shortcuts, stopwords and the shard
list); **209 shards totalling 9,657,113 B** (max 141,473 B, p50 38,450 B, p95 121,661 B; by zoom z8 55, z9 57, z10 32,
z11 26, z12 19, z13 20). **Total 9.71 MB against the 60 MB budget.** PSGC placed: cities 149/149 (112 by code on an OSM
boundary, 37 by name), towns 1,431/1,493 (62 not found), barangays 40,743/42,010 (3,114 by code, 28,510 by name, 9,119
only at their town and shown as "Exact spot not known yet", 1,267 not found). Query times, in Chromium at 4× CPU
throttle with the national data, measured from typing to the first result on screen (includes the 120 ms typing pause
and render): first query of a session 1.17–1.25 s (loads the gazetteer and indexes up to six shards), a first query in
another region (Davao) 0.87–0.92 s, later queries 0.24–0.27 s. In Node: first query 0.40–0.55 s, later ones 1–20 ms.
*Choice.*
(1) **Format:** columnar JSON (names, other names joined by `|`, kind and area as indexes into small tables,
coordinates as 1e-5° integers delta-coded in Morton order), gzip-compressed, decoded with `DecompressionStream('gzip')`
in the worker. The worker builds the MiniSearch 7.2.0 index from each file when it is loaded (fields name, other names,
kind words, area).
(2) **Split:** a national gazetteer, always loaded, plus an adaptive quadtree of shards. The quadtree starts at z8 and
splits while a tile holds more than 9,000 places, down to z13. A query loads at most six shards nearest its focus, and
keeps 16 in memory. The focus is the map centre or position. If the query names a place ("palengke cubao", "simbahan
quiapo"), the focus is that place, and the rest of the words are searched near it.
(3) **PSGC areas get positions** in this order: the OSM admin boundary whose `ref` is the PSGC code; else a name match
near the parent; else the parent town's point, flagged approximate.
(4) **Area labels** are plain: "Quiapo, Manila", "Baclaran, Parañaque", and NCR as "Metro Manila". The locality is the
nearest suburb or quarter; numbered barangays are never used as labels.
(5) **Ranking** is built from what matched, because BM25 scores from different files cannot be compared:
- the field matched, weighted name 3, other name 2.5, kind 1.4, area 0.9; kind weighs 3 when every word is a place word;
- exact, prefix or typo match, scored by real edit distance. A two-typo match ranks after every match with at most one
  typo, as typo-tolerant engines do ("Paranaque" no longer shows "Aranque Fire Volunteer" above places in Parañaque);
- how much of the name is covered, place rank, an exact-name bonus, a curated-landmark bonus;
- distance decay. Cities and towns only fade toward 300 km, with a floor.
(6) **Text:** NFC everywhere. Keys fold accents, ñ and case. The Python and TypeScript sides share
`tests/fixtures/search/normalize-cases.json`.
(7) **One data-access seam** for offline: `readDataFile(path, {baseUrl})` in `src/search/data.ts`. It reads OPFS
`landas-data/<path>`, then the Cache API cache `landas-data`, then the network, and throws `DataUnavailableError`.
`storeDataFile` and `removeDataFile` are the matching writers.
*Why.*
- MiniSearch is already a dependency, small, and has fuzzy and prefix search.
- Building the index at load time keeps the files small (a serialised MiniSearch index stores every term and posting list as well as the data; not measured here).
- Spatial shards fit the offline area packs: a downloaded area holds the shards that cover it.
- A small national gazetteer means cities, towns and stations are found from anywhere, even offline.
- gzip follows graph's decision: `DecompressionStream` has no brotli in every target browser.
*Sources (all read 2026-12-14):*
- MiniSearch docs, https://lucaong.github.io/minisearch/
- WAI-ARIA APG combobox with list autocomplete, https://www.w3.org/WAI/ARIA/apg/patterns/combobox/examples/combobox-autocomplete-list/
- MDN DecompressionStream, https://developer.mozilla.org/en-US/docs/Web/API/DecompressionStream
- MDN OPFS, https://developer.mozilla.org/en-US/docs/Web/API/File_System_API/Origin_private_file_system
- Unicode UAX #15 normalisation forms, https://unicode.org/reports/tr15/
- Algolia ranking criteria (typo tier first), https://www.algolia.com/doc/guides/managing-results/relevance-overview/in-depth/ranking-criteria/
- OSMF Nominatim usage policy, https://operations.osmfoundation.org/policies/nominatim/
- OSM copyright and ODbL, https://www.openstreetmap.org/copyright
- PSA PSGC page, https://psa.gov.ph/classification/psgc (answers 403 to scripts)
*Rejected:*
- brotli `.json.br`, the ARCHITECTURE §4.1 name: needs a JS decoder (see graph).
- Shipping serialised MiniSearch indexes: larger files (not measured) and tied to the library version.
- Sharding by name prefix: a downloaded area would need every shard.
- One national index: about 9.7 MB of JSON, too slow to index on a mid-range phone.
- Public Nominatim or Photon: no offline use, and the usage policy forbids autocomplete-style load.
- openpyxl for the PSGC file: a 60-line stdlib xlsx reader (`pipeline/search/xlsx.py`) is enough.

**search PSGC source: the PSA 2Q 2026 publication file, fetched from the Internet Archive copy because psa.gov.ph
answers 403 to scripts.** URL
https://web.archive.org/web/20260904120257id_/https://psa.gov.ph/system/files/scd/PSGC-2Q-2026-Publication-Datafile.xlsx
(the `id_` form returns the original bytes), saved as `data/raw/psgc/PSGC-2Q-2026-Publication-Datafile.xlsx` (gitignored),
3,250,889 B, SHA-256 `31892bc2bdde3ea0682562d9412b5bab4d45a0be5e5a5b4f6c9d7714b94bca5d`. The file's metadata sheet gives
publication date 30 June 2026, access constraints "None", use constraint "Acknowledgement of the Philippine Statistics
Authority (PSA) as the source". A 3Q 2026 file was not found: the Archive's only later entry (3Q 2025) is a 2,856-byte
error page. *To do:* when PSA publishes 3Q or 4Q 2026, replace the file, re-run `python -m search build`. CI
 should download PSGC with the same pinned URL and hash, or keep the file as a release asset.
*Rejected:* scraping PSA pages, or third-party PSGC mirrors on GitHub, whose provenance cannot be checked.

**search Filipino place words and curated aliases are hand-written, pending native-speaker review.** The kind table
(`pipeline/search/kinds.py`: palengke, talipapa, tiangge → market; simbahan, kapilya → church; munisipyo → city hall;
barangay hall, brgy hall; ospital, botika, paaralan, …) and `pipeline/search/aliases.json` (Taft, Cubao, EDSA, Luneta,
Divisoria, Monumento, Quiapo Church, the LRT-1/LRT-2/MRT-3 station lists with line words and former names) were written
from general knowledge and checked against OSM names. *To do:* a Tagalog, Cebuano and Ilocano speaker review before v1.0 (add to
the persona walkthroughs).

**tiles map tiles built and measured: basemap, pedestrian layer, flood layer and 36 area packs from one command
(`npm run pipeline:tiles`, code in `pipeline/maptiles/`).** *Measured* (OSM extract of 2026-12-12, Protomaps build
20261213, dev PC: Ryzen 5 5600 6-core, 16 GB RAM, Planetiler limited to `--threads 4` to match the runner): full cold
build **630.8 s** (basemap 40.6 s, pedestrian 468.0 s, flood 77.5 s, packs 42.7 s); a warm re-run of pedestrian +
packs took 157.5 s (pedestrian 138.9 s; the cold run was I/O bound at 0.4–1 cores used while other processes were running).
Sizes: `basemap.pmtiles` **311,240,155 B** (z0–14); `pedestrian.pmtiles` **163,359,451 B** (z12–15, 204,155 tiles;
z12 3.6 MB, z13 12.0 MB, z14 58.9 MB, z15 88.4 MB; layer `ways` is 96 % of z15 bytes, `points` 4 %);
`flood.pmtiles` **83,376,908 B** (z13–14, 3,721 tiles, layers `flood_5yr`, `flood_25yr`, `flood_100yr`, 35 Tier 1–2
cities); packs: 36 manifests (Metro Manila region + its 17 LGUs + 18 Tier 2 cities), **283,902,314 B** of per-pack
archives, largest Metro Manila 47,611,107 B, smallest Lucena 2,539,688 B. Peak disk under `data/build/tiles/`
**3.38 GB** (cold run) / **3.90 GB** (re-run with outputs already present); Planetiler heap peak ~0.9 GB of the 6 GB
given. `pmtiles verify` passes on all 111 archives.
*Decisions:*
(1) **Pedestrian layer = Planetiler 0.11.2 YAML profile generated from Python** (`profile.py` writes
`pedestrian.yml` and its test cases `pedestrian.spec.yml` from `props.py`, which is built on graph's `graph.attrs`).
`planetiler verify` runs in `npm run pipeline:test`, so the map and the router read OSM tags the same way.
Three-state contract: `<attr>_state` = `ok` / `bad`, and **an absent property means unknown**, for 11 attributes
(incline, width, kerb, steps, surface, crossing, tactile, lit, covered, sidewalk, elevator). Raw values ship too, so a
profile with other limits restyles without a rebuild; baseline states use bp344_2024 (50 ‰, 150 cm). Rejected: a Java
Planetiler profile (a second language to maintain), tippecanoe from GeoJSON (needs a separate OSM-to-GeoJSON step and
loses Planetiler's test harness), and the Protomaps schema (has no kerb, incline, surface or lit).
(2) **Names are NFC-normalised after Planetiler** with a small protobuf rewrite (`mvt.py`; only the value tables are
touched, 33 of 204,155 tiles changed, 33–42 s). Planetiler's YAML has no Unicode normalisation.
(3) **Basemap = `pmtiles extract` of the Protomaps daily build**, bbox 116.9,4.5,126.7,21.2, z0–14 (range requests
only, nothing built). Note: the bbox leaves out the Kalayaan island group.
(4) **Flood = Project NOAH 5/25/100-year flood hazard from the bettergovph Hugging Face mirror, pinned to commit
3820095a7e40b6bc852390d43a8c6d368d6fe081**, cut to the Tier 1–2 city boxes (+0.01°) at **z13–14 only**, with the three
layers merged into one archive. The mirror's z10–12 tiles are unsimplified (about 1 MB a tile), and the whole national
z0–14 layers are 509.7 / 590.4 / 1,016.5 MB. The metadata carries `attribution` (Project NOAH and contributors, UP
NOAH Center, PAGASA flood modelling, ODbL 1.0 link), `license: ODbL-1.0`, the source URL and commit, the licence-check
date and the list of areas. The style must label it "modelled, not current water level". Rejected: the mirror's
z10–12 (size), the full country (the 120 MB budget only covers Tier 1–2), and live NOAH endpoints (not pinned, no
licence file).
(5) **Packs = small PMTiles archives cut per area with `pmtiles extract --bbox`, plus references to the national
graph tiles.** Each `packs/{id}.json` lists every file with its exact `bytes` and `sha256`, and `total_bytes` is their
sum (the size shown before download, AC13). `packs/index.json` lists the packs with each manifest's own size and
SHA-256. `manifest.json` covers every published file. `data_version` is YYYYMMDDHHMM (UTC) and only ever goes up
(previous + 1 if the clock would repeat or go back), so the client can refuse a downgrade (§11.10).
(6) **The build runs `pmtiles verify` on every archive and fails if any is invalid.** This was added after the first
full build: Planetiler wrote header CenterZoom=5 into the z12–15 pedestrian archive, which `pmtiles verify` rejects.
The writer now clamps the center zoom into the archive's zoom range (tested).
(7) **Runs on a standard GitHub-hosted runner (projection, not yet run there).** `.github/workflows/data-build.yml`
runs weekly (Sun 19:17 UTC) and on demand. Tool downloads are checked against SHA-256 pins (planetiler.jar
`ef972d7c…` matches the local jar; go-pmtiles Linux tarball `3ed7dbf4…` matches the GitHub release digest), and the
result is uploaded as a 7-day artifact. Publishing is publishing's job. Budget, ubuntu-latest public repo: 4 vCPU, 16 GB
RAM, 14 GB SSD, 6 h per job. Disk at peak: tiles 3.9 GB + PBF 0.62 GB + graph 0.09 GB + planetiler.jar 0.09 GB +
JDK ~0.3 GB + venv ~0.2 GB ≈ **5.2 GB of 14 GB**. RAM: same 16 GB as the dev PC, 6 GB heap, 0.9 GB used. Time: tiles
10.5 min cold + graph 5.5 min locally. Assuming runner cores are up to 2× slower, plus downloads and setup, the
projection is **~25–40 min**, against the workflow's 120-min timeout and the 6 h limit. The first real run must confirm
this. The workflow prints `df`, `du` and `stats.json` for that check.
*Original budget questions:* (a) `pedestrian.pmtiles` is **163.4 MB against a 150 MB budget**
(+9 %). Dropping z15 (overzoom from z14) would bring it to ~75 MB, but the requirements fix z12–15. I recommend
raising the budget to 170 MB. (b) **The GitHub Pages 1 GB limit is tight:** basemap 311.2 + pedestrian 163.4 + flood
83.4 + pack archives 283.9 + graph 81.8 ≈ **924 MB before search (60 MB budget) ≈ 984 MB**, over the 950 MB budget.
Options: serve packs as byte ranges into the national archives (no copies, ~284 MB saved; the client assembles them,
as §4.1 first intended), drop the Metro Manila region pack (−47.6 MB; it duplicates the 17 LGU packs), or put the
pack archives on a second Pages repo. See the final budget below.
*Sources (all accessed 2026-12-14):* GitHub-hosted runner specs
https://docs.github.com/en/actions/reference/runners/github-hosted-runners · job limit 6 h
https://docs.github.com/en/actions/reference/limits · Pages 1 GB
https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits · Planetiler 0.11.2
https://github.com/onthegomap/planetiler/releases/tag/v0.11.2 and the YAML schema / `verify` docs
https://github.com/onthegomap/planetiler/blob/main/planetiler-custommap/README.md · go-pmtiles 1.31.2 digests
https://api.github.com/repos/protomaps/go-pmtiles/releases/tags/v1.31.2 · PMTiles CLI (`extract`, `verify`)
https://docs.protomaps.com/pmtiles/cli · Protomaps daily builds https://build-metadata.protomaps.dev/builds.json ·
NOAH mirror (tree at the pinned commit, `NOAH_License.pdf` 42,365 B)
https://huggingface.co/datasets/bettergovph/project-noah-hazard-maps · ODbL 1.0
https://opendatacommons.org/licenses/odbl/1-0/ · reference `maplibre-pmtiles-patterns` (run `pmtiles verify` and
`show --metadata` before upload; `vector_layers` is required in the metadata).

**Decision on the two tile size questions (2026-12-14).** (a) **`pedestrian.pmtiles` budget raised from 150 MB
to 170 MB.** The map requires z12–15, and z15 (88.4 MB) is where kerbs, crossings and narrow paths become visible at
walking zoom; overzooming from z14 would blur exactly what the fit layer exists to show. (b) **Pages publishes the
national archives and the pack manifests, not per-pack archive copies.** That is the §4.1 design: a pack is a list of
tile ranges in the published national files, assembled on the device into OPFS (the `pmtiles` JS library reads by
range, so the same code serves online and offline). The per-pack archives that `pmtiles extract` cuts stay a build
output: they give each manifest its exact on-device size and SHA-256 (AC13), and the workflow artifact keeps them for
checking. Published total ≈ basemap 311.2 + pedestrian 163.4 + flood 83.4 + graph 81.8 + search ≤ 60 ≈ **700 MB of
the 1 GB limit**, leaving room for growth. *Rejected:* dropping the Metro Manila region pack (saves 47.6 MB, still
≈ 936 MB, too close to the limit); a second Pages repository (separate administration and CORS origins) and dropping z15. Assemble offline packs from ranges and check that their stored sizes agree with the manifest, allowing for directory overhead.

**Mascot round 3 done: the matte Blender render replaces the round 2 vector pick (rendered mascot; decision 2026-12-13,
drafts approved).** The maintainer picked the Blender render over vector mascot's layered vector drawing and
asked for it refined in the *feel* of the Thocci sleepy cat (feel only; the turtle is original). Four matte drafts
(A Bilog, B Pahinga, C Tulog, D Lakad) were shown at real sizes on light, dark and low glare and beside real UI
(`docs/brand/mascot/drafts-v3/index.html`, committed at 35ce5bf). **Reviewed and picked during review:** B is the
character (the clearest sea turtle at 48 and 32 px thanks to its longer flat paddles; its faint plate lines stay
faint), D's heading-up pose from above is the app icon, C's chin-down head is the sleeping loop. *What replaced the
vector pick:* the round 2 SVG masters, tokens CSS and their icons (`src/ui/mascot/pawikan-{rest,heading,16}.svg`,
`pawikan-tokens.css`, `app-icon*.svg`, the old `public/favicon.svg` and `public/icons/*.png`) are moved to
`docs/brand/mascot/drafts-v2/superseded/`; `build-mascot-v2.mjs` refuses to run without `--force` so it cannot
overwrite the new icons. *How the trade-offs were solved (measured):* one render per theme (light, dark, low glare);
stills in AVIF and WebP at 64 to 512 px with a PNG fallback at the largest size (AVIF 1.1 to 8.2 KB each, all stills
of one theme 22.6 KB AVIF); loops are rendered frames in one strip per loop per theme, stepped by CSS `steps()` and
lazy-loaded (breathe, sleep with a CSS "z z z", blink, nod, lift; AVIF 11.0 to 33.3 KB each; decoded 0.9 to 2.7 MB,
so one loop at a time). Playing cost on a 390 px DPR 2 page at 4× CPU throttle over 8 s: strip 2 ms main thread,
0 ms decode, 0 ms paint; animated WebP 2 ms main thread but 15 ms decode and 2 ms raster and 1.3 to 2.3× the bytes,
so strips were chosen. Reduced motion shows the still only (Chromium: 17 running animations with motion allowed, 0
with `prefers-reduced-motion: reduce`). **No live 3D model:** a glTF of the same turtle decimated to 8,000 triangles
is 144.7 KB (122.5 KB gzip), more than six times all of one theme's stills, before any WebGL runtime; the renders
already show everything the mascot does. The 16 to 24 px drawing is six ellipses fitted by image moments to the D
render's own shell and limb masks (334 B gzip; a traced outline melted into a blob at 16 px). App icons and favicon
are re-made from the render: 192 7.1 KB, 512 31.2 KB, maskable 23.6 KB (were 33, 174 and 142 KB), small enough to
precache. Build: `node pipeline/brand/build-mascot-v3.mjs` (headless Blender 5.2, `--factory-startup`, isolated
profile `data/build/blender-profile`, Cycles CPU; about 25 minutes for the whole set on the dev PC; raw renders in the
gitignored `data/build/mascot-v3/`), encoding with sharp 0.35.6 (new pinned devDependency). Rules:
`DESIGN.md` §15 (rewritten), §13 and §2 updated. *Rejected:* keeping the vector masters (decision); animated
WebP loops (decodes every frame, bigger); a live glTF + WebGL mascot (bytes and a GPU context for no visible gain on a
phone); CSS filters to recolour one render per theme (filters cost paint time and shift the matte colours); a traced
outline for 16 px (unreadable). *Left for later:* animation builds the `<Turtle>` player from `src/ui/mascot/pawikan.json`
(theme pick, `<picture>` sources, lazy strip, play limits, pause rules); logo the logo from the heading still; icon masters the
2.5D brand renders in the same matte style.

**routing engine: tiled A\* in a Web Worker, three-state costs, up to three ranked routes, plain reasons.**
*Choice.* A custom A\* (`src/routing/search.ts`) over the columnar graph tiles, run in a module Web Worker
exposed with Comlink 4 (`worker.ts`, `api.ts`, main-thread `client.ts` with AbortSignal cancel). Nodes are global ids
(`slot × 2^22 + local`); a ghost node is resolved to the same OSM node in its home tile, and tiles load lazily when the
frontier reaches one. The heuristic is 0.99 × straight-line metres. This is admissible because every cost factor is
≥ 1 and every addition is ≥ 0 (unit-tested). Per tile and per (profile, avoid list), each distinct attribute record
is assessed once (`cost.ts`) into typed arrays (`tables.ts`), so a search does no per-edge object work.
*Three states (SPEC AC6).* Only an explicit value can pass or fail a hard limit. Pipeline inferences (provenance 1–3,
e.g. I1 "no steps", I5 estimated width) are always *unknown*. An unknown adds cost (tripled in "Be careful") and is
listed on the route (`unknowns[]`, `route_why_unknown_*`). It blocks only in cautious mode and only on the profile's
`safetyCritical` checks. These are kept narrow on purpose: curbs for wheelchair, crossing type for cane and blind
walkers. OSM records width and slope on under 2 % of streets, so treating those unknowns as barriers would refuse
almost every route. Steps known only from the way's class (I1) are "quiet" unknowns: they are not listed one by one,
because OSM maps steps as their own ways.
*Alternatives.* The penalty method on the profile's own cost (4 rounds, ×1.6 per reuse of a part of a street) plus
one length-only search. Candidates are then filtered with two admissibility rules from Abraham et al.: limited
sharing (≤ 70 % of a route's length shared with any kept route) and bounded stretch (profile cost ≤ 1.5 × the
best). Names come from what a route is best at: Easiest, Balanced, Fastest that fits, and "Another way" when the
easiest is also the shortest. The internal `_rankScore` (profile cost / shortest fitting length) and `_confidence`
(share of the walk whose relevant details are known; slope, width and ground count half) only order the routes and
choose "Well / Partly / Not checked yet". Neither is ever rendered (types.ts header, non-negotiable #7).
*"Avoids stairs" baseline.* A route claims to avoid a barrier only if the plain shortest way (a `free` search that
ignores every limit) actually has that known barrier. The first draft compared against the no-route "open" search,
which detours around barriers itself, so the headline never fired. Probing both ends of every staircase in the two
fixtures found it.
*No route (AC7).* An `open` search (length plus 5 km per blocked part) finds the way with the fewest barriers. Its
known-bad parts and (in cautious mode) its unchecked safety-critical parts become named blockers ("Steps on Mabini
Street", "Curb height not checked at a corner"). The closest reachable point is the settled node nearest the
destination. "Be hopeful may find a way" is offered only when an optimistic search succeeds. When even the open
search finds nothing, the answer says the map has no connected walking path there (`plan_no_route_not_connected`)
instead of telling the walker to change their limits.
*Fixed during routing (each caught by a golden test that failed first).* (1) A* could step onto a *blocked* node when
it was an end of the destination edge: a cautious route crossed an unchecked curb in Cebu, and an avoided corner was
still passed. Blocked target nodes are now dropped. (2) A route with nothing to warn about had an empty "Why?" list;
it now says "Everything we know about this way fits your limits." (3) `explainSegment` echoed the caller's `at`
inside `segment`.
*Measured* (golden fixtures cut from the 2026-12-12 Geofabrik extract, `pipeline/graph/fixture_routing.py`;
Node 24 on a Ryzen 5 5600 desktop; 40 seeded pairs × 4 profiles per area; each route call = best + shortest +
4 penalty rounds + baseline searches):
Malate–Ermita (1 tile, 3,357 edges): first route 84 ms cold (73 ms of it gzip decode and indexing), then median
**12 ms**, p95 58 ms, max 81 ms. 71 of 92 routed trips got three routes; median trip 1.49 km. Cebu (2 tiles,
3,459 edges): first 47 ms cold, then median **37 ms**, p95 87 ms, max 119 ms. 114 of 143 routed trips got three
routes. Across 280 golden routings with 7 profiles (both fixtures, `engine.test.ts`), no returned route has a
known-bad part, and no cautious route has an unchecked safety-critical part. The ARCHITECTURE §8 budget (first
route < 1.5 s on the 4×-throttled phone profile) still needs a check on real multi-tile city data in a browser;
planning/guidance should record that.
*Rejected.* OSRM / GraphHopper / Valhalla (no per-person hard limits or three-state data at query time, need a
server; ADR-1). Contraction hierarchies or CCH (preprocessing is fixed per metric; our metric changes per profile
and per avoid list). Plateau or via-node alternatives (need a reverse search and a full tree on every query; the
penalty method reuses the forward A* and is simpler to keep correct in a Web Worker). Excluding all unknowns in
cautious mode (refuses nearly every trip: even with only curbs safety-critical, cautious wheelchair already
failed 7 of 21 routable Malate–Ermita trips on unchecked curbs alone in the seeded exploration, 0 of 23 in Cebu). Showing fit score or confidence as numbers (non-negotiable #7).
*Sources (checked 2026-12-14).* Abraham, Delling, Goldberg, Werneck, "Alternative Routes in Road Networks" (SEA
2010; ACM JEA 18, 2013), https://www.microsoft.com/en-us/research/wp-content/uploads/2010/01/alternativeSea2010.pdf ·
Bader, Dees, Geisberger, Sanders, "Alternative Route Graphs in Road Networks" (TAPAS 2011; the penalty method),
https://publikationen.bibliothek.kit.edu/1000097648 and the precursor https://arxiv.org/abs/1002.4330 ·
Kobitzsch, Radermacher, Schieferdecker, "Evolution and Evaluation of the Penalty Method for Alternative Graphs"
(ATMOS 2013), https://drops.dagstuhl.de/opus/volltexte/2013/4247 · OSM wiki Key:kerb (raised > ~3 cm, lowered
≤ ~3 cm, flush ~0, `kerb:height`), https://wiki.openstreetmap.org/wiki/Key:kerb · curb, slope and width limits:
`src/profiles/standards.json` (BP 344 2024, MUTCD walking speeds).

## 2026-12-13

**graph pedestrian graph built and measured (2026-12-12 Geofabrik extract, `python -m graph build`, ~5 min on the
dev PC).** *Measured:* 1.47 M walkable ways → 2.43 M vertices, 2.94 M edges, 13.1 M shape points; **81.8 MB gzip
nationally** (budget 120), **largest tile 276 KB** (budget 400; router budget 300), **Metro Manila 6.0 MB** (budget
15, tiles touching the Metro Manila box), p95 tile 59 KB; 4,417 tiles; the TypeScript reference decoder reads the
largest tile in ~10 ms on desktop Node, and every one of the 92,717 ghost nodes stitches to its home tile.
`coverage.json` 616 KB (162 KB gzip): 920 cities/municipalities (17 Tier 1, 18 Tier 2) and 4,540 barangays.
*Decisions, each forced by a measurement or a check of the data:*
(1) **Adaptive tiles (ADR-3 amended).** The first build on a plain z12 grid gave a 751 KB tile in Tondo/Manila
(48 k edges in 9.7 km), so a z12 tile whose estimated size exceeds 280 KB is replaced by its four z13 children
(10 z12 tiles in Metro Manila, Baguio and Cagayan de Oro became 40 z13 tiles); `graph/tiles.json` lists what exists and tile paths are now
`graph/{z}/{x}/{y}.bin`. Rejected: lowering coordinate precision to 1e-6 (saves ~15 %, not enough, and loses
the cm precision ADR-3 promised); brotli (no `DecompressionStream` support in every target browser; would need a JS
decoder). (2) **Columnar varints, edges sorted by (way, seq)**: −22 % against interleaved records sorted by
from-node; node order stays Morton (ordering nodes by first use along ways was tried and was 8 % larger).
(3) **Files are gzip bodies** decoded with `DecompressionStream('gzip')`, because GitHub Pages does not compress
`application/octet-stream`; the decoder sniffs the gzip magic so a host that already removed it still works.
(4) **Trunk roads are walkable by default** (the spike excluded them unless tagged): in the Philippines they are the
national highways through every town; pedestrians are barred only from limited-access highways (RA 2000), which
OSM tags `motorway` or `motorroad=yes`, both excluded unless `foot=yes`. The OSM wiki access table could not be
fetched (connection refused), so this rests on the law and the tagging, not on the wiki. (5) **`access=private`
is excluded** unless foot is allowed, as in the OSRM and GraphHopper foot profiles; gated subdivisions are therefore
routable only where mappers added `foot=yes` (map may revisit with a "last mile" exception). (6) **Pedestrian and
footway areas are kept as their outlines** (`kind=area_outline`) so footways ending on a plaza stay connected;
crossing a plaza diagonally is not modelled. (7) **Inference rules** I1–I5 only (steps=no on non-steps ways,
medium; covered for corridors/indoor/tunnels, high; crossing type from the crossing node, high; road surface for an
untagged sidewalk, low; `est_width`, low); every other attribute stays unknown when untagged — no sidewalk, lighting,
width or incline defaults. (8) **Admin levels checked in the data:** 3 = regions, 6 = cities and municipalities (with
PSGC `ref` and `border_type`), 10 = barangays; level 7 is city council districts and 8/9 Manila districts and zones,
not used. Closed-way boundaries count only with a `ref` or `border_type` (city halls are mis-tagged
`admin_level=6`). OSM maps only 926 of 1,642 LGUs and ~5,000 of ~42,000 barangays as boundaries: coverage for the
rest is reported at the national level only. (9) **Tiers from the data:** Tier 1 = the 17 LGUs inside the Metro
Manila region relation; Tier 2 = `border_type=highly_urbanized_city` outside it (18, incl. Cebu, Davao, Iloilo,
Baguio, Bacolod, Cagayan de Oro). (10) **Text is NFC; orphan combining marks are dropped** (one street name began
with a stray Thai mark). *Measured coverage (share of road length with sidewalk known / walkable length with lit
known / checked):* Manila 41 % / 45 % / 0.48, Makati 47 % / 61 % / 0.64, Quezon City 37 % / 34 % / 0.44, Cebu City
7 % / 6 % / 0.28, Davao City 9 % / 4 % / 0.42, whole country 2 % / 2 % / 0.15; no city reaches "Well checked",
60 barangays do. Sources: `data/build/build-stats.json`, `data/build/graph-build.log`; spec `docs/graph-format.md`.

**account backend foundation: what was built, and the choices made on the way.** Schema for every ARCHITECTURE §4.3
table (Drizzle 0.45, forward-only SQL in `db/migrations/`), PostGIS 3.6, the three runtime roles with grants per
THREAT_MODEL §6.7, passkey auth (SimpleWebAuthn 14), recovery codes, RBAC, the append-only audit log, rate limits,
export and deletion, and the daily retention job. Applied on the Neon `dev` branch; tests run against it. Choices:

- **Rate-limit store: Postgres, not Vercel's WAF.** One fixed-window counter row per key and window, incremented by a
  single atomic `INSERT … ON CONFLICT DO UPDATE … RETURNING`, behind a per-instance in-memory pre-filter (A7). Keys are
  `HMAC(IP, daily salt)` or a user id; no raw IP is stored; rows older than 24 h go in the retention job. *Why:* the
  limits in THREAT_MODEL §6.4 need per-user, per-account and per-credential keys and 15 min to 24 h windows. Vercel WAF
  rate limiting on Hobby allows **one** rule per project, counting keys **IP and JA4 only**, windows **10 s–10 min**,
  fixed window (vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting, updated 2026-08-28); the `@vercel/firewall`
  SDK still needs a dashboard rule per limit. Postgres needs no account and is testable (`server/routes.test.ts`,
  `server/auth/flows.db.test.ts`). Fixed window instead of the "token bucket" ARCHITECTURE named: simpler, exact
  "N per period" semantics; the worst case is 2x a limit across a window edge, acceptable for these numbers.
  *Later, optional:* the maintainer may add the single Hobby WAF rule as a coarse per-IP backstop on `/api/*` (dashboard
  action). *Rejected:* Upstash Redis (new account), Vercel KV (retired into Marketplace Redis, same account issue).
- **One Vercel Function for the whole API** (`api/[...path].ts` + `server/http/router.ts`), plus `api/health.ts`.
  *Why:* the Hobby plan has a per-deployment function cap (12, per the Vercel error message reported on
  community.vercel.com), and LANDAS will have 40+ endpoints. Every route declares a policy (`public`, `user`, `role`,
  `cron`; `fresh` = passkey assertion ≤ 5 min); a test fails the build when a route has none and checks every
  non-public route refuses an anonymous call (THREAT_MODEL A4). *To confirm at the first preview deploy:* that Vercel's
  zero-config builder serves `[...path]` for a Vite project. If it does not, add the rewrite
  `{ "source": "/api/:path*", "destination": "/api/[...path]" }` before the SPA rewrite in `vercel.json`.
- **`auth_challenges` table** (not in §4.3): WebAuthn challenges and the Android one-time code live server-side and
  are single-use (deleted as they are read), because §6.2 allows no cookie but the session cookie.
- **Recovery codes are code-only** (no handle to type): 10 codes of 130 bits, Crockford base32 shown as 4-character
  groups on two fixed lines; typing forgives case, spaces, dashes and I/L/O. Limits: 10 tries an hour per address for
  every try, 5 an hour per account once a code matches. A used code ends every session and Hatid share, and the new
  session can only add a passkey (`sessions.recovery`). *Why:* handles are random pseudonyms nobody remembers; with
  130-bit codes guessing is not a threat, so the per-address limit carries the brute-force defence.
- **Deleting an account deletes the user row at once**, not after a 7-day undo window (THREAT_MODEL §5.2 said
  "within 7 days"). *Why:* deletion revokes every passkey, session and recovery code first, so nobody could ever use an
  undo window. Verified reports stay with `reporter_id` and the note cleared; unverified reports, votes, photos (rows
  and Blob objects), roles, shares and challenges are deleted; mapathon audits are unlinked. The response lists what
  was kept and why. Database backups (Neon restore window) are disclosed in that list.
- **Audit log:** no foreign key to `users`; a walker's own actions are written with `actor_id` null, so deleting an
  account never needs to touch the append-only table. `app_rw` has INSERT only; triggers reject UPDATE, DELETE and
  TRUNCATE for **every** role (owner included, tested) and fill a SHA-256 hash chain (`prev_hash`, `hash`) under an
  advisory lock. Admin reads go through `audit_log_page()` and `audit_log_verify()` (definer-rights functions), so
  `app_rw` never gets SELECT on the table. Pruning after 2 years needs an owner-role function; not needed until 2028.
- **Sessions:** cookie `__Host-landas_sid` (Secure, HttpOnly, SameSite=Lax, Path=/), SHA-256 of a 256-bit id stored.
  Walkers 30 days sliding (touched at most hourly); anyone holding a role: 12 h absolute, 30 min idle. A role grant or
  revoke ends the target's sessions (id rotation, C7). The Android app's bearer token is the same session row with
  `kind = 'native'`; `Authorization: Bearer` requests skip the Origin check (not an ambient credential).
- **CSRF:** every non-GET request needs an `Origin` in `APP_ORIGINS` (plus the deployment's own `VERCEL_URL`,
  `VERCEL_BRANCH_URL` and `VERCEL_PROJECT_PRODUCTION_URL`) and `Content-Type: application/json`. The WebAuthn RP ID
  is the hostname of that allowed origin.
- **Server text comes from `messages/en.json` directly**, not from the compiled Paraglide module: `npm run build`
  (the Paraglide Vite plugin) rewrites `src/i18n/paraglide/messages.js` into `virtual:` stubs that only the browser
  bundle resolves, which would break any server import of it on Vercel.
- **Local stand-in for Vercel** (`npm run serve:local`, `server/dev/serve.ts`): serves `dist/` with the `vercel.json`
  headers and the API through the same dispatcher. Playwright now uses it instead of `vite preview`. It honours a
  test-only `x-test-client-ip` header so e2e runs do not share rate-limit buckets; it is never deployed.
- **Runtime roles are created by SQL** (`db/migrations/0000_…`, NOLOGIN), then `npm run db:roles` gives each a
  random password and writes `DATABASE_URL_APP` / `_CONSOLE` (pooled host) and `DATABASE_URL_SNAPSHOT` (direct host)
  into the env file (names printed, never values). `server/db.ts` no longer falls back to `DATABASE_URL` (the maintainer).
  `console_ro` reads only `jurisdictions` until console adds the k ≥ 5 views (done 2026-12-20, migration 0009); `snapshot_ro` has nothing yet.

**Applied where:** Neon `dev` only. **Not done, for the maintainer:** the `preview` branch (unable to fetch the
preview owner string: `neonctl` via unpinned `npx` was refused by the sandbox, and Vercel keeps Preview values
write-only). To apply it: put the preview owner (direct) and pooled strings into two env vars, then
`npm run db:migrate -- --url-env <OWNER_VAR>` and
`npm run db:roles -- --owner-env <OWNER_VAR> --pooled-env <POOLED_VAR> --out <file outside git>`, and copy the five
names from that file into Vercel **Preview** env. **Production** needs the same three steps on the `production`
branch, then these names in Vercel Production env: `DATABASE_URL_APP`, `DATABASE_URL_CONSOLE`, `AUTH_SECRET`,
`CRON_SECRET`, `APP_ORIGINS` (the production origin, e.g. `https://landas2.vercel.app`); `DATABASE_URL_SNAPSHOT` goes
to the GitHub Actions `production` environment, not Vercel. Also: a daily Vercel cron entry
`{ "path": "/api/cron/retention", "schedule": "0 19 * * *" }` (03:00 Manila) in `vercel.json`, and the GitHub Actions
fallback calling the same URL with `Authorization: Bearer $CRON_SECRET`.

**Mascot: the maintainer picks the Blender render over the vector drawing (decision 2026-12-13, supersedes the vector mascot
pick).** Direction: the *feel* of the Thocci sleepy cat, matched in feel only, with the turtle kept fully original.
That means one chunky, rounded, simple blob that reads from its silhouette alone, almost no detail, tiny closed sleepy
eyes, and a small quiet presence (resting, a little "z z z", gentle reactions). The 3D model is simplified into a chubby
turtle with a big soft shell (few or no plate lines), a small round head and stubby flippers, with a soft **matte**
finish (not glossy), keeping the 2.5D volume and soft shadow. *Trade-offs are solved, not dropped:* one render per theme
(light, dark, low glare); short rendered frame loops for blink, breathe, nod and sleeping; WebP/AVIF with PNG fallback;
a light live 3D model only if measured worth it; a simple drawing only for 16-24 px. Use the approved matte renders for the logo, the animations and the 2.5D icon masters. Keep the 16 and 24 px glyphs and the map sprites flat. Preserve the superseded vector files as design references.

**Icon set: our own flat glyphs, one drawing for three renders, and the map sprite built as composable SDF images
.** All 67 glyphs in the manifest are drawn from scratch on one 24 grid (`pipeline/brand/icons-def.mjs`), chunky
and rounded (2 px round stroke, radius 3 outer corners, at most four details) so they sit beside the matte pawikan;
DESIGN §6 named Tabler as the base set, but one hand for every LANDAS glyph keeps the set consistent, needs no
dependency, and Tabler stays available for anything outside the manifest. The 16 px master is the same drawing at
stroke 2.4 with the parts marked `x16` dropped, instead of a second hand-drawn set, so the two sizes can never drift.
The map sprite is SDF (tinted per theme by the style, one sheet for light, dark and low glare); places and reports are
two-colour, so they are composed from layers with identical layout (plate + glyph + state badge; triangle + category
glyph), drawn with `icon-allow-overlap` on the upper layers so they always appear together. The sheets are written by a
small in-repo PNG encoder (adaptive filters, zlib 9) after Chromium rasterises the SVGs: 32 KB for both PNGs against the
40 KB budget, with no new dependency. Accessible names live in `messages/en.json` as `app_icon_<id>_aria` (VOICE §13.1:
area `app`, element `aria`). The 19 icons DESIGN §6 gives a 2.5D master are marked "pending-round-3" for icon masters.
*Rejected:* spritezero or spreet (a native or Rust tool for 35 images we can rasterise with Playwright, already a dev
dependency); non-SDF colour plates (three themes would triple the sheet past the budget); a merged single-image
plate-with-glyph SDF (one tint only, so the glyph would have to be a cut-out showing the land through it). Sources:
MapLibre style spec `sprite` and symbol `icon-color` (SDF only) https://maplibre.org/maplibre-style-spec/sprite/ ,
https://maplibre.org/maplibre-style-spec/layers/#symbol ; SDF encoding as read by the `symbol_sdf` shader (edge 0.75,
SDF_PX 8) in maplibre-gl-js `src/shaders/symbol_sdf.fragment.glsl`; Felzenszwalb and Huttenlocher, "Distance
Transforms of Sampled Functions" (2012).

**Mascot round 2: layered vector wins over the Blender render.** Five 2.5D drafts were made both ways from
scripts (`pipeline/brand/`): headless Blender 5.2 Cycles renders (isolated profile, 12 to 15 s and 158 to 173 KB per
512 px PNG, one per theme) and layered SVG gradients (1.1 KB gzip per pose, one file for all themes). *Choice:* the
resting three-quarter turtle (V1 Pahinga) as the character and the heading-up-right drawing (V3 Lakad) as the app
icon, both as **layered vector**. *Why:* calmer (the render reads as a glossy vinyl toy), themes through `--pw-*`
tokens, crisp at any density, animatable by part for animation, and about 150 times smaller. Below 24 px a two-tone 16 px
drawing is used (documented exception). The Blender script stays as the lighting reference. Licence corrected to CC BY
4.0 in DESIGN §15. *Sources:* Microsoft Design on Fluent emoji gradients (2024-02-13), Apple HIG app icons, web.dev
maskable icons, Aragones et al. 2022 field guide; detail in `docs/brand/mascot/README.md`. *Rejected:* the Blender
raster as the shipping format (size, per-theme files, no part animation), V2 Bato (drifts to a land tortoise).

**Voice guide adopted: open questions resolved.** (1) The Ligtas gloss is **"night walking"**, not
"night mode": the brief names the profile "Ligtas (Night Walking)" (§0.2) and "Night Mode" is the separate automatic
dark-hours weighting, so SPEC constraint 8 and VOICE.md are corrected. (2) Route name "Safest" becomes **"Easiest"**
(LANDAS never claims safety, G1); the specimen fix goes to map. (3) Distances are **rounded meters**, not steps (step
length varies by person); steps only count stairs; the `landas-plain-copy` skill is updated. (4) **American spelling**
(meters, curb, color) and **"elevator"**, not "lift", matching Philippine usage. (5) The coverage page is titled "How
well areas are checked". (6) Lead times (8 s / 30 s), the 2-minute reassurance prompt (Blind & Low Vision only) and the
Hatid viewer's 2/5-minute steps stay provisional until the persona walkthroughs. (7) The plain-language test,
translator notes and format helpers are added to map's acceptance. Thin sources (UN term tables, VERA Files guide)
are flagged in VOICE.md for the walkthrough interviewers.

**Spike results: graph size and OSM coverage, measured on the 2026-12-13 Geofabrik extract (617 MB).**
*Graph:* 1.47 M walkable ways contract to 2.37 M vertices, 2.86 M edges, 17.4 M shape points, ~123 MB raw nationally;
Metro Manila ~9 MB raw. *Decision:* ship the whole national graph as z12 tiles on Pages; the per-area-pack fallback
in ARCHITECTURE §7 is not needed. Budgets for graph: ≤ 120 MB compressed nationally, ≤ 400 KB per tile, Metro Manila ≤ 15 MB.
*Coverage* (share of roads with any sidewalk key / ways lit / footways with surface / crossings with tactile paving):
Metro Manila 18.2% / 14.2% / 22.8% / 0.34; Davao core 13.7% / 6.8% / 43.2% / 0.01; Iloilo City 12.3% / 10.6% / 10.7% / 0.08;
Cebu metro 6.6% / 3.5% / 26.3% / 0.06; Baguio 3.9% / 1.6% / 48.9% / 0.03; whole country 3.7% / 2.9% / 25.1% / 0.18.
Elevators tagged: 266 nationally (154 in Metro Manila). *Consequences:* (1) three-state attributes are essential:
"not checked yet" is the normal case outside Manila, so the UI must make "unknown" calm, not alarming (DESIGN Habi
"bare" state); (2) the Ligtas night mode cannot lean on `lit` outside Metro Manila; it uses road class, open
businesses and community checks as proxies and says plainly when lighting is unknown; (3) Tagapagmapa (community
checks) is a core feature, not an extra, for Tier 2 cities; (4) step-free routing defaults to avoiding *known* steps
and flags unknown kerbs at crossings rather than refusing routes. These numbers agree with track B's Overpass sample
(Manila corridors higher because they were chosen corridors). Sources: `data/build/coverage-spike.json`,
`data/build/graph-spike.log` (regenerate with `pipeline/spike_coverage.py` and `pipeline/spike_graph_size.py`).

**Mascot and icons go 2.5D (owner feedback on round-1 drafts, brief §0.16 updated 2026-12-13).** Flat single-colour
silhouettes are rejected. The style is soft volume like modern 3D-style icons: gentle gradients, highlights on the
shell and head, subtle shading and rim light, a soft contact shadow, a friendly three-quarter view, keeping round 1's
calm, sleepy, rounded feel. *Plan.* Keep the first round of flat studies. Compare isolated headless Blender 5.2 renders with layered gradient vector drawings at 16 px,
app-icon and marker sizes. Use the selected style for the logo, icons and animation. Icons
keep a simplified 16 px variant for legibility. No paid key or account needed so far. art research was stopped at the usage
limit and must be restarted.

**Design direction "Habi" (weave) accepted (design, `DESIGN.md`, specimen in `docs/design/`).** Streets are drawn
like a woven banig. *Woven in* (fits you), *barred* (blocks you) and *bare* (not checked) give the three states their
own pattern, width, icon and words, not just colour, on a calm pale ground in natural-dye colours (tayum indigo
`#075E80`, achuete, luyang turmeric, ash). Atkinson Hyperlegible Next (OFL, 53 KB variable) with 18 px body text;
targets 48/56/72 px; Tabler icons (MIT) plus a custom kit sharing the mascot's corner rule. *Verified
in a real browser:* 0 contrast failures over 170 text elements per theme (light, dark, low glare). State colours
stay at ΔE ≥ 28 under full-strength protanopia, deuteranopia and tritanopia (Machado 2009); a first green-teal "fits"
collapsed to ΔE 6 against "unknown" and was replaced. 30 % text expansion holds at 360 px. *Visual review:* looked at
the phone map-home and route-choice screenshots. Each has one primary action, a plain reason per route, "Well checked"
instead of numbers, details behind "Why this route?" and a pattern-coded legend. The calm, uncluttered bar is met.
*Design decisions:* (1) **Ligtas** is the night-walking routing mode, glossed "Ligtas
(night walking)"; the display theme stays "Low glare", a separate setting. (2) Fonts are self-hosted woff2 subsets
from the scaffold on (map owns them), and the pipeline normalises names to NFC because the subsets lack combining
accents (added to graph/search). (3) The **turtle stays off the map** in v1.0: a decorative marker could be mistaken for
a place or a hazard, which is unsafe for this audience. The maintainer's "readable at map-marker size" is still tested at
marker scale in mascot sketches and met by the 16 px icon and notification sizes. If the maintainer wants a turtle "you are here"
marker, that is a small later change. (4) Mascot and logo artwork licence: **CC BY 4.0**, like the docs, recorded by
mascot sketches/logo. Code stays AGPL and data ODbL. *Rejected:* the white-map-and-blue-route look, neon dashboards and
postcard-Philippine clichés (per the direction).

**Mascot, logo and brand feel (owner direction, brief §0.16, 2026-12-13).** The mascot is an original sea turtle,
the walker's calm guide. It matches the *feeling* of Thocci's sleepy cat (soft flat silhouette, tiny closed eyes, small
gentle animations in an airy UI) and copies none of its design. It appears on the app icon and logo, splash/loading,
empty states, onboarding, arrival, and as the plain-words guide in the "Why?" panel. It stays out of the way during
navigation. *Applied:* the design incorporates the brand feel into DESIGN.md: a
mascot section with personality, shape language shared with icons, colour tokens, a placement map, motion rules and a
reduced-motion/CPU budget, plus an icon-set spec. *Tasks added:* mascot research, five or more original drafts,
pick and refine, with a drafts page kept in the repo for the maintainer; logo and app icons; animations and the
`<Turtle>` component; matching icon set and map sprites. The screens that use them wait for them: map home waits for icons, onboarding/profiles and
plan for the mascot, offline/PWA for the icons. Onboarding, which no task owned, is now part of profiles. *Tools:* the
mascot, logo and icons are **hand-built SVG**: crisp at 16 px and as a map marker, a few KB, themeable with design
tokens. Playwright renders and screenshots drafts at real sizes, and
`sharp` (already in the toolchain) makes the PNG icons from a script so they are reproducible. Animations use CSS
keyframes on SVG groups (transform and opacity only, GPU-cheap, reduced-motion still poses). *Rejected:* Rive and Lottie (their runtimes add roughly 60–150 KB
to every page on a mid-range phone for effects CSS can do); raster image generation (none is wired; raster output cannot
scale to a 16 px icon or take tokens); 3D tools (Sculta, Blender), which are wrong for a flat 2D brand.

**"Calm, simple and human, not technical" is binding ( brief §0.1 #7 and Standing Rule 11, 2026-12-13).**
Walker screens show only what is needed now, in plain words, with details behind "Why?" or "More info". No stats,
scores, percentages, timestamps, IDs, data-source names or technical terms. The console shows only numbers an officer
acts on, each explained. Five-second test per screen; reviews and walkthroughs treat clutter and jargon as bugs.
*Applied:* The specification has new constraint 12 and new **AC30**, a testable
plain-language bar: an automated banned-terms scan of rendered walker text and voice prompts, at most one primary
action per main screen, details behind Why?/More info, a five-second test recorded in every walkthrough. AC3 now uses
plain coverage words ("Well checked / Partly checked / Not checked yet") instead of tiers and confidence levels. AC6
route cards show a plain name, time, distance and one headline reason; the passability summary and certainty sit
behind "Why?". The fit score stays internal for ranking. Every UI task (map, profiles–trust) now covers AC30 with the
same acceptance line. Every review and walkthrough task (review, polish, tests, first walkthrough, second walkthrough, release evidence) treats clutter and
jargon as bugs. The design now includes the principle, a disclosure pattern,
coverage wording and a banned-words list. *Added:* Review of plain-language and UX writing guidance. The writing guide in `docs/VOICE.md` (voice and tone, say-this-not-that,
errors, empty states, emergencies, brand-name glosses, voice-prompt wording) plus the banned-terms list the AC30 test
uses; the first UI tasks wait for it. *Rejected:* a confidence percentage or score badge anywhere on walker screens.
Honesty about data (constraint 9) is kept through plain words instead.

**Threat model adopted (threat analysis, `docs/THREAT_MODEL.md`, ~55 threats, acceptance-blocking ones marked B).** All 12
recommended architecture changes accepted and written into `ARCHITECTURE.md` §11. Main ones: console reads only a
daily k ≥ 5 aggregate; trip-trace tables lose user ids; one DB connection string per Postgres role; a signed data
manifest that the app verifies before use; Android sign-in through a browser tab and App Link, because passkeys cannot
work inside the Capacitor WebView. **Fixed at once:** the deploy workflow could have let a fork pull request whose
branch is named `main` trigger a production deploy of its own code with the Vercel token. Production now requires a
push-triggered CI run on this repository; actions are pinned by commit, the Vercel CLI by version (69.1.0), and the
token is absent from the build step. Verified with actionlint. The repo is still private, so the hole was never open
to the public. *Rejected:* nothing. Each change costs little now and much later. Owner questions (data controller
and DPO names for the privacy notice; NPC registration; legal duties for illegal uploads) are listed under "Needs the
owner". None of them blocks building.

**English only for v1.0 (decision, brief §0.1 #5 and §0.15 updated 2026-12-13; supersedes every bilingual
entry below).** All sentences, instructions, labels, voice guidance and docs are plain English. Filipino feature names
stay as brand names, always with a short English explanation where they appear: LANDAS, Hatid (safe-walk sharing),
Ligtas (night mode), Tagapagmapa (community mappers). *Kept:* Paraglide message files (`messages/en.json`) and a lint
rule against hardcoded UI text, so Filipino or another language is a file later, not a rewrite; search still indexes
`name:tl`/`alt_name` plus Filipino place-word synonyms (palengke, barangay hall, simbahan). *Changed:* constraint 8,
AC4, AC11, AC24, AC29 and the open question in `SPEC.md`; the i18n, voice, guidance and search rows in
`ARCHITECTURE.md`; tasks profiles, search, guidance, Android, trust and first review. *Impact:* the "recorded clip" rung of the voice ladder becomes feasible
without volunteers. Openly licensed English TTS voices exist, so guidance builds an English clip pack from one and logs
its licence. That gives guidance a voice on phones with no working device voice. *Superseded:* the "no free
redistributable Filipino TTS" constraint and the Taglish register setting.

**Architecture set ( `ARCHITECTURE.md`).** Static-first: map, routing, search, guidance and offline run in the
browser from static files and never depend on the backend (ADR-1). Static data goes to **GitHub Pages of this repo**
via `actions/deploy-pages` (no second repo, no data in git; CORS and ranges measured) (ADR-2). Basemap = Protomaps PH
z0–14, **311 MB measured** (z0–15 would be 740 MB; overzoom instead). Routing graph = z12 binary tiles with explicit
unknowns, A* in a Web Worker (ADR-3). Profiles/standards as data (ADR-4). Privacy boundaries: profiles and trips
on-device, Hatid E2E, console k ≥ 5 only, append-only audit log (ADR-5). Versions checked on npm today (MapLibre 6.22,
React 19.3, Vite 8.4, Paraglide 3.5, SimpleWebAuthn 14, Capacitor 9, Drizzle 0.45). Hatid overdue timing uses Vercel
Workflow durable sleep plus a 10-minute GitHub Actions sweep because Vercel Hobby cron is daily-only. *Rejected:* a
separate data repo (needless; Pages on this repo works), committing data to git (bloat, 100 MB file cap), Vercel Blob
for tiles (1 GB / transfer caps), Redis for rate limits (needs an account; Postgres token bucket instead), storing
mobility profiles server-side in v1.0 (sensitive PI; on-device + file export instead).

**Implementation order.** Start with the data
pipeline and backend foundation first, then the real map, routing, profiles and search, then plan → guidance →
offline, then reports, stations, Hatid, console, community, Android, non-visual twin, trust pages. Milestone persona
walkthroughs (first walkthrough, second walkthrough) and research scans (first review, second review) per Standing Rules 5 and 8; release evidence with the
Google Maps head-to-head.

**Research concluded (four tracks, ~250 sources; synthesis in `docs/RESEARCH.md`). Decisions taken from it:**
- *Three-state data (known-ok / known-bad / unknown) with a "when data is missing" setting.* Wheelchair routers lose
  to Google Maps when they treat missing tags as barriers (Tannert et al., INTERACT 2019); OSM sidewalk tags cover only
  36–67 % of roads in Manila corridors and 2–12 % in Tier 2 cities (measured). *Rejected:* treating unknown as bad
  (imaginary barriers) or as good (strands wheelchair users).
- *Standards as versioned data (`bp344_2024`, `bp344_1983`, `ada_2010`), every limit labelled with its source.* The
  2024 amended IRR (ramps 1:20, walkways 1500 mm) replaces the brief's 1:12 / 1.20 m (NCDA text rendition). *Rejected:*
  hard-coding one number as "the PH standard".
- *Basemap = Protomaps daily build cut to the Philippines at z0–14 (311 MB, measured), overzoomed above; our own
  Planetiler pedestrian layer on top.* *Rejected:* building the basemap ourselves (slower, no gain), Protomaps' schema
  for pedestrian detail (has no kerb/incline/surface/lit), raster tiles, OSM's tile server (forbids offline).
- *Static data on a GitHub Pages data repo* (ranges + CORS measured; ≤ 1 GB); app on Vercel. *Rejected:* GitHub
  Releases (no CORS), Vercel static/Blob for GB files (100 MB / 1 GB caps).
- *Routing = custom tiled graph + A* in a Web Worker, same code online and offline; Valhalla only as a CI oracle.*
  *Rejected:* OSRM (costs baked at build), Valhalla/GraphHopper servers (not free to host), contraction hierarchies
  (cannot apply per-person limits; OsmAnd reached the same conclusion).
- *Search = static sharded index from OSM + PSGC names, per-area packs for offline.* *Rejected:* public Nominatim
  (bans autocomplete), self-hosted Photon (95 GB index).
- *PWA for screen-on guidance + Capacitor Android build for screen-off pocket mode (APK on GitHub Releases).* W3C
  Geolocation only serves visible documents. *Rejected:* TWA as the answer (same Chrome rule), Transistorsoft plugin
  (paid release licence).
- *Voice ladder: device speech after a voice test → recorded clips → earcons/haptics/text; register is a setting.* No
  free redistributable Filipino TTS exists (Piper none, MMS non-commercial). *Rejected:* Google Cloud TTS (billing).
- *Front end = Vite + React 19 SPA, vite-plugin-pwa (injectManifest), Paraglide compile-time i18n* (a missing
  Filipino string fails the build). *Rejected:* Next.js for the app (unused SSR weight, third-party SW plugin).
- *Licences: code AGPL-3.0-or-later; derived data ODbL-1.0; recorded voice CC0-1.0; docs CC BY 4.0.* AGPL keeps
  hosted forks (including LGU deployments) open, the norm for civic platforms. *Rejected:* MIT/Apache (allows closed
  hosted forks).
- *Rain = Open-Meteo via our backend (cached coarse grid); official PAGASA warnings = moderator override + link-out.*
  PAGASA has no open feed; the WMO CAP feed has been dead since 2019. *Rejected:* scraping PAGASA/panahon.
- *Flood = NOAH 5/25/100-year susceptibility (ODbL mirror), clearly labelled "modelled, not current water level"*;
  live floods come from reports.
- *Transit = stop/station awareness only; curated LRT-1/LRT-2/MRT-3 dataset; lift status manual with "last
  confirmed" dates.* *Rejected:* DOTC/Sakay GTFS (revocable licence, 2013 data).
- *Mobility profiles on-device by default* (health data under RA 10173 §3(l)); *console cells need ≥ 5 distinct
  reporters; trips and Hatid never enter the console.*

**Neon wired up: three branches, one per environment; PostGIS on.** The maintainer created Neon project
`frosty-wind-97575905` (Singapore, Postgres 18.7, database `neondb`). Branches: `production` (default, used only by
Vercel Production), `preview` (Vercel Preview deploys) and `dev` (local development and tests), so test deploys and
local work never touch real data. Connection strings went from the Neon CLI straight into Vercel env vars
(`DATABASE_URL` pooled, `DATABASE_URL_UNPOOLED` direct; Production/Preview stored as write-only secrets) and reach
local dev through `vercel env pull`; they were never printed or pasted. PostGIS 3.6.4 enabled on all three branches
(migrations also run `CREATE EXTENSION IF NOT EXISTS postgis`). Neon CLI (`neonctl`, via npx) signed in by the
owner's browser click; its login lives in the git-ignored `apps/landas2/.neon/`. *Rejected:* the Neon MCP connector
(needs its own OAuth in a separate client and a session restart; the CLI does the same work), the Neon–Vercel integration
(adds a Marketplace link we don't need; env vars are already set per environment).

**Community backend: Vercel Functions (Singapore `sin1`) + Neon Postgres/PostGIS Free (Singapore), signed up
directly by the maintainer; photos on Vercel Blob; Hatid positions end-to-end encrypted.** From research track D
(`docs/research/D-community-backend.md`, ~56 sources). Why Neon: PostGIS on the free plan (needed for proximity-checked
confirmations, nearest-segment snapping and k-anonymous grid aggregation in SQL), Singapore region, compute suspends
but the project is never paused, plain Postgres (portable). Direct sign-up rather than the Vercel Marketplace button:
Neon's own docs say the Marketplace install creates a Neon org that cannot be transferred out and is deleted on
uninstall. Hatid: the phone encrypts each position with AES-GCM; the key exists only in the contact link's URL
fragment, which browsers never send to servers, so the server stores ~130-character ciphertext it cannot read —
"no role can browse live sessions" holds by construction, not by policy. Overdue/arrival alerts via Web Push (VAPID
keys we generate, no account) triggered by delayed messages, with a GitHub Actions sweep as backup. Nostr ephemeral
events carry the same ciphertext as a no-server fallback transport (measured: 4 of 11 public relays accept and deliver
kind 20000 without auth). Sign-in: passkeys (no email/SMS provider needed); staff enrolled by invite code.
*Rejected:* Supabase as primary (free projects pause after one week idle; kept as the swap target — same SQL),
Cloudflare D1/Workers (no PostGIS, rewrite), Firebase (no Functions/Storage on the free plan, lock-in), Prisma Postgres
(200k ops/month), reports on Nostr (public and permanent, RA 10173 erasure impossible), plaintext positions in any
database (admins could read them), a Blob-JSON "demo mode" datastore (2,000 writes/month; not built since the maintainer
offered the sign-up). *Risks logged:* Neon's 100 CU-hours/month (monitored; Hatid can switch to Nostr transport),
Vercel Hobby "non-commercial" wording for LGU use (owner contact with Vercel later).

**Backend may use a free database service the maintainer signs up for.** Decision: don't limit the backend to
"no new account"; if a free service (e.g. Supabase, Neon) is better, pick the best and tell the maintainer exactly what
to create and connect. Research track D now compares free tiers on equal terms and ends with exact deployment
steps. Paid plans stay out.

**Deploys: Vercel, CI-gated, from GitHub Actions only.** The maintainer logged in to Vercel (afkden) and set
`VERCEL_TOKEN`. Project `afkdens-projects/landas2` is linked; `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID` are repo
secrets. `vercel link` also connected the repo for Vercel's own Git auto-deploys; those are turned off
(`vercel.json` → `git.deploymentEnabled: false`) because they would ship to production before CI passes.
`deploy.yml` builds with `vercel build` and deploys the exact commit CI tested (`workflow_run.head_sha`), not the
latest `main`; it skips cleanly until the app has a `package.json`. *Rejected:* Vercel Git integration alone (no
CI gate); deploying `main` HEAD after CI (races with later pushes). This supersedes the GitHub Pages plan for the
app itself; GitHub Pages remains the candidate host for large static map/graph data (track C: Vercel Hobby caps
uploads at 100 MB, GitHub Pages serves ranges with CORS).

**Project rules and deployment constraints.** Three adjustments:
1. *Deployment:* the maintainer allowed Vercel, but this machine has no Vercel login and creating a token is signing in
   (reserved). So the app is built static-first and deployed to **GitHub Pages** (free for public repos, no new
   account), with Vercel config kept ready for when the maintainer adds a `VERCEL_TOKEN`. Logged under "Pre-release checks".
2. Check for new data sources, tools and licensing changes at every milestone.
3. *Keep improving after v1.0:* persona walkthroughs are tasks in the graph after each milestone, and an
   improvements backlog (`docs/IMPROVEMENTS.md`) is kept and worked from after release.
Nothing already built conflicted (only the spec and research had started).

**Full redo; the first build is archived, not continued.** The maintainer's brief (section 0) and the first build's
own independent review (`apps/landas/docs/REVIEW.md`) show why: a drawn backdrop instead of a map for most of the
build, a 54-node hand-typed network, a service worker that was never registered, offline pins never synced, no
voice clips, no blur model on disk, draft pin coordinates exposed publicly, and a dev-server loop that stopped the
page from loading at all while the review still marked most criteria "Met". *Done here:* `apps/landas` archived with
`archive-app --purge-deps`; GitHub `afkDen/landas` archived (read-only, reversible). Nothing from its code, plans or
development plan is reused.

**What the first build teaches this one (turned into rules):**
1. Map and real-data pipeline are the first tasks, before any feature.
2. A criterion is met only when seen in a browser at phone and desktop size, with evidence saved (SPEC AC27).
3. Exclude local tooling and generated indexes from the development server watch list.
4. Anything that must be "registered", "bundled" or "on disk" (service worker, icons, voice, models, data) gets its
   own verification line, not an assumption.
5. Public endpoints are reviewed for what they leak (draft pins), not only for what they return.
6. Hardcoded English and sub-44 px targets are checked automatically, not found by a reviewer at the end.

**Profile `balanced-saas`, plus a threat model and a security audit.** The profile fits a production web app;
LANDAS holds location data and runs a safety feature (Hatid), so the maintainer adds the security stages of
`hardened-prod` without its stricter Lighthouse SEO gate. *Rejected:* `hardened-prod` (drops the art-direction
stage, which this app needs for its calm feel), `craft-max` (motion-first, wrong priority).

**SPEC rewritten from the brief into 28 testable criteria.** The brief's 17 were merged and split so each can be
demonstrated on its own; added: OSM contribution export (AC19), rest stops and transit stops (AC22), measured
performance on a throttled phone (AC26), open-source deliverables (AC28). Numbers remain starting targets.

## Pre-release checks

- **Privacy notice details (before public launch, not blocking the build):** who is named as the personal information
  controller and the data protection officer (RA 10173 requires both); whether LANDAS must register with the NPC; who
  handles illegal-content reports in photo uploads. trust drafts the notice with placeholders clearly marked for these.
- **Optional cleanup:** a harmless test variable `LANDAS_TEST_VAR` (value "hello") is left in the Vercel project's
  Development env; the Vercel CLI refuses to delete variables without interactive approval. Delete it in the Vercel
  dashboard → landas2 → Settings → Environment Variables whenever convenient.
- ~~Vercel token~~ — done by the maintainer on 2026-12-13.
- ~~**Neon sign-up**~~ — done by the maintainer on 2026-12-13; wired up during review. Original steps: neon.com → Sign up with GitHub (afkDen) → Free plan → project `landas2`, region
  AWS Asia Pacific (Singapore), database `landas`, leave PostGIS/Auth/Realtime off. From Connect, put the pooled
Store local settings in the ignored .env.local file. Set deployment secrets separately in Vercel and configure the read-only DATABASE_URL_SNAPSHOT role for GitHub Actions.
  syncs them to the app and to Vercel. If a card is requested, stop and tell the maintainer.
