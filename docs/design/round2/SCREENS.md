# Round 2 build spec: screens in waves

Date: 2026-12-20. Direction: `DIRECTION.md`. Problems each screen fixes: `AUDIT.md`. Prototypes to copy from:
`lab/main.tsx` (screens), `lab/r2.css` (shell and components), `lab/tokens-r2.css` (tokens), `lab/street-style.ts`
(street-level map), `lab/sun.ts` (sun position and map light). Screenshots: `after/`.

**How to read this.** Each wave lists the folders it owns, then each screen: layout (phone / desktop), components,
states, copy changes, what to delete, the real data behind every element, and acceptance checks. Every wave ends with
the same gate (§G). Lab code is a reference, not a drop-in: it is written for screenshots (no routing, sample rows
marked `SAMPLE`). Rebuild with the app's router, i18n (`messages/*.json`) and stores.

**Rules for every wave.** One primary action per screen. Plain words (VOICE.md). No numbers a walker cannot act on.
Nothing shown that the data does not say. Icons, tiles and shell geometry in rem. Prove in a real browser at 390 × 844
and 1440 × 900, light and dark (night where the map shows), plus 200% text; save evidence under
`docs/evidence/round2/<wave>/`. Axe clean, keyboard complete. No unit tests for presentational components (Standing
Rule 14); one e2e flow per wave where noted.

## Shared files and conflicts between waves

| File | Owner wave | Others that touch it | How to avoid conflicts |
|---|---|---|---|
| `src/styles/tokens.css` | W1 | none after W1 | W1 adds every round 2 token at once (copy `lab/tokens-r2.css` into the three theme blocks). Later waves only read tokens. |
| `src/styles/base.css` | W1 | W2–W5 may add component classes | W1 adds all shared components (rows, cards, chips, buttons, notice, route card, action tiles, empty state, map chip). Later waves add screen CSS in their own folder's CSS file, never in base.css. |
| `src/app/Layout.tsx`, `src/app/shell.css`, `src/app/routes.tsx` | W1 | W2–W5 add routes | W1 builds the shell and the route table for all waves, with placeholders pointing at today's pages; later waves only swap the element for their route. |
| `src/map/style.ts` | W1 (base: land, roads, buildings, labels, sky, sun) | W2 (street detail: sidewalks, crossings, kerbs, inspect pick, lamps, one-way) | W1 splits the style into `src/map/style.ts` (base) and a new `src/map/street.ts` (street detail layers) with an agreed insertion point (before the first symbol layer); W2 edits only `street.ts`. |
| `src/map/MapView.tsx` | W1 | W2 (inspect), W3 (route drawing, guidance camera), W4 (Hatid marks) | W1 adds a small layer-hook API (`useMapLayers(id, add, remove)`) so later waves add layers from their own folders without editing MapView. |
| `src/ui/icons/sprite.svg`, `public/sprites/landas.*` | the separate icon task (kubai) | W1–W5 read | Icon names stay stable; the icon task redraws in place. New names needed by waves are listed in §I. |
| `messages/*.json` | all waves | crossing prompt and Hatid arrival wording changed on 2026-12-20 | Each wave adds keys under its own prefix (`shell.*`, `find.*`, `walk.*`, `share.*`, `civic.*`); never rename or reword existing keys owned by the guidance and Hatid copy fixes. Keep that wording. |
| `src/guidance/Live.tsx`, `src/hatid/*` | Hatid arrival and crossing wording fixed 2026-12-20 | W3, W4 | Layout changes only; keep their wording (findings 10 and 12). |
| `src/places/saved-places.ts`, `src/search/recent.ts` | W2 | W4 (Saved tab, sync) | W2 owns the API; W4 only calls it. |

## W1 — Shell (`src/app`, `src/ui`, `src/styles`, `src/map` base style)

### W1-TOKENS

