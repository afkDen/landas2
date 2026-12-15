# C. Habi, soft (tactile weave)

## The idea

LANDAS is a woven path: every street someone has checked is a thread, and the app is built from the same soft,
matte material as the sea-turtle, so the whole interface feels like smooth tiles laid on warm sand by the sea.
Nothing shouts, nothing is glass; a walker can touch every control, and the habi weave tells them how sure we are.

## References borrowed

| ID | What we took |
|---|---|
| G1 Duolingo | One heavy, physical primary key per screen, with a base edge that sinks when pressed |
| G3 Headspace | Calm pacing; a character that breathes, then rests |
| G4 Kumamon | A mascot used sparingly, as a sign-off, not as decoration everywhere |
| G5 Finch (critique) | What to avoid: the mascot crowding task screens and talking too much |
| G6 pawikan | The existing matte sea-turtle renders and sprite loops, unchanged |
| K4 Felt | Layering on the map: route shadow, white edge, colour core |
| K7 MapLibre dashes | Dashed strokes for "not checked yet" at every zoom |
| K8 Linear | Quiet secondary actions as words, a tight type scale |
| U1, U3, U4 | Status line first, profile always visible, one task per screen (audit fixes) |
| U12, U13, U14 | Plain-word route reasons, "Why?" one tap away, walking times on every place |
| V1 to V6 | Voice rules: no scores, no "safe", no exclamation marks, short sentences |
| S1, S22 | Sea-glass and sand palette from Philippine coastlines; habi textile rhythm |
| S25, S26 | Soft-depth ("claymorphism") done matte, with real contrast, not pastel fog |
| P4, P5 | Bottom sheet with a pinned primary action on phones |
| P8 | A full 480 px desktop panel with no dead space |

## Type

- **Atkinson Hyperlegible Next** for reading, numbers, buttons and map labels. Self-hosted woff2, latin 34 KB plus
  latin-ext 19 KB, `font-display: swap`, in the critical path.
- **Figtree Variable** for titles and the wordmark only (brand moments). Latin about 20 KB, latin-ext about 10 KB.
  Loaded through its own stylesheet after first paint; Atkinson stands in until it arrives, so nothing jumps much.
- Scale (px): caption 14, label 16, body 18, intro 20, title 26, head 34, display 44 (account page clamps 34 to 44).
- Weights: Atkinson 400 / 600 / 700; Figtree 700 for titles, 800 for the wordmark.
- Numbers in times and distances use tabular figures and 700 weight so "14 min" reads first.
- The scale is set in rem, so 200% text still fits
  (rows wrap; targets have a minimum height, never a fixed one). Intro text is 20 px.

## Colour

Light: ground #E3E9E1 (sea mist), surface #F6F4EC (sand), raised #FCFBF7, sunk #EAE6DA, sea-glass #D7E8E0.
Ink #17211F, ink-2 #44514D. Primary "deep" #1E4B47 (the shell of the turtle). Report amber (luyang) #D99A0E.

Dark: ground #0D1413, surface #141D1B, raised #1B2623. Ink #E4ECE7, ink-2 #A7B6B0. Deep #8CCBBD with
on-deep #0C1917. Luyang #F2BC3B, focus ring #F2BC3B.

Text contrast (WCAG):

