# LANDAS audit at the second milestone

Written 16 December 2026. This audit checks every route, feature, map layer, data source and open piece of work against real use, compares LANDAS with leading products, and reviews the Papel visual system and the sea-turtle mascot. It feeds [the roadmap](../ROADMAP.md). It does not repeat the earlier research. Read [the research synthesis](../RESEARCH.md), [tracks A to D](.), the [first milestone scan](scan-m1.md) and the [first walkthroughs](../walkthroughs/m1/README.md) for the background.

## 1. Decision questions

1. Which parts of LANDAS work end to end with real data today, and which only look finished?
2. What stops a stranger using the production site on a real phone this week?
3. What do strong products do better for these walkers, and what is worth learning without copying?
4. Does the visual system and the mascot carry the product, or do they hold it back?
5. In what order should the remaining work go to reach a genuine release?

## 2. How this was checked

- **Local run.** I built the app (`npx vite build --outDir dist-audit`) and served it with the local server on port 4184, which uses the local pipeline output and the dev database. The server and build folder are removed.
- **Browser.** Chromium through Playwright, reduced motion on. Every route was opened at phone 390×844 (touch), tablet 820×1180 and desktop 1440×900: 29 URLs × 3 sizes. Page text, overflow, console errors and failed requests were recorded for each. A second script walked a real trip (search, plan, route cards, why this route, view walk, start directions with simulated GPS positions).
- **Screenshots.** JPEG at quality 70 in [audit-m2/](audit-m2/). Route captures are named `<size>-<route>.jpg`; the trip walk is `flow-<size>-<step>.jpg`; the live production check is `prod-phone-map-manila.jpg`.
- **Production, read only.** I fetched pages and public API URLs on `https://landas2.vercel.app` and the published data on `https://afkden.github.io/landas2/` with GET requests on 16 December 2026. I did not sign up or write anything.
- **Time of day matters.** The captures were taken at about 19:40 Manila time, so the Night display theme (automatic after sunset) is active in my screenshots. Light-theme comparisons come from the existing [atlas evidence](../evidence/atlas/home/home-desktop-light.png).
- **Not verifiable here.** Anything behind a passkey (sign-in, account, export, delete, sending a pin, staff status updates), real devices, real speech output, TalkBack and NVDA, Android install, and field walks. These are marked as such below and never counted as verified.

## 3. Findings that matter most

| # | Finding | Evidence | Fact or opinion |
|---|---|---|---|
| 1 | **The production backend is not working.** `/api/me`, `/api/weather` and `/api/reports?cell=1` return HTTP 500 `FUNCTION_INVOCATION_FAILED`. `/api/stations/<slug>/status` returns a platform 404. `/api/health` returns 200. A phone that opens the live site sees a failing sign-in and an elevator panel that says "We can't check elevators right now." | curl on 16 Dec 2026; browser console on the live site shows `500 /api/me` and `404 /api/stations/lrt1-fernando-poe-jr/status` | Fact. Probable cause (opinion): the database was never connected on production; the task to provision it was skipped. |
| 2 | **Walking directions work with real data, locally.** Search, three ranked routes with plain reasons, "Why this route?", view walk and start directions all ran. First simulated fix gave "Next · 100 m. Crossing. Markings unknown. Signal unknown. 1.6 km to go." | `flow-phone-plan-routes.jpg`, `flow-phone-live-0.jpg` | Fact for the browser. No speech, haptics, pocket mode or off-route reroute was heard or felt on a device. |
| 3 | **Hatid is a reminder, not safe-walk sharing.** `/hatid/new` makes the same static link `/h/check-in` for everyone. It carries no session, position, route or alert. The text says so honestly. This is the opposite of the end-to-end encrypted live share in the spec. | `phone-hatid-new.jpg`, `src/hatid/NewHatidPage.tsx` | Fact. |
| 4 | **The console is a public coverage table.** `/console` lists 910 areas with "Few checked" and says "Repair logs and file exports are not open yet." There are no roles, heatmaps, repair workflow or exports. | `desktop-console.jpg` | Fact. The title "Accessibility console" over-promises. |
| 5 | **Community features are local only.** `/audit/local` is a private checklist in the browser. `/mapathon/local` is three static steps. Any other mapathon id says "We can't open this event". `/report/<any id>` says "This pin is no longer on this device". No shared reports appear on the map. | `tablet-community.jpg`, route text capture | Fact. |
| 6 | **On production I did not see the pedestrian street layer.** After 9 seconds at Manila zoom 16, the basemap drew but there were no purple fit lines or lamp dots, and the status line read "Street checks" instead of "Manila · Partly checked". The same build locally shows both. I did not find the cause. | `prod-phone-map-manila.jpg` against `flow-phone-map-manila.jpg` | Fact for my capture. Cause unknown; could be load time, the gzipped archives or the data base URL. Needs a check. |
| 7 | **The map data is published and served in ranges.** The published data version 202612141143 (extract 13 Dec 2026, 640 MB) answers byte-range requests with 206. The pack index lists Metro Manila at 47.6 MB. | curl on `latest.json`, `packs/index.json`, a range request | Fact. |
| 8 | **Phone planning hides the map.** On `/plan` the map sits below three route cards and a long form, so the map is not the hero while choosing. On desktop the left column is a turtle and one sentence beside a long form. | `flow-phone-plan-routes.jpg`, `flow-desktop-plan-routes.jpg` | Fact for layout; the judgment is opinion. |
| 9 | **Small defects.** "Welcome to Landas (path)" has a stray "(path)". The station page has both "Plan a walk here" and "Walk here" (two competing actions). The tablet size reuses the phone layout and leaves the lower half of text pages empty. A Night chip can sit on a daytime map (the first walkthrough noted it too). | `phone-profiles.jpg`, `desktop-station.jpg`, `tablet-community.jpg`, `desktop-home.jpg` | Fact. |
| 10 | **The design is strong; the mascot clashes with it.** Papel (cool paper, ink, one indigo, a serif question) reads calmly and the lit-street dots at night are a good idea. The glossy gradient turtle belongs to a different style than the flat atlas and is unreadable at header size. See section 7. | `phone-home.jpg`, `public/icons/icon-512.png` | Opinion, with the screenshots as evidence. |

