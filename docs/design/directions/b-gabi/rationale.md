# Gabi (night line)

## The idea in two sentences

LANDAS at night is a dark, quiet city where only the streets that fit you light up, like the lines on a transit
diagram, and the lit streets carry a string of warm lamp beads, so a walker going home at 2 am sees at a glance where it
is bright and where it is not. By day the same diagram is printed in deep blue ink on a cool morning ground: the same
lines, the same words, the same big numbers, never an inverted afterthought.

What it refuses to be: a neon gaming map, a glass dashboard, or a dark theme that is only grey on black.

## Shots (which theme each shows)

| Files | Theme |
|---|---|
| `shots/<screen>-phone.png`, `shots/<screen>-desktop.png` (no theme param) | Night (dark), Gabi's home ground |
| `shots/<screen>-light-phone.png`, `shots/<screen>-light-desktop.png` | Daylight |
| `shots/home-dark-*.png`, `shots/route-dark-*.png` | Night, with the theme set explicitly (same look as no param) |
| `shots/motion-route-draw.webm` | The signature move, night, desktop route screen |

Screens: `home`, `search`, `route`, `status`, `account`, each at 390×844 and 1440×900. Open any of them at
`http://127.0.0.1:3101/docs/design/lab/index.html?d=b-gabi&s=<screen>` (add `&theme=light`; add `&motion=1` on
`route` to hold the routes back for the move).

## References borrowed (reference board IDs)

- **P1 Transit 6.0**: dark mode that keeps route colours readable; big numerals as the first thing on a card. Our
  "board" rows (Home 14 min walk) and route cards (16 min) come from here. P1's one complaint (vivid dark may be too
  much for older riders) is why the glow is soft and the ink is never pure white.
- **W1 AP Transit**: charcoal with one bright blue; a visible way to turn animation off. Our two colours are one blue
  (fits you, primary action) and one lamp amber (lit streets, attention), on blue-black.
- **W6 Tide Guide**: a palette that follows the sky. Night is blue-black, day is a cool morning paper; both share hue.
- **P8 Citymapper** and **P9 Moovit**: one named switch, plain route names. Ours: "Easiest", "Best lit" (night) or
  "Most shade" (day), "Shortest"; "Ligtas on" is one named button in the status line.
- **P4/P5 Google sheets**: sheet with a visible Close or Cancel, a strip of map above a raised sheet.
- **K4 Felt, K5 Mapbox faded, K8 Linear**: the basemap recedes, the subject advances.
- **U14** (fuzzy uncertainty lowers trust): "not checked yet" is a crisp dash, never a blur.
- **V1 Carbon, V6 Esri**: durations 140 to 400 ms; the map never bounces or scales; one orienting move.

## Type

| Role | Face | Sizes and weights |
|---|---|---|
| Display: titles, section heads, wordmark | Bricolage Grotesque (variable, weight axis only) | hero 52/1.02 at 760; h1 30/1.08 at 720; h2 21/1.15 at 680; wordmark 25 at 760, tracking -0.035em |
| Everything read: body, buttons, labels, numbers, map labels | Atkinson Hyperlegible Next (variable) | body 18/1.5 at 400; labels 16 at 600; buttons 17 to 21 at 700; board numbers 28 to 40 at 800, tabular; recovery count 96 at 800 |

Numbers are never in the display face (reference board conclusion 6): the departures-board feel comes from Atkinson
800 with tabular figures, tight tracking and a small unit beside it ("16 min"). Map labels stay in Atkinson.

Weight and loading: Atkinson latin 34 KB (+19 KB latin-ext by unicode-range), already self-hosted and preloaded.
Bricolage weight-only latin is 41.2 KB (+18.7 KB latin-ext). The conclusions cap the display face at about 40 KB, so
for production subset it to the Latin letters and punctuation used in titles (about 25 KB), load it after first paint
with `font-display: swap` and a `size-adjust` fallback; titles first paint in Atkinson 700, which looks close.

## Colour tokens

Night (`:root`, no param) and day (`[data-theme="light"]`). Full list in `gabi.css`.

| Token | Night | Day | Use |
|---|---|---|---|
| `--ground` | `#0b1020` | `#e8ecf3` | page ground (never pure black, never pure white) |
| `--surface` | `#121a2e` | `#f8fafd` | sheets, panels, controls |
| `--surface-2` | `#1a2440` | `#eef2f8` | rows, cards |
| `--ink` | `#e8edf7` | `#0d1428` | text |
| `--ink-2` | `#aab5cd` | `#45506a` | secondary text |
| `--fits` | `#6fc3ff` | `#0b5bd3` | fits you, primary action, selection |
| `--on-fits` | `#06122a` | `#ffffff` | text on the primary |
| `--lamp` | `#ffc062` | `#a46800` | lit streets, problems, focus ring at night |
| `--blocked` | `#ff8a65` | `#b63d1b` | blocked for you |
| `--unknown` | `#8d97b6` | `#6b7390` | not checked yet (graphics) |
| `--route` / `--route-casing` | `#d9f1ff` / `#2f8fe0` | `#0d1428` / `#ffffff` | your chosen route |

