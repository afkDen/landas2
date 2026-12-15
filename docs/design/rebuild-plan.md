# Screen rebuild plan (design system v2)

The screens are rebuilt on `DESIGN.md` (Papel with a night map and the habi strip) in seven waves, in the order of the
UX audit §7.9, adjusted so each wave starts from the parts it needs. Within a wave, at most three screens are built at
the same time; the "Parallel" column says which. A wave starts when the wave before it has closed, except where a row
says otherwise.

Binding for every screen: `DESIGN.md`, `docs/design/ux-audit.md` §7 (information architecture and flows),
`docs/design/reference-board.md` "Conclusions", `docs/design/data-honesty.md` §3 (map states), `docs/VOICE.md`. The
prototypes in `docs/design/directions/a-papel/` (base), `b-gabi/` (night map) and `c-habi/` (the strip) are the visual
reference; take structure and craft from them, never their hand-placed data.

## Done means (every screen, every wave)

1. **Anti-slop review clean:** impeccable review of the screen against `DESIGN.md` and its craft floor, and
   `impeccable detect` on the running page, with no P0 or P1 finding left (the accepted Fraunces `overused-font` finding
   excepted, `DESIGN.md` §17).
2. **The 21st `check` clean** on every changed component and stylesheet (info-level token notes allowed).
3. **Browser evidence saved** at 390 × 844 and 1440 × 900, light and dark (night where the screen is used at night),
   under `docs/evidence/<wave>/`, plus 200% text at 390 px for any screen with a form or a list.
4. **The five-second test** written down for the screen: what a tired senior and a first-time user see first, and that
   it is the task.
5. **One primary action**, visibly the heaviest thing (the e2e budget of one visible `.btn-primary` stays).
6. **axe clean:** zero serious or critical findings in every theme; keyboard and screen-reader pass on the screen.
7. No banned word, number or source name on a walker screen (`src/i18n/banned-terms.json` test).
8. No unit tests for presentational components (Standing Rule 14). Tests only where a bug is costly: fit and "likely
   fine" expressions, routing costs, offline, auth, privacy. Tests that only pin markup the wave replaces are rewritten
   or deleted in that wave.

## Waves

### Wave 1. The shell: lockup, "You" menu, status line and status sheet

| Screen or part | Replaces or absorbs | Parallel |
|---|---|---|
| 1a. Header and lockup on map screens (phone logo tab, desktop panel masthead), the "You" menu (phone sheet, desktop panel view) with its groups | the home's text wordmark (`h1.wordmark`); part of "brand icon masters" (the lockup only) | yes |
| 1b. Status line and the status sheet (profile item first, area level, Ligtas, rain, flood, offline; "What the lines mean" key) | the mode chips, the mode cards, the layers card's legend and mode switches, the floating legend card, the "Zoom in…" notice | yes |
| 1c. Shared parts: sheet (heights, visible Close, pinned foot), panel frame (480 px), rows with timetable numbers, notices without side bars, the `<Turtle>` player (stills, lazy loops, reduced motion) | "mascot animations and component" | yes |

Criteria (besides "Done means"): every map screen reaches the menu in one tap; every status item explains itself in
one sentence and in the status sheet; the turtle appears in the status sheet at 44 px and nowhere on the map.

Tests that pin old markup: `tests/e2e/map.spec.ts` expects the home `h1` to read "LANDAS" (line 75) and `.map-notice`
(line 119): rewrite to the lockup's accessible name and the new home title. `tests/e2e/modes.spec.ts` drives
`.mode-chip[data-mode=…]`, `.mode-card`, `.layers-card` and `.panel-legend, .legend`: rewrite against the status line
items and the status sheet by role and name (the behaviour it checks, modes turning on and off and saying why, stays).

E2E to keep or add: keep the modes flows (rewritten); add "open the You menu and reach Downloaded areas, Your needs and
Sign in".

### Wave 2. Mobility needs: the profile control, first run, profiles