- Copy `lab/tokens-r2.css` into `src/styles/tokens.css` (light, dark, night, dusk sky overrides). Keep every existing
  token. Extend the token contrast test to the new pairs (`--ink` on `--panel` / `--card` / `--canvas`, `--on-jade` on
  `--jade`, map line pairs at 3:1 against `--map-land`).
- Acceptance: contrast test green in all themes; no hard-coded colours added outside tokens.

### W1-SHELL (finding 13 here)

- **Phone:** `nav` bottom bar, four tabs (Map `/`, Saved `/saved`, Help out `/help`, You `/you`), icon over label,
  active pill, `aria-current="page"`. Height `--nav-h` (rem). Hidden on `/plan`, `/go`, `/report/*` flows,
  `/hatid/new`, sign-in and first run.
- **Desktop ≥ 1024:** rail (`--rail-w`), turtle mark at top linking to `/`, same four destinations. Then either the
  task panel (`--panel-w`) plus map, or the content grid (W1-PAGE).
- **Sheet component** (`src/ui/Sheet.tsx`): rest points peek / half / full, drag handle, keyboard: `Esc` lowers,
  handle is a button that cycles rest points ("Show more" / "Show less" as its accessible name). Velocity-based
  dismissal; 260 ms snap; reduced motion = instant. Body is a scroll container with `minmax(0, 1fr)` columns and a
  pinned foot slot.
- **Panel component** (`src/ui/Panel.tsx`): same API on desktop (body, pinned foot).
- **Icons scale with text** (M2 finding 13): `Icon` sizes in rem (`1.5rem` default, `1.375rem` in buttons and rows),
  tiles 2.5 rem, tab pill 3.5 × 2 rem. Delete fixed-pixel icon sizes in `base.css`, `shell.css`, `AtlasParts.css`.
- Delete: the masthead in `Layout.tsx`, the You hamburger menu, `AtlasParts` folio pieces that only served the old
  layout (keep any part another screen still imports until its wave replaces it).
- States: offline shows a slim line above the bar / at the top of the panel ("You're offline. Saved areas still
  work."), signed out changes nothing in the shell.
- Real data: none (structure only).
- Acceptance: at 200% text the bar labels stay readable (wrap allowed), no horizontal scroll at 320 px, icons measure
  2× their 100% size; tab order: skip link → main → nav; one `nav` landmark with a name ("Main").

### W1-PAGE

- Content grid for pages without a map: `.r2-page-inner` (max 1200 px, 40 px side padding desktop), 7/5 two-column
  and three-column grids; centred focused-task card (480 px) for sign-in, recovery and first run.
- Acceptance (density): at 1440 × 900 no empty block larger than 25% of the content area in the first view.

### W1-MAP (base style)

- Replace the road, building and earth layers in `src/map/style.ts` with the round 2 base from `lab/street-style.ts`:
  earth, buildings (flat to z16, edge from 16), roads white on land to z15.5 and asphalt by z17, metre-true widths by
  `kind_detail` (motorway / trunk 22 m, primary 16, secondary 13, tertiary 10.5, residential / unclassified / living
  street 7, service 4.5), road edges, labels on top. Keep the existing transit, water, park and label layers.
- **Fit colour = exceptions only:** remove the navy `ped-fits` network paint for Standard; keep blocked bars for every
  profile; the slim "fits" core only when the profile has limits (global state `r2Tint` in the lab, name it
  `fitTint` here).
- **Time of day:** `light` from the sun (`mapLight(sunAt(...))`). Reuse `src/modes/sun.ts` for sunrise / sunset and
  `isNight`; add the altitude / azimuth function from `lab/sun.ts` to it (one sun module). Theme switches day / dusk /
  night from the sun at the map centre unless the user picked a theme.
- Hide numbered barangay labels ("Barangay 659", bare numbers) below z17.
- Transit badges: cluster or hide below z15 (they covered the network in `before/27`, `before/29`).
- Real data: basemap PMTiles (roads `kind`, `kind_detail`, `oneway`; buildings `height`, `min_height`), pedestrian
  PMTiles (`ways.kind`, `fit` from `src/map/fit.ts`).
- Acceptance: `before/27–30` views re-shot match `after/street-light-*` calmness at z15 (no full-network colour); style
  validates with `@maplibre/maplibre-gl-style-spec` (`validateStyleMin`) in the existing map test; 60 fps pan on the
  desktop lab, no long tasks over 50 ms on a mid-range Android profile in Chrome DevTools.

## W2 — Find (`src/search`, `src/places`, map-home parts of `src/map`)

### W2-HOME (map home)

- **Phone:** map full screen at the user's location (or last viewed place; first run: the city centre from
  `DEFAULT_PLACE`) at z15; your-location dot with halo; layers and locate buttons above the sheet. Sheet at half:
  search field, saved chips (Home, Work, saved places, "Add a place"), Your needs row, "Near you" (up to three rows),
  area check row. **Desktop:** panel with "Where to?" title, search with `/` hint, Your needs row, Saved rows with
  walking time, Near you, area check row.
