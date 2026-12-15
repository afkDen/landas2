# Papel (paper atlas): rationale

## The idea

LANDAS as a calm printed city atlas: paper and ink, crisp type, one indigo that only ever means "this fits you" or
"do this next", and a serif voice that speaks the questions. It refuses glass, gradients, chip clutter and app-store
gloss; the map reads like a fine folded street map, and the interface reads like its key and gazetteer.

## References borrowed (IDs from the reference board)

| Ref | What Papel takes |
|---|---|
| W5 Marseille, W3 Monet 100 | One-colour discipline: indigo is the only hue in the shell; everything else is paper and ink. |
| K3 Alidade Smooth, K4 Felt, K8 Linear | The basemap recedes into warm greys; the walking network is the only colour on the map. |
| P1 Transit, S22 planner card | Big numbers set like a timetable: walking time large, distance small beneath, right-aligned. |
| C11 GOV.UK | Plain headings over ruled sections; "More info" and "Why this route?" as native disclosures. |
| P4, P5 Google sheets, U4 | Map owns the phone; every sheet has a visible Close; search keeps a strip of map with lettered pins. |
| P8 Citymapper, P9 Moovit | Routes named in plain words ("Easiest", "Most shade", "Shortest that fits"). |
| U12 Carbon, C2 Wheelmap | Every state in shape + colour + word (map key and route reasons). |
| U14 uncertainty study | "Not checked yet" is a calm dashed graphite stroke, never blur or a warning colour. |
| V1 Carbon, V6 Esri | Durations 140 to 400 ms; no bounce on the map; one orienting move. |

## Type

| Role | Face | Sizes and weights |
|---|---|---|
| Titles and brand moments (24 px and up only) | Fraunces Variable, weight axis only | 26 px phone / 34 to 38 px desktop sheet and panel titles at 560; account h1 36 / 56 px; wordmark 22 to 26 px at 600; tracking -0.015 to -0.03 em |
| Everything read: body, buttons, numbers, labels, map labels | Atkinson Hyperlegible Next | body 18/1.5 at 400; labels 15 to 17 at 600 to 700; primary buttons 20 at 700; timetable numbers 22 (lists) and 28 to 32 (route cards) at 700, tabular figures |

- Fraunces never touches a number, a button or a map label (reference board conclusion 6).
- Weight: Fraunces latin `wght` file 36.4 KB, Atkinson latin 34.0 KB (+19.1 KB latin-ext by `unicode-range` only when
  a name needs it). Fraunces loads after first paint with `font-display: swap` from the self-hosted file; Georgia is
  the fallback, so a slow phone shows a serif question at once and the face swaps in quietly.
- Sentence case everywhere. No all-caps interface labels. The only capitals are district names on the map
  (`MAKATI`, `URDANETA`), spaced 0.14 em, the atlas plate convention.
- `text-wrap: balance` on titles and `pretty` on paragraphs, so no single word dangles.

## Colour tokens

| Token | Light | Dark | Use |
|---|---|---|---|
| `--paper` | `#F0F0EB` | `#121419` | page ground (a cool fine stock, not cream) |
| `--leaf` | `#FAFAF7` | `#1A1D24` | sheets, panels, buttons |
| `--leaf-2` | `#EBEBE5` | `#232731` | hover, pressed |
| `--rule` / `--rule-strong` | `#DAD8CF` / `#8C877C` | `#2D313B` / `#6E7280` | hairlines / control borders |
| `--ink` / `--ink-2` | `#1A1C23` / `#4C4F58` | `#ECE8DF` / `#B5B1A8` | text |
| `--tayum` (= fits, primary) | `#2F3E9E` | `#A3AEF5` | the one colour |
| `--on-tayum` | `#FFFFFF` | `#12152A` | text on the primary |
| `--blocked` | `#B4411B` | `#F08C62` | blocked for you |
| `--unknown` | `#77736A` | `#9B978E` | not checked yet (graphics only) |
| `--luyang` | `#A87400` | `#E2B340` | problem reported (graphic) |
| map land / water / park / buildings | `#EFEEE8` / `#CDD8D8` / `#E3E5D4` / `#E8E4DA` | `#16191F` / `#0F1A20` / `#172019` / `#1D2129` | basemap |

Contrast (WCAG 2.x, computed from the hex values):

