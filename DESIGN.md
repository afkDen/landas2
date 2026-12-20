# DESIGN — landas2

> Decision of record for **look, feel, sound and motion**. Design system v2, 2026-12-15: **Papel (paper atlas)** as the
> base, **Gabi's night map** as the dark and night theme, **the habi strip** behind "Why this route?" (owner's pick, see
> `docs/DECISIONS.md`). Profile: `balanced-saas`.
> Tokens as code: `src/styles/tokens.css` (code of record; the old specimen block is retired), fonts in
> `src/styles/fonts.css`, base components in `src/styles/base.css`. The map reads its colours from the same custom
> properties (`src/map/palette.ts`).
> Reads: `SPEC.md`, `PRODUCT.md`, `docs/VOICE.md`, `docs/design/ux-audit.md` §5–§7, `docs/design/reference-board.md`
> "Conclusions", `docs/design/data-honesty.md` §3 (map states with sparse data). The prototypes behind every decision
> here: `docs/design/directions/` (`a-papel/`, `b-gabi/`, `c-habi/`, each with `rationale.md` and `shots/`).
> Screen rebuild order: `docs/design/round2/SCREENS.md` (round 2 waves; `docs/design/rebuild-plan.md` is history).
> **Language:** v1.0 is English only; Filipino words are brand names with an English gloss, and OSM place names.

**Round 2 revision ("Street level") - 20 December 2026. This revision takes precedence over everything below
where they disagree.** The direction, its reasons and its sources are in `docs/design/round2/DIRECTION.md`; the
screen-by-screen build plan in waves is `docs/design/round2/SCREENS.md`; the audit that led to it is
`docs/design/round2/AUDIT.md`; prototypes in the real stack are in `docs/design/round2/lab/` with screenshots in
`docs/design/round2/after/`. Section R2 below is the summary of record. Sections 1, 4 (face roles), 5 (layout), 6
(component layouts), 7 (icon family), 11 (street-zoom cartography) and 12 (screen list) are superseded where R2 says
so; tokens (§2), map state grammar (§3), touch (§8), sound (§10), voice (§13), logo (§14), mascot (§15), performance
(§16) and anti-slop checks (§17) stand. The Atlas revision of 16 December 2026 and its captures
(`docs/evidence/atlas/`) are kept as history.

---

## R2. Street level (round 2, decision of record)

**Accessibility is a hard gate.** Every round 2 screen ships only when it is axe clean (map canvas excluded), keyboard
complete, readable at 200% text with no horizontal scroll, has a text alternative to the map ("Close by" / "Near you"
lists), and passes the five-second test for the senior, blind, wheelchair and first-time personas. WCAG 2.2 AA
including 1.4.4, 1.4.10, 1.4.11 and 2.5.8. Standing Rules 11 and 12 apply to every screen: plain words and details
behind "More info", and never bare: no large empty areas, no unexplained controls, one clear main action.

1. **What LANDAS is on screen:** a working navigation app. Map first, one task surface over it, persistent navigation.
   The paper-atlas world may lend palette, a few type accents and the map's craft; it never decides layout or
   navigation.
2. **Shell.** Phone: bottom navigation (Map, Saved, Help out, You), hidden in task flows; a sheet over the map holds
   home, search, place, station and plan as states. Desktop (≥ 1024 px): navigation rail (`--rail-w`), task panel
   (`--panel-w`, grows with text up to half the screen), map. No masthead, no hamburger, no status card.
3. **Layouts.** Map + task surface; content grid up to 1200 px (two or three columns, a map card when the page is about
   places); focused-task card (480 px). Grouped cards of 64 px rows replace ink rules. No nested cards, no shadow
   inside the panel. Density check: no empty block over 25% of the first desktop view.
4. **Type.** Atkinson Hyperlegible Next for every word a person reads or acts on (screen titles 1.75 rem 700, section
   1.25, row 1.0625, body 1.125, supporting 0.9375; numbers and guidance unchanged). Fraunces only for brand moments:
   hero titles on content pages, first run, the wordmark.