## 4. Routes

One status per route. **Verified** means it worked end to end with real data and I saw it (local server, local pipeline data, unless noted). A passing build or a designed screen is not enough.

| Route | What it is | Status | Notes and reproduction |
|---|---|---|---|
| `/` | Full-screen map, search, plan link, layers, status line | **Partial** | Verified locally: national view, zoom to Manila street level at `/#16/14.5895/120.9819` with fit lines, lamp dots and stop icons. On production the street layer did not appear in my capture (finding 6). Smoothness on a mid-range Android phone is unmeasured. |
| `/search` | Search for a place | **Partial** | Page loads. Search quality was proven in the first walkthrough (Quiapo Church found in the plan test). Local run logs `404 /data/latest.json` (the local data folder has no such file; the published site does). Filipino terms and offline search were not re-run here. |
| `/plan` | From, to, profile, three routes, why, avoid, later departure | **Verified** (local, Standard profile, one trip) | `/plan?profile=standard`, type Quiapo Church in To, choose "Use my location" with a simulated position: three routes (20 min 1.6 km easiest, 25 min 1.8 km balanced, 20 min 1.6 km fastest that fits) with plain reasons. Not verified: other profiles in this run, avoid overrides, later departure with real opening hours. First walkthrough covers 11 trips and found one incomplete walk (Ali Mall) since fixed in code. |
| `/go` | Walk setup and live directions | **Partial** | Setup page, voice test, vibration option, start. With simulated GPS the first prompt was correct. Not verified: speech actually heard, haptics, pocket view on a device, rerouting in a real walk, arrival. Teleporting the position (my test) gave "Checking your route…", which is acceptable. Without a planned walk it says "Choose a start and destination". |
| `/report/new` | Pin a problem | **Partial** | Radio list of problems saves a pin on the device. Sending needs sign-in (not verifiable here). No photo, no severity, no tier choice, no "finish later" as the spec describes. |
| `/report/:id` | A report | **Placeholder** | Any id, e.g. `/report/abc`: "This pin is no longer on this device." There is no server-side report page. |
| `/me/reports` | My reports | **Partial** | Lists local drafts only; empty state is clear. No history of sent reports, no status. |
| `/place/:id` | Place page | **Partial** | A made-up id gives an honest "We can't find this place." I did not open a real place from search in this run, so a populated place page is not seen by me here. |
| `/station/:id` | LRT-1/LRT-2/MRT-3 station | **Partial** | Station renders from curated data (51 stations); elevator status says "Not sure it's working" and entrances "Not checked yet". Status updates need the backend, which is broken on production. Two competing actions ("Plan a walk here", "Walk here"). |
| `/hatid/new` | Share a safe walk | **Placeholder** (honest) | Copies the fixed link `/h/check-in`. See finding 3. Waiting on an outside dependency for the real version: a working production database and push notification keys. |
| `/h/:id` | Hatid viewer | **Placeholder** (honest) | `/h/check-in` and `/h/abc123` show a static page. No position, no ETA, no arrival. |
| `/offline`, `/offline/new` | Downloaded areas, download an area | **Partial** | Pages and city list (about 40 cities) load. In my run the size preview could not be reached because the local server returns 404 for `/data/packs/index.json`; on the published data the index exists. Actual downloads, storage, and offline re-plan were not run by me. Earlier work records a loss-of-signal test. Real device needed. |
| `/profiles` | Your needs (five profiles) | **Verified** | Five base profiles with plain descriptions, saved on the device. Stray "(path)" in the welcome line. Whether the limits change a real trip across both entry points is not re-proven here. |
| `/settings` | Display, text size, contrast, voice, haptics | **Partial** | All controls render. Theme, text size, high contrast and motion toggles exist. Voice directions are off by default. Effects were not each tested. |
| `/signin`, `/signin/recovery`, `/account` | Passkey sign-in, recovery, account | **Not verifiable here** | Screens render; they call `/api/me`, which returns 401 locally (correct when signed out) and 500 on production. Passkey flows need a device authenticator and a working production database. Earlier evidence shows local flows. |
| `/community` | Hub for checking streets | **Partial** | Links to checklist, pin, reports, group check, coverage. Bottom half empty on tablet. |
| `/audit/:taskId` | Check one block | **Partial** | `/audit/local` works as a private checklist (0 of 5 answered). Stays in the browser. No shared tasks, no second-auditor review. |
| `/mapathon/:id` | Group check | **Placeholder** | `/mapathon/local` is static text; any other id fails. |
| `/console/*` | Accessibility console | **Partial** | Public coverage lookup only (910 areas). No LGU role console. Waiting on an outside dependency for the real one: demo jurisdictions seeded in a live database, then real LGU contact (owner-reserved). |
| `/about/coverage` | How well areas are checked | **Verified** | Lookup works from coverage data. Build date and cities shown in the trust evidence. |
| `/about/data`, `/privacy`, `/safety` | Sources, privacy, safety | **Partial** | Pages render, are prerendered and are plain. The privacy contacts and registration questions are open owner items (see the release checklist). |
| `*` | Not found | **Verified** | `/nope` shows "Page not found" with a way back. |