| Pair | Light | Dark | Target |
|---|---|---|---|
| ink on leaf | 16.3 | 13.8 | AAA 7 |
| ink-2 on leaf | 7.8 | 7.9 | AAA 7 |
| on-tayum on tayum (primary) | 9.1 | 8.5 | AA 4.5 |
| tayum text on leaf | 8.7 | 8.0 | AA 4.5 |
| rule-strong on leaf (control edges) | 3.4 | 3.5 | 3 |
| **fits line on land** | 7.8 | 8.3 | 3 (graphic) |
| **blocked line on land** | 4.9 | 7.2 | 3 |
| **not checked yet on land** | 4.1 | 6.0 | 3; dashed, so shape carries it too |
| problem triangle on land | 3.5 | 9.0 | 3 |

## Map style (built on `appStyle()`)

- Recoloured from the tokens above through the CSS custom properties `LabMap` reads.
- Flood hatch hidden at rest (it returns in rain mode only). Points of interest labels from z17, not z16. Transit and
  rest badges stay off on the home map; one atlas callout marks the station instead (audit P2-3).
- Minor streets lose their edge line: their sidewalks already draw the street, so one street is never four lines.
  Major roads keep a thin warm-grey edge.
- **Not checked yet**: the hollow strip is replaced by one dashed graphite stroke at every zoom
  (1 px at z14 to 4 px at z20, dash 2.4 / 2.4). Calm, but 4.1:1 on land and readable by shape alone.
- **Fits you**: indigo, a touch wider, cut out of the paper by a land-coloured casing.
- **Blocked**: the existing red curb-paint bars, unchanged (they already read).
- **Your route**: a printed band (paper casing, ink edge, indigo core); other routes are thin ink-2 lines with
  plain paper callouts ("Most shade, 16 min"). The selected route's callout is the only filled indigo label.
- Districts in spaced capitals, streets in Atkinson with a land halo, a metric scale bar on desktop.
- **Prototype note:** the real wheelchair data has no streets known to fit near Ayala yet (the map is all
  "not checked yet" and a few blocked bars). To show the fit state, the sidewalks of Ayala Avenue, Makati Avenue,
  Paseo de Roxas and EDSA by the station are hand-placed as "known to fit". Routes are hand-placed along real streets.

## Logo and lockup

The rendered heading turtle (approved) beside the word **Landas** in Fraunces 600, title case, tracking -0.02 em,
optically nudged up 1 px. Desktop adds "Find a way that fits you" in Atkinson 13 px under the word. It reads like the
title on an atlas cover with a tipped-in colour plate: the turtle is the only full-colour object in the shell. Phone:
a paper tab top left (36 px turtle, 22 px word). Account page: the same lockup in the header bar.

## Mascot placements

| Screen | Turtle | Why |
|---|---|---|
| Home, desktop | Resting, 88 px, breathing loop (3 breaths), at the foot of the idle panel beside "Take your time." | Fills the idle panel calmly (audit 7.5, 7.7) |
| Status sheet | Resting, 44 px still, beside the first sentence | A "Why?" moment (DESIGN §15) |
| Account, desktop | Resting, 120 px, breathing, in the side column with the privacy note | Account side column (7.7) |
| Account, phone | Resting, 72 px still, at the foot | Same note |
| Lockup | Heading still, 36 px | Brand |
| Map, route, search | Never | It steps aside when the person is choosing or walking |

The still always shows first; the sprite strip loads only when motion is allowed and replaces the still only once it
has loaded, so there is never a doubled image or a box.

## Icons

Own glyphs on a 24 grid: 1.75 px stroke, round ends and joins, outline only, `currentColor`; filled only for
"selected" (the ticked route) or "confirmed". State icons keep the DESIGN §3 shapes (check in a circle, bar in a
square, ? in a dashed circle, triangle). Every icon sits beside a word: status line ("Wheelchair", "Makati"),
menu ("You"), map controls ("Layers"; zoom and locate are icon-only with accessible names), route reasons, account
contents. The lighter 1.75 stroke matches Atkinson's stem weight at 18 px, so icons read as part of the text.

## Motion

