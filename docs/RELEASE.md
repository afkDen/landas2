# LANDAS v1.0 release checklist

**Hold release.** Initial review of 16 December 2026 against [all 30 criteria](../SPEC.md) at `f443a08`, updated after Milestone 3 live verification at `acbd34f`. See [the roadmap](ROADMAP.md) for the pre-release plan (including Milestone 4 Filipino guidance and Android APK delivery).

## How to read the evidence

**Verified** requires the whole criterion demonstrated at phone and desktop sizes with saved results. The baseline review found 0 verified, 22 partial and 8 missing; each row stays open until all of its remaining checks pass.

Paths in the evidence column start at [docs/evidence/](evidence/). Open the [Atlas gallery](evidence/atlas/index.html) for the baseline Atlas captures, [live Milestone 3 evidence](evidence/live-m3/README.md) for production backend/map/passkey/device-wipe checks, and [clear-device evidence](evidence/clear-device/) for browser local-wipe captures. Source and test references identify checks to run, without implying a pass.

Live production backend routes (`/api/me`, `/api/me/export`, `DELETE /api/me`, `/api/weather`, `/api/reports`, `/api/stations/:slug/status`, `/api/cron/retention`) and split-archive static data (`data/v202612161313/`) are now connected, smoke-checked daily, and verified with synthetic passkey accounts at phone and desktop viewports ([live-m3](evidence/live-m3/README.md)). Report submissions (`POST /api/reports`), photo upload/blur moderation, Hatid live sharing, LGU/PDAO console roles, Filipino guidance, and real-device walk tests remain incomplete and stay marked Partial or Missing below.

## Acceptance checklist

| SPEC | Status | Evidence or implementation | Required before sign-off |
| --- | --- | --- | --- |
| AC1 | Partial | `map/`, `atlas/home/`, [live Manila/Cebu](evidence/live-m3/README.md) | Check profile fit across all profiles by colour, width, pattern and text, attribution, missing packs and smooth pan/zoom on mid-range Android. |
| AC2 | Partial | [Weekly build](../.github/workflows/data.yml) (`data/v202612161313/` published & validated via `data:check`) | Save a scheduled national rebuild, attribute diff checks, and verify weekly cron stability. |
| AC3 | Partial | [City lookup](evidence/trust/), [map status](evidence/boundaries/), [live Manila/Cebu](evidence/live-m3/README.md) | Verify sparse-route warnings across more rural cities and real routes. |
| AC4 | Partial | `search/`, `offline/`, [live search](evidence/live-m3/README.md) (`Quiapo` -> `Quiapo Church`) | Repeat national and downloaded-area searches across addresses, barangays, landmarks, stations and Filipino terms. Check Fort Santiago ranking. |
| AC5 | Partial | [Profile checks](../tests/e2e/profiles.spec.ts) and [captures](evidence/profiles/) cover named profiles, edits, deletion, limit sources and reload on desktop and emulated phone. | Verify that the selected limits change a real trip across both entry points. Check storage denial and ensure profile details stay on device. |
| AC6 | Partial | `atlas/journey/`, [engine cases](../src/routing/engine.test.ts) | Prove hard exclusions, cautious unknowns, visible uncertainty, distinct ranked choices and full reasons on real trips. |
| AC7 | Partial | [Cebu barrier](evidence/plan/blocked-phone.png) identifies steps and a closest point. | Confirm the reachable endpoint independently on additional routes. |
| AC8 | Partial | [Planner journeys](../tests/e2e/plan.spec.ts) cover inspection, keyboard alternatives, personal avoids and recalculation. | Connect live street reports and verify freshness and reasons on alternative streets. |
| AC9 | Partial | `modes/` includes simulated weather | Verify live and manual modes, age, open places, flood susceptibility and closure exclusion for every profile. |
| AC10 | Partial | [Later trips and station entrances](../tests/e2e/plan.spec.ts) and [buffered hours](../src/routing/passage.test.ts). | Check linked venue corridors and entrances against real opening schedules. |
| AC11 | Partial | [Guidance engine](../src/guidance/engine/) tested using simulated positions over two city graphs. | Verify actual spoken and tactile prompts, pocket mode and rerouting in the browser and on a device. |
| AC12 | Partial | `offline/`, [service worker](../src/sw.ts) | Install on Android, cut connectivity mid-walk, reroute offline and prove queued pins reach the service once on reconnect. |
| AC13 | Partial | `atlas/mobility/`, `offline/` | Prove size previews and downloads for city, barangay and drawn box, then low-data guidance. |
| AC14 | Partial | `offline/`, `atlas/civic/` | Pin during guidance, finish after arrival and verify metadata removal and face/plate masking before disclosure. |
| AC15 | Missing | Local queue only | Prove publication, expiry, extension, clearing, rate limits, duplicate merging, independent votes and verified permanent changes. |
| AC16 | Missing | Manual finish only | Ask at most two post-walk questions and reject distant or self-confirming answers. |
| AC17 | Partial | `stations/`, [live Fernando Poe Jr.](evidence/live-m3/README.md) (`/status` 200) | Check every station on all three lines, entrances, lifts and escalators; exercise live walker/manager status updates and stale routing cautions. |
| AC18 | Partial | `atlas/civic/` local checklist | Run bounded shared tasks offline through sync, disagreement review and progress tracking. |
| AC19 | Missing | No suggestion export | Export verified fixes for human review without automatic OpenStreetMap writes. |
| AC20 | Missing | `atlas/civic/` reminder only | Prove encrypted live Hatid, anonymous viewing, route/ETA, stop and overdue alerts, grace, snooze, arrival, revoke, expiry, deletion and no listing or history. |
| AC21 | Missing | `atlas/civic/` public coverage only | Prove jurisdiction isolation, suppression below five independent sources, hidden counts, privacy, repair confirmation and labelled BP 344 CSV/PDF exports. |
| AC22 | Partial | `stations/` includes a bus-stop route | Route to all rest and transit categories and check known step-free information. |
| AC23 | Partial | `map/`, [smoke checks](../tests/e2e/smoke.spec.ts) | Complete WCAG 2.2 AA checks including axe on every main screen, keyboard, nonvisual equivalents, 200% text, contrast, 44 px targets, TalkBack and NVDA. |
| AC24 | Partial | [Messages](../messages/), `atlas/` | Audit all rendered English, brand explanations and spoken prompts for clarity and message-file coverage. |
| AC25 | Partial | `account/`, [threat analysis](THREAT_MODEL.md), [live export/delete](evidence/live-m3/README.md), [clear-device](evidence/clear-device/), `server/retention.db.test.ts` & `server/me/data.db.test.ts` | Demonstrate hosted `/api/cron/retention` execution in Neon `audit_log` and complete independent security audit before release. |
| AC26 | Partial | `map/perf-panzoom.json`, [home-only Lighthouse configuration](../lighthouserc.json) | Measure usable map under 5 s cold and 2 s repeat on slow 4G at 4× CPU slowdown. Save main-page scores meeting 90/95/95/90 in SPEC order. |
| AC27 | Partial | `atlas/README.md` records first impressions | Complete paired evidence and six persona journeys in Manila and Cebu, track findings and publish at least ten Metro Manila comparisons with Google Maps walking directions. |
| AC28 | Partial | [Licence](../LICENSE), [setup](../README.md), [contributing](../CONTRIBUTING.md), [conduct](../CODE_OF_CONDUCT.md), [attribution](data-attribution.md) and [trust pages](evidence/trust/). | Verify production responses without JavaScript and a clean independent pipeline rebuild. |
| AC29 | Missing | No Android project in reviewed revision | Publish a Capacitor APK on GitHub Releases. Prove screen-off foreground location, notification, native speech and vibration and explain the browser limit. |
| AC30 | Partial | [Voice guide](VOICE.md), `atlas/README.md`, [language checks](../tests/unit/plain-language.test.ts) | Scan every rendered walker view and spoken prompt with only permitted detail exceptions. Record one primary action and five-second findings per screen and persona. |

