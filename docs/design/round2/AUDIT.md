# Round 2 audit: structure first, then looks

Date: 2026-12-20. Build audited: the live site (https://landas2.vercel.app, `main` as deployed today).
Screens: every public route at 390 × 844 (phone) and 1440 × 900 (desktop), in `before/` (74 files, made by
`shoot-before.mjs` and `shoot-before-map.mjs`, location set to Manila City Hall). Signed-in and live states that the
public build cannot reach without an account were judged from today's end-to-end evidence: `docs/evidence/account/`,
`console/`, `hatid/`, `guidance/`, `reports/`, `community/`, and the persona walkthrough shots in `docs/walkthroughs/m2/`.

The owner's words, twice: "still seems quite lackluster", "mediocre", "a lot of empty areas", "unusable for actual
users". This audit agrees, and finds that the cause is mostly **structure**, not paint. Round 1 repainted a layout that
was already wrong for a navigation app.

## 1. The verdict in five lines

1. **No home base.** There is no persistent navigation. Everything except the map hides behind a "You" menu, so a
   first-time user can't tell what the app does beyond searching (five-second test: fail).
2. **The task is split into pages.** Search, place, plan and "your walk" are separate pages with Back buttons, where
   every reference product keeps one map and changes the panel or sheet on top of it.
3. **The layout came from a theme, not from the task.** The "paper atlas" idea set the layout too: a 300 px side
   column and a 680 px "folio", ink rules, serif in buttons. On a 1440 px screen that leaves 60–70% of the canvas empty.
4. **The map paints everything and says nothing.** At city zoom the whole network is navy (Standard fits everywhere),
   transit badges cover it, and at street zoom roads become bundles of grey casings. There are no sidewalks, crossings,
   corners or lamps a walker can read, though the data has them.
5. **Unexplained controls.** "Standard · Zoom in for details ⓘ", "Manila · Partly checked", "Show map / Show more",
   two primary buttons on home. Each one asks the user to decode the app.

## 2. Five-second test, screen by screen

Read as a tired 70-year-old at dusk and as someone who has never used a map app. "Pass" means both would know what
the screen is for and what to do next within five seconds.

| # | Screen (before/) | Phone | Desktop | What goes wrong | Fix (DIRECTION / SCREENS id) |
|---|---|---|---|---|---|
| 01 | Map home `01-home-*` | fail | fail | Opens on the whole country. Two primaries side by side ("Where are you going?" in serif, "Plan a walk"). The status card "Standard · Zoom in for details ⓘ" is unexplained. Nothing near me. | Open at street level around me; one search in the sheet; saved places and "Near you" rows; status card removed, its job moved to the needs row and map chip (W2 HOME) |
| 01b | You menu `01b-*` | fail | fail | Settings, profiles, downloads, reports, community, account and about all live in one hamburger list. | Bottom nav / rail: Map, Saved, Help out, You (W1 SHELL) |
| 02 | Search `02-search-*` | pass | fail | Three suggestions, then a blank page; desktop is a narrow column over an empty canvas, with no map. | Search lives in the home sheet / panel over the map; results with walking time and step-free hint (W2 SEARCH) |
| 03 | Plan, empty `03-plan-empty-*` | fail | fail | A form page before you have chosen anything. | Removed: Plan opens only with a destination; From defaults to "Your location" (W3 PLAN) |
| 04 | Plan with routes `04-plan-routes-*` | fail | fail | Phone: "Show map / Show more" bar, then the habi strip, then the route card; Start is below the fold. Desktop: Save, Set Home, Set Work clutter above the routes; the first route starts below the fold. | Route cards first, habi strip behind "Why this route?", pinned "Start walking" (W3 PLAN) |
| 05 | Place `05-place-*` | pass | fail | Thin column with a lot of empty canvas; map hidden on desktop. | Place lives in the panel / sheet with the map beside it (W2 PLACE) |
| 06 | Station `06-station-*` | pass | fail | "Walk here" and "Plan a walk here" compete; the dashed unknown box and the stairs caution repeat each other. | One primary "Directions", one notice, entrance markers on the map (W2 STATION; M2 finding 9) |
| 07 | Station, unknown `07-*` | pass | fail | Desktop: 300 px heading column, a few lines, the rest empty. | Same station layout as 06 (W2 STATION) |
| 08 | New report `08-report-new-*` | pass | fail | Form floats in the middle of an empty page; no map although a report is a place. | Report flow in the panel with the map pin beside it (W4 REPORT) |
| 09 | My reports `09-*` | pass | fail | Empty state is a sentence on an empty canvas. | Help out › My reports, rows with state, empty state with the turtle and one action (W4) |
| 10 | Hatid start `10-hatid-new-*` | pass | fail | Desktop folio with one form. | Hatid sheet over the walk map (W4 HATID) |
| 11 | Hatid bad link `11-*` | pass | pass | Clear. | Keep wording; new shell |
| 12–13 | Offline areas `12-*`, `13-*` | pass | fail | Desktop list in a narrow column; the area picker has no map preview. | Saved › Offline areas with the area drawn on the map (W4 OFFLINE) |
| 14 | Profiles `14-*` | pass | fail | Wall of option cards; desktop half empty. | You › Your needs: one card per profile in a two-column grid (W3 PROFILES) |
| 15 | Settings `15-*` | fail | fail | Long ruled page; settings that change the map have no preview and no plain explanation (owner's complaint). | You › Settings in grouped cards; each map setting says what it changes and shows a small preview (W4 ACCOUNT) |
| 16–17 | Sign in, account signed out `16-*`, `17-*` | pass | fail | Desktop: one small card on a large field. | Sign in in a centred card with the turtle; account page in the 1200 px grid (W4 ACCOUNT) |
| 18 | Community `18-*` | fail | fail | "Help check streets" title, then an empty state and two links; 60% of the desktop is empty; no map, though everything here is about places. | Help out page: hero with one action, a map of problems near you, "Near you" reports, mapathons, my reports (W5 COMMUNITY) |
| 19 | Console, public `19-*` | pass | pass | Officer-facing, numbers labelled. | Rail shell; keep content (W5 CONSOLE) |
| 20–23 | Coverage, data, privacy, safety | pass | fail | Long text in a 680 px column, 300 px side note; reads as a document, not an app. | Content pages in the 1200 px grid with a section list; coverage gets a map (W5 / W4 TRUST) |
| 24 | Not found `24-*` | pass | pass | Fine. | New shell |
| 25 | Your walk / go `25*-go-*` | fail | fail | Checkboxes, "Test voice", Start and Hatid stacked; you have to read a form before walking. | Removed as a page: Start walking goes straight to guidance; voice and Hatid are inside guidance (W3 GUIDE) |
| — | Directions while walking (`docs/walkthroughs/m2/02-*`, `08-*`) | pass, finding | fail | Blue sign and four buttons; no map; bottom third of the phone and half the desktop empty (M2 finding 8). | Heading-up map under the sign, rail of three buttons, ETA foot; desktop panel with next steps (W3 GUIDE) |
| — | Hatid contact view (`docs/evidence/hatid/`) | pass, finding | pass, finding | Walker dot, start ring and destination dot look alike, no key (M2 finding 11). | Distinct marks plus labels on the map (W4 HATID) |
| 26–30 | Map at street zoom `26–30-*` | fail | fail | Navy spaghetti at z15–16; grey casing bundles at z17; transit badges everywhere; no sidewalks, crossings, kerbs or lamps; night is a navy grid. | The street-level map (DIRECTION §6; W1 base style, W2 street detail) |

Of the 24 rows: on the phone 14 pass, 2 pass with a finding and 8 fail; on desktop 3 pass, 1 passes with a finding
and 20 fail. Desktop is where the layout breaks.

## 3. Struggles by persona

**Tired senior (Manila, phone, 200% text).** Home opens on the Philippines; she has to know to zoom or search. Two
blue buttons with the same weight ("Where are you going?" vs "Plan a walk"): which one? On the plan screen, Start is
below a strip of coloured cells she does not understand. At 200% text the icons stay tiny next to 32 px words
(M2 finding 13). The station page tells her twice that there are stairs, then offers two different ways to walk there.

**Blind walker (VoiceOver / TalkBack order).** Reading order on home: logo, You, the status card's three parts
including an info button with no context, then the map, then layers, Nearby, locate, then search and Plan. The two
things she came for come last. The status card is read as "Standard, Zoom in for details, button, More information".
No landmark tells her where the main task is. On guidance, the next crossing is spoken as data (M2 finding 12, fixed
separately). On the plan page, the route choice is a list of buttons without a group name.

**Wheelchair user (Manila, desktop and phone).** At z17 with the wheelchair profile, the map shows many grey lines per
street and no sidewalks, kerb ramps or crossings, so he cannot check a corner himself before he goes. "Fits" paint
covers the whole network, so the blocked exceptions (the only thing he needs to see) are drowned. The station page puts
the step-free entrance in a sentence, not on the map.

**First-time user.** She sees a country map, a status card, a "You" menu and two buttons. She cannot tell that LANDAS
checks sidewalks, has saved places, works offline or lets her help. Nothing explains why some streets are navy.
Settings change the map with no preview.

## 4. Empty areas and weak hierarchy (Rule 12)

| Screen | Empty share of the first view | Cause |
|---|---|---|
| Community desktop (`18`) | about 60% | 300 + 680 px folio centred on 1440 px, one empty state |
| Settings desktop (`15`) | about 55% above the fold, long scroll below | one 680 px column of ruled rows |
| Station unknown desktop (`07`) | about 65% | heading column plus a few lines, no map |
| Directions while walking (M2 `08`) | phone lower third, desktop about half | sign and buttons, no map |
| Search desktop (`02`) | about 75% | three suggestions in a column |
| Plan desktop (`04`) | route below the fold | utility buttons above the main content |

Hierarchy problems that repeat: serif display type in buttons and rows makes everything look like a title; ink rules
give every section the same weight; secondary actions (Save, Set Home, Set Work, Show more) sit above the main one;
two filled buttons on home and on the station page.

## 5. Scored against real products

0 = missing, 1 = weak, 2 = good, 3 = as good as the best reference. "Best" names the product that does it best.

| Criterion | LANDAS today | Best reference | What they do that we don't |
|---|---|---|---|
| Opens where you are, map-first | 0 | Apple Maps, Google Maps | Open at street level on your dot with the sheet at rest showing search plus recents |
| Persistent navigation | 0 | Google Maps (bottom tabs), Citymapper | 3–5 labelled tabs; nothing important behind a hamburger |
| One task surface | 1 | Apple Maps (sheet), Google Maps desktop (panel) | Search, place, directions are states of one sheet or panel over one map |
| Route choice clarity | 2 | Citymapper, Google Maps | Big time on the right, reason on the left, Start always visible |
| Guidance with map context | 1 | Google Maps, Waze, Komoot | Turn banner top, heading-up map, ETA strip bottom |
| Accessibility information on the map | 1 | Wheelmap, Google Maps (wheelchair-accessible places) | Entrances and their status on the map, not only in text |
| Audio-first support | 2 | Soundscape | Callouts and "what's around me" summaries; we have voice but no "Close by" |
| Street-level cartography | 0 | Apple Maps (detailed city), Google Maps (crosswalks in some cities), Komoot (surface) | Sidewalks, crossings, surface and lanes at high zoom, calm at low zoom |
| Inspect anything on the map | 0 | OSM (feature query), Apple Maps (place cards) | Tap a street, crossing or corner and get a card in plain words |
| Time of day | 1 (night theme exists) | Apple Maps, Google Maps | Map follows real sunset; night colours from local time |
| Empty and error states | 1 | Citymapper, Grab | Mascot or illustration plus one action, never a bare sentence |
| Community contribution | 1 | Wheelmap, Waze | Contribution is one tap from the map and shows what is near you |
| Local fit (jeepneys, stations, flooding) | 2 | Moovit, Grab | Jeepney and station first-class; flood and rain modes (we have the data) |

Total 12 / 39. The prototypes in `lab/` target 30+ (see DIRECTION §11).

## 6. Checklists

**impeccable (Operate mode, product register).** Violations: the world (paper atlas) supplied layout and navigation,
not just type and palette (the rule says it may lend type, palette, density and one signature move only); "a working
screen never reads as a newspaper" (folio, ink rules, serif display everywhere); category default "grey screen with one
accent" on most pages. impeccable `detect` on the live build found 2 warnings (desktop): `icon-tile-stack` on the
station page and `first-viewport-column-overflow` on settings (one column 149% of the viewport while the side column
is 6%: the folio problem measured).

**frontend-design calibration.** Cream + serif + broadsheet hairline rules is listed as a generated-design cliché. That
explains why round 1 read as "templated" despite the care in it.

**taste (applicable parts).** "Never an empty ground" fails on 9 desktop screens. "One main action" fails on home and
station. Equal left/right edges fail on the desktop folio (300 px left column, ragged right).

**UI UX Pro Max (app checklist).** Fails: adaptive navigation (no bottom nav on phone, no rail on desktop); mixed
navigation patterns (Back buttons, a hamburger and inline links); map text alternative (critical: nothing lists what
the map shows near you for a screen-reader user); clustering (transit badges overlap); empty states with an action.
Passes: touch targets 48 px, contrast, reduced motion on the map camera, focus rings.

**Accessibility (hard gate).** The M2 walkthrough found axe clean on 62 screen checks after fixes; the problems above
are task-flow and comprehension problems that axe cannot see. Reading order on home and the lack of a list
alternative to the map are the two that matter most.

## 7. Why round 1 failed

- It answered "make it beautiful" with a **theme** (paper atlas) and let the theme decide layout and navigation.
- It kept the **page-per-step** structure from v1 (search page, place page, plan page, your-walk page) and repainted it.
- It used **serif display type** for task UI (buttons, questions, rows), which slows reading and flattens hierarchy.
- It used **ink rules instead of grouping**, so every section looks equally important and pages look like documents.
- It treated the map as a **status display** (colour every street by fit) rather than as a picture of the street.
- It judged screens one at a time, never the **flow** across them.

## 8. Every problem tied to a fix

| Problem | Fix | Where specified |
|---|---|---|
| No persistent navigation; You menu hides everything | 4-tab bottom nav (phone), rail (desktop): Map, Saved, Help out, You | DIRECTION §2; SCREENS W1-SHELL |
| Page per step | Map stays; home, search, place, station, plan are states of one sheet / panel | DIRECTION §2; SCREENS W2, W3 |
| Desktop empty canvas | Rail + 420 px panel + map; pages without a map use a 1200 px card grid with a map where there is a place | DIRECTION §3; SCREENS W1-PAGE |
| Opens on the country | Open on the user's location at z15 (or last place), sheet at rest | SCREENS W2-HOME |
| Two primaries | One primary per screen, search is not a button-shaped primary | DIRECTION §7 |
| Unexplained status card | Removed; profile shown as "Your needs" row; map chip explains what the map shows | SCREENS W2-HOME, W2-STREET |
| Navy spaghetti | Fit colour shows exceptions only (blocked always; fits tint only when the profile has limits) | DIRECTION §6.3 |
| No sidewalks, crossings, corners | Street-level cartography from the pedestrian tiles | DIRECTION §6; SCREENS W1-MAP, W2-STREET |
| Can't inspect the map | Tap or keyboard-select any feature → plain-words card | DIRECTION §6.5; SCREENS W2-STREET |
| Night is a navy grid | Time of day follows the sun; lamps on lit streets at night | DIRECTION §6.6 |
| Plan: Start below the fold, clutter above | Route cards first, pinned Start, utilities in the overflow | SCREENS W3-PLAN |
| Your walk page | Removed; settings live inside guidance | SCREENS W3-GUIDE |
| Guidance without map (M2 8) | Map under the sign, rail, ETA foot | SCREENS W3-GUIDE |
| Station dead end (M2 9) | One "Directions" primary, one notice, entrances on the map | SCREENS W2-STATION |
| Hatid dots alike (M2 11) | Walker dot with halo and label, start ring, destination pin with name | SCREENS W4-HATID |
| Icons fixed size at 200% (M2 13) | Icons and tiles sized in rem, stroke follows text weight | DIRECTION §9; SCREENS W1-SHELL |
| Settings unexplained | Each setting says what it changes, with a preview | SCREENS W4-SETTINGS |
| Serif in task UI | Atkinson for all task UI; Fraunces only for brand moments | DIRECTION §4 |
| No screen-reader alternative to the map | "Close by" list in the inspect card and "Near you" rows on home | DIRECTION §6.5; SCREENS W2 |