Layout checks: no horizontal overflow on any of the 87 captures. No page error exceptions. The only failed requests locally were the three listed above.

## 5. Features

| Feature | Status | What is true |
|---|---|---|
| Real vector map of the Philippines | **Verified** (local); production **Partial** | Renders from the local archive. Production draws the basemap; see finding 6. |
| Pedestrian fit styling (colour, width, pattern, text) | **Partial** | Seen locally at night in the dark theme. Light and high-contrast captures exist in the atlas evidence. Non-colour channels and a colour-blind check were not re-tested. |
| Coverage and freshness note | **Partial** | "Manila · Partly checked" shown locally. Dates are behind More info. Production status read "Street checks" (finding 6). |
| Search with Filipino words | **Partial** | Proven in the first walkthrough; place ranking issues were fixed (One Bonifacio). Offline search unproven on a device. |
| Five profiles and custom limits | **Partial** | Profiles verified. Custom limits and "when data is missing" setting exist; their effect on real trips is covered by tests, not re-seen by me. |
| Hard-limit routing and three ranked routes | **Partial** | Seen on one trip. The first walkthrough ran 62 attempts, 56 previews. It also found a real walk that ends 10 m short. Comparison with Google on 11 trips is published; the spec asks for at least 10 trips: that is met on paper, the quality bar is not argued. |
| Blocked-route view with closest point | **Partial** | A Cebu example exists in the plan evidence. Not re-run. |
| Night, rain and flood modes | **Partial** | Night display and Ligtas profile work locally. Rain mode uses a fixture locally; the live weather endpoint returns 500 on production. **Waiting on an outside dependency**: a working production backend. |
| Pass-through venue hours | **Partial** | Buffered-hours logic is tested. Linking recorded hours to real walking corridors is open work. |
| Turn-by-turn guidance, voice ladder, haptics, pocket mode | **Partial** | Engine and screens exist and ran with a simulated GPS. Voice test, 17 recorded clips and device speech are not heard by me. **Waiting on real devices.** |
| Screen-off guidance (Android app) | **Waiting on an outside dependency** | No Android project exists. Needs the Capacitor build, a device and, for publishing a store listing, owner-reserved accounts. APK on GitHub Releases needs no store account. |
| Offline download and routing | **Partial** | See routes. Needs a real Android install test. |
| One-tap hazard pin during a walk | **Partial** | Pin page exists; no pin button appears inside live directions in my capture. |
| Hazard reports: publish, expire, confirm, merge, moderate | **Partial** | Server has `POST /api/reports` (one pin per request with rate limits) and `GET /api/reports` for active floods. No photo upload or blurring, no votes, no merge, no moderation queue, no report layer on the map. **Waiting on an outside dependency**: production database. |
| Post-walk two-question check | **Not built** | Absent. |
| Station pages with lift status | **Partial** | Pages render; status updates and staff panel need a working backend. |
| Mapathons and guided audits | **Partial** | Local checklist only. |
| OSM edit suggestion export | **Not built** | Absent. After release if time is short; it is in the spec. |
| Hatid live share | **Not built** | See finding 3. |
| LGU/PDAO console, exports | **Not built** | See finding 4. |
| Accounts, export, delete | **Waiting on an outside dependency** | Server routes and tests exist; no live run seen. |
| Saved places, home, work | **Partial** | "Save on this device" exists on From and To. No home or work shortcuts, no recurring trips. |
| Account sync of profiles and places | **Not built** | By design off until the person consents; the consent flow does not exist. |
| Filipino voice | **After release** | The spec sets English only for v1.0. The owner direction lists Filipino and English voice; someone must settle which governs (see the roadmap questions). |
| Plain-language bar | **Partial** | A banned-terms test exists and my pages showed no hits. The "(path)" artefact shows copy is not fully proofread. |