| Screen or part | Replaces or absorbs | Parallel |
|---|---|---|
| 2a. The profile control (status item → profile sheet: the five profiles, current limits in plain rows, "When we don't know: Be careful / Be hopeful") | the plain "Standard" chip | yes |
| 2b. First run: three short skippable steps with the turtle (welcome, how do you get around, where do you walk most); never blocks the map | "onboarding and profiles" (onboarding part) | yes |
| 2c. Profiles screen ("Your needs"): named profiles, each limit a plain row, sources behind More info, "Set up for someone else" | "onboarding and profiles" (profiles part); the `/profiles` placeholder | yes |

Criteria: a first-time walker picks a profile in under three taps or skips; the profile shows on every map screen; the
first run's turtle nods once and stays still under reduced motion.

Tests: none pin these placeholders beyond the route list. E2E to add (critical): "first run → choose Wheelchair → the
map shows Wheelchair in the status line, and it survives a reload".

### Wave 3. The map, the street sheet, route choice, walking and arrival

| Screen or part | Replaces or absorbs | Parallel |
|---|---|---|
| 3a. The map style of `DESIGN.md` §11 for every theme: "likely fine" per `data-honesty.md` §3–§4 (`src/map/fit.ts` expression with its unit tests), unknown as the plain street, fits casing and night glow, lamp dots and wash, quiet flood hatch, fewer stop badges, POI labels from z17; the street sheet (tap a street: its state in one line, "Why?" with each detail, "Avoid this street") and its non-visual twins ("Nearby" list, "Describe this area") | "non-visual twin"; the routing-cost change for "likely fine" (its tests) belongs to the same wave but is not a screen | yes |
| 3b. Route choice: up to three named cards with timetable numbers, the inked route (day) and lit path (night), "Why this route?" with the habi strip, honest failure; "Start walking" / "Send to my phone" | "plan screen"; the `/plan` placeholder and the station page's summary-with-a-line | yes |
| 3c. Guidance and arrival: instruction card, right rail (Pin, Repeat, Pocket), habi progress strip, pocket view; arrival with the turtle's lift | "guidance"; the `/go` placeholder | starts when 3b's route data shape is fixed; may overlap 3b's polish |

Criteria: the map shows fits, likely fine and blocked distinctly in all themes and in high contrast (colour-blind
emulation checked in DevTools on the real map); dashes appear only on a chosen route's unchecked parts; the night map
shows lamp dots only on streets mapped as lit; the route draws once and appears whole under reduced motion; guidance
has no turtle and nothing moves on its own.

