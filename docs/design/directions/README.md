# Art directions (2026-12-15)

**Status: waiting for the owner's pick.** Every screenshot side by side: open [`index.html`](index.html) (any static
server from the app root, or the file directly). Each folder's `rationale.md` has the full system.

## How the three compare

| | A. Papel (paper atlas) | B. Gabi (night line) | C. Habi, soft (tactile weave) |
|---|---|---|---|
| Feel | Calm printed atlas: cool paper, ink type, one indigo | Blue-black night world; the walkable network glows | Matte tiles on warm sand; the turtle's material everywhere |
| Display type | Fraunces serif for titles (about 36 KB extra) | Bricolage Grotesque (41 KB, to be cut to about 25 KB) | Figtree rounded sans (about 20 KB) |
| Map | Quiet atlas ground; the walking network is the only colour | Glowing fit lines; lit streets carry amber lamp dots | Fit as a white-edged blue strip; road outlines removed |
| Signature move | The route inked once from start to end | The route draws itself with a light at its head | Tiles settle, the turtle breathes three times and rests |
| Strongest | Desktop home and route planner; account page | Night route on desktop; night home on phone | Desktop route with the habi strip; status sheet |
| Risks | Serif titles can feel formal; phone status sheet runs long | Dark-first may suit seniors less in daylight; light map is very blue; busiest map | Can tip toy-like; "not checked yet" lines at 2.9:1 need work |

**Recommendation:** A. Papel as the base. It is the clearest for a tired senior or a first-time user in daylight, and
its desktop planner and account page fix the emptiest screens best. Give it B's night map as its dark theme: lamp dots
for lit streets answer the night-shift persona (audit P1-4) better than any other idea here. Keep C's habi strip on the
route cards behind "Why this route?". The owner may pick any one direction as it is, or this combination.

**True of every direction (decided after the pick, not by it):** with the full wheelchair limits, the real data shows
almost no street near Ayala as "fits you" (slope and width are unknown on nearly every street). Each prototype faked or
relaxed this so the three states could be judged. The redesign will make the map useful with today's data: unknown
streets as a calm neutral ground rather than a grey web, with what is known (fits, blocked, problems) standing out. It
will also look at whether known details (sidewalk, steps, surface) can show a "probably fits" level, without ever
claiming more than the data supports. This gets researched and logged in the design-system step.

Three distinct directions for the LANDAS redesign, each shown as real prototype screens over the real map. The owner
picks one before any screen is rebuilt.

- Evidence: [reference board](../reference-board.md) (its **Conclusions** section binds every direction) and the
  [UX audit](../ux-audit.md) (its section 7 information architecture and flows bind every direction).
- Prototypes run in the design lab (`../lab/`) on the app's Vite dev server:
  `http://127.0.0.1:3101/docs/design/lab/index.html?d=<direction>&s=<screen>`. Screenshots:
  `node docs/design/lab/shoot.mjs <direction>` (add `--theme dark` for dark).

## What every direction must show

The same five screens, at **390×844** and **1440×900**, built as real layouts over a real MapLibre map (`LabMap`):

| Screen id | What it shows | The one primary action |
|---|---|---|
| `home` | Map home in Makati (Ayala) with the wheelchair profile: the "You" menu button and logo, the status line (profile button first, then "Makati · Partly checked"), the sheet (phone) or task panel (desktop) with "Where are you going?", saved and recent places, and on desktop the full idle panel (no empty space) | Where are you going? |
| `search` | Typing "Ayala" with results in the sheet or panel and the map still behind; MRT-3 and other lines told apart, walking distance on each row | (rows are the actions) |
| `route` | Route choice from Ayala Triangle to MRT-3 Ayala: two or three routes drawn on the map and as cards (plain name, time, distance, one reason), "Why this route?" closed | Start walking (phone) / Send to my phone (desktop) |
| `status` | The status sheet opened from the status line: what "Partly checked", night (Ligtas) and rain mean in one sentence each, "What the lines mean" legend, each with a way to change it | Done / Got it |
| `account` | The signed-in account page as a real, composed page (no single card on white): recovery codes low, download my data, sign out | Keep your account safe |

Plus, for each direction:

- `home` and `route` again in **dark** (`--theme dark`), showing the night look.
- Its **custom map style**: built on `appStyle()` from `../lab/LabMap.tsx` (colours from CSS custom properties) with
  layer changes on top. The wheelchair fit layer must read clearly: known to fit, blocked and "not checked yet", with
  "not checked yet" calm but legible for low vision (audit P0-4). The busy flood hatch and repeated stop badges are
  quietened (audit P2-3). Map labels stay in Atkinson Hyperlegible Next (the glyphs that exist).
- **Logo:** the turtle mark stays (rendered, approved). Each direction proposes its wordmark and lockup (custom
  lettering, spacing, case, or a display face) and shows it in place on the screens.
- **Mascot:** the rendered turtle from `src/ui/mascot/` (stills and CSS sprite loops) where the audit's §7.7 table puts
  it, at least once on these screens (idle desktop panel, empty or first-run moment, or account side column).
- **Icons:** the icon style it implies (line weight, corners, fill), shown on the status line, menu and route cards.
- **Motion:** a short written motion spec (durations, easing, what moves and why, the reduced-motion version), and one
  short recording (`shots/motion-<name>.webm`, under 10 s) of the direction's signature move.
- `rationale.md`: the idea in two sentences, the references it borrows from (IDs from the reference board), type,
  colour tokens, map style, logo, mascot, icons, motion, component style, what it risks, and how it answers the top
  audit problems.

## Rules for every direction

1. **Plain words, one task per screen, details behind "More info" or "Why?". Never bare.** Craft, type, illustration,
   brand and motion are expected. No large empty areas, no unexplained control, no screen without one clear primary
   action that is visibly heavier than everything else.
2. Copy comes from `docs/VOICE.md` (banned terms list). No percentages, scores, IDs, timestamps or source names on the
   face of a screen.
3. Accessibility: 44 px targets, WCAG AA contrast (AAA for body text where possible), visible focus, text that survives
   200 %, colour never the only signal.
4. Quality before Lighthouse points, but every choice must be buildable fast: say how heavy each font and asset is and
   how it would load (after first paint, lazy, light format).
5. No user photos. No stock imagery. No gradients-as-decoration, glassmorphism or generic SaaS cards (the impeccable
   anti-slop review applies).

## The three directions (seeds; each designer develops its own)

| Folder | Name | The idea in one line |
|---|---|---|
| `a-papel/` | **Papel** (paper atlas) | A calm printed city atlas: warm paper ground, ink-black type, one strong indigo for "fits you", a serif display voice for brand moments, cartography like a fine folded map. Editorial, quiet, trustworthy. |
| `b-gabi/` | **Gabi** (night line) | Built for the walk home at night and for low glare: a deep, dark-first world where the walkable network glows like a transit diagram, bold characterful headings, big numbers, light trails as motion. A full light theme still exists. |
| `c-habi/` | **Habi, soft** (tactile weave) | The existing Habi weave and the matte 2.5D turtle carried into the whole interface: soft tactile surfaces with gentle depth, a rounded friendly display face, sea-glass and sand colours, the habi strip as a signature, turtle-paced motion. |