| What | Duration | Easing | Why |
|---|---|---|---|
| Sheet rises (phone) | 280 ms, 24 px plus fade | `cubic-bezier(0.32, 0.72, 0, 1)` | Shows where the panel came from |
| Panel cross-fades (desktop) | 220 ms | `cubic-bezier(0.23, 1, 0.32, 1)` | Task change without movement |
| Route cards settle | 320 ms, 6 px, 50 ms apart | same ease-out | Shows the three choices arrived together |
| **Route is inked, start to end** | 900 ms after a 250 ms pause | ease-out cubic | The signature: the eye follows the walk once |
| Button press | 140 ms, scale 0.98 | ease-out | Feedback |
| Turtle breath | 4 s per breath, 3 breaths, then still | `steps(12)` | One slow sign of life |

Nothing loops on the map; nothing bounces. **Reduced motion**: sheets, cards and the panel appear in place, the
route is drawn whole at once, the turtle stays a still and its strip is never downloaded. Recording:
`shots/motion-route-ink.webm` (4.6 s, phone).

## Components

- **Primary**: indigo fill, 60 px tall (64 px for the home search bar), 20 px bold, soft indigo shadow beneath. One
  per screen; it is the only filled colour block in the sheet, so it is always the heaviest thing.
- **Secondary**: leaf fill with a 1.5 px ink outline ("Change", "Close", "Download my data").
- **Quiet**: underlined ink text, 44 px target ("How we check", "Save", "Sign out").
- **Sheet / panel**: leaf on paper, 18 px top corners, one upward paper shadow; a short grab rule. Desktop: a 480 px
  page with a ruled masthead; sections open with a bold label over a full ink rule, rows separated by hairlines.
- **Status line**: one paper strip, items split by a hairline, icon + word each; opened, the items tint indigo-soft.
  On desktop the first visits carry a one-line note under it.
- **Rows (gazetteer)**: icon, name, one plain sub-line, and a timetable number on the right.
- **Route cards**: the chosen card has a 2.5 px indigo edge and a filled tick; others a hairline edge and an empty ring.
- **Search pins**: ink squares with letters that match the result rows; the far result has no pin and says "Far".

## What this direction risks

- A serif can feel bookish or "official"; Fraunces is kept to titles so reading stays in Atkinson, but the warmth
  of the brand rests on one face.
- Paper and ink with a single colour can look quiet to the point of plain on a phone at noon; the indigo and the
  timetable numbers have to carry the energy.
- The paper ground is close to the "warm off-white" many generated sites use; it was cooled from `#F4F2EC` to
  `#F0F0EB` after the anti-slop check flagged it, and the craft has to come from the cartography and type, not the colour.
- Where data is sparse the map is mostly grey dashes; honest, but the atlas look depends on checked streets growing.
- The status line and the logo tab take two rows at the top of the phone map.

## How it answers the audit

| Problem | Answer here |
|---|---|
| P0-2 no navigation | "You" button on every map screen (phone top right, desktop masthead) |
| P0-3 profile invisible | Status line starts with "Wheelchair"; status sheet says what it means and offers "Change" |
| P0-4 fit map all grey | Fits in solid indigo with a paper cut-out; unknown as a calm dashed graphite stroke at 4.1:1; key on the map (desktop) and in the sheet (phone) |
| P0-5 no route choice | Three named routes drawn and as cards, "Why this route?", "Start walking" / "Send to my phone" |
| P1-1 empty desktop | 480 px planner panel: places, today's conditions, planning for someone else, the turtle; account as a composed two-column page |
| P1-2 chips unexplained | One status line; every item explained in one sentence in one status sheet |
| P1-5 search leaves the map | Results in the sheet with lettered pins on the map; MRT-3 and bus told apart by badge; walking time on every row |
| P1-8 equal account buttons | "Get new recovery codes" is the only filled button; data is secondary; sign out is quiet; delete is behind More info |
| P1-9 country view | Opens on the walker's area with their places and times |
| P2-1, P2-2 no brand, weak type | Fraunces titles, the turtle lockup, a strong scale (18 to 56 px) and timetable numerals |
| P2-3 busy basemap | Flood hatch and stop badges quietened; minor street edges removed |

## Files

`screens.tsx` (the five screens), `parts.tsx` (icons, lockup, turtle, map style, routes), `papel.css` (tokens and
components), `_rec.mjs` (the motion recording), `shots/`.