Contrast (WCAG 2.x, computed from the hex values):

| Pair | Night | Day |
|---|---|---|
| ink on surface | 14.75 | 17.50 |
| ink-2 on surface | 8.41 | 7.70 |
| ink-2 on surface-2 (rows, cards) | 7.44 | 7.17 |
| on-fits on fits (primary button) | 9.69 | 6.08 |
| fits text on surface (links) | 10.42 | 6.76 |
| recovery count (lamp text) on surface | 11.97 | 5.89 |
| control border (line-strong) on surface | 3.28 | 3.60 |
| map: fits line on land | 9.52 | 5.09 |
| map: blocked line on land | 7.91 | 4.78 |
| map: not-checked dash on land | 6.30 | 3.92 |
| map: lamp beads on land | 11.30 | (not drawn by day) |
| map labels on land | 6.12 | 6.24 |

All text passes AAA (7:1) except the day primary button and day links (AA, above 6). The three map states pass 3:1
in both themes, and each also differs in shape: solid line, barred line, dashed line. The night "not checked yet"
dash at 6.3:1 answers audit P0-4 (calm but legible for low vision).

## Map style (built on `appStyle()`; see `map.ts`)

- Recoloured from the tokens above: blue-black land, deep navy water, roads only a shade above land, labels muted.
- **Fits you**: crisp blue core, plus at night a wide, low, blurred halo of the same blue (the "glow"); by day a white
  casing lifts the blue line off the ground instead.
- **Not checked yet**: one dashed line at every zoom (dash 2.2, gap 1.8, scaled to width). The hollow strip at z16+ is
  removed; a dash reads the same at every zoom and never looks fuzzy.
- **Blocked**: the app's coral bars across a thin core, kept.
- **Lit streets (audit P1-4)**, night only: a faint amber wash plus a row of round amber beads along every street
  mapped as lit, peeking out either side of the street's own line. Unlit streets get nothing; unknown lighting gets
  nothing (never assumed dark). By day this layer is off.
- **Quietened (audit P2-3)**: flood hatch down to 6% (night) and 8% (day), explained in the status sheet; stop and
  station badges off on the home map; POI labels only from z16.5; rail drawn as a steady thin line.
- **Routes**: chosen route = bright core over a blue casing and a wide blurred glow (night) or ink core over white
  (day); alternatives are slate lines with name tags ("Best lit 17 min"), start is a ringed dot, the end a blue
  station dot.
- Honest limits of the prototype: real Makati data has a slope or width for almost no street, so with the full
  wheelchair limits every street is "not checked yet" (that is audit P0-4 itself). To show all three states the
  prototype relaxes only the slope and width checks (`PROTO_FIT`); surface, steps and access are real. The three
  routes are hand-placed along Ayala Avenue, Makati Avenue and the Ayala Center walks (the street data has gaps at the
  big junctions, so an in-browser route came out at 2.3 km for an 830 m walk); their times are illustrative.

## Logo and lockup

The approved turtle mark stays (the heading render, low-glare version at night). The wordmark is lowercase
**landas** in Bricolage Grotesque 760, tracking -0.035em, and it **ends at a station**: a short line runs under the
word and closes on a ringed dot, the same dot that ends every route on the map and every strip on a route card. On
the phone the lockup lives inside the "You" button (mark, word, divider, menu icon, "You"); on desktop it heads the
panel; on the account page it is set large (40 px). The line is flat blue: glow is kept for the map, never for interface chrome.

## Mascot placements

- Desktop idle panel foot: the breathing loop (CSS sprite, 12 frames, 4 s) beside "Walking home late? Lit streets
  glow amber on the map." (night) or "Plan it the night before." (day).
- Status sheet (desktop): the resting still beside "What the map is showing" (a "Why?" moment).
- Account: resting still beside the title on the phone; breathing loop in the side column on desktop.
- Never on the map, never on the route or walking screens (audit §7.7).

## Icons