## 6. Map layers and data sources

The layer sheet on the map lists exactly five items: Streets that fit you, Flood areas, Rest stops, Stops and stations, Downloaded areas (`flow-phone-layers.jpg`). Lit-street dots show with the night mode.

| Layer or source | Status | Honest note |
|---|---|---|
| Basemap from OpenStreetMap (Protomaps cut, PMTiles on GitHub Pages) | **Verified** | Rendered locally and on production; published data answers range requests. |
| Pedestrian network and attributes (OSM via the pipeline) | **Partial** | Verified locally; not seen on production (finding 6). Coverage is partial: the first scan measured 48% in Manila and 28% in Cebu City by length. |
| Streets that fit you (layer) | **Partial** | Local only, see above. |
| Lit streets (lamp dots) | **Partial** | Drawn from OSM lighting tags, which are sparse. Honest label says dots show lit streets. |
| Flood areas | **Partial** | A static susceptibility layer (built by the pipeline); live reports need the database. Not shown by default. Layer was not toggled in my run. |
| Rest stops, stops and stations | **Partial** | Drawn on the map; routing to them was only partly proven. |
| Downloaded areas | **Partial** | Depends on offline downloads that need a device test. |
| Building footprints | **Verified** | Visible in the local map capture. |
| Boundaries and coverage (PSGC, 910 areas) | **Verified** | Console and coverage page list them. |
| Place and station index (search shards, 51 stations) | **Verified** | Loaded locally. Station elevator and entrance facts are mostly unknown. |
| Elevation from 30 m terrain data (steep street flags) | **Partial** | Inferred, never a pass; no check on the ground. |
| Weather and rainfall | **Waiting on an outside dependency** | Local fixture; production endpoint returns 500. |
| Hazard and flood reports (database) | **Waiting on an outside dependency** | Production database not working. |
| Venue hours | **Partial** | Only what OSM has. |
| Philippine open data not yet used (road works, MMDA and DPWH feeds, PAGASA warnings, GTFS-style transit) | **After release** | Under a separate research task on data sources. Do not build on it until that matrix lands. |

## 7. Disconnected, inaccessible and placeholder flows (reproductions)

1. **Production sign-in and elevator status fail.** Open `https://landas2.vercel.app/signin` or `/station/lrt1-fernando-poe-jr` in a phone browser. Console shows `500 /api/me` or `404 /api/stations/lrt1-fernando-poe-jr/status`. The station page says "We can't check elevators right now." Reading the 500 as a signed-out visitor is a bug: signed out should return 401.
2. **A shared safe-walk link that shares nothing.** `/hatid/new` > Copy link > open the link on another device: `/h/check-in` shows "Someone asked you to check in. This reminder doesn't show their location." Same link for every person. Not a defect in honesty, but it is not the feature.
3. **A mapathon that cannot be opened.** `/community` > "Check streets together" > works only at `/mapathon/local`. Any other id: "We can't open this event or show its assignments." No list of events exists.
4. **A report page with nothing in it.** Open `/report/abc` or any id: "This pin is no longer on this device." Sent reports have no page.
5. **The console with no officers.** `/console` > "Sign in": the sign-in is the walker passkey page. No role, no jurisdiction.
6. **Pin during a walk.** Start directions on `/go`; the live screen shows only Pocket view and Stop directions. There is no one-tap hazard pin there (spec AC14).
7. **Phone planning.** `/plan` on 390×844: the map is below the route cards. A walker who wants to tap a street needs to scroll.
8. **Tablet width.** `/community`, `/mapathon/local`, `/console` at 820×1180 leave about half the screen empty and use the phone layout; the owner has called large empty areas bugs.
9. **Page crashes (unreproduced).** Twice in a long desktop run Chromium reported "Page crashed" while loading `/offline/new` and a station page after many map pages in the same browser. I could not repeat it in a fresh run. Treat as a memory warning for the map on desktop (unknown severity) and check on a low-memory device.
10. **Local data gaps.** The local server returns 404 for `/data/latest.json` and `/data/packs/index.json`, so the offline size preview cannot be tried locally. This is a developer-experience gap, not a user bug.