## Operational gates

- [ ] Record candidate revision, CI and deployment results. Run `npm run verify`, `npm run pipeline:test`, build and critical Playwright flows at 390×844 and 1440×900. Save results, skips, data version and fixture boundaries alongside captures. Include real sign-in, offline recovery and denied access. (Milestone 3 baseline captures and synthetic passkey lifecycle saved in [live-m3](evidence/live-m3/README.md); final candidate release run pending Milestones 4–8.)
- [x] Confirm published Pages data freshness, byte ranges, CORS and pack integrity across published regions (`data/v202612161313/` checked via `scripts/data-check.mjs`) and check the deployed Vercel app against that version (`scripts/smoke-prod.mjs`, `.github/workflows/smoke.yml`). (Final candidate re-check repeats at Milestone 8.)
- [ ] Verify production Neon migrations, least-privilege grants, allowed origins, passkeys, weather updates and demo jurisdiction isolation. Demonstrate scheduled retention and deletion. (Production Neon DB, roles, origins, synthetic passkey export/delete, and dev-branch retention/Blob failure-recovery DB tests verified; confirm first hosted Vercel cron `retention.daily` `audit_log` entry and demo console isolation before sign-off.)
- [ ] Complete the independent security audit before launch. Test draft privacy, upload handling, abuse controls and revocation. Keep sensitive values and real trip data out of evidence.

## External dependencies

- [ ] Resolve the privacy notice contacts, registration assessment and photo abuse reporting process in [pre-release checks](DECISIONS.md#pre-release-checks).
- [ ] Obtain device and assistive technology evidence and verify external hosting, notifications and APK availability. Reserve new accounts, spending, system installs and real agency or venue contact for explicit owner approval.

## Later backlog

Native iOS distribution, Filipino interface and voice, and additional rail networks beyond the three required lines. Keep unfinished v1.0 criteria above open.
