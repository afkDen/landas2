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
> Screen rebuild order: `docs/design/rebuild-plan.md`.
> **Language:** v1.0 is English only; Filipino words are brand names with an English gloss, and OSM place names.

**History.** Design system v1 ("Habi": the woven-strip world on a buri-fibre ground) is in git history (DESIGN.md
before 2026-12-15) and in `docs/design/specimen.html`. Of it, v2 keeps the three-channel state grammar, Atkinson, the
sound and vibration vocabulary, the rendered turtle and the habi strip as a counted band; everything else is replaced.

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

**LANDAS as a calm printed city atlas: cool paper, carbon ink, crisp type and one indigo that only ever means "this fits
you" or "do this next", with a serif voice that asks the questions. At night the same atlas turns into a blue-black
city where the streets that fit you glow softly and lit streets carry a string of amber lamps.** It refuses glass,
gradients, chip clutter, neon and app-store gloss; the map reads like a fine folded street map and the interface reads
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
| **Lit street** (night and Ligtas) | "Lit street" | **lamp dots** in `--lamp` along the street plus a faint `--lit` wash (§11) | dots 1.9× street width, every 5 widths | lamp | lamp dot under the cell |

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

**Phone (390 × 844 reference; 360 × 800 floor):**

```
┌──────────────────────────────┐
│ [◐ Landas]          [≡ You]  │  logo tab (paper, 48 px) · "You" button
│ [♿ Wheelchair │ ◐ Makati · Partly checked] │  status line: one row, scrolls sideways
│                              │
│            MAP               │  the map owns at least 55% of the screen
│                     [Layers] │  right edge, lower half
│                        [◎]   │
├──────── sheet (18 px top) ───┤
│ Where are you going?         │  Fraunces 26
│ [⌕  Search for a place    ]  │  the primary: a 64 px indigo bar
│ Your places ─────────────────│  section label over an ink rule
│ ⌂ Home  Legazpi Village  14 min │  gazetteer rows with timetable numbers
└──────────────────────────────┘
```

Sheet heights: peek (question and primary), half (places), full (search, route choice), each with a visible Close or
Cancel on any height above peek. The primary action is pinned to the sheet's bottom edge on task sheets (route choice:
"Start walking"); on the home sheet the question bar is the primary and sits at the top of the sheet. Every action
lives in the bottom 55% of the screen or on the right edge; the top of the screen is for reading.

**Desktop (1440 × 900 reference; ≥ 1024 px):** a **480 px task panel** on the left and the map in the rest.

```
┌──────── 480 px task panel ────────┬──────────────── map ──────────────────────┐
│ [◐ Landas  Find a way that fits you]  [≡ You] │ status line over the map (top left)  │
│ ───────────────────────────────── │                                            │
│ Where are you going?   (Fraunces 38) │      routes, places, the walker's area    │
│ [⌕  Search for a place       / ]  │                                            │
│ Your places ───────────────────── │                                  [Layers]  │
│ rows with timetable numbers       │                                  [+][−]    │
│ Today near you ────────────────── │                                  [◎]       │
│ condition rows (elevator out…)    │                                            │
│ Planning for someone else? ────── │                                            │
│ (turtle at rest)  Take your time. │ ─ scale bar              © OpenStreetMap   │
└───────────────────────────────────┴────────────────────────────────────────────┘
```

- The panel holds the current task (idle, search, place or station, route choice, offline areas, report) and is never
  half empty: idle fills with places, today's conditions, planning for someone else and the turtle (audit §7.5).
- The panel's masthead: lockup left, "You" right, a full ink rule under it. The primary for a route on desktop is
  "Send to my phone".
- Panel content scrolls; its primary is pinned to the panel foot on task views. Map controls sit on the map's right
  edge; keyboard: `/` focuses search, arrows pan, `+`/`-` zoom, Tab reaches every map control and "Describe this area".
- 768–1023 px: the phone layout with a wider sheet (max 560 px, centred). 1024–1279: panel 420 px. ≥ 1280: 480 px.

**Pages without a map** (account, settings, privacy, safety, data sources, profiles on desktop): a centred two-column
layout, max `--page-max` 1180 px: a 300 px side column (section list or a short note with the turtle, sticky) and a
content column of at most 680 px, 72 px apart. Phone: one column, the side note moves to the foot. Titles in Fraunces
(36 / 56). Sections are ruled, not carded; at most one framed block per page, around the one thing to act on (for
example "Keep your account safe" with the recovery-code warning).