5. **Colour.** Papel tokens stay. Indigo is the one action / "for you" colour. Jade (the turtle's shell) marks
   community and help. Amber = not sure, achuete = blocked. New surface and map tokens: `docs/design/round2/lab/tokens-r2.css`
   (to be merged into `src/styles/tokens.css` in wave 1).
6. **The map is a picture of the street.** Zoom-graded reveal: calm to z14; buildings at 15; true-width roads,
   sidewalks along roads (only where tagged, never inferred), covered bands, steps and elevators at 16; asphalt roads,
   zebra and plain crossings, one-way arrows, signals at 17; kerb ramps, high kerbs and tactile paving at 18. Fit colour
   shows exceptions only: blocked always; a slim "fits you" core only when the profile has limits. Lanes are drawn only
   when the tiles carry `lanes` (not yet).
7. **Inspect anything.** Tap, click or keyboard-select (through the "Close by" list) any walk line, sidewalk, crossing,
   corner or point: a card with up to five plain facts from tags, "not checked yet" for anything missing, "More info",
   "Report a problem".
8. **Time of day.** The map follows the real sun at its location (day, dusk, night) with an override; night shows lamps
   on lit streets and ties into Ligtas; rain and flood modes say so in the map chip. 3D buildings only when tilted.
9. **Components:** search field (not a filled button), saved chips / rows, Your needs row, rows, route radio cards with
   pinned "Start walking", From / To card, place and station head with three action tiles and one pinned primary,
   notice, map chip, inspect card, empty state with the turtle, skeleton loading, plain errors. Specs:
   DIRECTION §5.
10. **Icons.** kubai-line (line, line two-tone, solid, solid filled) for interface icons and map symbols; kubai-duotone
    for navigation tabs and feature tiles; stroke 2 beside regular text, 2.25 beside bold labels; all sizes in rem so
    icons grow with text. Original drawings only. Brief: DIRECTION §9.
11. **Motion.** Sheet snap 260 ms ease-out, panel cross-fade 180 ms, camera 400–700 ms, press 0.98; none under reduced
    motion; no animation on keyboard actions.
12. **Dark and night** keep the structure; night lowers glare and lights the lamps.

---

## 0. Plain, never bare (the first rule)

Every walker screen shows only what the person needs for the task in front of them, in plain words. Numbers,
percentages, timestamps, scores, IDs, data-source names and technical terms stay off walker screens; details sit one
tap away behind **"Why?"** or **"More info"** (§13.1). The LGU console may show numbers an officer acts on, each with a
plain label.

**Plain never means bare** (Standing Rule 12). Every screen carries craft: Fraunces titles, timetable numbers, the
turtle where §15 places it, one authored motion, an atlas-quality map. Large empty areas, unexplained controls and
screens without one clear main action are bugs, the same as clutter and jargon.

**The five-second test.** Before any screen ships: would a tired senior or a first-time user understand it in five
seconds? Read it as a 70-year-old with reading glasses at dusk, and as someone who has never used a map app.

- One title per screen, **one primary action**, at most three supporting lines before a "Why?" or "More info".
- A walker never sees a number they cannot act on. Kept: walking time, distance, arrival time, distance to the next
  turn, a size before a download.
- Say what it means for the person: "This route avoids stairs", not "0 steps segments".
- Uncertainty is a sentence, never a score: "Few people have checked this street yet."

## 1. Direction: Papel, with a night map

> Superseded by R2 (items 1, 2, 6 and 8): kept for the palette, the night map and the habi strip.


**LANDAS as a calm printed city atlas: cool paper, carbon ink, crisp type and one indigo that only ever means "this fits
you" or "do this next", with a serif voice that asks the questions. At night the same atlas turns into a blue-black
city where the streets that fit you glow softly and lit streets carry a string of amber lamps.** It refuses glass,
interface gradients, chip clutter, neon and app-store gloss; the map reads like a fine folded street map and the interface reads
like its key and gazetteer.

Why this direction (from `docs/design/directions/README.md` and the audit):

- **Papel is the clearest for a tired senior or a first-time user in daylight.** Paper and ink at 16:1, one colour with
  one meaning, plain ruled sections like GOV.UK (C11), timetable numbers like Transit (P1, S22).
- **Its desktop planner and account page fixed the emptiest screens best** (audit P1-1, P1-8): a full 480 px planner
  panel and a composed two-column page instead of one card on a blank field.
- **Gabi's night map answers the night-shift walker** (audit P1-4) better than any other idea: lamp dots on lit streets
  show where it is bright at a glance, and dark-adapted eyes stay dark (a star-atlas lesson kept from v1).
- **Habi's strip answers "how much of this walk do we actually know?"** in one glance, and it lives behind "Why this
  route?" so the card face stays plain.

**Signature moves** (one per context, never stacked):
1. **Day: the route is inked once**, from start to end, so the eye follows the walk (§9).
2. **Night: lit streets carry lamp dots** and the chosen route is a lit path (§11).
3. **Why this route?: the habi strip**, a counted band of what is checked, likely, not checked, lit and reported (§6.7).

The character of the system lives in four precise places, never in decoration: the Fraunces question on every task
("Where are you going?"), the timetable numbers, the cartography, and the turtle at rest.

## 2. Colour tokens

Strategy: **one colour, paper and ink.** Indigo (`--tayum`) is the only hue in the shell; it means "fits you", the
primary action and selection. Every other colour carries one meaning: blocked (achuete red), problem reported (luyang
amber), lit streets (lamp amber, night), 911 (sos red). Parks and water stay muted so green and blue never compete with
the states.

Three themes, plus high contrast on top of any of them:

- **Light** (default by day): cool paper `#F0F0EB`, not cream (cooled from `#F4F2EC` after the anti-slop check).
- **Dark** (system dark): Gabi's blue-black `#0B1020` with a night-legible indigo `#A3ADFF`. Never pure black, never
  pure white text.
- **Night** (low glare; automatic between local sunset and sunrise, same clock as night routing; can be pinned on or
  off): the dark world one step darker, warm ink `#D8D3C6`, dimmer indigo, lamps lit. A display theme only; it never
  changes routing.
- **High contrast** (`data-contrast="high"`, setting in Display and sound): stronger secondary text, control edges,
  labels, street edges and state lines.

| Token | Light | Dark | Night | Use |
|---|---|---|---|---|
| `--ground` | `#F0F0EB` | `#0B1020` | `#080B14` | page ground |
| `--surface` | `#FAFAF7` | `#121A2E` | `#0F1422` | sheets, panels, buttons |
| `--surface-2` | `#EEEEE8` | `#1A2440` | `#151B2C` | hover, rows, guidance card at night |
| `--sunk` | `#E4E4DD` | `#080C18` | `#05070E` | segmented tracks, disabled |
| `--ink` | `#1A1C23` | `#E6EAF2` | `#D8D3C6` | text, icons |
| `--ink-2` | `#4C4F58` | `#AAB4CB` | `#A39E91` | secondary text |
| `--ink-3` | `#7D7F86` | `#6F7B98` | `#636A7E` | disabled text only (exempt) |
| `--line` | `#DAD8CF` | `#243050` | `#1C2232` | hairlines (decorative) |
| `--line-strong` | `#8C877C` | `#64729A` | `#5F6782` | control edges (≥ 3:1) |
| `--tayum` = `--fits` | `#2F3E9E` | `#A3ADFF` | `#8E98E6` | fits you, primary action, links, selection |
| `--tayum-hover` / `--tayum-press` | `#2A378F` / `#26327F` | `#B5BDFF` / `#8E99F0` | `#9FA8EC` / `#7D87D6` | primary states |
| `--tayum-soft` | `#E4E7F6` | `#232C5C` | `#1B2146` | selected rows, open status item, selection |
| `--on-tayum` | `#FFFFFF` | `#0E1330` | `#080B14` | text on indigo |
| `--likely` | `#7480CF` | `#6F79C8` | `#5E67AE` | "Likely fine" line and strip cell |
| `--blocked` / `--blocked-soft` | `#B4411B` / `#F6E2D9` | `#FF8A65` / `#3B1D17` | `#E37B56` / `#2E1A14` | blocked for you |
| `--unknown` / `--unknown-soft` | `#77736A` / `#E8E6E0` | `#8A867D` / `#1C2338` | `#7E7A72` / `#171C2A` | "not checked" marks: route dashes, hollow strip cells, the ? icon (graphics only; text uses `--ink-2`) |
| `--luyang` / `--luyang-soft` | `#A87400` / `#F7EBCB` | `#F2B640` / `#33270F` | `#D9A441` / `#2C2314` | problem reported (graphic), notice grounds |
| `--on-luyang` | `#1A1C23` | `#0B1020` | `#080B14` | text on a luyang fill |
| `--lamp` / `--lamp-soft` | `#A87400` / `#F7EBCB` | `#FFC062` / `#33270F` | `#E8AE55` / `#2C2314` | lit streets (dots, strip lamp row) |
| `--lit-ink` | `#8A5A00` | `#FFCF85` | `#E8B566` | the night item's moon icon and lamp words |
| `--lit` | transparent | `rgb(255 176 72/.28)` | `rgb(232 174 85/.24)` | the warm wash under lit streets |
| `--sos` / `--on-sos` | `#B01A2A` / `#FFF` | `#D2283A` / `#FFF` | `#B5303C` / `#F4EEE2` | 911 only |
| `--route` | `#2F3E9E` | `#ECEEFF` | `#D3D7F2` | chosen route core |
| `--route-edge` | `#1A1C23` | `#5563E0` | `#4350B8` | chosen route edge (ink by day, indigo light by night) |
| `--route-casing` | `#FAFAF7` | `#0B1020` | `#080B14` | cut-out under the route |
| `--route-glow` | transparent | `#7C88F5` | `#5E6AD0` | blurred glow under the lit path (night only) |
| `--route-alt` / `--route-done` | `#4C4F58` / `#A9A79F` | `#7A86A8` / `#3A4566` | `#646F8E` / `#2C3348` | other routes / walked part |
| `--rail` | `#8C877C` | `#3A4769` | `#2A3350` | rail lines |
| `--guide-bg` / `--guide-ink` | `#2F3E9E` / `#FFF` | `#1A2440` / `#E6EAF2` | `#151B2C` / `#D8D3C6` | guidance instruction card |
| `--focus` / `--focus-halo` | `#1A1C23` / `#FAFAF7` | `#FFC062` / `#0B1020` | `#E8AE55` / `#080B14` | focus ring |
| `--map-land` | `#EFEEE8` | `#0E1427` | `#0A0F1C` | basemap earth |
| `--map-road` / `--map-casing` | `#FDFCF8` / `#C4BEB1` | `#182139` / `#2C3858` | `#131A2B` / `#25304A` | street fill / edge |
| `--map-water` / `--map-park` / `--map-bldg` | `#CDD8D8` / `#E3E5D4` / `#E8E4DA` | `#091A30` / `#0F1D24` / `#141C33` | `#071423` / `#0B1619` / `#101727` | basemap |
| `--map-label` | `#4C4F58` | `#8E99B6` | `#8A8C99` | map labels |
| `--scrim` | paper 55% | ground 55% | ground 60% | behind a full sheet on desktop |
| `--pawikan*` | unchanged hues from v1, eye and ground re-pointed to the new grounds | | | the turtle's small drawing |

**High-contrast overrides** (on top of the theme): light `--ink-2 #33363D`, `--line-strong #5C584F`, `--unknown
#5B5850`, `--likely #4F5BB0`, `--fits #24308A`, `--map-label` = ink, `--map-casing #8C877C`, `--blocked #9A3412`,
`--luyang #7E5800`; dark and night `--ink #F2F4F8`, `--ink-2 #CDD3E2`, `--line-strong #8D9AC0`, `--unknown #B4AFA4`,
`--likely #8F98E0`, `--map-label #C9CFDF`, `--map-casing #64729A`. The map style also widens state lines 1.5× and adds
an ink casing (unchanged behaviour of `buildStyle({ highContrast })`).

**Contrast, computed** (WCAG 2.x relative luminance, by script from the hex values; the browser pass in each rebuild wave
checks the real screens with axe):

| Pair | Light | Dark | Night | Target |
|---|---|---|---|---|
| ink on surface | 16.27 | 14.36 | 12.29 | AAA 7 |
| ink on ground | 14.88 | 15.70 | 13.15 | AAA 7 |
| ink-2 on surface | 7.82 | 8.33 | 6.87 | AA 4.5 (AAA in light and dark) |
| ink on surface-2 | — | 12.71 | 11.47 | AAA 7 |
| on-tayum on tayum (primary) | 9.12 | 8.64 | 7.29 | AA 4.5 |
| tayum text on surface (links) | 8.72 | 8.23 | 6.81 | AA 4.5 |
| ink on tayum-soft | 13.82 | 10.98 | 10.39 | AAA 7 |
| lit-ink on surface | 5.67 | 11.97 | 9.82 | AA 4.5 |
| ink on luyang-soft / blocked-soft | 14.34 / 13.61 | — | — | AAA 7 |
| line-strong on surface (control edges) | 3.42 | 3.64 | 3.28 | 3 (1.4.11) |
| focus ring on surface | 16.27 | 10.69 | 9.28 | 3 |
| white on sos | 6.94 | 5.12 | 6.08 | AA 4.5 |
| **fits line on land / on a plain street** | 7.84 / 8.88 | 8.69 / 7.59 | 7.09 / 6.43 | 3 (graphic) |
| **likely-fine line on land / on a plain street** | 3.15 / 3.57 | 4.57 / 3.99 | 3.67 / 3.33 | 3 (graphic) |
| likely-fine against fits (the two weights) | 2.49 | 1.90 | 1.93 | told apart by width (§3), not tone alone |
| blocked line on land / on a plain street | 4.87 / 5.51 | 7.91 / 6.90 | 6.59 / 5.98 | 3 |
| problem symbol on land | 3.50 | 10.05 | 8.50 | 3 |
| lamp dots on land / on a street | — (off by day) | 11.30 / 9.86 | 9.67 / 8.77 | 3 |
| unknown mark (route dash, hollow cell) on surface | 4.52 | 4.77 | 4.30 | 3 |
| route core on land | 7.84 (with an ink edge at 14.64) | 15.89 | 13.45 | 3 |
| map labels on land | 7.04 | 6.43 | 5.73 | 4.5 |
| plain street edge on land | 1.59 | 1.58 | 1.46 | ground, not a state (see below); 3.08 / 3.85 / 4.02 in high contrast |
| turtle shell on ground | 6.39 | 9.50 | 6.28 | 3 |
| high contrast: ink-2 / line-strong / unknown on surface | 11.57 / 6.78 / 6.79 | 11.55 / 6.20 / 7.92 | 12.25 / 6.57 / — | — |

The plain street is the calm ground of the map, not a state: it is drawn quietly on purpose (an atlas, never a grey
web). Every mark that carries meaning (fits, likely fine, blocked, problem, lamp, route) passes 3:1 against both the
land and the plain street, and high contrast lifts the street edge to at least 3:1 for walkers who need the network
itself to stand out.

**Colour-blind separation** (Machado, Oliveira and Fernandes 2009, full severity, in linear RGB; CIE76 ΔE; same method as
v1). Fits–blocked / fits–unknown mark / blocked–unknown mark:

| Vision | Light | Dark | Night |
|---|---|---|---|
| Typical | 102 / 68 / 60 | 85 / 51 / 54 | 82 / 49 / 50 |
| Protanopia | 90 / 60 / 35 | 73 / 49 / 28 | 73 / 48 / 27 |
| Deuteranopia | 106 / 65 / 43 | 86 / 50 / 39 | 83 / 48 / 37 |
| Tritanopia | 91 / 30 / 66 | 75 / 28 / 55 | 78 / 26 / 58 |

The weakest pair (fits against the grey "not checked" mark under tritanopia, ΔE 26 to 30) is also the one separated by
shape everywhere it appears: solid against dashed on the route, filled against hollow in the strip. Lamp amber and
blocked red are close under deuteranopia (ΔE 12 to 16): dots against bars, and lamps are never drawn by day.
Colour is never the only signal (§3).

## 3. Map states: colour, weight, pattern, icon, words

The rules for which street gets which state are in `docs/design/data-honesty.md` §3 (binding; this section only says
how each looks). Each state differs in at least three channels; remove any one and the others still carry it.

| State | Words (legend, street sheet, voice) | Map drawing | Width (z16 / z18 / z20) | Icon | Habi cell |
|---|---|---|---|---|---|
| **Fits you** | "Fits you. Someone checked it." | `--fits`, solid, cut out of the paper by a land-coloured casing (2 px each side); at night a soft glow of the same colour under it | 3.4 / 6.5 / 10.5 px | check in a **circle** | solid indigo |
| **Likely fine** | "Likely fine. Paved, with a footpath. Slope and width are not checked yet." | `--likely`, **solid, no dashes, no casing, no glow**, thinner | 1.8 / 3.2 / 5 px (about half of fits) | check in a **dashed circle** | indigo at half height |
| **Blocked for you** | "Blocked for you: [the reason, e.g. 3 steps]." | `--blocked`: a thin core crossed by **bars** (the curb-paint stripe), unchanged from v1 | core 1.5–2.5 px, bars 3× | bar in a **square** | (a chosen route never has one) |
| **Not checked yet** | "Not checked yet. It may still be fine." | **Nothing extra**: the plain street of the base map (road fill and edge). Paths the base map lacks are drawn by the pedestrian layer in the same street colours | as the street | question mark in a **dashed circle** | hollow cell, 1.5 px `--unknown` edge |
| **Problem reported** (overlay) | "Problem reported" (when: behind More info) | luyang **triangle** symbol, outline until confirmed, filled when confirmed; three sizes by confirmations (18, 22, 26 px) | — | warning triangle | luyang cell with a notch |
| **Lit street** (night and Ligtas) | "Street with lights"; on the map status bar while Night is on: "Dots show streets with lights" | small **round lamps** along the street (a symbol layer, never a dashed line), plus a faint `--lit` wash at night (§11) | lamp about 10 px (light) / 9 px plus glow (dark) at z19, spaced 64 px at z15 to 124 px at z20; from z15 | lamp | lamp dot under the cell |

- **Dashes mean "not checked" in one place only:** the unchecked parts of a **chosen route's** line, matching the
  hollow cells of its habi strip. Nowhere else on the map is a dash a state.
- **Never used** for anything unchecked: "accessible", "safe", "wheelchair friendly", or "fits you" for less than
  checked. "Likely fine" is the strongest claim the app makes without a check and always names what is not checked.
- Profiles whose needs the data covers (Standard; night walking uses lighting) show only fits and blocked on the plain
  street, per data-honesty §3.

**How well an area or a route is checked** (replaces every percentage on walker screens; the number lives only in More
info and the console):

| Level | Words | Icon |
|---|---|---|
| High | "Well checked" | check in a circle |
| Middle | "Partly checked" | half-filled circle |
| Low | "Not checked yet" / "Few people have checked this street yet" | dashed circle with ? |

Route cards say it in words: "Most of this walk is likely fine. Slope and width are not checked yet."

**Non-visual twin** (SPEC AC23): every state is a word in lists, the street sheet and the step list; the map has a
"Nearby" list and "Describe this area"; the habi strip has a one-sentence label. Screen readers never meet colour names.

## 4. Type

> Face roles superseded by R2 item 4 (Fraunces only for brand moments). The scale, fallbacks and licences stand.


Two faces, two jobs (reference board conclusion 6):

| Role | Face | Where |
|---|---|---|
| **Reading, numbers, buttons, labels, map labels, the console** | **Atkinson Hyperlegible Next** (variable 200–800) | everything a person reads or acts on |
| **Titles and brand moments, 24 px and up only** | **Fraunces** (variable, weight axis only; optical size fixed) | sheet and panel titles, the home question, page titles, the wordmark, first-run and empty-state titles |

Fraunces never touches a number, a button, a label, a status, a map label, the guidance screen or the console. Its
warmth is the brand's voice; Atkinson's distinct letterforms (I l 1, O 0, rn m) carry every fact.

**Scale** (rem, base 16 px; body 18 px everywhere except the console's 16):

| Token | Size / line height | Face, weight | Use |
|---|---|---|---|
| `--fs-cap` | 14 / 1.35 | Atkinson 400 | captions, the map credit (never smaller on phones) |
| `--fs-label` | 16 / 1.2 | Atkinson 600–700 | buttons, status items, section labels over a rule |
| `--fs-body` | **18** / 1.5 | Atkinson 400 | body |
| (the 20 px step) | 20 / 1.35 | Atkinson 700 | route names, primary button |
| `--fs-title` | 24 / 1.2 | Atkinson 700 | guidance instruction; Fraunces only as a title |
| `--fs-ask` / `--fs-ask-lg` | **26 / 38** | Fraunces 560, -0.015 / -0.025 em | the task question: "Where are you going?", "Three ways to walk there" (phone / desktop panel) |
| `--fs-head` | 32 / 1.1 | Fraunces 560, -0.02 em | page titles (station, place, settings) |
| `--fs-page` / `--fs-page-lg` | 36 / 56 | Fraunces 560, -0.02 / -0.03 em | pages without a map (account, first run) |
| `--fs-num` | 22 / 1 | Atkinson 700, tabular | timetable numbers in rows ("14 min") |
| `--fs-num-lg` / `--fs-num-xl` | 28 / 32 | Atkinson 700, tabular | route-card time (phone / desktop) |
| `--fs-guide` | 40 / 1 | Atkinson 800 | distance to the next turn |
| `--fs-display` | 44 / 1.1 | Fraunces 560 | first-run and empty-state titles only |

- **Timetable numbers:** the number large and bold, its unit smaller (16, 600) beside it, the distance small in
  `--ink-2` beneath, right-aligned (Transit P1, the S22 planner card). Tabular figures everywhere
  (`font-variant-numeric: tabular-nums`), so times never jiggle as they count down.
- Sentence case everywhere. No all-caps interface labels. The only capitals are district names on the map, spaced
  0.14 em, the atlas-plate convention.
- `text-wrap: balance` on titles, `pretty` on paragraphs; body measure at most 36 em (about 65 characters).
- **200% text:** every size is rem, layouts wrap, sheets scroll with the primary pinned, the status line scrolls
  sideways rather than wrapping. Guidance text caps at 56 px.
- **Fraunces loading and fallback:** see §16. The fallback is Georgia with measured `size-adjust: 93.1%`,
  `ascent-override: 105.3%`, `descent-override: 27.9%` (Chromium canvas, weight 560, a sample of real titles), so the
  swap does not move the layout. Atkinson keeps its metric-matched Arial fallback.
- **Map labels and glyphs:** unchanged from v1: Atkinson through MapLibre `font-faces` and the self-hosted glyph PBFs
  (`public/glyphs/`), Noto Sans for non-Latin names, `localIdeographFontFamily` for CJK signage.
- **Licences:** both SIL OFL 1.1 (`public/fonts/OFL.txt`, `public/fonts/OFL-Fraunces.txt`); credit both on the data and
  licences page.

## 5. Space, radius, elevation, layout

> Layout superseded by R2 items 2 and 3 (shell, content grid, grouped cards instead of rules). The space scale stands.


- **Space:** counted 4 px grid, `--s1` 4 to `--s16` 64. Tight inside a group, generous between groups, more space
  above a title than below it. Sheet content inset 20 px on phones, 32 px in the desktop panel.
- **Radius** (printed, not pill-shaped): `--r-xs` 4 (tags, line badges), `--r-cell` 2 (habi cells), `--r-sm` 10
  (buttons, status line, map controls), `--r-md` 12 (inputs, route cards, the home question bar), `--r-sheet` 18 (the
  phone sheet's top corners). Pills only for the grab rule.
- **Elevation: one paper shadow, declared once** (shadow or border, never both): `--shadow-1` (offset 6 px, soft) for
  things that float over the map (status line, "You" button, map controls, callouts); `--shadow-2` for the phone sheet;
  `--shadow-primary` under the one primary button. Inside sheets and pages, structure comes from **rules**, not cards:
  a section opens with a bold 16 px label over a full 1 px ink rule; rows are separated by `--line` hairlines. No blur,
  no glass, no coloured halos.

**Phone and tablet below 1024 px.** The map runs between the logo and You at the top and a single
"Where are you going?" search link at the bottom. Keep the map status button below the masthead.
Zoom and locate belong on the map. You and Map status open sheets with a visible Close button.

**Desktop from 1024 px.** The left panel uses `--panel-w`. The masthead and rule lead to the question,
search link with slash hint, recent places when available, then Plan a walk, Your needs and Downloaded
areas. The shoreline and resting turtle close the panel. Keep map controls over the map. Search,
planning and downloads open their own pages. The desktop planner uses the same View walk action as the phone.

**Pages without a map** (account, settings, privacy, safety, data sources, profiles on desktop): a centred two-column
layout, max `--page-max` 1180 px: a 300 px side column (section list or a short note with the turtle, sticky) and a
content column of at most 680 px, 72 px apart. Phone: one column, the side note moves to the foot. Titles in Fraunces
(36 / 56). Sections are ruled, not carded; at most one framed block per page, around the one thing to act on (for
example "Keep your account safe" with the recovery-code warning).

## 6. Components

> Component layouts superseded by R2 item 9 and DIRECTION §5. Button weights and the one-primary budget stand.


All built from the tokens; one family each. Every interactive element is at least 48 × 48 px.

1. **Buttons.** One primary per screen, visibly heavier than everything else (reference board conclusion 2, tested by
   the e2e budget of one `.btn-primary`):
   - **Primary:** indigo fill, `--on-tayum` text, 60 px tall (64 px for the home question bar), 20 px bold, radius 10,
     `--shadow-primary`. The only filled colour block in a sheet.
   - **Secondary:** surface fill, 1.5 px ink inset edge, 48 px, 16 px bold ("Change", "Close", "Download my data").
   - **Quiet:** ink text underlined (1 px, `--line-strong`, offset 4 px), 48 px target ("How we check", "Save",
     "Sign out").
   - **Icon button:** 48 px square, surface, `--shadow-1`, for zoom and locate only (with accessible names).
   - **911:** `--sos` fill, white text, always the same words and place; never styled as a primary.
   - Press: scale 0.98 over 140 ms; hover (fine pointers only): one step of fill.
2. **Map status.** One button names the profile, active flood, rain and night states as applicable,
   and the area or zoom hint. Its accessible name includes details that may be hidden at narrow widths.
   Open the sheet to change needs, read flood advice, switch Rain mode or Ligtas (night walking),
   check coverage and read the map key. Rain favours cover and avoids underpasses. Ligtas favours
   lighting and open passages. A profile can still favour lighting with the night switch off.
   Display settings (Automatic, Light, Dark, Low glare) control appearance separately. A night-coloured
   map alone says nothing about actual lighting or safety.

3. **Sheets.** Phone: surface, 18 px top corners, `--shadow-2`, a 40 × 4 px grab rule, a visible **Close** or
   **Cancel** (secondary or quiet, top right of the sheet head, 48 px). Content scrolls; the primary is pinned in a
   foot with a hairline above it. Desktop: the same content in the panel; a full sheet becomes a panel view with
   "Back".
4. **Search entry.** On phones the question is the link. Desktop puts "Search for a place" below
   the question. Both open the Find a place page, where the field accepts a place, street or landmark.

5. **Rows (gazetteer).** 64 px minimum: a 28 px icon (or a lettered ink pin that matches the map), the name (17 px
   bold), one plain sub-line (15 px `--ink-2`) and a timetable number on the right. Rail lines carry a line badge
   ("MRT-3" outlined in ink, bus on `--surface-2`) so lines are told apart by word and shape.
6. **Route options.** Each is a pressed-state button with a name, reason, time and distance.
   When options look alike, a card adds the street that sets it apart ("Via …"). It also shows its
   own cautions, such as crossings without a recorded light or steps, in the same words as
   "Why this route?". Show only returned options. Keep the selected walk's map inset and "Why this
   route?" together below the choices, and do not repeat a caution the selected card already shows.
   Time differences compare the rounded minutes the cards display. When routing fails, show the
   available explanation or retry action. A walk with no connection leads with the missing
   connection, then names the closest street and its distance from the place, before offering a
   walk to it.
7. **Habi strip.** Under "Why this route?" split the walk into 6 to 40 equal parts, aiming for 50 m
   (100 m above 2 km). Hollow cells mark missing details from steps or points along the walk.
   The band is decorative for screen readers. Keep the coverage level, caveats and reasons in words.
   A filled cell offers no guarantee of access. See `src/routing/trip.ts` and `WalkDetail.tsx`.
8. **You.** A sheet groups Walking, Helping others and About Landas. Keep the account within Walking
   and use ordinary links to each page. The public console has a separate entry point.

9. **Inputs.** 60 px, surface, 1.5 px `--line-strong` inset edge, 2.5 px indigo when focused (plus the focus ring on
   keyboard focus), 18 px text, the label above in 16 px semibold, the hint under it in `--ink-2`, errors as a sentence
   with a blocked icon under the field (never colour alone). Radio groups and segmented choices: 48 px rows with the
   one-sentence meaning under each choice ("Be careful: avoid streets we have not checked.").
10. **Chips that explain themselves.** There are no bare chips. Anything chip-like (mode, filter, line badge) has a
    word, an icon, and its meaning one tap away in the status sheet; filters in search show their effect in the row
    count sentence ("12 places near you").
11. **Notices.** A full `--luyang-soft` or `--blocked-soft` ground with an icon first and one sentence; never a bar
    down one side of a box. Only for what changes the walk (elevator out, flooding); one per screen.
12. **Map callouts and marks.** Callouts: paper label with a 1.5 px ink edge, 14 px bold ("Most shade, 16 min"); the
    selected route's callout is the only filled indigo label. Search pins: ink squares with letters matching the
    rows. Start: ringed dot. End: ink square with a paper centre. "You are here": indigo dot, paper ring, a 14 px soft
    indigo accuracy halo.
13. **Map controls.** Layers (icon + "Layers"), zoom (+ / −, joined in one paper stack) and locate, 48 px, right edge;
    a metric scale bar bottom left on desktop; the credit "© OpenStreetMap" (14 px, `--ink-2`, 48 px tap height) always
    visible.

## 7. Icons

> Icon family superseded by R2 item 10 (kubai-line and kubai-duotone; sizes in rem). The state grammar and "a word with every icon" stand.


Own glyphs on a 24 grid (`src/ui/icons/`, now drawn in `docs/design/round2/icons/work/` and built by `docs/design/round2/icons/build-icons.mjs`): **1.75 px stroke** (down from 2, to match
Atkinson's stem at 18 px), round caps and joins, outline only, `currentColor`, one colour per icon. Filled only for
"selected" (the ticked route) and "confirmed" (report triangle). Sizes: 20 inline with 16–18 px text, 24 default, 32 on
rails and tiles, 64 for guidance turn glyphs. State shapes keep v1's grammar (check in a circle, bar in a square, ? in a
dashed circle, triangle); "Likely fine" is a check in a dashed circle. **A word with every icon** on walker screens;
only zoom and locate are icon-only, with accessible names. Never emoji, Unicode symbols or duotone. Profile and report choices use labelled outline glyphs.
The illustrated turtle has its own colour and shading rules (section 15).

**2.5D brand masters** (`src/ui/icons/masters/`, from `pipeline/brand/build-icon-masters.mjs`): the 19 icons for profiles,
report categories, rest stops and modes also exist as soft-volume renders for **32 px and up** in brand places (a profile
or rest-stop choice list at 56 px, mode cards, store art, docs), always with their word. Each is that icon's own 16 px
drawing inflated into round tubes on a matte plate, rendered headless in Blender with the pawikan render's material,
light rig and soft contact shadow, one render per theme (light, dark, night). The plate shape names the family and keeps
the state grammar: **disc** for profiles (indigo, "fits you") and modes (slate; the night moon in lamp amber),
**triangle** for report categories (luyang amber with an ink glyph, as on the map), **rounded square** for rest stops
(jade, the turtle's family; the map's place plate). Shipped as AVIF, then WebP, then a PNG fallback at 96 and 192 px
through `<picture>`; 2 to 6 KB per icon on a phone. Below 32 px, in rows, buttons, the map and guidance, only the flat
glyphs are used. Contact sheet: `docs/brand/icons/index.html` (shots in `docs/brand/icons/shots/`).

Map sprite: unchanged from v1 (SDF, one colour, tinted in the style, up to 40 KB).

## 8. Touch, reach, focus

- **48 × 48 px minimum** for anything tappable, 8 px apart. **60 px** primaries, **64 px** the home question bar,
  **72 px** guidance actions on a right-thumb rail (mirrored by the left-handed setting). Pocket view unlock area ≥ 40%
  of the screen.
- **Focus:** 3 px solid ring in `--focus` (ink by day, lamp amber at night), 2 px offset, plus a `--focus-halo` ring, so
  it reads on paper, on indigo, on the dark map and on the canvas. `:focus-visible` only. Focus never hides under the
  sheet (scroll padding equals the sheet height). The map canvas is focusable with a 3 px inset ring (audit P2-6) and
  announces "Map. Use arrow keys to move, plus and minus to zoom."
- Browser surfaces carry the design: text selection `--tayum-soft`, caret and `accent-color` indigo, placeholders
  `--ink-2`, tabular numerals.

## 9. Motion

Calm and purposeful (reference board conclusion 8; V1 Carbon, V6 Esri; the emil-design-eng framework): motion shows
what changed or where something came from, never decorates, and is never animated for keyboard actions.

| What | Duration | Easing | Why |
|---|---|---|---|
| Button press | 140 ms, scale 0.98 | `--ease-out` `cubic-bezier(.23,1,.32,1)` | the interface heard the tap |
| Colour and opacity changes (hover, status item) | 180 ms | ease | state, not movement |
| Sheet rises / snaps (phone) | 280 ms, from 24 px below plus fade | `--ease-sheet` `cubic-bezier(.32,.72,0,1)` | shows where the panel came from; CSS transitions so a drag can interrupt it |
| Panel changes task (desktop) | 220 ms cross-fade | `--ease-out` | a task change without sliding on a large screen |
| Route cards arrive | 320 ms, 6 px, 50 ms apart | `--ease-out` | the choices arrived together |
| **Route is inked, start to end** (day) | 900 ms after a 250 ms pause | `--ease-ink` (ease-out cubic) | the signature: the eye follows the walk once |
| **The lit path draws** (dark and night) | 900 ms, a small light at its head | `--ease-ink` | the same move, night-expressed; the glow appears with the line |
| "Why?" and "More info" open | 180 ms, height and opacity; chevron turns 180° | `--ease-out` | opens in place |
| A status item that changed by itself | one fill pulse, 600 ms | ease | noticed once, never loops |
| Map flies to a chosen place or route | 600 ms `fitBounds` with sheet padding | MapLibre `easeTo` | orientation |
| Guidance camera | continuous, heading-up follow | linear | no zoom pumping |
| Theme change at sunset | 1.5 s cross-fade of paint properties | linear | not a flash |
| Turtle breath | 4 s per breath, 3 breaths, then still | `ease-in-out` | one slow sign of life (section 15) |

**Never moves:** text being read, the guidance instruction card (it changes in place), the map key, anything on a timer,
scroll-linked effects, parallax, skeleton shimmer (static skeletons), toasts that slide, the map camera bouncing,
scaling or rotating on its own. Nothing pulses while walking.

**Reduced motion** (`prefers-reduced-motion: reduce` or the in-app "Moving pictures" switch in Display and sound, which
follows the system by default): sheets, cards and panels appear in place (a 120 ms fade at most), the route is drawn
whole at once, the camera jumps, there is no press scale, and the turtle keeps its static pose. Colour and opacity changes stay because they carry state.

## 10. Sound and haptics (unchanged from v1)

Guidance works with the phone in a pocket (AC11, AC29). Patterns differ by **rhythm and duration, never intensity**,
stay at six, and always pair with voice; one vocabulary for earcons, vibration and the practice screen.

| Cue | Earcon (Web Audio, sine, soft attack, about -14 dBFS, ducks speech) | Vibration (ms) | When |
|---|---|---|---|
| Prepare | one soft tick, 660 Hz, 60 ms | `[60]` | about 8 s before a turn |
| Turn left | two notes falling, 660 → 440 Hz, 120 ms each | `[400, 120, 100]` | at the turn |
| Turn right | two notes rising, 440 → 660 Hz | `[100, 120, 400]` | at the turn |
| Crossing ahead | three even ticks, 550 Hz | `[120, 100, 120, 100, 120]` | before a crossing; voice says what is known |
| Problem ahead | low double tone, 330 Hz, 200 ms × 2 | `[60, 60, 60, 60, 60, 60, 400]` | reported problem or blocking change ahead |
| Off route | three notes falling | `[600]` | after 10 s off the route |
| Arrived | three notes rising (major triad) | `[100, 80, 100, 80, 500]` | at the destination |

Earcons are synthesised at runtime (0 bytes). A cue never repeats faster than every 4 s; silence is the default. No
sound with the mascot. 911 has no earcon and no delay.

## 11. Cartography

> Street-zoom cartography superseded by R2 items 6 to 8 and DIRECTION §6. Palette, labels and route inking stand; the full-network "fits" paint is retired.


Basemap: Protomaps (PMTiles), restyled; the pedestrian network is our own layer and the subject. The style is built by
`src/map/style.ts` from the palette tokens; theme and contrast changes rebuild it. Layer budget unchanged: ≤ 45 layers,
pedestrian ≤ 12. What changes from today's style, layer by layer (built in the map wave, `docs/design/rebuild-plan.md`):

| Layer | Today (v1 style) | Light (Papel) | Dark and night (the night map) |
|---|---|---|---|
| Land, water, parks, buildings | v1 fibre greys | cool paper atlas: land `#EFEEE8`, water `#CDD8D8`, parks `#E3E5D4`, buildings `#E8E4DA` with a `--map-casing` outline from z15 | blue-black: land `#0E1427` / `#0A0F1C`, deep navy water, parks barely green, buildings one step above land |
| Streets | white fill + edge on every class | paper fill, warm-grey edge on major roads only; **minor streets lose their edge line** where sidewalks draw them (one street is never four lines) | fill one shade above land; edges `#2C3858` / `#25304A` |
| Not checked yet | ash dotted line, hollow strip from z16 | **removed**: the plain street is the ground; footways the base map lacks are drawn in street colours | same |
| Likely fine (new) | — | `--likely`, solid, about half the fits width, no casing | same, no glow |
| Fits you | tayum strip | indigo, a touch wider, cut out of the paper by a land-coloured casing | indigo tint core plus a soft glow (same colour, 22% opacity, blur 3× width) |
| Blocked | curb-paint bars | unchanged (they read) | unchanged, night colours |
| Lit streets | soft turmeric glow in Low glare only | off by day; **when Ligtas is on in daylight**, lamp dots only (no wash) | **lamp dots + faint warm wash** on every street mapped as lit: a `--lit` wash 4× the width with blur, and small round lamps drawn by `src/map/lamp.ts` from the tokens and placed along the line by a `symbol` layer (`symbol-placement: line`, spacing growing with zoom, always drawn, never pushing street names away). By theme: **light**, a bulb with an `--lamp` rim, a pale `--lamp-soft` centre and a thin `--surface` ring that cuts it out of the street; **dark and night**, a `--lamp` dot with a warm centre and a soft glow; **high contrast**, an `--lamp` dot inside a solid `--ink` ring (a shape no other mark uses, so it never rests on colour). Static: no twinkle in any motion setting. (Replaced the dashed-line dots of v2.0, which stretched into ovals on curves.) Unlit: nothing. Unknown lighting: nothing (never assumed dark) |
| Flood hatch (estimate) | 25% hatch, 40% in rain mode | **quiet**: hidden at rest; shown only in rain mode or from Layers, at 8% (thin horizontal waves), explained in the status sheet | 6% |
| Stops and stations | many identical stop and rest badges | **fewer badges**: stop and rest plates off on the home map; one atlas callout marks a station when it matters (a search result, a route end); station symbols back from z16 on place pages | same |
| Points of interest | labels from z16 | labels from z17 | from z16.5, dimmer |
| Labels | Atkinson, `--map-label`, land halo | Atkinson; districts in spaced capitals (0.14 em, 12–13 px); streets with 0.02 em spacing and a land halo (1.4) | `--map-label`, tight halo in land colour |
| Rail | thin dashed ink-3 | steady thin rule in `--rail` (dashes would read as barred) | same |
| Chosen route | ink over white | **a printed band**: paper casing, ink edge, indigo core (widths 9 / 6.5 / 4 px at z14 → 20 / 15 / 10 at z18); unchecked parts drawn as an indigo dash over the paper casing | **a lit path**: `--route-glow` blurred glow, `--route-edge` casing, `--route` near-white core; unchecked parts dashed |
| Other routes | `--route-done` | thin `--route-alt` lines with paper casing and plain callouts ("Most shade, 16 min") | slate lines with name callouts |
| Walked part (guidance) | `--route-done`, 30% narrower | same | same |
| You are here | tayum arrow in an accuracy circle | indigo dot or heading arrow, paper ring, soft indigo accuracy circle | same, ring in ground colour |
| Coverage fills (z10–13) | tayum by known share | unchanged idea; the "Partly checked" status item carries the words | same |

Layer order (bottom to top): background, earth, water, parks, flood hatch, buildings, roads, rail, coverage fills, lit
wash, lit dots, pedestrian likely, pedestrian blocked, fits casing, pedestrian fits, crossings and steps, other routes,
route glow, route casing, route edge, route core, progress, curbs and elevators, reports, basemap labels, our labels,
location mark. (Lamp dots sit under the state lines so a fits line is never broken by a dot.)

High contrast: basemap drops to two greys, street edges rise to ≥ 3:1, state lines 1.5× with an ink casing, likely fine
at 5.2:1 (light) and 6.7:1 (dark). Attribution: the one data-source name allowed on walker screens, "© OpenStreetMap",
never hidden.

## 12. Current screens and limits

> Superseded by `docs/design/round2/SCREENS.md` once each wave lands; this table describes the build as of 16 December 2026.


| Screen | First action | What the screen establishes |
|---|---|---|
| Map | Where are you going? | Search entry, active profile, map status and You |
| Find a place | Search or try a suggestion | Names and areas help distinguish matches |
| Your needs | Use this profile | Five base choices, a skippable welcome on first visit, one active choice on this device |
| Plan a walk | Pick From and To, then View walk | Change or swap endpoints, compare returned options and inspect the selected walk |
| Your walk | Review streets or edit the walk | Static overview with distances and crossings. Finish walk clears the current trip manually |
| Downloaded areas | Download an area | Select a city, barangay or drawn area and check size before saving |
| Pin a problem | Pin it | A category and local queue state. My reports lists waiting pins only |
| Hatid check-in | Copy link or preview reminder | Agree on a time and contact the walker directly. No location, arrival or overdue alerts |
| Help check streets | Open checklist | Five questions kept in this browser. Checking together gives instructions for a pair |
| Accessibility console | Find a city or town | Public street coverage only. Repair records, restricted tools and evidence exports remain outside this view |
| Settings | Choose a display option | Theme, larger text, contrast and moving pictures |
| Sign in | Sign in with passkey | Recovery and account controls are separate from planning |
| Coverage, data, privacy and safety | Look up an area or read the relevant section | Explain map gaps, sources and limits of use |

The route inset retains a sketch if map resources fail. View walk opens the current in-memory choice.
Without a matching walk and profile, the page offers planning again. The overview has no live position,
spoken turns, rerouting or automatic arrival. Reserve guidance and pocket-view treatments for those features.

## 13. Voice and tone

`docs/VOICE.md` is the writing guide and `src/i18n/banned-terms.json` the machine-readable banned list (unchanged by
this system, plus the data-honesty additions: "accessible", "safe" and "wheelchair friendly" are never used for
anything unchecked). Calm, plain, exact; grade 4 to 6; sentences under 15 words; buttons name the action and keep it
through the flow ("View walk" opens "Your walk"). Brand names keep their English gloss on first appearance: Hatid
(check-in), Ligtas (night mode), Tagapagmapa (community mappers).

### 13.1 "Why?" and "More info"

A full-width text button, 48 px, 16 px bold in `--ink` with a chevron that turns when open; "Why this route?" or "Why?"
when it explains a decision, "More info" when it adds facts. It sits directly under the thing it explains and opens in
place (`aria-expanded`, `aria-controls`, a named region), one open at a time per list, closed on a fresh screen. Inside:
plain sentences first, numbers last and always with words, sources named in plain words. The turtle may sit at 44 px
beside the first sentence of a "Why?" (never in "More info").

## 14. Logo

The masthead pairs the static `public/icons/mark.svg` with the title-case Landas wordmark.
Use 36 px for the phone map mark and 40 px for the desktop map. The tagline sits beneath
the word on wide screens. Give the link the app name and leave the image alt empty.
Keep the mark still and distinct from a location marker.

## 15. Mascot (the turtle)

The pawikan is an inline SVG drawn in `src/ui/Pawikan.tsx`. Mint flippers, a rounded indigo shell,
a pale winding trail and a soft shadow hold the silhouette together. Local gradients give the drawing
depth in every theme. The interface around it stays flat. Head and flipper positions distinguish
idle, sleeping, thinking, explaining, success and empty. Keep a text explanation beside each state.

| Context | Treatment |
|---|---|
| Desktop shoreline | 125 px idle companion |
| Map status | 44 px still beside the profile |
| Your needs, downloads and quick pin | 88 px supporting the current choice or result |
| Search, settings and account | 140 px supporting the note, including the sleeping pose when motion is off |
| Planning and walk overview | 96 px explanatory note, 144 px for the empty or manually finished walk |
| Community and pending reports | 128 px beside practical advice |
| Exclusions | Street geometry, user position, warning text, urgent calls, check-in instructions and console content |

`src/ui/Turtle.tsx` hides the decorative SVG from assistive technology and removes it from focus.
`src/ui/turtle.css` moves the body up 4 px over a four-second cycle, three times. Explaining and
success use one 1.2-second head greeting instead. Pause on hidden pages. Reduced motion, low data,
Moving pictures off or a still placement suppress movement. No per-theme render or sprite download.

## 16. Performance budget (design-owned)

Target unchanged: a mid-range Android (4× CPU, slow 4G) reaches a usable map in under 5 s on a first visit (AC26). Quality
before Lighthouse points (Standing Rule 13): speed comes from engineering, and a justified design that the CI threshold
blocks re-baselines `lighthouserc.json` with measurements.

| Item | Budget | How it loads |
|---|---|---|
| Atkinson Hyperlegible Next | latin 33,996 B + latin-ext 19,092 B | latin **preloaded** in `index.html`; latin-ext by `unicode-range` only when a name needs it; `swap` with a metric-matched fallback |
| **Fraunces** (weight axis only) | **latin 36,444 B** + latin-ext 33,500 B | **never preloaded and not in the critical path**: fetched by the browser only when a title is on screen (after first paint), `font-display: swap`, measured Georgia fallback; latin-ext only by `unicode-range` (ñ is in latin) |
| Fonts on first paint | ≤ 34 KB (Atkinson latin) | Fraunces arrives after; a slow phone shows the Georgia question at once and swaps quietly |
| Offline cache (precache) | fonts cached after install (idle, not the first visit's critical path) | today's glob includes every woff2 (about 123 KB of fonts in all); the brand pass may drop Fraunces latin-ext from the offline cache |
| Interface icons | ≤ 12 KB gzip | inline sprite of the icons used |
| Map sprite / glyph PBFs | ≤ 40 KB / ≤ 300 KB cached once | unchanged |
| CSS | ≤ 20 KB gzip | tokens + components; themes are variable swaps |
| Mascot | inline SVG and CSS | measure in the current bundle, discard old sprite figures |
| Screens | lazy route chunks (already) | each rebuilt screen keeps its lazy import; the map code loads on demand behind the still country preview |
| Effects | no `backdrop-filter`, no CSS blur on interface elements, no gradients in the interface | the only blur is the map's line blur (glow, lit wash), drawn by MapLibre on the GPU |
| Motion | transform and opacity | plus the listed colour changes; the route draw updates one GeoJSON source per frame for 900 ms, then stops |
| Map style | ≤ 45 layers, pedestrian ≤ 12 | the night layers (glow, wash, dots, route glow) fit inside the budget by removing the hollow-unknown pair |

## 17. Anti-slop commitments and checks

- Paper and ink with one indigo; no gradients, glass, neon, glow on interface chrome (glow belongs to the night map),
  decorative texture, eyebrow labels, all-caps labels, emoji icons, hero-metric tiles, card grids as page structure,
  bars down one side of a box, or one radius on everything.
- Structure is rules and type, not cards; at most one framed block per page.
- One button family, one icon stroke, one shadow language, one turtle.
- Real copy at every breakpoint and at 200% text; no placeholder words.
- **Reviewed against impeccable's craft floor and `detect`, 2026-12-15:** `detect` on `src/styles` flags
  `overused-font` for Fraunces (3 findings, one per `@font-face`). Accepted: the owner picked Papel with Fraunces, and
  "the brief wins". Mitigation: Fraunces is held to titles at one weight (560) with fixed optical size, and the
  system's distinctiveness rests on the cartography, the timetable numbers, the lamp dots, the habi strip and the turtle,
  not on the face. The paper ground was cooled away from the generated-site cream. The v1 screens still carry two
  side-bar notices (`places.css`, `offline.css`): replaced in their waves.
- Every rebuilt screen passes, before it closes: impeccable review clean (no P0/P1), the 21st `check` clean, browser
  evidence at 390 × 844 and 1440 × 900 saved, the five-second test, one primary action, axe with zero serious or
  critical findings.

## 18. Evidence

Use the [local gallery](docs/evidence/atlas/index.html) to compare the Atlas captures. Its
[review notes](docs/evidence/atlas/README.md) record first impressions, city lookups and evidence gaps.
The token previews under `docs/design/system/` and direction studies under `docs/design/directions/`
document earlier design work.

## 19. Open checks

Check real assistive technology, enlarged text, low-data behaviour, offline routing, colour perception
and throttled performance separately. The sound and haptic timings need field testing. Keep the
overview, reminder and public coverage limitations visible until their underlying capabilities change.