## 8. Open work, reconciled with the task list

Counted from the local task graph (words only): 73 done, 20 not started, 2 in progress at the time of counting (this audit and one other research task), 5 skipped.

| Open or skipped item | Why it matters | Where it lands in the roadmap |
|---|---|---|
| Database on preview and production (skipped) | Root cause of finding 1 | First milestone |
| Hazard reports with photos, votes, merge, moderation | Closes the civic loop | Community milestone |
| Hatid encrypted live share | Spec headline safety feature | Community milestone |
| Console, exports, repair workflow | Spec AC21 | Civic milestone |
| Mapathons, audits, OSM suggestions | Spec AC18, AC19 | Civic milestone |
| Android build with screen-off guidance | Spec AC29 | Device milestone |
| Non-visual twin, screen-reader pass | AC23 | Device milestone |
| Retention and deletion gaps, local data removal | Privacy | First milestone |
| Venue hours on walking corridors | AC10 | Device milestone |
| Performance, Lighthouse, evidence per criterion, comparison with Google | AC26, AC27 | Release milestone |
| Security audit, independent review, CI green and deploy hooks | Gate | Release milestone |
| Mascot brand icon masters; mascot animations (skipped) | Brand | Design milestone |
| Milestone walkthroughs, critique, polish, reconcile, disk hygiene | Process | Each milestone |

The release checklist already says "Hold release" and counts 0 verified, 22 partial, 8 missing at the baseline review. That matches what I saw; nothing I found moves a criterion to verified.

## 9. Comparison with leading products

Source honesty: I read search-result summaries of each source on 16 December 2026 and did not open every page in full, so each row is medium confidence at best unless stated. Where a source page carried no date I say so. Earlier tracks already cover Wheelmap, AccessMap, Soundscape, Sakay and Moovit in [track A](A-users-accessibility-law-comparables.md) section 5.