## 6. Components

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
2. **Status line and status sheet** (audit §7.4). One paper strip over the map (phone: under the logo row, one line,
   scrolls sideways; desktop: top left of the map). Items are buttons with icon + word, split by hairlines, the
   profile first: "♿ Wheelchair", "◐ Makati · Partly checked", "☾ Ligtas on", "☂ Rain", "≋ Flooding on Taft Ave",
   "⇣ Using your downloaded map". Order by what changes the walk most. The first three times, one sentence of meaning
   sits under the strip ("Routes with no steps and gentle slopes."). Tapping any item opens **the status sheet**: one
   ruled section per item (icon, name, one sentence, a "Change" or "Turn off" quiet button) and "What the lines mean"
   (the map key, §3). One component everywhere (map, route card, guidance), so each state has one home for its
   explanation. A changed item pulses its fill once, never loops.
3. **Sheets.** Phone: surface, 18 px top corners, `--shadow-2`, a 40 × 4 px grab rule, a visible **Close** or
   **Cancel** (secondary or quiet, top right of the sheet head, 48 px). Content scrolls; the primary is pinned in a
   foot with a hairline above it. Desktop: the same content in the panel; a full sheet becomes a panel view with
   "Back".
4. **The home question bar.** The Fraunces question over an indigo 64 px bar with a search icon and "Search for a
   place" (desktop adds a "/" key hint). It is the home's primary action: a button that opens search, not a field.
   Search itself uses a field: surface, 2.5 px indigo inset edge, 60 px, 20 px semibold text.
5. **Rows (gazetteer).** 64 px minimum: a 28 px icon (or a lettered ink pin that matches the map), the name (17 px
   bold), one plain sub-line (15 px `--ink-2`) and a timetable number on the right. Rail lines carry a line badge
   ("MRT-3" outlined in ink, bus on `--surface-2`) so lines are told apart by word and shape.
6. **Route cards** (route choice). Each card: the plain name (Easiest, Most shade, Shortest that fits; "Best lit" at
   night), one reason with its state icon, and the timetable block on the right (time at 28 px phone / 32 px desktop,
   distance beneath). Selected: 2.5 px indigo inset edge, a tint of `--tayum-soft`, a filled tick; others: a hairline
   edge and an empty ring (it is a radio group). "Why this route?" sits last in the card, closed by default. Cards
   settle in 50 ms apart (§9). Honest failure is one card: "No route fits your limits", each barrier with "Show on map",
   and the closest reachable point.
7. **The habi strip** (behind "Why this route?", and later in the guidance progress bar and the console coverage
   column). A counted band, one cell per 50 m of the walk (100 m for walks over 2 km; 6 to 40 cells), 2 px gaps,
   `--r-cell` corners, 10 px tall on cards and 6 px in guidance:
   - checked and fits: solid `--fits`; likely fine: `--likely` at half the cell height, bottom-aligned; not checked:
     hollow, 1.5 px `--unknown` edge; problem reported: `--luyang` with a small ink notch on top.
   - A row of lamp dots (4 px, `--lamp`) sits under the cells that are lit, in every theme (in light it reads as
     amber dots on paper); unknown lighting shows no dot, never a "dark" mark.
   - Ringed start dot and a square end mark at the two ends (the same marks as the map).
   - A three-item key under it ("Checked", "Likely fine", "Not checked", plus "Lit" when any cell is lit).
   - Its sentence for screen readers and under the strip: "Most of this walk is checked. 3 short parts are not. 1
     problem reported. Lit most of the way." In guidance, walked cells turn `--route-done` and a tick marks "you are
     here"; the sentence is read on request.
8. **The "You" menu.** Phone: a 48 px paper button top right ("≡ You") opening a full-height sheet; desktop: the
   panel masthead's "You" button opening the menu inside the panel. Groups under ruled labels: Walking (Your needs,
   Downloaded areas, Hatid (safe-walk sharing)), Helping (My reports, Help check streets), Display and sound, About
   (How well areas are checked, Data sources, Privacy, Safety), Account (Sign in / Your account), and For officers
   (shown to officer roles only). Each row: icon, name, one sub-line where the name is not obvious. The turtle does not
   appear in the menu.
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

