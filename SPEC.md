# SPEC — landas2 (LANDAS v1.0)

> See the constraints below for binding requirements and the decision log in docs/DECISIONS.md for changes.

## Idea (verbatim)

LANDAS v2: an open-source, web-based (desktop and mobile, installable PWA on Android) full redo of a context-aware pedestrian navigation, accessibility mapping and civic feedback platform for the Philippines (nationwide base, Metro Manila deep). Real interactive vector map and real OpenStreetMap pedestrian network, mobility profiles with hard-filter routing, offline eyes-free bilingual English/Filipino voice and haptic guidance, two-tier hazard reporting, night and rain/flood routing, Hatid safe-walk sharing, station accessibility pages, mapathons, and a privacy-safe LGU/PDAO accessibility dashboard.

## Constraints (binding, from the maintainer)

1. **Real map first.** A real, interactive, zoomable vector map over OpenStreetMap data is the first thing built and the centre of the app. No placeholder or drawn maps, ever.
2. **Real pedestrian network** imported from open data by a repeatable, refreshable pipeline (footways, sidewalks, crossings, steps, kerbs, elevators, opening hours, lighting…). Hand-entered data is only enrichment or test fixtures. Coverage and freshness are shown to the user.
3. **Scope tiers:** Tier 1 *Deep* = all 17 Metro Manila LGUs (every feature); Tier 2 *Strong* = other major cities (Cebu, Davao, Iloilo, Baguio, Bacolod, Cagayan de Oro and others); Tier 3 *Base* = the rest of the Philippines (map, search, low-confidence walking routes, reporting, Hatid, mapathons). The architecture supports nationwide from day one.
4. **Platform:** web app first, polished on desktop and mobile; the LGU/PDAO console lives in the same app. Installable on Android as a full PWA. If research shows the PWA cannot deliver pocket-mode guidance, wrap the same web app (TWA or Capacitor) for Android. iOS later.
5. **Open source** from day one: public repo, OSI licence compatible with ODbL/CC BY-SA attribution, README, CONTRIBUTING, CODE_OF_CONDUCT, data attributions.
6. **Works on a mid-range Android phone over a slow connection**, and keeps guiding offline mid-walk.
7. **Accessibility and privacy by default** from the first screen, not bolted on.
8. **English only for v1.0** (decision 2026-12-13, brief §0.1 #5, overrides every "bilingual" mention): all sentences, instructions, labels, voice guidance and docs in plain English. Filipino feature names stay as brand names with a short English explanation where they appear — LANDAS, Hatid (safe-walk sharing), Ligtas (night walking), Tagapagmapa (community mappers). All text lives in message files so Filipino or other languages can be added later without a rewrite. Search still understands Filipino place names and place words ("palengke", "barangay hall").
9. **Honest about data:** how well an area is checked is said in plain words; a sparse area is never presented as fully mapped.
10. **Done means seen working** in a real browser on a phone-sized and a desktop screen, with evidence saved in the repo. Missing data, assets, models, registrations or setup count as not done.
11. **Review and governance.** Document evidence in docs/DECISIONS.md, revisit research and run persona walkthroughs at each milestone and after release. Obtain explicit approval for system changes, external accounts, payments, outreach, irreversible loss or changes to core goals.
12. **Calm, simple and human, not technical** (brief §0.1 #7, binding; Standing Rule 11): every screen shows only what the person needs for the task in front of them, in plain words. No stats, scores, percentages, timestamps, IDs, data-source names or technical terms on walker screens (no "segments", "nodes", "confidence 0.72", "OSM", "k-anonymity", "PMTiles"). Details sit one tap away behind "Why?" or "More info". The LGU console shows only numbers an officer acts on, each explained in plain words. Five-second test: would a tired senior or a first-time user understand the screen in five seconds? Reviews and walkthroughs treat clutter and jargon as bugs.

## Users and jobs

| Who | Job to be done | What LANDAS gives them |
|---|---|---|
| Wheelchair users, stroller pushers | Get somewhere on a continuous, step-free route with working lifts and usable kerb ramps | Hard limits (no steps, no un-ramped kerbs above their limit, no steep or narrow segments, no broken lifts), lift status, accessible entrances |
| Seniors, cane and crutch users | Walk to clinics, markets and transit on even, gentle, non-slip paths, with places to rest | Surface/incline weighting, rest stops (benches, shade, water, toilets), covered paths in rain, larger text |
| Blind and low-vision walkers | Travel independently with reliable crossing and tactile-paving information | Screen-reader-first UI, eyes-free voice + haptics, detailed crossing announcements, no reliance on looking at the map |
| Night-shift workers, late commuters (*Ligtas*) | Walk home after dark with someone knowing they arrived | Night mode weighting lit streets and open establishments (objective factors only), Hatid safe-walk link |
| Caregivers | Plan trips for someone else; follow them home | Saved profiles for another person, Hatid viewer with no install or account |
| Everyday commuters | Practical dry routes to transit | Rain/flood awareness, covered paths, mall and skywalk pass-throughs, stop awareness |
| Community mappers (*Tagapagmapa*) | Improve their area's data | Guided audits, mapathons, confirmations, OSM contribution suggestions |
| Venue and station staff | Keep hours and lift status correct | Venue manager view for hours, exceptions and facility status |
| Moderators | Keep reports trustworthy | Review queue, duplicate merge, audit disagreements, area weather override |
| LGU / PDAO officers | Find and fix barriers, report against BP 344 | Jurisdiction console: k-anonymised heatmaps, repair tracking, CSV/PDF evidence exports |
| Trusted contacts | Know a walker arrived safely | Hatid web viewer, no account |

## Goals

- **Person-first routing:** never route a walker over a segment that breaks their hard limits; always say why a route was chosen and how much to trust its data.
- **Street-safe, eyes-free use:** guidance that works with the phone in a pocket; reporting fast enough to do mid-walk.
- **A map that heals itself:** temporary hazards appear at once and expire on their own; permanent changes need verification.
- **Useful everywhere, deepest in Metro Manila:** real routes nationwide on real data, with honest confidence labels.
- **Closed civic loop:** verified barriers become privacy-safe evidence for LGUs; repairs are confirmed by walkers.
- **Calm, clear, trustworthy feel:** polished, quiet interface that people with disabilities can actually use.
- **Clearly better than mainstream maps** for these users, not just equal to niche tools (measured in the persona walkthroughs).

## Non-goals (v1.0)

- Vehicle, motorcycle or cycling navigation.
- Full multi-modal transit planning and fares (LANDAS covers walking legs, station accessibility and stop awareness).
- Emergency dispatch, CCTV, crime prediction or "danger zone" labels (RA 11313: objective factors only).
- Indoor beacon positioning, smartwatch apps, payments, monetisation.
- Integration with government ticketing/permitting systems.
- Native iOS app (the web app works on iOS browsers; a store build is later).
- Paid map, routing or geocoding APIs (open data and self-hosted or free-tier-without-account only).

## Scope: screens, flows, routes

Final route names are the architect's; the set below is what must exist.

| Area | Screens and flows |
|---|---|
| Map (home) | Full-screen map, search, locate me, layers (pedestrian fit, lighting, flood, hazards, rest stops, stops/stations), tap any street or place to inspect it, plain legend, a plain "how well checked is this area" note (details behind More info) |
| Plan | From/to (search, tap map, current location, saved places), profile switcher, depart now/later, up to three ranked routes compared, "why not this way?" on any segment, avoid-segment overrides, honest failure view |
| Navigate | Turn-by-turn with English voice and haptics, pocket mode, one-tap hazard pin, off-route and hazard-ahead reroute, arrival, post-trip micro-validation |
| Report | Quick pin → finish later; full report with category, tier, photo (EXIF stripped, faces/plates blurred before anyone sees it); confirm still-there / cleared; my reports |
| Places & stations | Place pages with accessible entrance, hours, facilities; station accessibility pages for LRT-1, LRT-2, MRT-3 (more as data allows) with lift/escalator status |
| Hatid | Start a safe-walk share, copy/share link, revoke; public viewer page (no account) with live position, route, ETA, arrival and overdue states |
| Offline | Download an area (barangay/city/custom), manage storage, low-data mode |
| Profiles & settings | Five base profiles + custom limits, multiple saved profiles, language, voice, haptics, text size, contrast, privacy and data deletion |
| Community | Mapathons list and progress, guided offline segment audit checklist, OSM contribution suggestions |
| Console | LGU/PDAO dashboard (jurisdiction-scoped), repair workflow, exports; moderator queue; venue manager view; admin (roles, jurisdictions, categories, audit log) |
| Trust pages | Coverage and freshness by city, data sources and licences, privacy notice (RA 10173), "navigation aid, not an emergency service" |

## Acceptance criteria (testable)

Every criterion is met only when it is **seen working in a real browser at phone size (≈390×844) and desktop size (≈1440×900)**, with evidence saved under `docs/evidence/` (AC27). Numbers are starting targets the research may refine (logged in `docs/DECISIONS.md`).

**Map and data**
- [ ] AC1: The home screen is a real vector map of the whole Philippines (OSM-based), smooth to pan and zoom on a mid-range Android phone, with the pedestrian network styled by fit for the active profile through three channels (colour-blind-safe colour, width, dash/pattern) plus text, never colour alone, and OSM/ODbL attribution visible. Street-level detail is served as area packs; where detail is not yet published the map says so instead of showing an empty street grid.
- [ ] AC2: A repeatable pipeline imports the pedestrian network (footways, sidewalks, crossings, steps, kerbs, ramps, elevators, surface, width, incline, lighting, cover, opening hours) from a fresh OSM extract for the whole country, produces the routing graph and map tiles, records the extract date, and can be re-run on a schedule without manual edits.
- [ ] AC3: Users can see how well an area is mapped in plain words (e.g. "Well checked", "Partly checked", "Not checked yet") with how recent the data is behind More info, and routes through sparsely mapped areas say so plainly ("Few people have checked these streets yet"). Tier labels and percentages appear only on the coverage page and behind More info.
- [ ] AC4: Search finds places, addresses, landmarks, barangays and stations across the Philippines, including Filipino place names and common Filipino words for places (e.g. "palengke", "barangay hall", "simbahan"), and works for already-downloaded areas while offline.

**Routing**
- [ ] AC5: Walkers can pick from five base profiles (Wheelchair & Stroller, Cane & Senior, Blind & Low Vision, Ligtas night, Standard), adjust hard limits (max incline, min width, max kerb height, stairs allowed, speed) and a "when data is missing" setting (cautious or optimistic), and save several named profiles. Profiles stay on the device by default (a mobility profile reveals health data: RA 10173 §3(l)); syncing them needs separate, explicit consent. Every limit shows its source (e.g. "BP 344 amended IRR 2024: ramps 1:20").
- [ ] AC6: Every attribute is known-ok, known-bad or unknown. Routing never returns a route over a known-bad segment for the active profile's hard limits (and, in cautious mode, over unknowns on safety-critical attributes); unknowns add a visible cost and are listed, never silently treated as barriers. It returns up to three distinct ranked routes (e.g. Safest, Balanced, Fastest usable). Each route card shows only a plain name, time, distance and one plain headline reason ("Avoids stairs", "Two crossings without lights"); the full passability summary ("no stairs; 2 unmarked crossings; kerb details unknown on 3 streets; 640 m longer than the fastest") and how sure the app is sit behind "Why?". No scores or confidence numbers on walker screens.
- [ ] AC7: When no route fits the hard limits, the app says so, lists the specific barriers that block it, and shows the closest reachable point.
- [ ] AC8: Tapping any segment explains its attributes, freshness and open reports, and "why not this way?" says why it was avoided or excluded for the active profile; walkers can add personal "avoid this" overrides.
- [ ] AC9: Night mode (automatic from local sunset/sunrise, plus a manual switch) favours lit streets and open places; rain mode (automatic from live rainfall or official warnings, plus a manual switch) favours covered and flood-safe paths; actively reported floods are excluded for every profile; the active mode and its data age are always shown.
- [ ] AC10: Pass-through venues (malls, skywalks, station concourses) are used only when open for the whole expected passage plus a buffer; routes end at a recorded accessible entrance when one exists; trips can be planned for a later departure time.

**Guidance and offline**
- [ ] AC11: Active navigation (screen on, in the browser or installed PWA) gives turn-by-turn prompts timed by the walker's measured speed, in plain English, covering crossings (type and signal known/unknown, never "safe to cross"), ramps, kerbs and hazards ahead; a voice ladder (device speech when a working voice is confirmed in a voice test → recorded clips where available → earcons, distinct haptic rhythms and large text); a dimmed touch-locked pocket view; automatic off-route rerouting and reroute offers for new blocking hazards ahead.
- [ ] AC12: The app installs as a PWA on Android (manifest, icons, registered service worker), and once a route or area is downloaded it keeps guiding with no network, including rerouting inside the downloaded area; hazard pins made offline are queued and synced when back online.
- [ ] AC29: An Android app build (the same web app wrapped with Capacitor, published as an APK on GitHub Releases) keeps guiding with the screen off: location through a foreground service with its notification, native English text-to-speech and vibration. The web app tells users plainly that screen-off guidance needs the app build (browsers stop location updates for hidden pages).
- [ ] AC13: Walkers can download an area (their barangay, city or a drawn box) for offline use and see its size first; a low-data mode keeps guidance working with text-first screens and minimal downloads.

**Community data**
- [ ] AC14: During navigation a one-tap (or voice) hazard pin records place and time without interrupting guidance; the walker finishes it after arrival; photos have location metadata removed and faces and licence plates blurred before anyone else can see them.
- [ ] AC15: Temporary alerts go live at once, expire after a category lifespan, extend on "still there" and clear on "cleared" votes; permanent conditions change the baseline map only after proximity-checked, trust-weighted confirmation or moderator verification; duplicates are merged and rate limits apply; reporters cannot confirm their own reports.
- [ ] AC16: After arrival the app asks at most two quick yes/no questions about segments just walked; answers from outside the proximity threshold or from the original reporter are ignored.
- [ ] AC17: Station accessibility pages exist for every LRT-1, LRT-2 and MRT-3 station with entrances and lift/escalator status; walkers and venue managers can update status and planned maintenance; stale lift status degrades to Unknown with a route caution.
- [ ] AC18: Organisers can run a mapathon over a bounded area split into audit tasks; volunteers complete a guided, offline-capable segment audit checklist; two-auditor disagreements go to a moderator; organisers see progress.
- [ ] AC19: Verified permanent fixes can be exported as OpenStreetMap edit suggestions (e.g. MapRoulette challenge or reviewed changeset file) for humans to review; nothing is written to OSM automatically.

**Safety and civic**
- [ ] AC20: A signed-in walker can share an active trip through an expiring, revocable Hatid link that a contact opens in any browser without an account, showing live position, route and ETA, with unexpected-stop and overdue check-ins (with a grace period and snooze) and an arrival notice that reach contacts who turned on notifications; positions are end-to-end encrypted with a key that exists only in the link, so the server cannot read them; ciphertext is deleted when the session ends; no role and no endpoint can list or browse sessions; there is no trip history.
- [ ] AC21: LGU/PDAO officers (including focal persons in small LGUs and barangay officials) see a console scoped to their jurisdiction with heatmaps that show a cell only when at least 5 distinct reporters or independent sources support it (hidden cells counted), with no reporter identities, contacts, trips or Hatid data; they move barriers through Scheduled → Resolved with walker confirmation, and export "BP 344 benchmark evidence (not a compliance certificate)" as CSV and PDF.
- [ ] AC22: Rest stops (benches, shade, water, accessible toilets, places to wait out rain) and jeepney/UV/bus stops and rail stations are shown and can be routed to, with step-free status where known.

**Quality bars**
- [ ] AC23: The app meets WCAG 2.2 AA: full screen-reader use (TalkBack, NVDA/VoiceOver), keyboard use on desktop, text up to 200%, high-contrast and colour-blind-safe map styles, 44 px touch targets, no information by colour alone; every map fact has a non-visual twin (route as a step list, a "nearby" list, a "describe this area" summary, keyboard pan and zoom); automated axe checks pass on every main screen and the main flows are tested with TalkBack and NVDA.
- [ ] AC24: Every screen, message and voice prompt is in plain English (low reading level), with Filipino brand names (LANDAS, Hatid, Ligtas, Tagapagmapa) always explained in English where they appear; every user-facing string comes from message files (no hardcoded text in components), so another language can be added later without a rewrite.
- [ ] AC25: Privacy by default (RA 10173): mobility profiles and age treated as sensitive personal information, no stored continuous GPS traces, coarse anonymous analytics only, pseudonymous reporters in moderator/LGU views, self-service data export and deletion, role-based access control on every endpoint, append-only audit log for moderator, officer and admin actions.
- [ ] AC26: On a throttled mid-range Android profile (slow 4G, 4× CPU) the map is usable in under 5 s on first visit and under 2 s on repeat visits; Lighthouse mobile scores meet the profile gates (performance ≥ 90, accessibility ≥ 95, best practices ≥ 95, SEO ≥ 90) on the main public pages.
- [ ] AC27: Every criterion above has saved evidence (screenshots at phone and desktop size, scripted walkthroughs or recordings) in `docs/evidence/`, and persona walkthroughs (wheelchair user, blind walker, senior, night-shift worker, caregiver, LGU officer) have been run in Metro Manila and in at least one non-Manila city, with findings fixed or logged, including a head-to-head against Google Maps walking directions on at least 10 Metro Manila trips with the results published.
- [ ] AC30: Walker screens pass the plain-language bar: an automated test scans every walker screen's rendered text and voice prompts against a banned-terms list (segment, node, edge, OSM, PMTiles, confidence, score, k-anonymity, tier, raw IDs, timestamps, percentages) and fails on any hit outside "Why?"/"More info" panels; every main walker screen has at most one primary action and puts details behind "Why?" or "More info"; copy is written to a plain-language guide (`docs/VOICE.md`) and every persona walkthrough records a five-second test per screen, with clutter and jargon logged as bugs.
- [ ] AC28: The repository is public and open source: licence, README with how to run it, CONTRIBUTING, CODE_OF_CONDUCT, data attribution page, and a reproducible data pipeline anyone can run.

## Profile

`balanced-saas` confirmed (production web app; polish, speed and maintainability). Because LANDAS handles location data and safety features, the maintainer adds a threat-model task before build and a security audit before release, on top of the profile's baseline.

## Assumptions (Decisions at intake; research may overturn them)

- The five base profiles are kept as the starting set because they map cleanly onto the user groups; custom limits cover the rest.
- Guests get almost everything on-device (profiles, routes, offline areas, quick pins queued until sign-in). Accounts are only required for things that need identity: publishing reports, Hatid, roles.
- No paid services. One free provider account, created by the maintainer (Neon Postgres), is allowed for the community backend (owner's instruction, 2026-12-13); the map, routing, search and offline guidance never depend on it. Everything else runs on the maintainer's existing Vercel and GitHub.
- The maintainer does the contacting of real LGUs, PDAOs and venues. Console roles are demonstrated with seeded demo jurisdictions and clearly marked demo accounts.

## Open questions (for research and architecture, not for the maintainer)

Answered by research (see `docs/RESEARCH.md`): screen-off guidance needs the Capacitor build (AC29); backend = Vercel Functions + Neon; data sizes and tiering are settled by the pipeline spike. Still open, owned during review:

- Prompt wording: plain-English prompt set validated by a comprehension check in the persona walkthroughs (Filipino voice deferred past v1.0).
- Exact profile thresholds (cross-slope, width, prompt lead times): provisional until user testing; stored in a versioned `standards.json`.
