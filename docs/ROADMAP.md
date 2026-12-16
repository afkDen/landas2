# LANDAS roadmap to a genuine release

Written 16 December 2026 from [the second milestone audit](research/audit-m2.md). The [release checklist](RELEASE.md) stays the gate: it says hold release, with 0 of 30 criteria verified at its baseline review. This roadmap orders the work that closes it. Nothing here counts as done until it is seen working in a real browser at phone and desktop size, with evidence saved.

**Sizes:** S is under a day, M one to three days, L three to seven days, XL more than a week. Sizes are rough and assume one person working.
**Rule:** a design, a mock or a local-only stand-in is never a finished live feature. Where a step needs something only the owner can provide (accounts, money, devices, contact with agencies or venues), it is marked **Owner** and the independent work continues around it.

## Order and why

1. Fix what a stranger hits first (production is broken).
2. Make the core walk trustworthy on a real phone.
3. Close the civic loop: report, confirm, fix, tell the reporter, and real Hatid.
4. Give officers, station staff and mappers real tools.
5. Rework the screens and brand so the product feels finished.
6. Prove everything with evidence and an independent security review.

Design work (milestone 5) can start earlier in parallel with milestones 2 to 4 because it touches different files; its exit gate comes later.

## Milestone 3: Live and honest (production works)

**Exit criteria.** On the production address, from a phone and a desktop browser: the map shows the street layer and the coverage note for Manila and Cebu City; sign-in with a passkey, account page, data export and delete all work with a synthetic account; station status loads; weather answers; every public API returns a correct status (401 when signed out, never 500). A scheduled smoke check fails the build on any 5xx. Evidence and results saved.

| Item | User benefit | Size |
|---|---|---|
| Connect the production database, run migrations, set environment values, verify roles and grants | Sign-in, reports, station status and weather start working for everyone | M |
| Make signed-out calls return 401 or an empty answer instead of 500 on `/api/me` and friends | The live site stops showing failures to strangers | S |
| Find why the street layer and coverage status do not show on production, fix it | Walkers see which streets fit them on the real site | M |
| Production smoke test in CI that visits key routes and public APIs and fails on 5xx or missing street layer | A broken deploy is caught before a person meets it | M |
| Close deletion and retention gaps across the database and file storage; add a clear "remove this device's local data" action | Privacy promises are true | M |
| Protected main branch and a production gate on the deploy job (**Owner**: repository settings) | Fewer bad releases | S |
| Local server: serve the data index files so offline size preview can be tried without the network | Faster, honest testing of downloads | S |

## Milestone 4: A walk you can trust

**Exit criteria.** One mid-range Android phone and one iPhone have done real walks in Manila and Cebu City with: spoken prompts heard, vibration felt, pocket view, automatic reroute when off route, arrival; planning and walking with the phone offline after a downloaded area; installation as a PWA. Persona walkthroughs for the wheelchair user, blind walker and senior are re-run with the real walks and the findings fixed or logged. Plan and live-direction screens use the sheet-over-map layout. Time to usable map under 5 s cold and 2 s repeat on the throttled profile.

| Item | User benefit | Size |
|---|---|---|
| Real-device guidance test: voice test, device speech, recorded clips, haptics, pocket view; fix what breaks (**Owner**: devices) | The core promise, directions with the phone in a pocket, is proven | L |
| Reroute and arrival on real walks; "Pin a problem" button on the live screen | Safe, quick reporting mid-walk; no lost trip | M |
| Plan screen rebuilt as map plus draggable sheet; desktop two-pane planner | The map is the hero; choose a route by looking at it | L |
| Offline: install, download Metro Manila and Cebu City, airplane-mode walk; low-data mode | Guidance that survives bad signal | M |
| Linked venue hours and accessible entrances on walking corridors | Routes through malls and stations only when open; end at the right door | L |
| Fix the unfinished walk cases found in the first walkthrough (verify entrance and links, name the street before offering a shorter walk) | Fewer dead ends | M |
| Saved places with Home and Work shortcuts and recent trips (on the device) | Daily trips are two taps | M |
| "Around me" callout mode: nearby crossings and places in plain English without a trip | Useful to blind walkers on any street | L |
| Scrubbable steepness and surface strip under the route card, linked to the map | See the hard parts before leaving | M |
| Hollow state for unknown: accessible-entrance line on every place card | A clear answer even when data is thin | M |
| Android build with a foreground location service, native speech and vibration, published as an APK (signing key generated in the project and kept as a repository secret; a store account only if the owner wants a store listing) | Screen-off guidance, which browsers cannot do | XL |