| Product | What it does better than LANDAS | What LANDAS can learn (without copying the look) | Source and date |
|---|---|---|---|
| **Google Maps** | Works everywhere; wheelchair-accessible walking and transit option "wherever we have data"; "Accessible places" shows an accessible entrance, seating, toilets and parking; huge place data; reliable live navigation. | Show an accessible entrance on every place card; say plainly when data is thin instead of "wherever we have data"; keep "set once, applies everywhere" (its transit setting also changes walking). | [Google blog, accessible places](https://blog.google/products-and-platforms/products/maps/wheelchair-accessible-places-google-maps/) (undated page; transit launch reported 15 Mar 2018 by [MacRumors](https://www.macrumors.com/2018/03/15/google-maps-wheelchair-accessible-routes/)). The head-to-head with 11 trips is in the [first walkthrough](../walkthroughs/m1/README.md). |
| **Apple Maps** | Walking directions speak walking-specific manoeuvres (stairs), preview elevation, offer avoid hills, stairs and busy roads; ride along with VoiceOver and watch haptics. | A plain "avoid hills, stairs, busy roads" row at the top of Plan, using the person's profile as default. Do not copy: VoiceOver users report navigation got worse in iOS 26 (anecdotal), so consistency matters more than features. | [Apple support guide, walking directions](https://support.apple.com/guide/iphone/get-walking-directions-iph8eae299d1/17.0/ios) (iOS 17 page); [AppleVis thread, March 2026](https://applevis.com/forum/ios-ipados/apple-maps-it-just-me-or-do-you-all-agree) (anecdotal). |
| **Citymapper** | Step-free routing built on station entrances with ramps and lifts, adjusted walking times, a "report issue" button in the app, simple first option. | A step-free answer that names the exact lift and entrance used; one-tap "Report an issue" on a route card. Coverage in 17 to 27 regions varies by page. | [Citymapper, step-free routing](https://content.citymapper.com/news/2519/step-free-routing) (undated; the pages disagree on region counts). |
| **Moovit** | Wheelchair-accessible trip planning from contributor-flagged stations; screen-reader support; huge Philippine reach. | Train local contributors to flag lift stations with a short audit; the idea of "contributor-flagged, shown in the route" suits the Metro Manila rail lines. | [Microsoft feature story, 30 May 2019](https://news.microsoft.com/source/features/digital-transformation/moovit-helps-people-disabilities-ride-transit-confidence/). |
| **Wheelmap** | Large volunteer base, one-glance traffic-light rating on places, tied to OpenStreetMap tags, open data. 2025 to 2026 funded work harmonises 800+ accessibility tags. | Use the same OSM `wheelchair=*` tags so Landas work improves Wheelmap and others; keep one sentence per place, not a score. | [OSM diary, Jan 2026](https://www.openstreetmap.org/user/mobileGEO/diary/408063); [OSM wiki, Wheelmap](https://wiki.openstreetmap.org/wiki/Wheelmap). Earlier finding: only 1.6% of POIs had accessibility data (Saha et al., CHI 2019, in track A). |
| **AccessNow** | Plain thumbs-up/down ratings by people who need access, venue-owner verification, filters by need (automatic doors, guide dogs); started in Toronto in 2015 by a wheelchair user. | A "venue says" versus "walkers say" split on place pages; let a venue manager confirm entrances (the spec has this). Keep the founder-led trust story in the repo README. | [CBC, 2016](https://amp.cbc.ca/news/canada/toronto/access-now-app-1.3467854); figures vary by source and date (2 million locations in 35 countries is one claim, older pages list 26,229 places). |
| **AccessMap / OpenSidewalks** | Real statewide sidewalk graph in Washington state, profile sliders (4 to 20% incline), a mobile app since Dec 2021, a blind and low-vision mode with landmarks and surface changes, and machine-assisted data with human check. | Their slider range already inspires ours. Learn the data side: a dataset with a published schema and mapathons that fill gaps. Keep sharing tags to OSM. | [UW News, 25 Mar 2025](https://www.washington.edu/news/2025/03/25/os-connect-accessmap-accessible-sidewalks); [TCAT State of the Map US 2026 page](https://tcat.cs.washington.edu/events/tcat-at-state-of-the-map-us-2026-opensidewalks-os-connect-and-walksheds/); [OSM accessibility list, Jan 2026](https://lists.openstreetmap.org/pipermail/accessibility/2026-January/000486.html). |
| **Soundscape / VoiceVista** | Callouts of what is nearby (roads, crossings) while you walk without a destination; headphone direction; street preview; customizable callouts. Soundscape ended and was opened in Jan 2023; VoiceVista continues it for iOS. | An "Around me" callout mode that works without a trip, in plain English, one prompt at a time. A street preview on the map. | [VoiceVista App Store](https://apps.apple.com/us/app/voicevista/id6450388413) (version history to 1.7.x; scan-m1 recorded 2.3.8 on 13 Dec 2026); [Soundscape sunset, TechCrunch 13 Dec 2022](https://techcrunch.com/2022/12/13/microsoft-sunsets-soundscape-3d-audio-app-but-will-open-source-the-code). |
| **BlindSquare** | Mature eyes-free app: announces nearby places and street crossings, radius and category filters, uses Foursquare and OSM. Needs data; reviews dispute how current the intersection data is. | A radius and category filter for the Around me mode; the lesson that stale data erodes trust, so show "last checked" on every crossing fact. | [BlindSquare App Store listing](https://apps.apple.com/app/id500557255) (undated; reviewer remarks are anecdotal). |
| **Organic Maps and OsmAnd** | Fully offline search and routing, free, no account, current OSM data (Organic Maps lists OSM data of 26 Aug 2026; OsmAnd 5.3.10 dated 11 May 2026), saved bookmarks and tracks. | Offline as a promise: show "map data from <date>" at the download button; add bookmarks and saved tracks reversed with limits rechecked (noted in scan-m1). | [F-Droid, Organic Maps](https://www.f-droid.org/en/packages/app.organicmaps/); [F-Droid, OsmAnd](https://f-droid.org/en/packages/net.osmand.plus/index.html). |
| **Komoot** | Elevation, surface and way-type profile you can slide along the route and see on the map; community highlights with photos and tips; community heatmaps (3 Dec 2025). | A slide-along profile under the route card for steepness and surface, with unknown parts hollow (the habi strip is already close to this: make it scrubbable and linked to the map). Highlights suggest "this lit, covered path" tips from walkers. | [Komoot route planner help](https://www.komoot.com/help/routeplanner); [what's new](https://komoot.com/whats-new). |
| **FixMyStreet** | Closed civic loop at scale: report with a photo first, it goes to the council, the reporter gets status updates ("Investigating", "Action scheduled", "Fixed"), integrations with council systems, 14.5 million updates shown. | Status updates to the reporter are the product, not the pin. A barrier needs a state, an owner and a "fixed" notice back. Start a report with a photo. | [mySociety FixMyStreet posts](https://www.mysociety.org/category/community/fixmystreet/); [Bromley notice, Feb 2026](https://www.bromley.gov.uk/customer-services/environmental-services-aims/21); council pages with status changes Mar to May 2026. |
| **SeeClickFix** | Same loop in the US; not researched in this pass (no source opened). | Not claimed. | None. |
| **Sakay.ph** | The one most Filipino commuters know: jeepney, UV Express, bus, rail and ferry routes with fares, built with crowd data, Metro Manila with a few regions; active in July 2026. | Do not compete on routes. Link out for the ride leg and own the walk to the stop and the station lifts. A "from the stop" hand-off. Their lesson: reports of missing routes in the app. | [Globe blog, July 2026](https://www.globe.com.ph/blog/commute-in-the-philippines-apps); [Sakay FAQ](https://blog.sakay.ph/sakay-ph-faqs); [App Store listing](https://apps.apple.com/ph/app/sakay-ph/id937998546). |

**Common lessons.** Strong products win on (1) one question per screen and a result in seconds, (2) a clear answer even when data is thin, (3) an in-app way to report a problem and hear back, and (4) the same data being useful beyond the app (Wheelmap, AccessMap, OSM). LANDAS already leads on honest uncertainty and personal hard limits; it trails on a working loop (report, fix, tell the reporter), on a place-level accessible-entrance answer and on a complete mobile experience.

## 10. Visual design and mascot review

Evidence: screenshots at the three sizes, the [existing atlas gallery](../evidence/atlas/index.html), the [walkthrough captures](../walkthroughs/m1/README.md) and the [design document](../../DESIGN.md). I looked at the dark and night themes myself; the light theme from stored captures.

### What works (keep)

- **Papel is calm and legible.** Paper, ink, one indigo with one meaning, a serif question ("Where are you going?"), timetable-style numbers (`flow-desktop-plan-routes.jpg`). It reads like a street atlas and avoids chip clutter.
- **Night streets with lamp dots** (`flow-phone-map-manila.jpg`) are a distinctive, useful idea. Three channels (colour, width, pattern) are the right approach.
- **Route cards** state time and distance as large numbers with one plain reason and a warning icon. Reasons such as "1 crossing has no traffic light recorded" are honest.
- **No horizontal overflow** and no jargon seen on 87 captures.
- **Home on desktop** is strong: question, search, three links, map (`desktop-home.jpg`).

### What to improve (concrete)

| # | Issue | Evidence | Improvement |
|---|---|---|---|
| 1 | **National view is an empty silhouette.** A flat green island shape with five dots; nothing invites a tap except the search bar. | `phone-home.jpg`, `tablet-home.jpg` | Start at the walker's last city or a Manila view when permission allows; for first visit, show a gentle prompt card "Manila, Cebu, Davao: tap to open" and a few named districts; draw cities with soft street hints, not an empty land mass. |
| 2 | **Planning is a form, not a map.** Phone shows form first, map below the cards. Desktop plan page is a narrow text column with a lot of empty space left. | `flow-phone-plan-routes.jpg`, `flow-desktop-plan-routes.jpg` | On phone: map on top with a draggable bottom sheet holding the three routes (as Apple, Google and Citymapper do). On desktop: a 440 px panel on the left and the map filling the rest, like the home screen. |
| 3 | **Text pages float.** Hatid, community, console, settings sit in a centre column with nothing around them on tablet and desktop. | `tablet-community.jpg`, `desktop-console.jpg` | Reuse the home screen's two-pane layout (panel plus map or plus an illustration of the place). On tablet use the desktop panel pattern at 820 px. |
| 4 | **Competing actions.** Station page has "Plan a walk here" (link) and "Walk here" (button). Profiles has "Skip to map" and a radio list. | `desktop-station.jpg`, `phone-profiles.jpg` | One primary action per screen; make the second a quiet text link or remove it. |
| 5 | **Small links and filled-ness inconsistent.** "Save on this device" and "Walking profile Standard" are underlined tiny links that look like body text. | `flow-phone-plan-routes.jpg` | Real buttons with 44 px targets and one icon; put the profile as a segmented control at the top of the sheet. |
| 6 | **Layers panel is a checkbox list.** | `flow-phone-layers.jpg` | A row of visual thumbnails (fit, flood, rest stops, stops) with a plain sentence each. Add the missing "Reported problems" layer once reports are real. |
| 7 | **Night chip in daylight and unclear status.** "Night" amber chip beside "Standard" with no clue that it is a mode. | `desktop-home.jpg` (light capture) | Say "Night walking on" only when the mode is on; show the clock-based reason behind More info. |
| 8 | **Live directions screen is sparse.** One big card and two buttons; the lower 70% of the screen is empty. | `flow-phone-live-0.jpg` | Show a mini map strip with the next turn arrow, the street name, and a big one-tap "Pin a problem" button. Keep pocket mode for the dark screen. |
| 9 | **Copy errors.** "Welcome to Landas (path)" | `phone-profiles.jpg` | Fix the string; add a pass for every message key by someone who reads it aloud. |
| 10 | **Contrast and day checks not seen by me.** All my captures are in the night theme. | n/a | Re-run the three sizes in Light and High contrast in the next audit; automated axe is claimed in the plan tests but not re-run here. |

### The sea-turtle mascot (pawikan)

Opinion, based on `public/icons/icon-512.png`, the home and settings screens and `src/ui/mascot/`.

- **Good:** friendly, a clear silhouette in the 512 px icon, a path drawn on the shell (the "landas"), the right Philippine animal, a calm face.
- **Problem 1, style clash.** The turtle is a glossy gradient 3D-look character; the product is flat, matte paper and ink. They look like two designers. In the home illustration (palm, hills, sun) the flat scenery makes the turtle's shine more obvious.
- **Problem 2, small sizes fail.** At 40 px in the header the shell, flippers and head merge into a blue-green blob (`phone-home.jpg`). The path stripe vanishes. A logo has to work at 16 to 24 px.
- **Problem 3, too many appearances for the same pose.** The same idle turtle sits beside the title on settings, plan, profiles, community and home, which turns a character into wallpaper and takes space on small screens.
- **Problem 4, it is a cute cartoon where the audience includes people who rely on trust for safety.** Owner direction says never childish. The current face (big eyes, smile) leans childlike.
- **Missing:** contextual poses beyond idle (arrival, lost signal, offline, "ask a neighbour" error), a monochrome mark for app icon masks, and motion that follows the preference. The mascot animation work was skipped.

Improvements:

1. Redraw the mascot as one flat, two-tone line-and-fill character in the Papel palette (ink outline, one indigo, one soft green), seen from above with the path on the shell; keep the face to two dots. Then the same drawing works as logo, icon and character.
2. Make a separate 16 and 24 px mark (shell with path only) for the header and favicon. Keep the character for large moments.
3. Limit appearances: home panel, first-run welcome, arrival, offline and error states. Remove it from settings and plain lists.
4. Add poses that mean something: arrival (rests on the shore), offline (paddles under a cloud), lost signal (looks around), report sent (nod). Respect the Moving pictures setting.
5. Use the character for guidance sparingly: never during live directions; never on the pocket view.

### Responsive notes

- **Phone (390×844):** home, plan, text pages fit with no overflow. Plan hides the map. Buttons mostly meet touch size; underlined inline links do not.
- **Tablet (820×1180):** uses the phone layout. Many pages leave half the screen empty. This is the largest unfinished responsive state.
- **Desktop (1440×900):** home is strong; other screens leave large side areas empty.

## 11. Consequences

- **Spec:** keep all 30 criteria. Mark the Filipino voice conflict (owner direction versus the English-only decision) for the owner to settle; the roadmap assumes English first.
- **Design:** adopt the two-pane layout for every screen at 820 px and above, a sheet-over-map pattern for Plan and live directions, a flat redrawn mascot and a 16 px mark.
- **Architecture:** production needs a working database and a clean signed-out 401 path; reports need a server-side lifecycle; Hatid needs a real session service. Add production smoke checks that fail on any 5xx from the public API.
- **Order of work:** fix production first, then finish real walks, then the civic loop, then the console, then devices, then release evidence.

## 12. Unknowns and what would settle them

| Unknown | Cheapest way to settle |
|---|---|
| Why the street layer and coverage status do not show on production | Open the live site with developer tools at Manila zoom 16, read the network log; compare the data base URL baked into the production build. |
| Why the production functions crash | Read the Vercel function logs (needs owner access); likely missing environment variables or the missing database. |
| Whether speech, haptics and pocket view work on real phones | A test on one mid-range Android phone and one iPhone with a screen reader (owner reserved: devices). |
| Whether offline download and re-plan work on a phone | Install the PWA on Android, download Metro Manila (about 48 MB), switch to airplane mode, walk a route. |
| Light and high-contrast screens, axe results | Re-run the capture script in those themes. |
| Sign-in and account flows | Passkey test on a device with the production database working. |
| Whether the desktop crash is real | Open the map in a fresh Chromium five times and watch memory; test on a 4 GB laptop. |
| Competitor behaviour in the Philippines (Google accessible places on PH venues, Apple Maps, Citymapper coverage) | A hands-on session during the next walkthrough; I only read summaries. |