Tests that pin old markup or style: `src/map/style.test.ts` checks v1 shapes ("the three states differ by width and
dash": `ped-unknown-line` dasharray `[0.01, 2]`, the hollow `ped-unknown-core`, `FIT_LAYERS` membership): rewrite to
the v2 grammar (likely thinner than fits and solid; no unknown line; blocked bars unchanged), keep the validity, layer
budget, origins and glyph tests. `src/modes/map-style.test.ts` uses a v1 palette fixture (`fits: '#075E80'`): a fixture,
not a pin; update it with the file. `tests/e2e/map.spec.ts` flows that wait on fit layers by id: update ids.

E2E (critical, add): "search a station → Walk here → three route cards → Start walking → the first instruction is
spoken text in the live region → End"; "Send to my phone shows a link and a code on desktop". Keep: map loads with the
credit, keyboard focus on the canvas.

### Wave 4. The desktop planner panel, place and station pages inside it, search in the sheet or panel

| Screen or part | Replaces or absorbs | Parallel |
|---|---|---|
| 4a. The idle desktop panel, full: question bar, your places, today near you (elevators out, reported problems), planning for someone else, the turtle at rest | the mostly blank 400 px panel | yes |
| 4b. Place and station pages inside the sheet (phone) and panel (desktop), the map flying to the place and showing entrances and elevators; one caution, never repeated | the full-page station and place screens (`/station/:id`, `/place/:id` keep their URLs) | yes |
| 4c. Search inside the sheet or panel, map behind, lettered pins matching rows, line badges, walking time per row | the full-page `/search` | yes |

Criteria: no desktop panel shows a blank lower half; a caregiver plans a route for someone else from the panel without
leaving the map; MRT-3 and LRT-2 rows are told apart by word and shape.

Tests: `tests/e2e/search.spec.ts` measures `.srch-field` at 56 px (line 138): rewrite to the 60 px field by role.
`tests/e2e/stations.spec.ts` keeps its headings, sources and one-primary checks; update selectors if the page moves into
the panel. Keep the search quality tests (Filipino words, Cebu streets).

### Wave 5. Offline, reports, Hatid, settings, account and sign-in, trust pages, community

Run as two sub-waves of at most three:

| Screen or part | Replaces or absorbs | Parallel |
|---|---|---|
| 5a-1. Downloaded areas and download an area (the area outlined on the map in the panel) | the narrow offline column; its side-bar notice (`offline.css`) | yes |
| 5a-2. Reports: pin a problem (one tap while walking), the report sheet flow, my reports | "reports"; `/report/*`, `/me/reports` placeholders | yes |
| 5a-3. Hatid: start sheet, the active item in the status line, the viewer page | "Hatid"; `/hatid/new`, `/h/:id` placeholders | yes |
| 5b-1. Settings (Display and sound: text size, theme, high contrast, Moving pictures; guidance voice and vibration) as a two-column page | the `/settings` placeholder | yes |
| 5b-2. Sign in, recovery and the account page as composed two-column pages, one framed block ("Keep your account safe") | the single-card account page | yes |
| 5b-3. Trust pages (how well areas are checked, data sources and licences with both font credits, privacy, safety) and community (help check streets, mapathons, audits, listing "likely fine" streets first) | "trust pages", "community" | yes |

Criteria: every non-map page on desktop uses the two-column layout with no empty half; the account page's only filled
button is the one that matters now; Hatid never shows the turtle near an overdue state and says "a navigation aid, not
an emergency service".

Tests: `tests/e2e/offline.spec.ts` keeps its download and route checks (`.off-check` data attributes are behaviour, keep
them); `tests/e2e/auth.spec.ts` keeps its headings and flow, update screenshots only. Add nothing presentational.

### Wave 6. The console

| Screen or part | Replaces or absorbs | Parallel |
|---|---|---|
| 6a. Console shell: left rail (Overview, Barriers, Repairs, Coverage, Exports, Stations), the jurisdiction map | "console"; `/console/*` placeholder | yes |
| 6b. Ruled tables with tabular figures and plain labels; the habi strip in the coverage column with its number beside it; repair states before / scheduled / resolved | — | yes |

Criteria: Atkinson only, 16 px body, no turtle; every number has a plain label; privacy thresholds explained in More
info. E2E: "an officer opens the console and exports the evidence file" (critical, add).

### Wave 7. Brand and motion pass, then the persona walkthroughs

| Part | Replaces or absorbs | Parallel |
|---|---|---|
| 7a. Logo files and splash in the v2 lockup and grounds (the inline splash and `theme-color` still use the v1 ground), app icon check, icon stroke 1.75 across the sprite | "brand icon masters" | yes |
| 7b. Motion pass: one authored moment per context (route ink, lit path, sheet, cards, turtle), reduced-motion and "Moving pictures" checked on every rebuilt screen, a short recording of each signature move | finishing "mascot animations and component" | yes |
| 7c. Performance check on a throttled mid-range profile; re-baseline `lighthouserc.json` with measurements if a justified design is blocked; decide whether Fraunces latin-ext leaves the offline cache | — | yes |

Then the six persona walkthroughs (wheelchair user, blind walker, senior, night-shift walker, caregiver, LGU officer) in
Manila and Cebu City, fixes filed and made.

## The critical e2e flows after the rebuild (keep this list small)

1. Home → search → station → Walk here → route choice → Start walking → guidance → arrival.
2. First run → choose a profile → it shows in the status line and survives a reload.
3. Status line → status sheet → turn a mode off and back on.
4. Download an area → route works offline.
5. Pin a problem while walking → finish the report after arrival.
6. Sign in with a passkey → account → sign out (existing auth flow).
7. Officer → console → export evidence.
8. Every screen: one visible primary, one `h1`, axe clean (existing sweep, kept).