- Components: search field, chips, needs row, rows, area row with "How we check" link.
- States: loading location (map at last place, quiet "Finding where you are…" line in the sheet); location denied
  (sheet says "Showing Manila. Turn on location to see what's near you." with "Use my location"); offline (Near you
  from saved areas only, else hidden); no saved places (chip row shows only "Add a place"); signed out (no change).
- Copy: "Where are you going?" (serif) becomes the search placeholder "Search for a place"; the desktop title "Where
  to?" in Atkinson. "Plan a walk" button deleted (Plan opens from a destination). Status card deleted; its content
  moves to the needs row ("Wheelchair · Routes with no steps and gentle slopes · Change") and the area row ("Ermita:
  some streets checked · Routes tell you where we are not sure · How we check").
- Delete: `MapStatus.tsx` / `MapStatus.css` from home, the "Nearby" floating button (replaced by Near you rows).
- Real data: saved places and Home / Work (`src/places/saved-places.ts`: `savedPlaces()`, shortcuts); walking time on
  saved rows from the router for the active profile (`src/routing/client`, cached per session); Near you = nearest
  stations (`data/stations/stations.json`, with entrance step-free and lift status from `src/places/status.ts`) and
  open reports near you (`src/modes/reports.ts`); area check from `src/map/coverage.ts`; profile from
  `src/app/active-profile.ts`.
- Acceptance: five-second test passes for the senior and first-time personas; one primary (none on home: search is
  the main control); screen-reader order search → saved → needs → near you → map; e2e: open home, tap a Near you
  station, reach the station state.

### W2-SEARCH

- Typing in the search field raises the sheet to full (desktop: results replace the panel content). Results: rows
  with kind icon, name, area, walking time when known, step-free hint for stations. Recent searches when empty.
  Keyboard: arrows move, Enter opens.
- States: no results ("No places called 'xyz'. Try a street or a landmark."), offline (searches the downloaded index
  and says so), loading (skeleton rows).
- Delete: `SearchPage.tsx` as a separate route (redirect `/search` to `/` with the sheet open).
- Real data: `src/search` engine and its search worker, `recent.ts`.
- Acceptance: results reachable by keyboard; `/` focuses search on desktop.

### W2-PLACE

- Place state of the sheet / panel: kind + area line, title, notice if something is unknown, action tiles (Save,
  Share, Report), rows (what we know about getting in, nearby stop), pinned primary "Directions". The map frames the
  place with its entrance if known.
- Real data: search result fields (`src/search/kinds.ts`), entrances and wheelchair tags where present, saved state.
- Delete: `PlacePage.tsx` page layout (keep logic), `PlaceOptions` Save / Set Home / Set Work row (moves to the
  action tiles and a "Set as Home / Work" item in the Save tile's menu).

### W2-STATION (finding 9 here)

- As `after/station-*`: badge + "Station · City", title, one notice ("We don't know if the elevators work today" when
  any lift status is unknown; "Elevator out at the Recto Avenue side" when reported), action tiles, "Getting in" rows
  (step-free entrances count, entrances with steps "Avoided for your needs" when the profile avoids steps),
  "Elevators and escalators" rows with "Is it working?" links, pinned primary **Directions**. Map: entrances as dots
  labelled "Step-free entrance" / "Steps", lifts with the elevator symbol.
- Finding 9: one action only ("Directions" opens Plan with the station's best entrance for the profile as the
  destination). Delete "Walk here" and "Plan a walk here"; delete the dashed unknown box; the stairs caution appears
  once (in the notice or the Getting in row, never both).
- States: lift status unknown, reported out, confirmed working; no step-free entrance ("No step-free way in is mapped
  yet" notice, Directions still available for other profiles); offline (status from the last sync, "As of this
  morning" behind More info).
- Real data: `data/stations/stations.json` (entrances with `stepFree`, facilities with `kind`), `src/places/status.ts`
  for reports.
- Acceptance: the senior Manila walkthrough reaches guidance from a station in two taps; e2e: station → Directions →
  Plan shows routes.

### W2-STREET (street detail and inspect)

- Street detail layers from `lab/street-style.ts` into `src/map/street.ts`: sidewalks along roads (offset outside the
  carriageway from `sidewalk_left` / `sidewalk_right` = yes and not inferred), walk lines, covered band, zebra and
  plain crossings, steps ladder, tactile line, blocked bars, one-way chevrons, kerb ramp / high kerb / signal /
  elevator / tactile point icons, lamp layer kept (night), pick halo. Zoom reveal per DIRECTION §6.2.
- **Inspect:** tap / click any feature (query the visible walk layers plus an invisible 14 px hit layer over
  pedestrian ways); keyboard and screen reader through the "Close by" list. Card per DIRECTION §6.5 (facts from tags,
  "not checked yet" for missing, never inferred values as fact), "More info", "Report a problem", "Close by" (up to
  four nearest crossings, kerbs, steps from the rendered features within 200 m), legend.
- Map chip: what the map shows (day, sunset, night with lamps, rain / flood mode).
- States: nothing tappable near the tap ("Nothing mapped here yet. Report something you see?"), offline (works from
  cached tiles), zoomed out below z16 (chip: "Zoom in to see sidewalks and crossings").
- Real data: pedestrian PMTiles `ways` (kind, sidewalk_left/right, sidewalk_state, surface(_state), smoothness, lit,
  covered, tactile, kerb, crossing, steps, step_count, width, incline, inferred) and `points` (kind, kerb, kerb_mm,
  crossing, audible, tactile, elevator).
- Acceptance: `after/street-*` reproduced in the app at Taft Avenue × United Nations Avenue in all three themes;
  keyboard user can open the card for the nearest crossing without a pointer; no sidewalk drawn where the tag is
  inferred or absent.

## W3 — Walk (`src/routing`, `src/guidance`, `src/profiles`, `src/modes`)

The guidance copy fixes in `src/guidance/Live.tsx` have landed; keep their wording.

### W3-PLAN

- As `after/plan-*`: phone hides the bar, Back pill top left, map framed on all routes with the destination named;
  sheet: From / To card with swap, chips (profile, leave time), route radio cards (Easiest / Balanced / Another way:
  big time right, reason and via left, one caution on the selected card), "Why this route?" link (opens the habi strip
  and details), pinned foot "Start walking" + share. Desktop: panel with "Walk to {place}" title, the same, plus "On
  the way" (the selected route's legs).
- Alternatives on the map: 4 px, 55–60% opacity; selected route inked (casing, edge, core; night glow).
- States: finding routes ("Finding walks that fit you…" with skeleton cards), no route ("We couldn't find a walk that
  fits you. Here's what's in the way:" + blocking reasons + "Try another profile"), offline outside saved areas, too
  far (over the walk limit: suggest the nearest station).
- Copy: delete "Show map / Show more"; habi strip moves behind "Why this route?"; Save / Set Home / Set Work move to
  the destination's place state.
- Delete: `/plan` empty form state (Plan needs a destination); the "Your walk" page (`/go` before starting).
- Real data: router (`src/routing/client`, `Route`: `nameKey`, `durationS`, `distanceM`, `headline`, `cautions`, `via`,
  `steps`), `reasonText` (`src/routing/trip.ts`), habi (`src/routing/habi.ts`), profile.
- Acceptance: Start visible without scrolling at 390 × 844 and at 200% text (pinned foot); route group is a
  `radiogroup`; e2e: plan → choose second route → Start → guidance.

### W3-GUIDE (finding 8 here)

- As `after/guide-*`: **phone:** instruction banner at top (turn icon, distance, sentence), "Then …" chip, heading-up
  map at z17.4 with your dot and the route, right rail of three 72 px buttons (Repeat, Pin, Pocket), foot with time
  left, distance, arrival time, End, progress. **Desktop:** panel with the banner, "Then" row, "After that" (next legs
  of the route), ETA and End, pinned tiles (Repeat, Pin a problem, Share); the map heading-up beside it.
- Finding 8: map and route context always visible; no empty third on the phone or half on desktop.
- Voice settings and Hatid (from the deleted "Your walk" page) move into guidance: Repeat long-press or the overflow
  for voice options; Share opens Hatid. Keep the wording of crossing prompts and Hatid messages (owned by the copy
  fixes).
- States: off route ("You're off the route. Finding a new way…"), GPS weak ("Your location is rough. Look for …"),
  arrived (turtle, "You're here", report prompt), offline (keeps guiding from the downloaded area), pocket mode.
- Real data: guidance session (`src/guidance/session.ts`), prompts (`prompts.ts`), route steps, crossing facts
  (`src/routing/crossing-facts.ts`).
- Acceptance: blind persona completes a walk with the screen reader (banner is `role="status"`); senior at 200% text
  reads the banner without truncation; e2e: guidance shows map and banner.

### W3-PROFILES (You › Your needs)

- Content grid: two-column grid of profile cards (duotone feature tile, name, one line, "Use this"), the active one
  marked; below, the needs that change routing (avoid steps, max slope, prefer lit streets) as rows with plain
  explanations and a small map preview of the effect where useful.
- Real data: `src/profiles/saved.ts`, `standards.json`, `src/routing/profiles.ts`.
- Acceptance: each setting says what it changes in one line.

### W3-MODES

- Night (Ligtas), rain and flood modes show as the map chip and in the layers sheet ("Follow the sun", "Day",
  "Night"; "Rain: flood-prone streets shown"). Data: `src/modes/*` (sun, weather, reports).

## W4 — Share (`src/reports`, `src/hatid`, `src/offline`, `src/account`, `src/sync`, `src/trust`)

Start Hatid work after the Hatid copy fixes land.

### W4-REPORT

- Report flow in the sheet / panel over the map with the pin on the map: what (hazard tiles), where (drag the pin;
  defaults to the inspected feature when started from the inspect card), photo (optional), send. Phone hides the bar.
- States: offline (queued, "We'll send it when you're online"), sent (turtle, "Thanks. Two people check each report."),
  error.
- Real data: `src/reports/*` (hazards, queue, rules).
- Acceptance: start from inspect card pre-fills location; e2e: inspect → Report → send (queued offline).

### W4-HATID (finding 11 here)

- Hatid setup as a sheet over the walk map (not a folio page). Contact view: map with **distinct marks**: walker = indigo
  dot with halo and the label "{name}" (or "Walker"), start = small hollow ring labelled "Start", destination = pin with
  the place name; a one-line key under the map. Keep the existing wording for arrival and ended states.
- Real data: `src/hatid/*` (share, follows), route geometry.
- Acceptance: a caregiver can tell the walker from start and destination in five seconds (M2 finding 11), in light
  and dark.

### W4-SAVED (Saved tab)

- Content grid: saved places (rows with walking time), recent trips, offline areas (cards with a small map of each
  area, size, "Update" / "Remove"), "Download an area" (opens the area picker on a map).
- Real data: `saved-places.ts` (saved, shortcuts, recent trips), `src/offline/*` (areas, sizes, download).
- States: nothing saved (turtle + "Save places you go often" + "Search for a place"), offline.

### W4-ACCOUNT, W4-SETTINGS (You tab)

- You page: content grid with groups: Your needs (link to W3-PROFILES), Settings, Account (sign in / backup /
  recovery), About (coverage, data, privacy, safety). Settings in grouped cards; each map-changing setting has a
  one-line effect and a thumbnail preview (e.g. "Bigger map labels" shows a before / after chip).
- Sign in and recovery: focused-task card.
- Real data: `src/account/*`, `src/sync/*`, settings stores in `src/profiles/SettingsPage.tsx`.
- Acceptance: owner's complaint about unexplained settings: every setting has a visible one-line explanation.

### W4-TRUST (about pages)

- Coverage: map card of checked areas plus a legend and plain explanation; data, privacy, safety: content grid with a
  section list in the side column.
- Real data: `src/map/coverage.ts`, `src/trust/*`.

## W5 — Civic (`src/community`, `src/console`)

### W5-HELP (Help out tab; prototype `after/help-*`)

- Hero card (jade-soft, Fraunces title "Streets get better when people check them.", one line, primary "Pin a
  problem", the turtle on desktop), map card "Problems near you" with report pins, "Near you" reports with "Still
  there?", mapathons (list or empty state with the turtle and "Start one"), My reports and How we check rows.
- Real data: reports near you (`src/modes/reports.ts`, the reports source), mapathons (`src/community/api.ts`), my
  reports (`src/reports/SentReports.tsx` store).
- States: no reports near you ("No problems reported near you."), signed out (pin a problem works; mapathon creation
  asks to sign in), offline.
- Acceptance: desktop first view uses both columns; one primary.

### W5-MAPATHON, W5-AUDIT, W5-REVIEW

- Mapathon page: map of the area with streets to check coloured by state, progress in words ("12 of 30 streets
  checked"), join action. Audit questions in the sheet / panel over the street being checked.
- Real data: `src/community/*`.

### W5-CONSOLE

- Rail shell with the console's own sections (Overview, Barriers, Evidence, Exports) as a second-level tab row in
  the content area; content unchanged except grouping into cards and the round 2 tokens.
- Real data: `src/console/*`.

## Map: build notes (W1 base, W2 detail)

- Layer order bottom to top: background (water), earth, landuse / parks, water, buildings (flat), buildings 3D (only
  when pitched), covered band, road edges, roads, sidewalk edges and fills, walk edges and walks, rough surface, fit
  cores, zebra ground and stripes, plain crossings, steps, tactile, blocked, pick halo and pick, lamps, basemap labels,
  one-way chevrons, road labels, point icons. Labels above lines (MapLibre cartography skill: insert data layers below
  the first symbol layer).
- Every zoom-dependent width is a single top-level `interpolate` (exponential base 2); combine additions inside the
  stops (`metres()` helper in the lab). Validate the style in the map test.
- Meaning never by colour alone: zebras are stripes, blocked is bars, steps are a ladder, unknown is words.
- Lamps: keep `ped-lamp` and its runtime image (`src/map/lamp.ts`); check `hasImage` before `addImage`.
- Performance budget: pedestrian layers only from z15; point icons from z17.5–18.5; 3D only when pitched.

## Data needed (pipeline task before or alongside W2)

The pedestrian tiles (`pedestrian.pmtiles`, z12–15, layers `ways`, `points`, `areas`) and the basemap (Protomaps, z0–14)
lack these. Without them the map draws nothing for that feature (data-honesty).

| Need | OSM tags / geometry | Today | Used for |
|---|---|---|---|
| Lane count and direction | `lanes`, `lanes:forward`, `lanes:backward` on `highway=*` | absent | lane separators at z18+, "Four lanes, one way" in the inspect card, crossing difficulty |
| Turn lanes | `turn:lanes`, `turn:lanes:forward/backward` | absent | lane arrows at z19 near junctions (later) |
| Carriageway width | `width`, `est_width` on roads | absent (roads drawn from class defaults) | metre-true road width |
| Road areas | `area:highway=*` polygons | absent | true road and sidewalk outlines where mapped |
| Crossing markings | `crossing:markings` (zebra, lines, dashes, surface) | only `crossing` (marked / unmarked / traffic_signals) | correct stripe style |
| Signals detail | `highway=traffic_signals` nodes; `crossing:signals`, `button_operated`, `traffic_signals:sound`, `traffic_signals:vibration`, `traffic_signals:countdown` | `audible` only on points | "Button to cross", "Beeps when it's safe" |
| Street lamps | `highway=street_lamp` nodes | `lit` on ways only | lamp positions at night (true dots, not spaced symbols) |
| Entrances | `entrance=*` with `wheelchair`, `door`, `automatic_door`, `level` | station entrances only (stations.json) | place entrances on the map |
| Shade | `natural=tree`, `natural=tree_row`, `covered=*` on footways | `covered` on ways | shade on hot days, rain cover |
| Shelters and benches | `amenity=shelter`, `amenity=bench`, `leisure=picnic_table` | sprites exist, data not in tiles | rest stops for seniors |
| Building heights | `building:levels` where `height` missing (3 m per level) | `height` only | 3D view without 7 m fallback |
| Sidewalk detail | `sidewalk:left/right/both:surface`, `:width`, `:smoothness`, `:kerb` | sidewalk presence only | per-side facts in the inspect card |
| Sidewalk ↔ street link | parent road name on `footway=sidewalk` | name often missing | "Sidewalk of Taft Avenue" titles |
| Speed | `maxspeed` | absent | "Busy road" wording only when tagged |
| Road surface | `surface` on roads | absent on basemap roads | rough-road crossings |
| Higher zoom | pedestrian tiles maxzoom 15 → 16 | overzoomed from 15 | sharper corners and kerb placement |

## §I Icons the waves need (for the icon task)

New names: `swap` (from / to), `saved` (tab), `help-out` (tab, flag with heart or hands), `you` (tab), `sun`,
`sunset`, `moon` (map chip), `lamp`, `lanes`, `button-to-cross`, `beeps`, `bench`, `tree`, `entrance-step-free`,
`entrance-steps`, `more-info`. Existing names keep their meaning. The lab draws `swap` and `sun` inline as stand-ins.

## §G Gate for every wave

1. Screens match the spec above and `after/` at phone and desktop, light and dark (night where there is a map).
2. 200% text: no horizontal scroll, no clipped words, icons scaled.
3. Axe clean (map canvas excluded), keyboard complete, screen-reader order as specified.
4. Five-second test by the persona set (senior, blind, wheelchair, first-time) on every changed screen.
5. impeccable `detect` on the changed screens (URL scan at 390 × 844 and 1440 × 900): no new warnings beyond the
   accepted list (grouped cards inside the phone sheet read as "nested cards" because the sheet floats with a shadow over the map, the iOS inset-grouped pattern; the zebra legend swatch is a picture of a crossing, not decoration; "monotonous spacing" on the shell is an open item for W1). Desktop panel: no shadow, so no nested cards (
   fixed in the lab).
6. Evidence under `docs/evidence/round2/<wave>/`; `npm run verify` green.
7. Defaults (DIRECTION §0.1): the evidence README lists each default the wave sets and why. The first-visit screenshot
   shows nothing the persona did not ask for, and every feature the wave touches can be reached in one or two taps.