Own glyphs on a 24 grid (`src/ui/icons/`, from `pipeline/brand/icons-def.mjs`): **1.75 px stroke** (down from 2, to match
Atkinson's stem at 18 px), round caps and joins, outline only, `currentColor`, one colour per icon. Filled only for
"selected" (the ticked route) and "confirmed" (report triangle). Sizes: 20 inline with 16–18 px text, 24 default, 32 on
rails and tiles, 64 for guidance turn glyphs. State shapes keep v1's grammar (check in a circle, bar in a square, ? in a
dashed circle, triangle); "Likely fine" is a check in a dashed circle. **A word with every icon** on walker screens;
only zoom and locate are icon-only, with accessible names. Never emoji, Unicode symbols or duotone. The 2.5D brand
renders of v1 (onboarding tiles, report category tiles) stay valid in their places; the 1.75 stroke applies to the flat
glyphs. Map sprite: unchanged from v1 (SDF, one colour, tinted in the style, ≤ 40 KB).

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
| Turtle breath | 4 s per breath, 3 breaths, then still | `steps(12)` | one slow sign of life (§15) |

**Never moves:** text being read, the guidance instruction card (it changes in place), the map key, anything on a timer,
scroll-linked effects, parallax, skeleton shimmer (static skeletons), toasts that slide, the map camera bouncing,
scaling or rotating on its own. Nothing pulses while walking.

**Reduced motion** (`prefers-reduced-motion: reduce` or the in-app "Moving pictures" switch in Display and sound, which
follows the system by default): sheets, cards and panels appear in place (a 120 ms fade at most), the route is drawn
whole at once, the camera jumps, there is no press scale, and the turtle shows its still and its strip is never
downloaded. Colour and opacity changes stay because they carry state.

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
| Lit streets | soft turmeric glow in Low glare only | off by day; **when Ligtas is on in daylight**, lamp dots only (no wash) | **lamp dots + faint warm wash** on every street mapped as lit: a `--lit` wash 4× the width with blur, and round `--lamp` dots (`line-dasharray [0, 5]`, round caps, 1.9× width) peeking out either side of the street. Unlit: nothing. Unknown lighting: nothing (never assumed dark) |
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

## 12. Core screens (what each must show; built in the waves of `docs/design/rebuild-plan.md`)

The information architecture and flows are the audit's §7.2–§7.6 (binding). One primary action each:

| Screen | Primary | The craft it carries |
|---|---|---|
| Map home (phone sheet / desktop panel) | Where are you going? (the question bar) | Fraunces question, places with timetable numbers, status line, lockup; desktop idle panel full (places, today near you, someone else, the turtle) |
| Search (in the sheet or panel, map behind) | (rows are the actions) | lettered pins matching rows, line badges, walking time per row |
| Place / station (in the sheet or panel) | Walk here | one-sentence headline, entrances and elevators on the map, status in words |
| Route choice | Start walking (phone) / Send to my phone (desktop) | three named cards, timetable numbers, the inked route or lit path, "Why this route?" with the habi strip |
| Guidance | Repeat (the screen is the instruction) | `--guide-bg` instruction card, 64 px turn glyph, 40 px distance, habi progress strip; no turtle |
| Arrived | Done | the turtle lifts its head once beside "You've arrived at Ayala." |
| First run (3 short steps, skippable) | Get started / Continue / Show my map | the turtle beside the words, Fraunces 44 titles, never blocks the map |
| Your needs (profiles) | Use this profile | named profiles, each limit a plain row, sources behind More info |
| Status sheet | Done | one ruled section per status, the map key |
| Pin a problem / report | Pin it | category tiles (2.5D renders), the pin on a map |
| Hatid new / viewer | Share my walk / Call (name) | plain "who sees what"; no turtle near an overdue state |
| Downloaded areas | Download an area | the area outlined on the map, size before downloading |
| Settings | (each row acts) | two-column page on desktop |
| Sign in / account | Sign in with your phone's lock / Keep your account safe | two-column page, turtle in the side column, one framed block |
| Console | Fix the next barrier | ruled tables, tabular figures, the jurisdiction map; Atkinson only, no turtle |

## 13. Voice and tone

`docs/VOICE.md` is the writing guide and `src/i18n/banned-terms.json` the machine-readable banned list (unchanged by
this system, plus the data-honesty additions: "accessible", "safe" and "wheelchair friendly" are never used for
anything unchecked). Calm, plain, exact; grade 4 to 6; sentences under 15 words; buttons name the action and keep it
through the flow ("Start walking" → "Walking"). Brand names keep their English gloss on first appearance: Hatid
(safe-walk sharing), Ligtas (night mode), Tagapagmapa (community mappers).

### 13.1 "Why?" and "More info"