## Milestone 5: A civic loop that closes

**Exit criteria.** With a synthetic account and the real production database: pin a hazard during a walk, finish it after arrival with a photo whose location data is removed and faces and plates blurred before anyone else can see it; it appears on the map; a second person confirms or clears it; temporary reports expire by category; permanent ones need confirmation; a moderator merges a duplicate; the reporter is told when status changes. Hatid works end to end: encrypted live position, a contact opens the link with no account, sees position, route and ETA, receives overdue and arrival alerts; revoke, expiry and deletion are demonstrated and no listing or history exists. Evidence at both sizes.

| Item | User benefit | Size |
|---|---|---|
| Report lifecycle on the server: photo upload with privacy processing, categories, expiry, "still there" and "cleared" votes, rate limits, duplicate merge | The map heals itself | XL |
| Report layer on the map and a real report page with status; "My reports" shows sent reports and updates | Walkers see what is in the way, reporters hear back | L |
| Moderator queue and abuse reporting for photos (**Owner**: photo abuse process and privacy contacts) | Trusted reports, safe photos | L |
| Post-walk check: at most two yes or no questions, ignoring answers from far away or from the original reporter | Verified fixes with little effort | M |
| Hatid: encrypted session, public viewer, overdue and arrival alerts, revoke, expiry (push keys are generated in the project; needs the production database from milestone 3) | A contact can know someone arrived, without trusting the server | XL |
| Station status updates by walkers and venue managers; stale status falls back to Unknown | Lift information people can plan on | M |
| Accounts: profile and saved-places sync, only after separate consent | Same needs on a new phone, nothing shared by default | L |
| Fix remaining live-weather and flood handling after the database is up | Rain and flood routes use live data | M |

## Milestone 6: Tools for officers and mappers

**Exit criteria.** Demo jurisdictions are seeded and clearly marked; an officer account sees only its own area, heat cells appear only with at least five independent sources, hidden cells are counted, no reporter identity or trip data is visible; a barrier moves from scheduled to resolved with walker confirmation; a benchmark CSV and PDF export labelled "benchmark evidence, not a compliance certificate" is produced. Mapathons run with bounded shared tasks, offline checklists and a moderator for disagreements; verified fixes export as OpenStreetMap edit suggestions for human review. Real LGU or PDAO contact is a separate owner decision.

| Item | User benefit | Size |
|---|---|---|
| Role-based console with jurisdiction isolation and an audit log view | Officers see their area only | XL |
| Privacy-safe heat map, repair workflow, CSV and PDF exports | The report becomes something an office can act on | XL |
| Venue manager view: hours, exceptions, facility status | Owners keep their own place right | M |
| Mapathon list, bounded tasks, shared audit, disagreement review, progress | Volunteers know what to check next | XL |
| OpenStreetMap edit suggestion export (no automatic writes) | Local checks improve the shared map | M |
| Use the same OSM accessibility tags that other tools read | The work helps other apps too | S |
| LGU and PDAO outreach and any real contact (**Owner**) | Adoption | n/a |

## Milestone 7: Design and brand pass

**Exit criteria.** Every screen has been captured at 390×844, 820×1180 and 1440×900 in Light, Dark, Low glare and High contrast; tablet uses the desktop two-pane layout; no screen has a large empty area or two competing actions; axe passes on every main screen; the five-second test is recorded per screen; the mascot is redrawn and works at 16 px.

| Item | User benefit | Size |
|---|---|---|
| Tablet and desktop two-pane layouts for text pages (settings, community, console, hatid) | No half-empty screens | M |
| First-view improvements: last city or Manila start, invitation to open a city | The first screen is not a blank island | S |
| Layer sheet with visual rows; add "Reported problems" when real | Layers are understandable at a glance | M |
| Mascot redrawn flat in the Papel palette; separate 16 and 24 px mark; fewer appearances; poses for arrival, offline, lost signal, sent | Brand that is recognisable and calm | L |
| Branded loading, offline and error states | Failures feel handled | M |
| Copy proofread (the stray "(path)" and similar), all prompts read aloud once | Plain, correct words | S |
| Premium night and high-contrast pass with the lamp dots and route glow | Night walkers see the benefit | M |
| Motion pass that respects the Moving pictures setting | Smooth, never in the way | M |

