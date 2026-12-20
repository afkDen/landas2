# Round 2 direction: Street level

Date: 2026-12-20. Decision of record for the round 2 redesign; `DESIGN.md` points here for everything it supersedes.
Evidence: `AUDIT.md` (what is wrong and why), prototypes in `lab/` (real stack, real data), screenshots in `after/`.
Build plan: `SCREENS.md`.

## 0. The direction in five lines

1. **A working navigation app, not a printed atlas.** Map first, one task surface over it, persistent navigation.
2. **Phone:** a bottom bar with four tabs (Map, Saved, Help out, You) and an Apple Maps-style sheet that holds search,
   place, station and plan. **Desktop:** a navigation rail, a 420 px task panel and the map. Task flows (plan, walk)
   hide the bar.
3. **Pages without a map** use a 1200 px grid of grouped cards (and a map wherever the page is about a place), never a
   thin column on an empty field.
4. **The signature is the street-level map:** sidewalks, zebra crossings, kerb ramps, lamps and the real sun, readable
   at street zoom and calm at city zoom. Every feature can be tapped and explained in plain words.
5. **Atkinson for every word you act on; Fraunces only for brand moments.** Indigo means "this is for you / do this";
   jade (the turtle's shell) marks community and help; structure comes from grouped cards, not ink rules.

### 0.1 Quiet by default, everything one tap away (owner, 2026-12-21)

Every feature stays, but a first visit shows only what most walkers need. Everything else waits behind a clear switch,
"More info" or a layer toggle, and once turned on it stays on.

- **Map layers.** On by default: the base street picture, route fit, train stations (few, and they carry the step-free
  badge) and reports near you. Off by default: bus and jeepney stops, rest stops (benches, shade, water, toilets,
  shelters) and flood areas. A need profile may turn on what it relies on (for example rest stops for a senior or
  cane profile) and says so in plain words. Choices are saved on the device.
- **Map symbols** are told apart by plate colour and shape, not by glyph alone: transit is a circle, rest is a
  rounded square, a station is the larger plate with its badge, reports and hazards are the warning triangle, and
  street detail (lamps, trees, entrances, beeping crossings) is small and has no plate. Symbols always draw above
  labels, and labels give way to them.
- **Banners and chips** appear only when they change what the walker should do now (night, rain, flood, a report on
  the route). A standing status ("Partly checked") lives one tap away, not on top of the map.
- **Settings** start at the choice a tired first-time user would pick. Every default is listed with its reason in
  the wave's evidence README.
- **The test** for every screen: is anything shown here that this person didn't ask for and doesn't need right now?
  If so, move it behind a tap. Is anything they need missing or hard to find? If so, bring it forward.

## 1. Why round 1 failed, and how this avoids it

| Round 1 | Effect | Round 2 rule |
|---|---|---|
| The "paper atlas" world decided layout and navigation | Folio pages, ink rules, serif buttons: a document, not a tool | The world may lend type accents, palette and one signature move. Layout and navigation come from the task and from proven navigation apps (impeccable Operate mode). |
| Page per step (search → place → plan → your walk) | Lost map context, Back-button chains, empty desktop | One map; home, search, place, station and plan are **states of one sheet / panel** |
| No persistent navigation, "You" hamburger | Features invisible; five-second test fails | Four labelled tabs on phone, rail on desktop |
| Serif display type in task UI | Slower reading, flat hierarchy, "templated" look (frontend-design calibration names cream + serif + hairline rules as a generated-design cliché) | Atkinson for task UI; Fraunces only in hero titles, the wordmark and first-run |
| Map coloured by fit everywhere | Navy spaghetti; exceptions drowned | Map is a picture of the street; colour shows exceptions only |
| Screens judged one at a time | Flows broken between screens (station dead end, "Your walk" form) | Every flow is specified end to end in `SCREENS.md` with acceptance checks |

## 2. App shell and navigation

**Phone (below 1024 px).**

- **Bottom navigation bar**, always visible on the four top-level destinations, hidden in task flows (plan, guidance,
  report, Hatid setup) where a Back or End control takes its place. Four tabs, icon over label, 72 px tall at 100% text
  (sized in rem, so it grows with text): **Map**, **Saved** (saved places, recent searches, offline areas), **Help
  out** (pin a problem, check streets, mapathons, my reports), **You** (your needs, settings, account, about). The
  active tab has a soft indigo pill behind its icon (Material 3 navigation bar pattern, the 21st "Mobile Navigation
  Tabs" and "Bottom Nav Bar" structures).
- **The sheet.** On the Map tab the map fills the screen and a sheet rises from above the bar. Three rest points:
  peek (search field and the first row, about 236 px), half (default for home, place, station: 47–62% of the screen),
  full (search typing, long station pages). The sheet holds **search → results → place / station → plan** as states;
  the map stays and reframes. Pattern: Apple Maps' sheet; snap points from the 21st "Astryx Bottom Sheet" structure
  (half viewport plus a short peek).
- **Floating map controls** (layers and time of day, locate) sit on the right edge just above the sheet, 48 px, never
  over the sheet.
- **Plan and guidance hide the bar.** Plan keeps a pinned "Start walking" foot; guidance has its own top banner, side
  rail and ETA foot.

**Desktop (1024 px and up).**

- **Navigation rail** (88 px): the turtle mark, then the same four destinations, icon over label, active pill
  (Material 3 navigation rail; 21st "Settings Sidebar Layout" for the rail-plus-content grid).
- **Task panel** (420 px, grows with text up to half the screen): the same states as the phone sheet, scrolled, with a
  pinned foot for the one primary action. Pattern: Google Maps desktop.
- **The map** takes the rest. Controls top right.
- Keyboard: `/` focuses search; `Esc` steps back one state; arrow keys pan; `+`/`-` zoom; Tab reaches every map
  feature through the "Close by" list (§6.5).

**Removed:** the masthead, the "You" hamburger, the status card ("Standard · Zoom in for details ⓘ"), the separate
search, place, plan and "your walk" pages, "Show map / Show more", the second primary on home.

## 3. Page layout system (no empty areas)

Three layouts, nothing else:

1. **Map + task surface** (Map tab, plan, guidance, place, station, report on a map, Hatid): phone sheet or desktop
   panel over a full map. The panel is never shorter than its content needs and never leaves the map unused.
2. **Content grid** (Saved, Help out, You, settings, account, about, coverage): rail + content up to 1200 px, centred,
   with 40 px side padding. Desktop uses a 7/5 two-column grid (main / side) or a three-column card grid; every page
   has something in both columns in the first view. A page about places (Help out, coverage, offline areas) puts a map
   card in the main column. Phone: one column, the bottom bar, the same order.
3. **Focused task** (sign in, recovery, first run): a centred 480 px card with the turtle, on the canvas colour.

**Grouping, not rules.** Sections are a 20 px bold title over a card of rows. Rows are 64 px with a 40 px icon tile,
title, one supporting line and an optional trailing value (time) or action. Cards have a 1 px line and 16 px radius; no
nested cards; no shadows inside the panel.

**Density check (acceptance for every page):** in the first desktop view at 1440 × 900, no empty block larger than
25% of the content area, and both columns hold content.

## 4. Type and colour

**Type.** Keep both faces (they are good, licensed, self-hosted, and the glyph PBFs for the map exist). Change their
jobs.

| Role | Face | Size (rem, 16 px root) |
|---|---|---|
| Screen title in a panel or page | Atkinson 700 | 1.75 |
| Section title | Atkinson 700 | 1.25 |
| Row title | Atkinson 700 | 1.0625 |
| Body | Atkinson 400 | 1.125 (unchanged) |
| Supporting line | Atkinson 400, `--ink-2` | 0.9375 |
| Times and distances | Atkinson 700 tabular (`--fs-num`, `--fs-num-lg`) | unchanged |
| Guidance distance / instruction | Atkinson 800 / 700 | unchanged (`--fs-guide`, `--fs-title`) |
| Brand moments only: hero titles (Help out, first run, empty states on content pages), the wordmark | Fraunces 560 | 1.75–2.5 |

Why: Atkinson is built for low vision and is already the map label face; Fraunces is warm and distinctive, but in
buttons and rows it read as decoration and slowed scanning (AUDIT §6). Keeping it for a few brand moments keeps the
voice without hurting the task.

**Colour.** Keep the Papel tokens (`src/styles/tokens.css`) and the night map. Add a small set (`lab/tokens-r2.css`):

- **Indigo (tayum)** stays the single action and "for you" colour: primary button, selected route, active tab pill,
  your location, "fits you" tint.
- **Jade** (from the turtle's shell, `--jade`, `--jade-soft`, `--on-jade`) marks community and help: Help out hero,
  saved-place tiles, my-report tiles. Never used for status.
- **Luyang (amber)** stays "not sure / caution"; **achuete (red-orange)** stays "blocked / problem".
- **Surfaces:** `--canvas` (behind pages), `--panel` (sheet and panel), `--card`, `--card-line`, `--hover`,
  `--nav-bg`, `--nav-active`. Light, dark and night each define all of them.
- **Map colours** move to named tokens (`--map-land`, `--map-bldg`, `--map-road`, `--map-asphalt`, `--map-walk`,
  `--map-zebra`, `--map-oneway`, `--map-cover`, `--map-tactile`, `--map-steps`, `--map-fit-walk`, `--map-sky`) so
  the time-of-day and night views are token swaps, not new styles.

Contrast: every text pair at least 4.5:1, large text and icons at least 3:1, in all three themes (checked with the
existing token contrast test, which the W1 task extends to the new tokens).

## 5. Components

| Component | Spec | Reference |
|---|---|---|
| Search field | 56 px, 12 px radius, magnifier, placeholder "Search for a place", `/` hint on desktop. Not a filled button. Typing opens the full sheet with results. | Apple Maps, Google Maps |
| Saved chips (phone) / Saved rows (desktop) | Chips 44 px pill with icon; desktop shows rows with walking time | Google Maps |
| Your needs row | Indigo-soft card: profile icon, name, one line of what it means, "Change" | replaces the status card |
| Rows | 64 px, 40 px tile (neutral, ok, warn, jade), title, one supporting line, trailing time or action | Apple Settings, Citymapper |
| Route card | Radio card: name and reason left, big time right with distance under it, one caution line on the selected card only; selected = indigo edge and soft fill | Citymapper, 21st "Planner Card" |
| From / To card | Two fields with a dot-line-square key and a swap button | Google Maps |
| Place / station head | Line badge + "Station · City", title, one notice when something is unknown, then three equal action tiles (Save, Share, Report), then grouped rows; one pinned primary "Directions" | Apple Maps place card, 21st "Trip Details Card" |
| Notice | Neutral or amber card, icon, bold sentence, one supporting line | GOV.UK inset text |
| Buttons | Primary (indigo fill, 56 px, pinned in the foot), secondary (outline), tonal (soft fill, guidance and panel foot), quiet link (underlined). One primary per screen. | |
| Map chip | Pill over the map that says what the map shows ("Daylight", "Night: dots show street lights", "Problems near you") | replaces "Zoom in for details" |
| Inspect card | Title, kind, up to five facts with icons, "More info" + "Report a problem", "Close by" list, legend | §6.5 |
| Empty state | Turtle (pose from `Turtle`), bold line, one sentence, one action link | Citymapper, Grab |
| Loading | Skeleton rows the size of the real rows; the map shows a quiet land colour while tiles load; the router shows "Finding walks that fit you…" | |
| Error | Plain sentence of what happened and what to do, one action ("Try again", "Use a saved area"), never a code | |
| Guidance | Instruction banner (turn icon, distance, sentence), "Then …" chip, rail of three 72 px buttons (Repeat, Pin, Pocket), ETA foot with End and progress | Google Maps, Waze, Komoot |

## 6. The map

### 6.1 Principle

The map is a **picture of the street** first and a status display second. At city zoom it is calm: land, water,
parks, roads by class, labels. As you zoom in it reveals what a walker needs, in this order: the road's real width,
sidewalks, crossings, corners, steps and elevators, lamps, tactile paving. Colour for "fits / blocked" is reserved for
exceptions. Nothing is drawn that the data does not say (`docs/design/data-honesty.md`): no invented sidewalks, no
invented lanes.

### 6.2 Zoom-graded reveal (built in `lab/street-style.ts`)

| Zoom | Shown | Hidden |
|---|---|---|
| ≤ 14 | Land, water, parks, roads by class (white on land), district and place labels, blocked exceptions for your profile | All pedestrian detail |
| 15 | Buildings as flat footprints; paths and footways as thin walk lines; reported problems | Sidewalks along roads, crossings detail |
| 16 | **Roads at their true width** (metres from road class until widths are in the tiles); **sidewalks along roads** where tagged (offset outside the carriageway); separately mapped sidewalks as walk lines; covered walkways as a soft band; steps as a ladder; elevators | Zebras, kerbs |
| 17 | **Roads turn asphalt** so white sidewalks and zebras read; **zebra crossings** (marked or signalled); unmarked crossings as a dotted pair; **one-way arrows** along the carriageway; traffic lights at signalled crossings | Kerb icons |
| 18+ | **Kerb ramps and high kerbs** at corners; tactile paving (amber dotted line, icon at points); rough surface dashes | — |

Widths are metre-true: `px = metres × 2^(zoom − 16) / 2.31` at Manila's latitude, using top-level exponential
interpolation (MapLibre allows only one zoom interpolation per expression; the lab's `metres()` helper folds every
addition into its stops). Road widths by class until real widths arrive: motorway/trunk 22 m, primary 16, secondary
13, tertiary 10.5, residential/unclassified/living street 7, service 4.5. Sidewalks 2.2 m, walk lines 2.4 m.

**Lanes.** The current tiles carry no `lanes` or `turn:lanes`. The prototype therefore draws no lane lines and says
nothing about lanes. When the data arrives (SCREENS "Data needed"), lanes draw as thin dashed separators inside the
carriageway at z18+, and the inspect card says "Four lanes, one way" in plain words. Until then: nothing.

### 6.3 Colour for fit: exceptions only

- **Blocked for you** (steps for wheelchair, missing kerb ramp, closed): always visible from z15, achuete core with
  bars (unchanged grammar).
- **Fits you**: a slim indigo core on checked walk lines and sidewalks, **only when the active profile has limits**
  (wheelchair, cane, low vision) and only from z15. Standard profile: no fit tint at all.
- **Not checked yet**: no colour. The inspect card says it in words.

### 6.4 Base styling

Light: warm-neutral land `--map-land`, buildings slightly darker with a fine edge, parks soft green, water grey-blue.
Roads white with a soft edge at city zoom; asphalt grey at street zoom. Labels Atkinson SemiBold with a land-coloured
halo; road names follow the carriageway. Numbered barangay labels (Manila's "Barangay 659") are to be hidden below z17 in wave 1 (they
read as codes to a visitor).

### 6.5 Inspect anything

- **Tap or click** any walk line, sidewalk, crossing, corner or point. **Keyboard / screen reader:** the inspect card's
  "Close by" list (and home's "Near you") is the text alternative to the map: each item is a button that selects the
  feature and reads its card. Arrow keys move through "Close by"; Enter opens it.
- The selected feature gets an indigo core with a white halo (`r2-pick`).
- The card says, in plain words and only from tags: sidewalks ("Sidewalk on one side", "Sidewalks drawn as their own
  paths", "No sidewalk mapped"), crossing type ("Crossing with traffic lights", "Marked crossing, no lights recorded",
  "Crossing without markings"), ground ("Smooth paving", "Rough paving", "Unpaved ground"), light ("Lit at night", "No
  street lights mapped"), cover, tactile paving, kerb height, steps, width, slope.
- **Honesty:** a missing tag says "… not checked yet" in `--ink-2` with the unknown icon; an inferred value (listed in
  the edge's `inferred` field) is never shown as fact; it says "Probably …" behind More info, or nothing.
- "More info" opens the details (date checked, who checked, what is inferred) and "Report a problem" starts a report at
  that feature.
- The prototype proves this on real data: Taft Avenue at United Nations Avenue (`after/street-*`).

### 6.6 Time of day

- The map follows **the real sun at the map's location** (`lab/sun.ts`, NOAA simplified solar position): **day**
  (sun above 6°), **dusk** (between −6° and 6°: warmer land and buildings, light from the low sun's azimuth), **night**
  (below −6°: the night theme, lamps on lit streets).
- The light for 3D buildings comes from the sun's azimuth (MapLibre root `light`, anchored to the map).
- A **map chip** says what the map is showing ("Daylight", "Sunset light", "Night: dots show street lights"). The layers
  button offers an override: "Follow the sun" (default), "Day", "Night".
- **Night ties into Ligtas** (night-safety profile): lamps always on, unlit segments flagged in the inspect card and as
  cautions on routes. **Rain and flood mode** (existing modes) swap in the flood areas and reported floods and say so in
  the chip ("Rain: flood-prone streets shown"). No other condition layers until data supports them.

### 6.7 Depth

Optional, only when tilted (pitch > 30°, two-finger drag or the layers menu): buildings extrude from `height` (or 7 m
when missing), with the sun's light. Flat by default for speed and clarity. Landmarks: none until we have a curated
list (a later task, not this one). Measured cost in the lab: no visible frame drop at z17.6 on a desktop; W2 must
measure on a mid-range Android before enabling the gesture.

### 6.8 Route on the map

The chosen route is inked once: casing, edge, indigo core (night: a soft glow). Alternatives recede: 4 px, 55–60%
opacity. Start is a white ring with an indigo edge; the destination is a filled dot **with its name** beside it. Your
location is an indigo dot with a soft halo, heading cone when moving.

## 7. Motion

Restrained and purposeful (emil-design-eng framework): sheet snaps 260 ms with a custom ease-out; panel state changes
cross-fade 180 ms; map camera eases 400–700 ms between states (place to plan), instant under reduced motion; button
press scales to 0.98 for 120 ms; no animation on keyboard actions; no looping decoration. The turtle keeps its existing
states (rest, moving, success) and appears only in empty states, the Help out hero, first run and arrival.
`prefers-reduced-motion: reduce` removes sheet transitions, camera easing and press scaling.

## 8. Dark and night

- **Dark** (system dark or chosen): blue-black panels and cards, the same structure, indigo becomes the pale lavender
  action colour from the existing dark tokens; map uses the dark palette (brighter walk lines `#34416A` so sidewalks
  still read).
- **Night** (sun below −6° or chosen, and always in Ligtas at night): darker panels, lower glare, map with lamps on lit
  streets (the existing `ped-lamp` layer), walk lines `#2E3A5E`, the route as a lit path.
- Both are proven in `after/*-dark-*` and `after/*-night-*`.

## 9. Icons and decals

Families: **kubai-line** (24-grid rounded line icons, four variants from one drawing: line, line two-tone, solid,
solid filled) for interface icons; **kubai-duotone** (16-grid solid two-tone, a light body with an accent in the brand
colour) for navigation and feature tiles. All drawings are original; no third-party icon paths are copied. The full
redraw is a separate task; this section is the brief for it.

| Context | Family / variant | Size | Colour (light) | Colour (night) |
|---|---|---|---|---|
| Interface icons in buttons, rows, chips, facts | kubai-line, **line** | 1.375–1.5 rem (22–24 px at 100%) | `--ink` (or `--tayum` in chips) | `--ink` (pale) |
| Row leading tiles | kubai-line, **line two-tone** inside a 40 px soft tile | 1.375 rem | ink line, tile tint carries meaning (ok indigo-soft, warn amber-soft, jade-soft) | same tokens, night values |
| Bottom navigation and rail | kubai-duotone (inactive: body `--ink-2` light tint, accent `--ink-2`; active: body `--tayum-soft`, accent `--tayum`) | 1.5 rem | as left | night tokens |
| Feature tiles (Help out actions, Your needs profiles, first run) | kubai-duotone | 2–2.5 rem | body jade-soft or indigo-soft, accent jade or indigo | night tokens |
| Map symbols (kerb ramp, high kerb, signal, elevator, tactile, report glyphs) | kubai-line **solid** shapes in the map sprite, drawn on a white plate with a halo | 18–26 px by zoom | `--ink-2` on plate; problems achuete | pale on dark plate |
| Status (ok, problem, unknown) | kubai-line **solid filled** | 1.25–1.5 rem | indigo / achuete / `--ink-2` with dashed outline for unknown | night tokens |
| Empty states | the turtle (existing art) plus one duotone object if needed | 4–6 rem | — | — |

**Stroke follows text weight:** next to 400-weight text use stroke 2 (regular); next to 600–700 bold labels (buttons,
tabs, row titles) use 2.25; 300-weight never occurs in the UI. Minimum stroke 1.5 at 16 px.

**Scaling at 200% text:** every icon, icon tile, tab pill and touch target is sized in rem, so it doubles with text
(M2 finding 13; proven in `after/*-text200-*`). Map symbols scale with zoom, not text, but their labels follow text
size.

**Mascot and decals.** The sea turtle stays the brand mark (rail top, wordmark) and the mascot (empty states, Help out
hero, first run, arrival). Decals are limited to the turtle's shell pattern used once per content page as a quiet
background motif in the hero card; never on map screens, never behind text that must be read.

## 10. 200% text and accessibility (hard gate)

- All sizes in rem, including shell geometry (`--nav-h`, `--rail-w`, panel width clamp), icons and tiles.
- Panel and sheet bodies use `minmax(0, 1fr)` columns and container queries so long words wrap and trailing actions
  drop under their text instead of overflowing (`after/*-text200-*`).
- WCAG 2.2 AA: 1.4.4 resize text, 1.4.10 reflow at 320 CSS px, 2.5.8 target size (48 px here), 1.4.11 non-text
  contrast 3:1 for map lines that carry meaning against land (sidewalk edge, zebra, blocked bars).
- Landmarks: `nav` (bar / rail), `main` (sheet / panel / page), `region` "Map" with the "Close by" list as its text
  alternative. Reading order on Map: search, saved, your needs, near you, then map controls.
- Route choice is a `radiogroup` named "Ways to walk there"; guidance banner is `role="status"`.
- Axe clean, keyboard-complete, screen-reader walkthrough (blind persona) before each wave closes.

## 11. Scores the prototypes reach (same rubric as AUDIT §5)

Opens where you are 3, persistent navigation 3, one task surface 3, route choice 3, guidance with map 3, accessibility
info on the map 3 (entrances, kerbs, crossings), audio-first 2 ("Close by" list; audio callouts later), street-level
cartography 3, inspect anything 3, time of day 3, empty and error states 2, community 2, local fit 2. Total **35 / 39**
(was 12).

## 12. Sources

- Apple Human Interface Guidelines, Sheets: https://developer.apple.com/design/human-interface-guidelines/sheets
- Material 3, Navigation bar: https://m3.material.io/components/navigation-bar/overview ; Navigation rail:
  https://m3.material.io/components/navigation-rail/overview
- Google Maps, Apple Maps, Citymapper, Waze, Komoot, Wheelmap, Soundscape, Moovit, Grab: as used on 2026-12-20, and
  `docs/design/reference-board.md` (round 1 board, conclusions still valid for route cards and timetable numbers).
- MapLibre style specification (via Context7, `/maplibre/maplibre-style-spec`): `line-offset`, data-driven and zoom
  expressions (one zoom interpolation per expression, top level only), root `light`, `fill-extrusion-height`,
  `symbol-placement: line`. https://maplibre.org/maplibre-style-spec/
- OpenStreetMap wiki: Key:sidewalk https://wiki.openstreetmap.org/wiki/Key:sidewalk ; Key:crossing
  https://wiki.openstreetmap.org/wiki/Key:crossing ; Key:crossing:markings
  https://wiki.openstreetmap.org/wiki/Key:crossing:markings ; Key:kerb https://wiki.openstreetmap.org/wiki/Key:kerb ;
  Key:lanes https://wiki.openstreetmap.org/wiki/Key:lanes ; Key:lit https://wiki.openstreetmap.org/wiki/Key:lit ;
  Tag:highway=street_lamp https://wiki.openstreetmap.org/wiki/Tag:highway%3Dstreet_lamp ; Key:tactile_paving
  https://wiki.openstreetmap.org/wiki/Key:tactile_paving
- NOAA Solar Calculator (equations behind `lab/sun.ts`): https://gml.noaa.gov/grad/solcalc/calcdetails.html
- WCAG 2.2: https://www.w3.org/TR/WCAG22/
- 21st.dev structures studied (structure only, no code copied): Mobile Navigation Tabs
  https://21st.dev/@shadcnui-blocks/components/tabs-08 ; Bottom Nav Bar https://21st.dev/@arunachalam/components/bottom-nav-bar ;
  Astryx Bottom Sheet https://21st.dev/@Astryxdesign/components/astryx-bottom-sheet ; Adaptive Sheet
  https://21st.dev/@adit-firdaus/components/sheet ; Settings Sidebar Layout
  https://21st.dev/@felipemenezes098/components/settings-2 ; Sidebar with Search and Profile
  https://21st.dev/@uiable/components/sidebar-5 ; Planner Card https://21st.dev/@ravikatiyar162/components/planner-card ;
  Trip Details Card https://21st.dev/@kavikatiyar/components/trip-details-card
- Skills applied: impeccable (Operate mode, detect), frontend-design (generated-design calibration), UI UX Pro Max (app
  navigation and map checklists), taste (empty ground, one main action), emil-design-eng (motion), craft-floor (bans),
  maplibre-cartography, maplibre-sprites-icons, maplibre-tile-sources, kubai-line and kubai-duotone (icon brief).