| Pair | Light | Dark |
|---|---|---|
| ink on surface | 15.0 : 1 | 14.3 : 1 |
| ink-2 on surface / raised | 7.5 / 8.0 : 1 | 8.2 / 7.4 : 1 |
| primary key text on deep | 9.8 : 1 (white) | 9.8 : 1 (#0C1917 on #8CCBBD) |
| link (deep) on raised | 9.4 : 1 | uses ink, 14 : 1 |
| focus ring on ground | 13.4 : 1 | 10.7 : 1 |

ink-3 (#85908B, 3.0 : 1) is never used for text; it is for dividers only.

Map states against the land colour (non-text, 3 : 1 needed):

| State | Light | Dark | Second signal (never colour alone) |
|---|---|---|---|
| Fits you, #075E80 / #66B8DC | 5.9 : 1 | 8.0 : 1 | thick strip with a white edge and soft shadow |
| Blocked, #B3381A / #F0703C | 4.9 : 1 | 6.0 : 1 | cross bars across the line |
| Not checked yet, #6F6B64 / #A39D93 | 4.4 : 1 full, 2.9 : 1 at 78% | 6.6 / 4.5 : 1 | thin dashed stroke |
| Chosen route, #17211F / #F1EBDD | 13.6 : 1 | 14.9 : 1 | widest line, casing and shadow |

Risk noted: the light "not checked" dash at 78% opacity is 2.9 : 1 on land. On white road fill it is 5.1 : 1 and the
dash pattern carries the meaning, but the app build should try 85% opacity and measure again.

## Map style changes (map.ts, on top of the app's own style)

- Road casings hidden: they doubled every street into a grey web next to the dashed "not checked" lines.
- Fits: wider strip (2.2 px at z14 to 12 px at z20) with a land-coloured edge and a 2.5 px blurred shadow, so it
  reads as a thread laid on the map.
- Not checked yet: one lighter dashed stroke at every zoom (dash 2, gap 1.8, butt caps). Binding conclusion 4.
- Blocked: bars widened to 6 to 10 px.
- Flood hatch hidden on these screens; rail at 55%; bus stops and place labels only from z17; road labels at 85%.
- Night: lit-street glow lowered to 17% so it reads as a warm hint, not a highlight pen.
- Routes: alternatives in a grey-green (#8E9A95) with a casing; the chosen route is ink with a white casing and a
  shadow; the unchecked stretch of the chosen route is drawn hollow, matching the bare cell in its habi strip.
- The turtle never appears on the map. The walker is a blue puck with a soft halo.

## Logo and lockup

- Mark: the heading turtle render (40 px in the panel, 30 px in the phone button, 56 px large).
- Wordmark: lowercase "landas" in Figtree 800, tight tracking, deep green (ink in dark).
- Under it, a five-cell habi strip (woven, woven, bare, woven, woven): the brand's one idea, that most of the way is
  checked and the app is honest about the rest.
- Tagline (panel and account only): "Find a way that fits you", Atkinson 500.
- On phones the lockup sits inside the You button, so the logo is also the way into the menu.

## Mascot placements

| Where | Size | What it does |
|---|---|---|
| Logo mark | 30 to 56 px | heading pose, still |
| Desktop home, foot of the panel | 112 px | breathes three times, then rests; "Take it at your pace." |
| Status sheet, beside "What the lines mean" | 52 px | still; the "Why?" moment |
| Account page side column (phone: under the content) | 128 / 96 px | breathes, explains what the account keeps |

Never on the map, never during guidance, never on the search or route lists.

## Icon style

The app's own 24 px grid, 2 px round-cap stroke glyphs, plus a few drawn here in the same hand (menu, chevrons,
phone, key, sign out, clock, work, people, park, street, museum). Each icon sits in a small pressed "well" in the sand
(inset shadow), tinted only when it carries meaning (blue fits, amber report). Every icon has a word beside it,
except zoom and locate on the map, which carry spoken labels. The "Partly checked" icon is a mini habi strip.

## Motion

| Moment | Duration | Easing | Notes |
|---|---|---|---|
| Key press | 140 ms | cubic-bezier(.3,.7,.4,1) | sinks 2 px onto its base edge |
| Sheet rises | 420 ms | settle, cubic-bezier(.2,.8,.25,1) | 28 px rise with fade, no overshoot |
| Tiles laid down | 360 ms each, 55 ms apart, from 140 ms | settle | drop 6 px and land on their contact shadow |
| Camera settles | 1400 ms | ease-out cubic | one orienting move, about 0.7 zoom levels, no bounce |
| Chosen route draws | 1100 ms after 250 ms | ease-out cubic | start to end, once |
| Turtle breathes | 4 s x 3 | steps(12) | then holds still |

Reduced motion: every animation and transition is off; the turtle shows its still image; the map opens at its final
view. Recording: `shots/motion-settle.webm` (route, then home, under 10 s).

## Components

- **Primary key**: deep shell green, 60 px tall, 18 px radius, a darker base edge underneath, icon in its own
  recessed well. One per screen, always the heaviest thing on it.
- **Secondary**: a raised sand tile (48 px, soft lift shadow), words in ink. Used for Download, Sign out, Recent.
- **Quiet**: underlined words in deep green, 44 px tall hit area. "Why?", "More info", "Change".
- **Sheet**: sand surface, 30 px top radius, a pressed grab handle, primary action pinned at the bottom.
- **Status line**: profile first (sea-glass), then area and how checked it is, then night mode. On phones it
  stacks into two-line chips; a plain sentence under it says what it means.
- **Cards**: route cards are raised tiles; the chosen one gets a 2.5 px deep outline and a "Why this route?" row with
  its habi strip. Others shrink to one line on phones. Rows (places, results) are 64 px tiles with a well, a name,
  a plain sub-line and a walking time.

## Risks

1. **Toy-like.** Soft depth can read as childish. Kept adult with matte surfaces, a dark serious primary colour,
   real type sizes and the turtle used only four times.
2. **Soft depth and contrast.** Shadow-only edges fail people with low vision. Every tile also differs in fill from
   the ground, and all text passes AA by a wide margin.
3. **A dashed web.** Where few streets are checked (most of Makati for wheelchair users today) the map is mostly
   dashes. Answered with calm grey dashes, a meaning sentence, and the legend; the real fix is more checked streets.
4. **Shadow cost.** Many soft shadows on a mid-range Android phone. Shadows are static (only transform and opacity
   animate); the map shadow is one blurred line layer.
5. **Two faces.** Figtree next to Atkinson could feel mixed. Figtree is limited to titles and the wordmark.
6. **Tall phone route sheet.** Three cards plus "Start walking" cover about half the phone screen; the map above
   still shows the whole route at the chosen zoom.

## How it answers the audit

| Problem | Answer |
|---|---|
| P0-2 hidden menu | The phone logo button says "You"; desktop has a full "You" row at the foot of the panel |
| P0-3 profile hidden | Profile is the first chip in the status line on every map screen |
| P0-4 map unreadable | Casings removed, three states with second signals, a legend one tap away. Partly: data is sparse |
| P0-5 route choice | Three named routes with plain reasons, a clear chosen one, "Start walking" pinned |
| P1-1 empty desktop | 480 px panel filled: saved places, nearby news, plan for someone, the companion tile |
| P1-2 status unexplained | Each chip has words, plus a sentence; the status sheet explains each item and the lines |
| P1-5 search loses map | Search keeps the map with result pins; transit lines as badges; walking time on each row |
| P1-8 account hierarchy | One attention tile with the primary key, then data, then sign out; delete is behind "More options" |
| P1-9 home is bare | Saved places as tiles on phones, rows on desktop; the walker's puck on the map |
| P2-1, P2-2, P2-3 | Plain words throughout, 44 px targets, visible focus ring in both themes |

## Screens

`shots/` holds home, search, route, status and account at 390 x 844 (`-phone`) and 1440 x 900 (`-desktop`), home and
route in dark (`-dark-`), and `motion-settle.webm`. Re-shoot with `node docs/design/directions/c-habi/shoot-c.mjs`
(add screen names, `--theme dark`, or `--record`).