Line icons on a 24 grid, 1.75 stroke, round caps and joins, no fills except one small filled "station dot" accent
where a place or a state is meant (the wheelchair user's head, the locate centre, the half-filled "partly checked"
circle, the question mark's dot). Every icon on walker screens has a word beside it; only zoom and locate are icon-only,
with accessible names. The three state icons keep the app grammar: check in a circle, bar in a square, question mark
in a dashed circle. Set in `ui.tsx`.

## Motion spec

| What | Duration | Easing | Why |
|---|---|---|---|
| Route draws itself from start to station, a small light at its head | 1600 ms, after 380 ms | ease-out cubic | the one orienting move: the eye follows the walk |
| Alternatives and name tags fade in after it | 280 ms | `cubic-bezier(.22,1,.36,1)` | they are context, not the subject |
| Sheet rises like a lit panel | 360 ms, 24 px | `cubic-bezier(.32,.72,0,1)` | shows where the panel came from |
| Desktop panel cross-fades between tasks | 320 ms | ease-out | no sliding on a large screen |
| Button press | 140 ms, scale .98 | ease-out | confirms the tap |
| Turtle breath | 4 s loop, idle screens only | steps(12) | calm presence; never while walking |

Never moves: the map camera does not bounce, scale or rotate; status items do not loop; nothing pulses while walking.
Reduced motion: every animation and transition drops to 1 ms (the route appears whole, the sheet appears in place),
the turtle shows its still frame. The app would add a "Moving pictures" switch in Display and sound that follows the system setting (W1).

Recording: `shots/motion-route-draw.webm` (5 s): the panel fades in, the route draws with its light, the alternatives follow.

## Components

- **Primary**: filled blue, 60 to 64 px tall, 14 to 16 px radius, 20 to 21 px bold text, a neutral offset shadow (no
  coloured glow on controls; the glow belongs to the map). One per screen: "Where are you going?" (a filled bar, not an input),
  "Start walking", "Send to my phone", "Got it", "Keep your account safe".
- **Secondary**: transparent with a 1.5 px `line-strong` outline, 48 px.
- **Quiet**: blue underlined text, 44 px target ("Edit", "Help check streets", "Save").
- **Sheet**: 22 px top radius, grabber, visible Close or Cancel, primary pinned to the bottom edge, content scrolls.
- **Status line**: one row of buttons (icon + word), profile first and tinted blue; the meaning sits right under it
  in one sentence; on the phone it scrolls sideways rather than wrapping.
- **Board rows**: icon tile, name and one line, big minutes on the right. **Route cards**: name, one reason, big
  time and distance, and the strip: the walk as a line diagram from a ringed start dot to the station dot, each run
  drawn in its state (solid checked, dashed not checked) with a lamp glow under lit runs (night) or an amber underline
  under covered runs (day), plus a three-item key.

## What this direction risks

1. **Dark-first for seniors in daylight.** Under tropical noon glare a dark screen can be hard to read. Mitigation:
   the theme follows the system and the clock (conclusion 9), so daylight users get the daylight theme by default;
   the dark look is the home ground for the night walk, not forced on anyone.
2. **The glow can tip into neon.** Kept low (22% halo, blurred) and only on fits lines and the chosen route; if
   testing finds it busy, drop the halo and keep the crisp core.
3. **Lamp beads need good lit data.** Makati is well mapped; many cities are not. Where "lit" is unknown nothing is
   drawn, so the map never implies darkness, but the feature looks thin there.
4. **Bricolage is about 1 KB over the display-face budget** before subsetting, and its wide letters wrap sooner at
   200% text; titles are short by design.
5. **Lots of blue on the daylight map** where many streets fit; the route switches to ink so it still stands out.

## How it answers the audit

| Problem | Answer here |
|---|---|
| P0-2 no navigation | "You" button with the logo top left (phone), "You" in the panel header (desktop) |
| P0-3 profile invisible | profile is the first status button, tinted, "Wheelchair, no steps, gentle slopes" on desktop |
| P0-4 grey fit map | three states in colour, shape and width; "not checked yet" a calm, legible dash (6.3:1 at night) |
| P0-5 no route choice | three named route cards with time, distance, one reason and the strip; "Start walking" / "Send to my phone" |
| P1-1 empty desktop | the idle panel is full: status, search, places with times, someone else, near you today, turtle |
| P1-2 unexplained chips | one status line, a one-sentence meaning under it, one status sheet that explains each and changes it |
| P1-4 night shows no lights | amber lamp beads and a warm wash on lit streets, at night |
| P1-5 search loses the map | results in the sheet over the map, pins on the map; MRT-3 and the Carousel bus told apart by word and colour; distance and minutes on each row |
| P1-8 equal-weight buttons on account | one heavy primary around the "2 codes left" warning; outline and quiet actions below |
| P1-9 first view is the country | the home opens on the walker's area with saved and recent places in the sheet |
| P2-1 no logo, no turtle, no motion | lockup on every screen, turtle on idle and "Why?" moments, the route-draw move |
| P2-2 weak hierarchy | a display face for titles, big tabular numbers, a clear weight ladder |
| P2-3 busy basemap | badges off, hatch quietened, roads one shade above land |