## Milestone 8: Release evidence and gates

**Exit criteria.** The release checklist has no open criterion: all 30 are verified with saved evidence or explicitly deferred by the owner with a recorded reason. Lighthouse on the main public pages meets 90 performance, 95 accessibility, 95 best practices and 90 SEO. TalkBack and NVDA runs recorded. Six persona walkthroughs in Manila and one other city have been run on the finished product. Head-to-head with Google Maps walking directions on at least ten Metro Manila trips re-run and published. Independent security audit is complete, blocking findings fixed. Clean public repository, licence, README, contributing guide, conduct code, attribution page, and a pipeline anyone can rebuild. Privacy notice contacts and registration question resolved (**Owner**). CI is green on the release commit and the deployed build matches.

| Item | User benefit | Size |
|---|---|---|
| Performance on a throttled mid-range profile, Lighthouse gates | Fast on the phones people own | M |
| Screen-reader pass with TalkBack and NVDA; a non-visual twin of every map fact (route as steps, "nearby" list, "describe this area", keyboard pan and zoom) | Blind walkers can use the whole app | L |
| Evidence per criterion saved in the repo | Honest claims | L |
| Persona walkthroughs on the finished app in Manila and Cebu City | Findings from real use | L |
| Independent security review with fresh context; an outside paid auditor is the owner's choice | Location and health-adjacent data are safe | L |
| Weekly data rebuild proven from a clean checkout; freshness shown | Maps stay current | M |
| Release notes, version tag, public announcement (**Owner**) | People find it | S |

## Cross-cutting rules for every milestone

- Re-run the persona walkthroughs and the research scan at the end of each milestone, as the spec requires.
- Keep "what we know, what we don't, and when it was last checked" as the signature feature: show the last-checked date for facilities and crossings behind More info, and a plain note on every route.
- Keep the plain-language bar: no scores or technical terms on walker screens.
- Do not weaken design to raise a Lighthouse number; solve speed with engineering.

## Decisions taken for this roadmap

1. **Filipino comes before release.** The newer direction asks for Filipino and English guidance. Walker screens and spoken directions get Filipino in milestone 4, using a device voice where the phone has one, with text, earcons and vibration when it does not. This supersedes the earlier English-only launch note. Offline Filipino voice clips depend on finding a voice with suitable licence terms; until then, Filipino falls back to the device voice and text.
2. **Android ships as an APK on GitHub Releases.** No store account is needed. A Google Play listing needs an account and a fee, so it stays with the owner as an optional later step.
3. **The production database uses the existing provider project.** The project and its command-line sign-in already exist, so wiring preview and production is ordinary deployment work in milestone 3.

## Still needed from the owner

1. **Devices.** Which Android phones and iPhones are available for the real-walk tests? Until then, device checks stay listed as gaps.

## After-release backlog

Not needed for release. Order is by likely value; none of it is committed.

| Item | Why it can wait | Size |
|---|---|---|
| Filipino interface and voice (formal and conversational options) | English-only decision; no free redistributable Filipino voice found | XL |
| Native iOS build or store listing | Web app works on iOS browsers | XL |
| More rail and ferry networks beyond LRT-1, LRT-2 and MRT-3 | Spec limits v1.0 to three lines | L |
| Real jeepney and bus stop hand-off (link to Sakay or similar) | Walking is the focus | M |
| New Philippine open data feeds (road works, flood warnings, transport feeds) once the data matrix is accepted | Needs licence and quality review | L |
| Smaller-city coverage push: partnerships with local mappers | Needs outreach | XL |
| 3D audio callouts and headphone direction | Browser support is weak | L |
| Wearable or watch haptics | Out of scope | XL |
| Neighbourhood accessibility summaries and disaster preparedness pages | Useful, not required | L |
| Caregiver-assisted planning (plan for another person with consent) | Needs account sync first | L |
| Venue self-service portal with verification | Needs staff and support | XL |
| Photo-first report start and quick templates | Improvement over the first report flow | M |
| Community leaderboards (opt-in) | Research says use sparingly | S |
| Bookmarks and tracks import and export | Nice for power users | M |