A full-width text button, 48 px, 16 px bold in `--ink` with a chevron that turns when open; "Why this route?" or "Why?"
when it explains a decision, "More info" when it adds facts. It sits directly under the thing it explains and opens in
place (`aria-expanded`, `aria-controls`, a named region), one open at a time per list, closed on a fresh screen. Inside:
plain sentences first, numbers last and always with words, sources named in plain words. The turtle may sit at 44 px
beside the first sentence of a "Why?" (never in "More info").

## 14. Logo

**Lockup:** the rendered heading turtle (approved, `src/ui/mascot/`) beside **Landas** in Fraunces 600, title case,
tracking -0.02 em, nudged up 1 px optically; the full lockup adds "Find a way that fits you" in Atkinson 13 px
`--ink-2` under the word. The turtle is the only full-colour object in the shell, like a tipped-in plate on an atlas
cover.

| Place | Lockup |
|---|---|
| Phone map screens | a paper tab top left: 36 px turtle, 22 px word, no tagline (48 px tall, `--shadow-1`) |
| Desktop panel masthead | 40 px turtle, 26 px word, tagline; full ink rule beneath |
| Pages without a map | the panel lockup in the page bar |
| First run, screen 1 | 96 px turtle, 44 px word, tagline |
| Console rail | 24 px heading still only (no word) |
| Never | on the map, in guidance, in alerts |

Clear space: the word's cap height on every side. Minimum: 24 px tall compact. The v1 Atkinson ExtraBold wordmark files
in `docs/brand/logo/` stay for the app icon and splash until the brand pass rebuilds them in Fraunces (rebuild plan,
wave 7). The app icon, favicon and small drawing are unchanged.

## 15. Mascot (the turtle)

Who it is, its style, its renders, delivery rules, loops and budgets are unchanged from v1 (git history and
`docs/brand/mascot/README.md`): a calm sea turtle (*pawikan*), soft matte 2.5D Blender renders, one render per theme
(`light`, `dark`, `lowglare` = night), lazy CSS sprite loops (breathe, sleep, blink, nod, lift), stills first, no
animation runtime, no live 3D. It speaks only through the app's words, never jokes, never looks worried.

**Placements** (audit §7.7, binding):

| Place | Size | Pose and motion |
|---|---|---|
| Desktop idle panel foot | 88 px | resting, breathing 3 times, beside "Take your time." |
| First run (each step) | 120 px | resting; nods once on "Show my map" |
| Empty states (no results, no saved places, no downloads, no reports) | 128–160 px | resting or sleeping with "z z z", beside one sentence and one action |
| Loading the map, finding a route | 64 px | heading, gentle lift loop |
| Arrived | 96 px | lifts its head once |
| "Why?" panels, the status sheet | 44 px still | beside the first sentence |
| Not found and errors | 128 px | sleeping: "This page is resting. Go to the map." |
| Sign in and account (side column) | 120 px desktop / 72 px phone | resting, breathing on desktop |
| Logo | 22–96 px | heading still |
| **Never** | — | the map, search, route choice cards, guidance, pocket view, alerts, 911, a Hatid overdue state, the console |

At most one animated turtle on screen; all loops stop when the page is hidden and after their play limit.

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
| Mascot | still ≤ 6 KB; loops ≤ 40 KB, lazy | unchanged (v1 measurements stand) |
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

`docs/design/system/` (Playwright, Chromium, the built app served locally, 2026-12-15) shows the current, not yet
rebuilt, screens picking up the v2 tokens without breaking:

- `home-{light,dark,night}-{390,1440}.png`: the home at country view (Fraunces title, paper and blue-black grounds).
- `map-makati-{light,dark,night}-{390,1440}.png`: the map at z16.5 over Makati recoloured from the tokens (indigo fit
  lines on the paper atlas; the night map with the warm wash on lit streets).
- `station-{light,dark}-{390,1440}.png`: the North Avenue station page.
- `account-{light,dark}-{390,1440}.png`: the account page signed out (the signed-in page needs a passkey session).

The prototypes behind the direction: `docs/design/directions/a-papel/shots/`, `b-gabi/shots/`, `c-habi/shots/`.

## 19. Left to later work (in the rebuild plan)

- The map wave builds §11 and the "Likely fine" expression per `docs/design/data-honesty.md` §4.
- The brand pass rebuilds the logo files and the splash in the v2 lockup and grounds (the inline splash in
  `index.html` still paints the v1 ground `#ECEFE6`, and its `theme-color` meta starts on it until the app sets it).
- Exact haptic timings stay starting values until the blind-walker walkthrough.
- A `prefers-contrast: more` hook for the high-contrast overrides is a small follow-up in the settings wave.
