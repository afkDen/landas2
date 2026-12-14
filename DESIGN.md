# DESIGN — landas2

> Decision of record for **look, feel, sound and motion**. Profile:
> `balanced-saas`. Reads: `SPEC.md`, `docs/RESEARCH.md`, `docs/CAPABILITIES.md`, `PRODUCT.md`.
> Tokens as code: the `:root` / `[data-theme]` block at the top of `docs/design/specimen.html` (the build copies it to
> `src/styles/tokens.css` unchanged). Reference composition: the same file, viewed at 360×800 and 1440×900
> (screenshots in `docs/design/`).
> **Language (scope change, 2026-12-13): v1.0 is English only.** Filipino words appear only as brand names with an
> English gloss, and in OSM place names on the map.
> **Plain and uncluttered (owner rule, brief §0.1 #7, Standing Rule 11)** and **Mascot and brand feel (brief §0.16)**
> are binding and shape every section below.

## 0. Plain and uncluttered (the first rule)

Every walker screen shows only what the person needs for the task in front of them, in plain words. Numbers,
percentages, timestamps, scores, IDs, data-source names and technical terms stay off walker screens; the details sit one
tap away behind **"Why?"** or **"More info"** (section 12.1). The LGU console may show numbers, but only ones an officer
acts on, each with a plain-words label.

**The five-second test.** Before any screen ships, ask: would a tired senior or a first-time user understand it in five
seconds? Read it as a 70-year-old with reading glasses at dusk, and as someone who has never used a map app. If not,
cut or simplify; a review that finds clutter or jargon files it as a bug. Concretely:

- One headline per screen, one primary action, at most three supporting lines before a "Why?" or "More info".
- A walker never sees a number they cannot act on. Kept on walker screens: walking time, distance, arrival time,
  distance to the next turn, a size before a download. Everything else is words.
- Say what it means for the person, not what the data is: "This route avoids stairs", not "0 steps segments".
- Uncertainty is a sentence, never a score: "Few people have checked this street yet."

## 1. Direction: Habi

**Habi (weave). The walking network is drawn like a banig being woven: every street is a strip that is either woven
in (known to fit you), barred (known to block you) or still bare (nobody has checked), laid on a calm buri-fibre ground
in the colours of Philippine natural dyes: tayum indigo, achuete, luyang turmeric and ash.** It refuses the
white-map-and-blue-route clone of mainstream maps, the dark neon "smart city" dashboard, and every postcard Philippine
cliché (flag suns, jeepney chrome, woven textures as wallpaper); the weave is a grammar for data, never a pattern on a
background.

Why this world: LANDAS's one claim is honesty about what is known. A weave has exactly that vocabulary: a strip is
there, crossed, or missing. The dyes (tayum from Ilocos inabel, achuete, luyang dilaw) are everyday Philippine
materials, so the palette reads as local without a single motif. It is calm because nothing is decorated: colour only
ever means a state.

How it was chosen (impeccable `new-work`, Operate mode, seed `70cf0ce49c556df2`): seven grounded candidates from the
users' world were ranked (kerb paint and road signage, LRT/MRT line maps, jeepney route boards, sodium-lamp nights,
flood-gauge posts, capiz windows, banig weaving); the roll assigned the banig. No interview was conducted; `PRODUCT.md` was written from the brief and marks its inferences. Catalog challengers were weighed and all
declined against the fused direction, each donating one discipline:

| Challenger | Verdict | Discipline kept (raise) |
|---|---|---|
| Japanese high-density web | declined (tiny type fails low vision) | **Console density:** ruled rows, tabular figures, no card shadows inside the LGU console |
| Star atlas | declined | **Fixed magnitude ramp:** report and place symbols take one of three sizes by confirmations, never colour; and the night lesson: keep dark-adapted eyes dark |
| Botanical folio | declined | **Registered stages:** repair history shown as fixed-scale before / scheduled / resolved states |
| Zoo guide map | declined (overshoot motion breaks calm) | **One area dominates:** the map owns at least 55% of every phone screen except guidance |
| Vertical video feed | competitive on the guidance screen | **One instruction owns the screen,** with a right-thumb rail of three large actions |
| Variable-font specimen | declined | **Live text size:** the text-size setting previews on the whole UI through one custom property |

Kerb paint survives inside the system: the "barred" pattern is literally a painted kerb stripe.

**Airy, with a quiet guide (brief §0.16).** The mascot, a sea turtle (*pawikan*), joins Habi without changing the
palette: the light theme already rests on a pale, low-chroma fibre ground and spends its strong dyes only on meaning, so
the remaining work is space, not colour. Screens without a map (onboarding, empty states, settings, the "Why?" panel,
arrival) use generous space (`--s12` to `--s16` between groups, one figure per screen) and the turtle is the only
illustration in the product. Its shell is one soft matte dome with barely-there plate lines, a quiet echo of the woven grid, and its body
uses its own sea-green token so it never reads as a data state. Adjustments made for this direction: one new token
family (`--pawikan-*`, section 15) and a rule that non-map screens keep at least 40% empty space; no state, ink or
surface colour changed, because the light theme is already the airy, calm ground the brief asks for.

**Signature move: the habi strip.** A counted band with one cell per 50 m of a walk: solid tayum = known to fit,
hollow ash = unknown, turmeric = report on it (a chosen route never has a barred cell). It answers "how much of this
walk do we actually know?" in one glance and appears in three places: route cards, the guidance progress bar
(walked cells go grey, a tick marks "you are here") and the LGU console coverage column. On walker screens it lives behind "Why this route?", never on the card face (section 0). Its screen-reader twin
is a sentence: "Most of this walk has been checked. 3 short parts have not. 1 problem reported."

## 2. Colour tokens

Colour strategy: **Restrained shell, committed states.** Neutral fibre surfaces; the dyes are reserved for meaning
(state, primary action, route). Red appears only for emergencies (911).

Three themes. *Light* is the default in daylight (tropical noon glare: a tinted, non-white ground and ink text at
14:1). *Dark* follows the system setting. *Low glare* is the night display: warm fibre text, no pure white, lowest
luminance, lit streets glow turmeric; it switches on automatically between local sunset and sunrise (same clock as
night routing) and can be pinned on or off in settings. Low glare is a display theme only; it never changes routing.

| Token | Light | Dark | Low glare | Use |
|---|---|---|---|---|
| `--ground` (buri) | `#ECEFE6` | `#111715` | `#0B0F17` | page ground |
| `--surface` | `#FAFBF7` | `#18201D` | `#121826` | sheets, panels, buttons |
| `--surface-2` | `#F1F3EC` | `#1E2724` | `#171E2E` | hover, secondary fills |
| `--sunk` | `#E2E6DC` | `#0D1210` | `#080B11` | segmented controls, disabled |
| `--ink` (tinta) | `#172026` | `#E7ECE5` | `#D9D3C2` | body text, icons |
| `--ink-2` | `#46524F` | `#A9B4AE` | `#A39E90` | secondary text |
| `--ink-3` | `#8A938E` | `#6B7871` | `#666B7A` | disabled text only (exempt) |
| `--line` | `#D3D8CE` | `#2A3430` | `#1F2635` | hairlines (decorative) |
| `--line-strong` | `#7C8781` | `#6B7871` | `#666B7A` | control borders (≥ 3:1) |
| `--tayum` (= `--fits`) | `#075E80` | `#5DB3D9` | `#5A9FC0` | fits you, primary action, links, selection |
| `--on-tayum` | `#FFFFFF` | `#0B1418` | `#0B0F17` | text on tayum |
| `--tayum-soft` | `#DCEBF1` | `#16313D` | `#13263A` | fits badge ground |
| `--blocked` (achuete) | `#B83A14` | `#F0703C` | `#D9693A` | blocked for you |
| `--blocked-soft` | `#F6E1D8` | `#3A2017` | `#2E1A14` | blocked badge ground |
| `--unknown` (abo) | `#7D7A74` | `#A09A90` | `#8F8A80` | unknown, **graphics only** (text about unknowns uses `--ink-2`) |
| `--unknown-soft` | `#E9E7E1` | `#26292A` | `#1B1F27` | unknown badge ground |
| `--luyang` | `#E0A112` | `#F2BC3B` | `#D9A441` | reported problems, lit-street glow; text on it is `--on-luyang` |
| `--luyang-soft` | `#FBEFCF` | `#3A2F12` | `#2C2314` | alert banners |
| `--sos` / `--on-sos` | `#B01A2A` / `#FFF` | `#D2283A` / `#FFF` | `#B5303C` / `#F4EEE2` | 911 only |
| `--route` / `--route-casing` | `#172026` / `#FFFFFF` | `#E7ECE5` / `#111715` | `#D9D3C2` / `#0B0F17` | your route |
| `--route-done` | `#A2AAA5` | `#56615B` | `#3E4453` | walked part of the route |
| `--guide-bg` / `--guide-ink` | `#075E80` / `#FFF` | `#16313D` / `#E7ECE5` | `#171E2E` / `#D9D3C2` | instruction card, console rail |
| `--focus` / `--focus-halo` | `#172026` / `#FAFBF7` | `#F2BC3B` / `#111715` | `#D9A441` / `#0B0F17` | focus ring |
| `--map-land` | `#E8EBE2` | `#141B18` | `#0D121B` | basemap earth |
| `--map-road` / `--map-casing` | `#FFFFFF` / `#CDD3C8` | `#232C28` / `#2E3833` | `#161C29` / `#1F2635` | road fill / edge |
| `--map-water` | `#BCD3DB` | `#0F2630` | `#0A1A26` | water |
| `--map-park` | `#D6DFCC` | `#17241C` | `#0F1A1A` | parks (muted: green must never compete with states) |
| `--map-bldg` | `#DCE0D6` | `#1C2421` | `#121827` | buildings |
| `--map-label` | `#46524F` | `#A9B4AE` | `#9C978A` | map labels |
| `--lit` | none | none | `rgb(217 164 65 / .20)` | glow under `lit=yes` segments |

**Contrast, measured** (WCAG 2.x relative luminance; calculated by script, verified again in the browser over 170 text elements per theme, on a fresh page load per theme, with zero failures except the intentionally disabled button):

| Pair | Light | Dark | Low glare | Target |
|---|---|---|---|---|
| ink on surface | 15.90 | 13.88 | 11.86 | AAA 7 |
| ink on ground | 14.21 | — | — | AAA 7 |
| ink-2 on surface | 7.83 | 7.78 | 6.63 | AA 4.5 (AAA in light and dark) |
| on-tayum on tayum (primary button) | 7.19 | 7.70 | 6.53 | AA 4.5 |
| tayum text/link on surface | 6.92 | 7.06 | 6.04 | AA 4.5 |
| blocked on surface | 5.53 | 5.61 | 5.09 | 3 (graphic), passes 4.5 |
| unknown on surface | 4.12 (graphics only) | 5.95 | 5.16 | 3 (graphic) |
| ink on luyang | 7.30 | 10.40 (ground on luyang) | 8.53 | AA 4.5 |
| white on sos | 7.88 | 5.9 | 5.6 | AA 4.5 |
| line-strong on surface | 3.58 | 3.60 | 3.0 | 3 (WCAG 1.4.11) |
| each state line on map land | fits 5.96 / blocked 4.77 / unknown 3.55 | 7.43 / 5.91 / 6.27 | 6.39 / 5.39 / 5.46 | 3 (graphic) |

**Colour-blind simulation.** Method: Machado, Oliveira and Fernandes (2009) full-severity matrices for protanopia,
deuteranopia and tritanopia, applied in linear RGB; separation measured as CIE76 ΔE between the three state colours.
The first palette (a pandan green-teal for "fits") collapsed into the grey of "unknown" under protanopia (ΔE 6) and
was replaced by tayum indigo. Final results (ΔE fits–blocked / fits–unknown / blocked–unknown):

| Vision | Light | Dark | Low glare |
|---|---|---|---|
| Typical | 95 / 34 / 67 | 100 / 37 / 64 | 88 / 33 / 57 |
| Protanopia | 63 / 29 / 40 | 69 / 31 / 38 | 62 / 28 / 33 |
| Deuteranopia | 80 / 36 / 47 | 85 / 37 / 48 | 76 / 33 / 43 |
| Tritanopia | 101 / 30 / 73 | 111 / 45 / 67 | 102 / 40 / 62 |

Every pair stays above ΔE 28 in every simulation, and the colour is never alone (section 3). The build re-runs this
check with Chrome DevTools' vision-deficiency emulation on the real map (QA task).

## 3. The three states: colour, pattern, icon, words

Every attribute is *known-ok*, *known-bad* or *unknown* (SPEC AC6). For the active profile they combine into one fit
per segment. Each state differs in four channels; remove any one and the other three still carry it.

| State | Words (UI, voice) | Colour | Map pattern | Width | Icon (shape) |
|---|---|---|---|---|---|
| Known to fit | "Fits you" | tayum | solid strip | widest | check in a **circle** |
| Known to block | "Blocked for you" + the reason ("3 steps", "high curb") | achuete | thin core crossed by **bars** (kerb-paint stripe) | bars wide, core thin | bar in a **square** |
| Unknown | "Not checked yet" + what is missing ("curb height") | ash | **hollow** strip (outline, ground showing through) | medium | question mark in a **dashed circle** |
| Reported problem (overlay, not a fourth state) | "Problem reported" (when: behind More info) | luyang | **triangle** symbol on the segment | — | warning triangle |

Confirmed and unconfirmed follow the same rule as known and unknown: an unconfirmed report is a hollow (outline)
triangle, a confirmed one is filled. Hollow always means "not yet confirmed".

**How well a route or area is checked** (replaces every percentage, tier and confidence number on walker
screens). Three plain levels, computed from the share of the walk or area whose details are known for the active
profile; the number itself appears only inside More info and in the LGU console:

| Level | Words on screen | Threshold (internal) | Icon |
|---|---|---|---|
| High | "Well checked" | 80% known or more | check in a circle |
| Middle | "Partly checked" | 40–79% | half-filled circle |
| Low | "Not checked yet" / "Few people have checked this street yet" | under 40% | dashed circle with ? |

Areas outside the deep-data region say "Basic map here. Fewer details checked." More info explains the regions in
plain words; the word "tier" never appears to walkers.

Non-visual twin (SPEC AC23): every state is a word in lists and step-by-step routes; every map fact is reachable as
text (route steps, a "Nearby" list, "Describe this area"); the habi strip has a one-sentence label. Screen readers
never meet colour names.

## 4. Type

**Atkinson Hyperlegible Next** for everything: interface, guidance, the console and map labels. Designed by Applied
Design Works for the Braille Institute for low-vision readers; letterforms are deliberately distinct (I, l, 1; O, 0;
rn, m), which matters for street numbers, distances and times read at a glance on a moving phone. One family keeps the
font budget small and makes map labels match the interface. Rejected: Public Sans (good, but less distinct glyphs at
small sizes), Inter and the other default-list faces (no reason beyond habit), Noto Sans (kept only as the map's
fallback for non-Latin scripts).

- **Licence:** SIL Open Font License 1.1. Source: https://github.com/googlefonts/atkinson-hyperlegible-next
  (v2.001, released 2024-11-20; the repository was archived read-only on 2026-08-13, so pin the release files) and
  https://fonts.google.com/specimen/Atkinson+Hyperlegible+Next ; publisher page
  https://www.brailleinstitute.org/freefont/ . Credit it on the data-and-licences page.
- **Coverage, checked in the browser:** the Google build ships two subsets, *latin* (U+0000–00FF and punctuation:
  includes ñ Ñ á à â é è ê í ì î ó ò ô ú ù û) and *latin-ext* (U+0100–02BA, U+1E00–1E9F and more). Every Filipino
  place-name character tested rendered in the face itself (Parañaque, Las Piñas, Santo Niño, Dasmariñas). Not covered
  by the subsets: combining marks U+0300–0303 (rare decomposed spellings). The build normalises OSM names to NFC in
  the pipeline, which turns those into the precomposed letters above.
- **Files to vendor** (later build task; nothing is downloaded now): upright variable woff2, weights 400–800 in one
  file. Measured from Google Fonts: latin 33,996 B + latin-ext 19,092 B = **53 KB for every weight**. Preload latin
  only; latin-ext loads by `unicode-range` when a name needs it. No italic in the interface (saves about 50 KB); the
  map's italic water and park labels use the TTF italic only inside the glyph build. Self-host from `/fonts/`,
  `font-display: swap`, with a metric-matched fallback (`size-adjust`) on `system-ui` to avoid layout shift.
- **Weights used:** 400 body, 500 lead, 600 labels and map labels, 700 titles and buttons, 800 guidance distance.
- **Scale** (fixed rem, base 16 px; ratio about 1.2 for interface steps, with the guidance steps deliberately large):

| Token | Size / line | Weight | Use |
|---|---|---|---|
| `--fs-cap` | 14 / 1.35 | 400 | captions, timestamps, attribution (never smaller on phones) |
| `--fs-label` | 16 / 1.2 | 600 | buttons, chips, table text |
| `--fs-body` | **18** / 1.5 | 400 | body (18 px for seniors and low vision; the console uses 16) |
| `--fs-lead` | 20 / 1.4 | 500–700 | route names, sheet sub-titles, primary button |
| `--fs-title` | 24 / 1.2 | 700 | sheet titles, the guidance instruction |
| `--fs-head` | 32 / 1.15 | 700 | page titles |
| `--fs-guide` | 40 / 1.0 | 800 | distance to the next turn |
| `--fs-display` | 44 / 1.1 | 700 | onboarding and empty states only |

- Tabular figures everywhere (`font-variant-numeric: tabular-nums`) so distances and times do not jiggle while they
  count down. Letter-spacing -0.01em on headings only. Sentence case everywhere, no all-caps labels.
- **200% text:** all sizes are rem; layouts are flex/grid with wrapping; the bottom sheet scrolls and its primary
  button stays pinned. Verified on the specimen at 360 px with the root at 200%: no clipped text, no sideways scroll
  outside tables (`docs/design/specimen-360-text200-controls.png`). Guidance text caps at 56 px so a single instruction
  still fits one screen.
- **Map labels and glyphs:** MapLibre GL JS 6.7+ reads the style's `font-faces`, so the map uses the same
  self-hosted woff2 with no PBF step on the web. For robustness (older GL JS, offline packs, a possible MapLibre
  Native build) the pipeline also builds glyph PBFs from the TTFs with MapLibre Font Maker
  (https://maplibre.github.io/font-maker/, BSD) or `fontnik`: font stacks "Atkinson Hyperlegible Next Regular",
  "… SemiBold" and "… Italic", ranges 0-255, 256-511, 7680-7935 and 8192-8447 (about 300 KB in total, cached once),
  served from the data repo at `/glyphs/{fontstack}/{range}.pbf`. Fallback stack: "Noto Sans Regular" from
  Protomaps basemap assets (OFL) for non-Latin names; CJK signage (Binondo) renders locally through
  `localIdeographFontFamily`.

## 5. Space, radius, elevation, layout

- **Space:** counted 4 px grid: `--s1` 4, `--s2` 8, `--s3` 12, `--s4` 16, `--s5` 20, `--s6` 24, `--s8` 32, `--s10` 40,
  `--s12` 48, `--s16` 64. Phone edge margin 12 for floating map controls, 16 for sheet content. More space above a
  heading than below it.
- **Radius:** rectilinear, like woven strips. `--r-xs` 4 (tags, habi cells 2), `--r-sm` 8 (buttons, chips, inputs),
  `--r-md` 12 (cards, floating map buttons, legend), `--r-lg` 16 (sheets, panels). Pills only for the sheet grab
  handle.
- **Elevation:** declared once per element, shadow or border, never both. Level 1 (`--shadow-1`): floating map
  controls, chips, panels. Level 2 (`--shadow-2`): bottom sheets. Nothing else floats. No blur, no glass.
- **Phone (baseline 360×800, a mid-range Android):** the map is full-bleed under everything. Top 64 px: read-only
  status (profile chip, coverage badge, mode chips) inside the safe area. Right edge, lower half: layers and locate
  (48 px, 12 px apart). Bottom sheet with three heights (peek 30%, half 45%, full 92%) holds search and every action,
  so the thumb never has to reach the top. Primary action pinned to the sheet's bottom edge.
- **Desktop (1440×900):** a 400 px left panel holds what the sheet holds on phones (search, places, route cards,
  steps); the map fills the rest; map controls on the map's right edge; keyboard: `/` focuses search, arrow keys pan,
  `+`/`-` zoom, `Tab` reaches every map control and the "Describe this area" button. The panel content is
  max 64 ch wide. Breakpoints: < 768 phone layout, 768–1199 panel 360 px, ≥ 1200 panel 400 px; console from 1000 px.

```
Phone 360x800                         Desktop 1440x900
+------------------------------+      +--------------+-------------------------------------+
| [profile chip][coverage 78%] |      | Search       |                                     |
|                              |      | Places / route|              MAP                   |
|            MAP          [≡]  |      | cards / steps |                          [layers]  |
|                         [◎]  |      | (400 px)      |                          [locate]  |
|------------------------------|      |               |                          [+][-]    |
| [ Search: Where are you… ]   |      | [Start walking]| legend · attribution              |
| Home · PGH · LRT-1 Pedro Gil |      +--------------+-------------------------------------+
+------------------------------+
```

## 6. Icons (icon-set spec)

One icon language for the interface, the map and the mascot: **rounded and soft**, so the icons look like they were
drawn by the same hand as the turtle (section 15). The set has **two layers that share one silhouette** (rewritten in
rendered mascot for the matte render):

- **2.5D brand icons** (32 px and up, calm places only): onboarding steps, settings and "More info" tiles, report
  category tiles (48), empty-state companions, the About page, the logo. They are **headless Blender renders in the
  mascot's matte style** (section 15): the same soft matte material (high roughness, very low specular, a little
  sheen), the same light (a very large soft key from the upper left, a soft fill, a gentle cool rim) and a soft
  contact shadow; one render per theme (light, dark, low glare), shipped as AVIF and WebP at 1x and 2x with a PNG
  fallback, through the same encode step as the mascot. Simple rounded volumes, almost no detail, no gloss, no
  outlines. Colours come from the mascot palette plus the meaning colour where the icon carries one (a report tile may
  use `--luyang` as its base, never as decoration). **icon masters renders these masters**; the 19 icons waiting for one are
  marked `pending-round-3` in `pipeline/brand/icons-def.mjs`.
- **Flat glyphs** (16 to 24 px, and every functional symbol at any size): navigation, buttons, inline icons, state
  badges, map sprite symbols and guidance turn arrows stay **flat, one colour, outline-first** as specified below,
  because they carry state colour from the context (`currentColor`) and must read at 16 px. icons made them: every 2.5D
  icon has its flat 16/24 px glyph drawn from the same silhouette, the documented flat exception, as with the
  mascot's small drawing.

**Our own glyphs, no base set.** All 67 glyphs are original drawings on one 24 grid, from one definition file
(`pipeline/brand/icons-def.mjs`), chunky and rounded so they sit beside the matte pawikan. One hand for every LANDAS
glyph keeps the set consistent and needs no icon dependency (the earlier plan to start from a third-party set was
dropped; reason in the icons entry of `docs/DECISIONS.md`). The 16 px master is the same drawing at a heavier stroke with
the parts marked `x16` dropped, so the two sizes never drift.

**Construction rules** (every glyph):

| Rule | Value |
|---|---|
| Grid | 24 × 24, 2 px padding (20 px live area); optical circles may touch the 1 px safe line |
| Stroke | 2 px at 24, `stroke-linecap: round`, `stroke-linejoin: round`, no hairlines |
| Corners | outer corners radius 3, inner corners radius 2; no sharp corner anywhere (the same rule as the mascot) |
| Fill | outline by default; filled only to mean "confirmed" (report triangle) or "selected" (bottom nav) |
| Detail | at most 4 strokes inside the live area; nothing smaller than 3 px across; must read at 16 px |
| Colour | `currentColor` only, one colour per icon; state colour comes from the context, never baked in |
| Sizes in UI | 16 (inline with 14 px captions only), 20 (inline with 16–18 px text), 24 (default), 32 (rail, tiles), 48 (report category tiles), 64 (guidance turn glyph) |
| Never | emoji, two-tone duotone, gradients or drop shadows **on the flat glyphs** (the 2.5D layer above is the only place for gradients), text inside icons, icons without a visible or `aria-label` |

**LANDAS glyphs** (icons; CC0 for the flat glyphs, CC BY 4.0 for the 2.5D brand renders like the mascot). They live in `src/ui/icons/`: `sprite.svg` (the inline sprite) plus the 16 and 24 px glyphs in `glyphs/` and `manifest.json`; the 2.5D renders come from `pipeline/brand/`. The set includes: `state-fits` (circle + check),
`state-blocked` (rounded square + bar), `state-unknown` (dashed circle + ?), `checked-partly` (half-filled circle),
`report-open` (outline triangle), `report-confirmed` (filled triangle), `curb-high`, `curb-ramp`, `ramp`,
`crossing-signal`, `crossing-unmarked`, `tactile-paving`, `footbridge-stairs`, `covered-walkway`, `flood-map`,
`pocket-mode`, `accessible-toilet`, `shade`, `rain-shelter`, `water-refill`, `jeepney-stop`, `tricycle-stop`,
`evacuation-centre`, `accessible-entrance`, `turn-left`, `turn-right`, `turn-slight-*`, `u-turn`, `arrive`. The
specimen already draws the state and turn glyphs.

**Map sprite** (same drawings exported as SDF, one colour, tinted in the style, 2 px halo in `--map-land`; @1x and @2x,
≤ 40 KB total). Map symbols use a **rounded-square plate** (radius 6 at 24) for places and a **bare glyph** for street
details, so a place is never confused with a condition. A state badge (the circle, square or dashed circle at 40%
size) sits on the plate's lower-right corner when a status matters.

| Group | Symbols | Size by zoom | Notes |
|---|---|---|---|
| Layers (street details) | curb-ramp, curb-high, crossing-signal, crossing-unmarked, tactile-paving, steps chevron (line pattern), covered-walkway | 16 (z17) → 20 (z19) | bare glyph, state colour |
| Hazards (reports) | the report triangle carrying one of six category glyphs: blocked sidewalk, broken surface, flooding, missing curb ramp, construction, light out | 18 / 22 / 26 by confirmations | luyang; outline until confirmed |
| Rest stops | bench, shade, water refill, accessible toilet, rain shelter | 20 (z16) → 24 (z18) | plate, `--surface` fill, `--ink` glyph |
| Transit | rail station (LRT/MRT), bus or busway stop, jeepney/UV stop, tricycle stand | 20 (z14 stations, z16 stops) → 24 | plate; step-free badge (fits / blocked / unknown) on stations |
| Facilities | elevator, escalator, ramp, accessible entrance, clinic or hospital, pharmacy, police, government office, evacuation centre | 20 (z16) → 24 | plate; working-status badge on elevators and escalators |

## 7. Touch targets, reach, focus

- **48×48 CSS px minimum** for anything tappable (beyond WCAG 2.2's 24 px and the SPEC's 44 px), with at least 8 px
  between targets. **56 px** for primary actions and the search field. **72 px** for guidance actions (pin, repeat,
  pocket), which sit on a right-thumb rail in the lower half. The pocket view's unlock area is at least 40% of the
  screen.
- One-handed reach: every action on phone lives in the bottom 55% of the screen or the right-edge rail; the top of the
  screen is for reading only. Left-handed setting mirrors the rail.
- Lesson from the first build (`apps/landas/docs/REVIEW.md`): three 28 px controls shipped. The build adds a test
  that fails any interactive element under 48 px on the phone viewport.
- **Focus:** 3 px solid ring in `--focus`, 2 px offset, plus a halo in `--focus-halo`, so it reads on the map, on
  tayum and on photos. `:focus-visible` only. Focus never hides under the sheet or the status bar (scroll padding
  equals the sheet height). The map canvas itself is focusable with a visible ring and announces "Map. Use arrow keys
  to move, plus and minus to zoom."

## 8. Motion

Calm and functional. Motion only shows what changed or where something went; nothing moves on its own.

| What | Duration | Easing | Notes |
|---|---|---|---|
| Button press | 120 ms | `--ease-out` cubic-bezier(.23,1,.32,1) | scale .97 |
| Chips, toggles, colour changes | 180 ms | ease | colour and opacity only |
| Bottom sheet snap | 280 ms | `--ease-move` cubic-bezier(.32,.72,0,1) | follows the finger; interruptible (CSS transitions, not keyframes) |
| Map camera on route select | 600 ms | MapLibre `easeTo` | `fitBounds` with padding for the sheet |
| Map camera during guidance | continuous | linear | heading-up follow, no zoom pumping |
| Habi strip progress | 180 ms per cell | ease | cell colour only |
| Theme switch (sunset) | 1.5 s | linear | cross-fade map paint properties so the change is not a flash |

Never moves: text while it is being read, the instruction card during guidance (it changes in place), the legend,
anything on a timer, scroll-linked effects, parallax, loading skeleton shimmer (static skeletons instead), toasts that
slide. Keyboard actions are never animated.

**Reduced motion** (`prefers-reduced-motion: reduce` or the in-app setting): sheet and camera moves become instant
jumps or 120 ms cross-fades; no scale on press; the location dot does not pulse; map follow uses `jumpTo`. Opacity
and colour changes stay because they carry state.

## 9. Sound and haptics

The guidance must work with the phone in a pocket (AC11, AC29). Research (track A §2.4) says patterns must differ by
**rhythm and duration, never intensity**, stay at five or six, and always pair with voice. One vocabulary is shared by
earcons, vibration and the practice screen in onboarding.

| Cue | Earcon (Web Audio, sine + soft attack, about -14 dBFS, ducks speech) | Vibration (ms, on/off) | When |
|---|---|---|---|
| Prepare | one soft tick, 660 Hz, 60 ms | `[60]` | about 8 s before a manoeuvre (timed from measured speed) |
| Turn left | two notes falling, 660 → 440 Hz, 120 ms each | `[400, 120, 100]` long-short | at the manoeuvre |
| Turn right | two notes rising, 440 → 660 Hz | `[100, 120, 400]` short-long | at the manoeuvre |
| Crossing ahead | three even ticks, 550 Hz | `[120, 100, 120, 100, 120]` | before a crossing; voice states what is known ("no signal recorded") |
| Problem ahead | low double tone, 330 Hz, 200 ms × 2 | `[60, 60, 60, 60, 60, 60, 400]` burst then long | reported problem or blocking change ahead |
| Off route | three notes falling | `[600]` one long | after 10 s off the route, then rerouting |
| Arrived | three notes rising (major triad) | `[100, 80, 100, 80, 500]` | at the destination |

- Earcons are synthesised at runtime (0 bytes to download); the Capacitor build uses the same pattern through native
  vibration and short Ogg/Opus clips (≤ 4 KB each) when the screen is off.
- A cue never repeats faster than every 4 s; silence between prompts is the default. Volume keys repeat the last
  prompt in pocket mode.
- The 911 action has no earcon and no confirmation dialog delay: it opens the phone dialler.

## 10. Map cartography

Basemap: the Protomaps basemap (PMTiles, schema per https://docs.protomaps.com/basemaps/layers), restyled to Habi.
The pedestrian network is our own Planetiler layer. The basemap is context; the pedestrian layer is the subject.

**Basemap restyle**
- Earth `--map-land`, water `--map-water`, parks and natural `--map-park` (muted so green never competes with
  states), buildings `--map-bldg` flat from z15, no 3D extrusion.
- Roads: all classes one colour (`--map-road`) with `--map-casing`; hierarchy by width only, no orange or yellow road
  palette (yellow belongs to reports). Major roads z10+, minor z13+, service and paths drawn only through our
  pedestrian layer from z15.
- Rail: thin dashed `--ink-3`; LRT/MRT/busway stations get a station symbol and label from z13.
- POIs: only categories walkers route to (stations, stops, clinics and hospitals, pharmacies, malls, markets, toilets,
  government offices, schools, places of worship) from z16, 600 weight, 12–13 px.
- Labels: Atkinson Hyperlegible Next; places 14–22 px (600), streets 12–15 px (400, along the line), water and parks
  italic; text `--map-label`, halo `--map-land` at 90% opacity, width 1.5. Nothing under 12 px.

**Pedestrian layer** (source-layer `pedestrian`; fit computed in the style from segment attributes against the
active profile's limits, passed in with MapLibre global state, so changing profile never re-downloads tiles):

| Zoom | What shows |
|---|---|
| ≤ 9 | basemap only; Tier 1 and Tier 2 areas outlined with a 1 px `--ink-3` line and a label ("Metro Manila: detailed data") |
| 10–13 | **coverage, not lines:** each barangay is filled with tayum at an opacity from its known share (10–45%) and labelled with the plain level ("Well checked") from z12; the percentage lives in the area's More info. Areas with no pack say "Street details not downloaded" instead of showing an empty grid (AC1) |
| 14–15 | network as single lines: fits solid 2 px, blocked short dashes `[1, 1]` 2 px achuete, unknown dotted `[0.5, 1.5]` ash |
| ≥ 16 | full patterns: fits solid, width 3 (z16) → 6 (z18) → 10 (z20); blocked = core 1.5–2.5 px + a bars line at 3× width with `line-dasharray [0.25, 0.75]` and butt caps (the kerb stripe); unknown = ash casing at the fits width with a `--map-land` centre at 45% width (hollow) |

- **Crossings** (OSM `footway=crossing`): drawn across the road as short parallel bars (zebra) in the crossing's state
  colour; signal known → a small signal glyph at z17+; unmarked → state shown, voice says "no markings".
- **Steps:** chevron pattern along the line (sprite `line-pattern`), state colour by profile (blocked for wheelchair,
  fits for walking).
- **Kerbs and ramps** (nodes at segment ends, z17+): ramp = `curb-ramp` symbol; high curb = `curb-high` in achuete;
  unknown curb = hollow ash circle.
- **Lifts and escalators:** symbol with a status badge (working: check circle; not working: bar square; unknown or
  stale: dashed ? circle and "Not sure it's working"; the report's age is in More info).
- **Lit / unlit:** day: not drawn. Night routing and Low-glare theme: `lit=yes` segments get a soft turmeric under-glow
  (`--lit`, `line-blur` half the width); unlit segments get nothing; unknown lighting is unknown, never assumed dark.
  For the Ligtas profile, unlit segments follow its limits like any other attribute. No "danger" layer exists
  (RA 11313).
- **Flood susceptibility** (Project NOAH, modelled): a hatch `fill-pattern` (thin horizontal wave lines in
  `--ink-2` at 25% opacity) on z13+, legend "Floods in heavy rain (model, not live water level)". In rain mode the
  hatch rises to 40%. **Actively reported floods** are blocked for every profile: achuete bars plus a report triangle.
- **Reports:** luyang triangle symbols, three sizes by confirmations (1, 2–4, 5+: 18, 22, 26 px), outline while
  unconfirmed, filled when confirmed; cluster below z16 with a count.
- **Route:** casing `--route-casing` (width + 5) under `--route` (6 px z15 → 12 px z18); where the route crosses
  unknown segments the route goes hollow (casing-coloured centre at 40% width); small chevrons every 120 px show
  direction. Alternatives: `--route-done` 6 px, tappable, labelled with their name. **Progress:** the walked part turns
  `--route-done` and narrows by 30%; the location puck is a tayum arrow (heading) in a 16% tayum accuracy circle.
- **Layer order** (bottom to top): background, earth, water, parks, flood hatch, buildings, roads, rail, coverage
  fills, pedestrian unknown, pedestrian blocked, pedestrian fits, crossings and steps, lit glow (below its segments),
  alternatives, route casing, route, progress, kerbs and lifts, reports, basemap labels, our labels, location puck.
- **Night (Low glare):** same layers, Low-glare tokens, labels dimmed to `--map-label`, POIs limited to open-now places
  in night routing (from `opening_hours`).
- **High contrast setting:** basemap drops to two greys, state lines gain a 1 px `--ink` casing and 1.5× width;
  passes 4.5:1 for every state line against the land.
- **Attribution:** the one data-source name allowed on walker screens, because the ODbL licence requires it: a small
  "© OpenStreetMap" credit link (14 px, `--ink-2`, 48 px tap height) in the map corner or sheet foot, opening the full
  credits (OpenStreetMap contributors, Protomaps, Project NOAH). Never hidden behind the sheet.

## 11. Core screens

Each screen keeps the same shell: map behind, status on top, sheet or panel for actions. Reference compositions for
the first three are drawn in the specimen.

1. **Map home.** Status row: profile chip ("Wheelchair"), checked badge ("Ermita · Well checked"; tapping it opens More info: what that means, how it is measured, how to help). Legend card (three states) shown on first use and from the layers button. Layers and locate on the right.
   Sheet (peek): search field, then saved places with walking time. Tapping a street opens a street sheet: one line
   ("Fits you" / "Blocked for you: 3 steps" / "Not checked yet"), then "Why?" (each detail with its own state, open
   reports and when they were checked) and "Avoid this street".
2. **Search.** Sheet goes full height; results list with type icon, area and distance; recent searches; offline
   results marked "From your downloaded area". Empty state: "No match in your downloaded areas. Connect to search all
   of the Philippines."
3. **Route choice.** Up to three route cards. The card face holds exactly: name (Easiest, Balanced, Fastest that fits; "Safest" was dropped in voice because LANDAS never claims safety, threat G1),
   walking time, **one plain headline reason** with its state icon ("Avoids stairs and busy crossings"; "Shorter, but
   parts are not checked yet"), distance and the checked level ("Well checked"). Everything else (the habi strip, the
   fit details line by line, unknowns, the trade-off "5 min longer than the fastest way") sits behind **"Why this
   route?"**, collapsed by default. The headline reason is chosen by rule: the most important barrier this route avoids
   for the profile; if none, the biggest unknown; if none, the main trade-off. Selected card has a 2 px tayum border.
   (Specimen: `screen-360-light-route-choice.png` closed, `screen-360-light-route-why-open.png` open.) "Start walking" pinned at the sheet
   bottom. Honest failure: a single card "No route fits your limits" listing each barrier (icon + words + "Show on
   map") and the closest reachable point.
4. **Guidance.** Instruction card at the top (`--guide-bg`): turn glyph 64 px, distance 40 px/800, instruction 24 px.
   Under it the next step in one line. Alerts appear as a luyang banner below, never covering the instruction. Right
   rail: Pin, Repeat, Pocket (72 px). Bottom: time left, arrival time, the habi progress strip (no labels; its sentence is read on request), Hatid and
   End. The next-step line says what is ahead in words ("Then a crossing. Traffic light not checked."). Screen
   readers get the instruction in a polite live region; problems ahead use assertive.
5. **Pocket view** (screen-on fallback in the browser; screen-off in the Android build): pure black, warm text, the
   current instruction at 36 px, a press-and-hold unlock area (≥ 40% of the screen, 1.5 s hold, progress shown by a
   filling border), volume keys repeat the prompt. Touch elsewhere does nothing.
6. **Report a barrier.** One tap during a walk drops a pin ("Pinned. Finish it after you arrive."). The full report is a
   short sheet flow: what (6 large category tiles with icons and examples, including "no kerb ramp" with a photo
   example because of the 20.5% precision finding), how long it will last (temporary / permanent, in plain words),
   optional photo. Photo step shows the image after on-device blurring with the blurred areas outlined, a "Blur more"
   brush, and the line "Location data is removed from the photo." Submit says exactly what happens next ("Others
   nearby will be asked to confirm it.").
7. **Hatid (safe-walk sharing).** Start sheet: who (share link), how long (until arrival, max 6 h), what they will see
   (live position, route, arrival time). Active: a quiet chip "Hatid on · Ana can see your walk" on every guidance
   screen; stop is one tap. Viewer page (no account): map with the route and the walker's last position, "Updated just now" (under 2 minutes), "Updated a few minutes ago" (2 to 5), then "Not updated since 7:58 pm" (voice: a worried contact needs the real age, threat H4; wording in `docs/VOICE.md` §9.3), arrival time; overdue state uses luyang, never red; a "Call Ana" and a "Call 911" button, with "LANDAS is
   a navigation aid, not an emergency service."
8. **Settings and profile.** Profiles as a list of named cards ("Wheelchair", "Walking home at night"); each limit as
   a plain row ("Ramps: gentle only") with the value and source behind More info ("Up to 1 in 20, from the
   national accessibility law, BP 344"); "When data
   is missing: Be careful / Be hopeful" as a two-option choice with one sentence each. Display: text size (live
   preview on the whole screen), theme (Automatic / Light / Dark / Low glare), high-contrast map, reduce motion.
   Guidance: voice test, voice on/off, vibration, practice the vibration patterns. Privacy: "Your profile stays on this
   phone" with the sync option separate.
9. **Offline areas.** List of downloaded areas with size and "Up to date" or "Update available" (dates in More info); "Download an area" offers your
   barangay, your city or "draw a box", and always shows the size before downloading ("Ermita: 4.2 MB"). Low-data mode
   switch with what it changes.
10. **LGU console (desktop first, usable at 768 px).** Numbers are allowed here, but only those an officer acts on, each with a plain label: open barriers, repairs
    scheduled, "Sidewalks checked" (habi strip plus its percentage). Left rail (`--guide-bg`), ruled tables with tabular
    figures (16 px body), heatmap on the map with hidden areas counted ("11 small areas hidden to protect reporters'
    privacy"; the rule of at least 5 different reporters is explained in More info), repair states as registered before / scheduled / resolved views, export
    buttons labelled "BP 344 benchmark evidence (not a compliance certificate)". Demo jurisdictions carry a visible
    "Demo jurisdiction" tag.

## 12. Voice and tone (English)

v1.0 is English only, written so a 12-year-old or a tired night-shift worker understands it on the first read
(target: grade 6 reading level, sentences under 15 words, one idea each). All strings live in message files with
stable keys so other languages can be added later; layouts are tested with every string padded by 30%
(`specimen.html?expand=1`; screenshots `screen-360-light-expand30-*.png`), and nothing in the UI concatenates strings.

- **Voice:** calm, plain, exact. Say what we know, what is wrong, and what we do not know, in that order. Second person,
  active verbs, sentence case, numerals with units (40 m, 8 min, 7:52 pm). No exclamation marks, no jokes in guidance,
  no "oops", no blame.
- **Buttons** name the action and keep it through the flow: "Start walking" → "Walking"; "Pin a barrier" → "Pinned".
- **Unknown data:** never apologise, never guess. "Curb height not checked in 3 short places." / "Few people have checked this street yet. You can be the first."
  Voice: "Crossing ahead. Traffic light not checked."
- **Warnings:** state the fact and its distance, then the choice (when it was reported is in More info). "A motorcycle is parked
  on the sidewalk 120 m ahead." → buttons "Find another way" / "Keep this route". Never "danger", never "unsafe area".
- **Emergencies:** one button, always the same words and place: "Call 911". Under it, once per screen: "LANDAS is a
  navigation aid, not an emergency service." Hatid copy says it "lets someone know where you are", never that it
  protects you.
- **Failure:** what happened and what to do. "No route fits your limits. 2 barriers block the way." / "No signal. Still
  guiding with your downloaded area."
- **Crossings in voice:** describe what is recorded, never "safe to cross": "Crossing with a traffic light. Bumpy tiles for your cane."

### 12.1 "Why?" and "More info" (progressive disclosure)

- **Component:** a full-width text button, 48 px tall, label in `--tayum` 16/700, chevron on the right that turns 180°
  when open. "Why this route?" or "Why?" when it explains a decision; "More info" when it adds facts. It sits directly
  under the thing it explains, last in that card or row; never in a corner, never a bare "i" icon.
- **Behaviour:** opens in place (an inline region below the button), never a modal or a new page, so the context
  stays. One open at a time per list. Closed by default, and a fresh screen starts closed. In "Why?" panels the turtle
  guide may sit at 32 px beside the first sentence (section 15); never in "More info".
- **Motion:** height and opacity 180 ms `--ease-out`, chevron rotation 180 ms; with reduced motion it appears at once.
- **Screen reader:** a real `<button>` with `aria-expanded` and `aria-controls`; the panel is `role="region"` named by
  the button. Opening does not move focus; the next swipe reads the panel. Announced as "Why this route?, button,
  collapsed" and then "expanded".
- **Inside:** plain sentences first, numbers last and always with words ("slope up to 1 in 20"), sources named in
  plain words ("from community reports", "from the city's sidewalk survey").

### 12.2 Banned on walker screens

Never shown to walkers (some are allowed in the LGU console with an explanation; all are fine in code and docs). The
machine-readable list, with exactly where each term is allowed, is `src/i18n/banned-terms.json` (read by the AC30 test
and the message-file lint); the writing guide is `docs/VOICE.md`. Updated in voice: "way" and "link" removed (plain
English the copy needs: "Find another way", "share link"; graph meanings are covered by the other words), "edge" is
banned except "edge of the sidewalk", and the last five rows were added.

| Don't say | Say |
|---|---|
| segment, edge, node | street, path, part of the route, this corner |
| confidence, score, 0.72, coverage %, "78% known", tier, Tier 1 | Well checked / Partly checked / Not checked yet |
| OSM, OpenStreetMap (except the required credit link), Protomaps, PMTiles, Overture, NOAH, PAGASA | "the community map", "the flood map", "the weather service" (names inside credits only) |
| k-anonymity, suppression, aggregate, heatmap cell | "kept private", "hidden to protect people" |
| attribute, tag, metadata, sync, cache, payload | detail, saved on this phone, downloaded |
| kerb (British spelling) | curb |
| passability, traversable, "accessible" as a vague claim | fits you, blocked for you, avoids stairs |
| timestamps on the main screen ("Updated 4 min ago", "18:42") | "Just now" or nothing; exact times in More info |
| IDs (report #4512) | nothing; say where it is and what it is |
| ETA, POI, geofence, reroute | arrival, place, area, "Finding a new way" |
| danger, unsafe, risky area | the fact itself ("No lights recorded on this street") |
| safe, safer, safest, "safe to cross", "cross now" (except the Hatid gloss "safe-walk sharing") | the recorded fact ("Crossing with a traffic light"); route name "Easiest" |
| wheelchair-bound, suffers from, handicapped, "the blind", special needs, differently abled, "normal" people (banned everywhere, console included) | wheelchair user, persons with disabilities (PWD), blind walkers, describe the need |
| lift | elevator (one word for one thing; Philippine usage) |
| GPS, geolocation, coordinates, sync, algorithm, API | your location, saved on this phone, backed up |
| 8888 as an emergency number | "Call 911"; 8888 only on the Safety page, as the complaints hotline |

**Brand-name pattern.** Filipino feature names are brand names, kept untranslated (`translate="no"`), each with a short
English gloss.

| Name | Gloss |
|---|---|
| LANDAS | path (in the About text only; the wordmark stands alone) |
| Hatid | safe-walk sharing |
| Ligtas | night mode |
| Tagapagmapa | community mappers |

- First appearance on a screen: name, then the gloss. Two forms: stacked (name 16/600 over gloss 14/400 in
  `--ink-2`, as in the specimen's "Brand names" row) for menus, cards and settings; inline in parentheses for running
  text: "Share your walk with Hatid (safe-walk sharing)."
- Later on the same screen: the name alone ("Hatid on").
- Buttons keep the verb in English: "Share with Hatid", "Turn on Ligtas".
- Screen readers: the accessible name always includes the gloss ("Hatid: share this walk").
- Voice prompts say the name followed by the gloss the first time in a session ("Hatid, safe-walk sharing, is on.").
  The device voice test includes the four names; if the voice mispronounces one, the prompt table carries a respelling
  for speech only (for example "Hah-teed"), never shown on screen.

## 13. Performance budget (design-owned)

Target: a mid-range Android (4× CPU throttle, slow 4G) reaches a usable map in under 5 s first visit (AC26).

| Item | Budget | Notes |
|---|---|---|
| Fonts | ≤ 60 KB | one variable woff2, latin preloaded (34 KB), latin-ext on demand (19 KB); no italic in UI |
| Interface icons | ≤ 12 KB gzip | inline SVG sprite of the icons used, tree-shaken |
| Map sprite | ≤ 40 KB | SDF @1x + @2x, one colour, tinted in the style |
| Glyph PBFs | ≤ 300 KB total, cached once | only needed for the fallback path |
| CSS | ≤ 20 KB gzip | tokens + components; themes are variable swaps, no second stylesheet |
| Images in the shell | mascot only | no photos or background images; the only raster is the mascot render (one still per place, 1–4 KB AVIF; the PNG app icons are for the manifest only) |
| Mascot | ≤ 6 KB per still; ≤ 40 KB per loop, lazy | matte Blender render, one per theme, AVIF + WebP, PNG fallback; loops are frame strips stepped by CSS, loaded only when shown and motion is allowed; no animation runtime, no live 3D (section 15) |
| App icons (manifest) | 192 ≤ 20 KB, each 512 ≤ 60 KB | palette PNG from the render (rendered mascot: 7 KB, 31 KB, 24 KB); fine to precache |
| Effects | none | no `backdrop-filter`, no CSS blur, no SVG filters; no gradients in the interface (the mascot and the 2.5D brand icons are renders, not CSS); shadows on at most 6 floating elements |
| Map style | ≤ 45 layers | pedestrian layer ≤ 12 of them; theme changes via `setPaintProperty`, not a new style download |
| Motion | transform and opacity | except the 180 ms colour changes listed in section 8 |

## 14. Anti-slop commitments and checks

- One character only (the turtle, section 15), never decorative. No gradients outside the mascot and the 2.5D brand icons (section 6), no glass, no decorative texture (the weave is a data grammar, never wallpaper), no eyebrow labels, no
  all-caps, no emoji as icons, no hero-metric tiles, no card grids as page structure, no violet.
- One button family (primary, secondary, quiet, 911), one card style, one radius scale, one icon stroke.
- `impeccable detect` on the specimen: 0 blocking findings; 16 warnings "cramped padding" (rows separated by a
  hairline with 12 px padding, and sections with 48 px padding; judged false positives of the static check), 3
  advisories "nested cards" (route cards inside the bottom sheet: the sheet is a surface, not a card) and 1 advisory
  "assembled illustration" (the street drawing that stands in for MapLibre in the specimen only). The app's own screens
  are checked again in the polish stage against the real map.
- The design-taste-frontend gate was not run: it scores marketing pages (one section per screen, photographs, hero
  entrance) and does not fit an Operate-mode app. Its applicable rules (no violet, 44 px+ targets, copy rules) are in
  this document. If a public landing page is added later, it runs there.

## 15. Mascot and brand (brief §0.16)

> Rewritten for the matte render in rendered mascot (round 3, 2026-12-14), after the maintainer picked the Blender render over the
> round 2 vector drawing (`docs/DECISIONS.md`, 2026-12-13). Rounds 1 (flat) and 2 (layered vector) are superseded; the
> round 2 files that shipped are kept in `docs/brand/mascot/drafts-v2/superseded/`. Drafts, the final set and the
> measurements: `docs/brand/mascot/drafts-v3/index.html`; research: `docs/brand/mascot/README.md` (round 3).

**Who it is.** A sea turtle (*pawikan*), the walker's calm guide. Steady, patient, never in a hurry; it has made long
journeys and knows the way is easier when you go at your own pace. It speaks only through the app's plain words
and never jokes when something matters. It is a companion at the quiet moments (opening the app, learning it,
finding nothing, arriving), and it steps aside when the person is walking.

**The feeling to match.** The sleepy-cat character of Thocci: one chunky, rounded shape that reads from its outline
alone, almost no detail, tiny closed eyes, very still, small inside a lot of clean space, with one slow, small sign of
life. **Match that feeling, never its design:** no cat, no ears, none of its shapes, poses, layout or art. The turtle's
shape comes from green-turtle anatomy, its colours from our tokens. Our signs of life are a slow breath, a rare blink,
and, only while it sleeps, a small "z z z" (allowed by the maintainer's round 3 direction; drawn in CSS, not in the render).

**Style: soft matte 2.5D render.** One chubby, rounded turtle: a big soft dome shell with barely-there plate grooves
(faint, 5% darker, gone below about 96 px), a small round head, stubby flat paddle flippers, tiny closed eyes. A soft
matte finish (roughness 0.88, specular 0.12, a little sheen and subsurface, no clear coat), never a glossy toy. Volume
comes from **one light for everything**: a very large soft key from the upper left (warm white), a soft fill from the
right, a gentle cool rim from behind on the right, and a soft top light that shapes the contact shadow. The shadow
lives in the image's alpha (a Cycles shadow catcher), capped per theme so it never pools black, and works on any
ground.

**Method: scripted headless Blender 5.2** (`pipeline/brand/pawikan3_blender.py`, driven by
`pipeline/brand/build-mascot-v3.mjs`). Blender runs only headless with `--factory-startup` and the isolated profile
`BLENDER_USER_RESOURCES=data/build/blender-profile`; it never attaches to a running Blender. The model is rebuilt from
script on every run (a dome mesh, one metaball skin for head, neck, belly and shoulders, shaped mesh paddles, a curve
for the closed eye), rendered in Cycles on CPU, then cropped, faded at the edges and encoded with sharp. Raw renders
stay in `data/build/mascot-v3/` (gitignored); only encoded files are committed.

**The picks (approved, rendered mascot).** **B. Pahinga** is the character: resting, three-quarter view
from slightly above, head to the right, eyes closed. **D. Lakad** is the app-icon pose: B's body seen from above and
behind, heading up and to the right, no eyes. **C's chin-down head** is the sleeping loop's pose, on B's body.

**Theme variants.** Rasters cannot read CSS variables, so there is **one render per theme**, and the component picks
the file from the active theme (`light`, `dark`, `lowglare` = the night / low-glare theme). Colours in the render
(set in the script):

| Part | Light | Dark | Low glare |
|---|---|---|---|
| Shell | `#2F5E5C` (= `--pawikan`) | `#43706A` | `#436B66` |
| Skin (head, flippers) | `#5A8C85` | `#688F88` | `#66908A` |
| Closed eye | `#173130` | `#0E1A19` | `#0B1311` |
| Key light / rim tint | warm white / `#CBE6F0` | warm white / `#86BFD8` (weaker key) | warm `#F2D9A8` / `#6AA6C2` (no white) |
| Contact shadow peak alpha | 0.42 | 0.62 | 0.66 |

The dark render was tamed after the drafts (it read brighter and more saturated than light). The mascot never sits on
a tayum, achuete or luyang fill, and no mascot colour equals a state colour. Contrast of the shell against each theme's
ground stays at least 3:1 (WCAG 1.4.11, graphic): checked on the drafts page at 32 to 256 px.

**Files** (`src/ui/mascot/`, described for the player by `pawikan.json`):

| File | What | Sizes |
|---|---|---|
| `pawikan-rest-{theme}-{64,128,256}.{avif,webp}` | resting still (B), the default pose | 64, 128, 256 px; PNG fallback at 256 |
| `pawikan-heading-{theme}-{64,128,256,512}.{avif,webp}` | heading still (D), icon and logo pose | 64 to 512 px; PNG fallback at 512 |
| `pawikan-{breathe,sleep,blink,nod,lift}-{theme}-sprite.{avif,webp}` | loop frame strips, frames of 240 px side by side | one strip per loop per theme |
| `pawikan-16.svg` | the small drawing (16 to 24 px only), two-tone, themed by `--pw16-body` / `--pw16-shell` | vector |
| `pawikan.json` | manifest: themes, formats, sizes, frames, per-frame ms, repeat rules, reduced-motion rule | — |

**Delivery rules.**
- Stills: `<picture>` with an AVIF `source`, a WebP `source`, and an `<img>` whose `src` is the PNG fallback;
  `srcset` gives 1x and 2x (at 32 CSS px: 64 for both; at 48–64: 64 and 128; at 80–128: 128 and 256).
  Always set `width`, `height` and an empty `alt` (the words beside it carry the meaning).
- Loops are **lazy-loaded**: the still shows first; the strip is fetched only when the mascot is on screen, motion is
  allowed and the page is visible. If the strip is not ready, the still stays; nothing waits for it.
- A strip plays as a CSS `transform: translateX()` animation with `steps(n)` inside an `overflow: hidden` box: one
  decode, compositor-only movement, no script per frame. Animated WebP was measured and not chosen (table below).
- **No live 3D model.** Measured: the same turtle as a glTF binary, decimated to 8,000 triangles, is 144.7 KB (122.5 KB gzip), more than six times all of one theme's stills (22.6 KB AVIF), before a WebGL runtime such as three.js (not installed here, so not measured). The renders already show everything the mascot does; a live model would add
  a WebGL context and three.js for no visible gain on a phone. Revisit only for a hero moment that needs real rotation.

**The small drawing (16 to 24 px only).** Below 24 px a render turns to mud, so the favicon, notification icon and any
use at 16 to 23 px use `pawikan-16.svg`: D's outline traced from the render's own silhouette mask (so it is the same
turtle), simplified to smooth curves, two flat tones (body and shell top), no eyes, no grooves. Inline it so it takes the theme: `--pw16-body` / `--pw16-shell` are `#5A8C85` / `#2F5E5C` in light, `#86BCB2` / `#5A948B` in dark and low glare (as an `<img>` it shows the light tones). It is the only flat
mascot drawing allowed. At 24 px and up, use the renders (24 px uses the 64 px still).

**App icon, favicon and logo (made from the render).** The app icon is D's light render on a pale ground (radial
`#FAFBF7` to `#DDE3D6`), light theme always (launcher backgrounds are not ours to theme). The turtle is placed by its
smallest enclosing circle, shadow included, centred on the icon: 44% of the side in the "any" icon (22% corner
radius), 32% in the maskable icon (inside the 40% safe circle with a clear margin; the check fails above 35%), 38% in
the opaque 180 px Apple touch icon. The manifest's `monochrome` icon and Android's themed-icon layer are the small
drawing in one colour, its flippers and head cut free of the shell by a thin gap. Android adaptive layers (108 dp,
foreground without the contact shadow, turtle 62 dp across inside the 66 dp safe zone) are in
`docs/brand/logo/android/res/`. The favicon (`public/favicon.svg`, plus `favicon.ico` at 16/32/48) is the small
drawing with a dark-scheme variant. **The logo** is the heading mark plus the LANDAS wordmark in Atkinson
Hyperlegible Next ExtraBold (800), outlined, letter-spacing +0.02em, mark to the left at cap height × 1.4; the full
lockup adds the tagline **"Find a way that fits you"** in Medium, set to the wordmark's width, in `--ink-2`. Light,
dark, low-glare and one-colour versions, clear space (the cap height C on every side) and minimum sizes (210 px wide
with tagline, 24 px tall compact, 96 px wide one-colour compact): `docs/brand/logo/README.md`. All of it is rebuilt by
`node pipeline/brand/build-logo.mjs` from committed files.

**Splash.** Inline HTML and CSS in `index.html`, inside `#root`: the theme's ground at once, then after 400 ms the
resting turtle (104 × 63 CSS px, AVIF inline) and the wordmark fade in; three breaths, then still; reduced motion
shows it still. The app's first render replaces it. 9.5 KB raw, 6.4 KB gzip; measured with no delay to the app's
first render (`docs/brand/logo/splash-timing.json`).

**Budget** (replaces the vector budget; the mascot is now the only raster in the shell, see section 13):

| Asset | Budget | Measured (rendered mascot, light theme; other themes within ±15%) |
|---|---|---|
| Each still, per theme, AVIF at the size served | ≤ 6 KB up to 256 px, ≤ 10 KB at 512 | resting 64 / 128 / 256: 1.1 / 1.9 / 3.4 KB; heading 64 / 128 / 256 / 512: 1.4 / 2.3 / 4.3 / 8.2 KB |
| Each still, WebP | ≤ 12 KB up to 256 px, ≤ 30 KB at 512 | resting 1.4 / 3.1 / 6.7 KB; heading 2.2 / 4.7 / 10.1 / 24.3 KB |
| PNG fallback (largest size only) | ≤ 40 KB | resting 256: 7.3 to 7.7 KB; heading 512: 36.6 to 37.9 KB |
| All stills of one theme, AVIF | ≤ 30 KB | 22.6 KB |
| Each loop strip per theme, AVIF (lazy) | ≤ 40 KB | breathe 33.1, sleep 32.1, blink 11.9, nod 28.1, lift 33.3 KB |
| Each loop strip, WebP (lazy) | ≤ 60 KB | breathe 50.8, sleep 49.0, blink 14.1, nod 32.9, lift 54.2 KB |
| Decoded memory per loop | ≤ 3 MB; one loop loaded at a time | 0.9 MB (blink) to 2.7 MB (12 frames) |
| First paint of a mascot place | one still; no loop in the first-paint path | one still, 1.1 to 3.4 KB AVIF |
| Small drawing | ≤ 0.5 KB gzip | 739 B raw / 334 B gzip |
| Favicon | SVG ≤ 1 KB raw; ICO ≤ 4 KB | 706 B; 3.2 KB (16, 32, 48) |
| App icon PNGs (not precached; fetched once at install) | 192 any ≤ 12 KB, 512 any ≤ 45 KB, maskable 192 ≤ 10 KB / 512 ≤ 40 KB, Apple 180 ≤ 10 KB, monochrome ≤ 8 KB | 7.0, 34.8, 5.0, 23.5, 5.0, 2.9 KB |
| Logo SVGs (not in the app shell) | colour ≤ 32 KB (with tagline) / 24 KB (compact); one-colour ≤ 12 / 4 KB | 25.5–25.9 / 18.8–19.1 KB; 9.3 / 2.6 KB |
| Splash (inline in index.html) | ≤ 30 KB raw, no request, no script | 9.5 KB raw, 6.4 KB gzip |
| Loop playing cost | ≤ 5 ms main thread per 8 s at 4× CPU; no per-frame decode | 2 ms; 0 ms decode, 0 ms paint (below) |
| Live 3D model | not shipped | see "No live 3D model" above |
| Build time (dev PC, Cycles CPU) | — | stills 30 to 75 s each, loop frames 4.6 to 8.1 s each; the whole set about 25 minutes |

**Where it appears** (placement map):

| Place | Size | Pose and motion | Rule |
|---|---|---|---|
| App icon, favicon, notifications | 16–512 | heading, static; small drawing below 24 px | must pass a 16 px squint test |
| Splash and loading | 104 × 63 | resting; breathing | pure HTML/CSS in index.html; appears only after 400 ms; gone when the app renders; never held for show |
| Onboarding (each step) | 120 | awake (eye dot), blinks; a single nod when a step is done | one figure per screen; the step's words carry the meaning |
| Empty states (no saved places, no downloads, no reports nearby, no search match) | 80 | sleeping, small "z z z" | always next to one plain line and one action |
| "Why?" panels | 32 | resting, static | beside the first sentence; never in "More info" |
| Arrival ("You've arrived") | 96 | the gentle lift (head and body rise a little), 1.2 s, once | in the sheet after guidance ends |
| Offline, no signal, something failed | 80 | resting, calm, static | the copy says what to do; the turtle never looks worried or sad |
| About, credits | 48 | static | — |
| LGU console | 24 | static logo mark in the rail only | no character moments in the console |

**Out of the way during navigation.** The turtle never appears on the guidance screen, the pocket view, the map
(including markers and the location puck), any warning or problem alert, the report flow while walking, 911, or a
Hatid overdue state. It returns only after the walk ends. Reason: during a walk every pixel and every motion must
carry route information, and a character near an alert would soften it.

**Motion rules** (rendered frame loops, stepped by CSS; transform only, no animation runtime):

| Loop | Frames | Timing | Plays |
|---|---|---|---|
| Breathe (shell rises about 2.5%) | 12 | 4 s per breath, even steps | 3 breaths, then the still |
| Sleep (chin down, slower, deeper breath) + "z z z" | 12 | 5 s per breath; three small "z" (11 to 14 px, `--ink-3`), each fades in, drifts up 7 px and fades out over 6 s, started 1.2 s apart | while visible; stops when hidden |
| Blink (awake dot) | 4 | open → closing 120 ms, shut 40 ms, opening 60 ms, open 40 ms | hold open 6–10 s (random) between blinks, at most 3 per visit |
| Nod (head dips 9°) | 10 | 600 ms | once per event |
| Lift (the gentle reaction: head and body rise, then settle) | 12 | 1.2 s | once per event |

- **Never blocks or delays:** no animation gates a tap, a screen change or app start; all of them run alongside and
  can be cut at any frame (they end on the still). No sound with the mascot.
- **Reduced motion** (`prefers-reduced-motion: reduce` or the in-app setting): **the still only** (resting, or the
  sleeping pose's first frame for empty states, which keeps a static "z z z"), no loops, and the strips are never
  downloaded. Events swap nothing.
- **Pause rules:** all mascot animation stops when the page is hidden, on battery saver where the browser exposes it,
  and after its play limit; at most one animated mascot on screen.
- **CPU budget (mid-range Android, 4× CPU throttle):** compositor-only movement (no layout, no paint per frame), no
  script per frame, no dropped frames in a 10 s trace on the splash and empty states. Measured below.

Measured with `pipeline/brand/measure-mascot-loops.mjs` (the breathe loop at 120 CSS px, 390×844 at DPR 2, 4× CPU
throttle, 8 s, median of 3; raw numbers in `docs/brand/mascot/drafts-v3/final/loop-cost.json`): a still costs 2 ms of
main thread; a sprite strip (AVIF or WebP) also 2 ms, with 0 ms decode and 0 ms paint, because the strip is decoded
once and moved on the compositor; animated WebP also 2 ms of main thread but 15 ms of image decode and 2 ms of raster,
because it decodes every frame, and its files are 1.3 to 2.3 times bigger. Strips win. Their cost is memory (0.9 to
2.7 MB decoded), so only one loop is loaded at a time and it is released when its place leaves the screen. Reduced
motion was checked in Chromium on the drafts page: 17 running animations with motion allowed, 0 with
`prefers-reduced-motion: reduce` (`docs/brand/mascot/drafts-v3/final/reduced-motion.json`).

**Do and don't**

| Do | Don't |
|---|---|
| Keep it small, still most of the time, with lots of space around it | Use it as decoration, a pattern, a background or a sticker |
| Let the words carry the message; the turtle only sets the mood | Give it speech bubbles, jokes, puns or a catchphrase |
| Match the calm, sleepy, chunky *feeling* of Thocci's cat | Copy Thocci's design: a cat, its shapes, pose, layout or art |
| Use the matte render from one light, with its soft contact shadow | Go glossy: hard specular glare, bevels, outlines, sparkles, confetti, glow |
| Use the theme's own render; switch to the small drawing below 24 px | Recolour a render with CSS filters, or shrink a render to 16 px |
| Keep a calm face in every situation | Show it scared, sad, crying, sweating or angry, even on errors |
| Re-render from the script for any new pose | Paint over renders by hand, mix in another illustration style, stock or AI images |
| Stay out of navigation, alerts and emergencies | Put it on the map, in warnings, near 911 or near an overdue Hatid |
| Credit it as original LANDAS art under CC BY 4.0 | Use a kawaii look, a cartoon face with big eyes, or Philippine-flag props |

**Licence.** The mascot artwork (drafts, renders, loops, icons and the build scripts' output) is original LANDAS work,
licensed **CC BY 4.0** (https://creativecommons.org/licenses/by/4.0/). Attribution line: **"LANDAS pawikan mascot"
by the LANDAS project, licensed CC BY 4.0.** (Code stays AGPL; the art licence covers the images.)

## 16. Evidence

Specimen: `docs/design/specimen.html` (open over http; `?theme=light|dark|night`, `?expand=1`). Screenshots, all
taken with Playwright in Chromium and reviewed:

- Phone 360×800: `screen-360-light-map-home.png`, `screen-360-light-route-choice.png`, `screen-360-light-guidance.png`, `screen-360-light-route-why-open.png`,
  `screen-360-dark-map-home.png`, `screen-360-dark-route-choice.png`, `screen-360-night-guidance.png`,
  `screen-360-pocket.png`, `screen-360-light-expand30-route-choice.png`, `screen-360-light-expand30-guidance.png`,
  `specimen-360-text200-controls.png`.
- Desktop 1440×900: `specimen-1440-light-top.png`, `specimen-1440-light-controls.png`,
  `specimen-1440-light-screens.png`, `specimen-1440-dark-states.png`, `specimen-1440-dark-console.png`.

Fixes made after looking: header stopped covering content on phones (sticky only ≥ 768 px); the route sheet's primary
button was cut off by longer strings, so the list now scrolls and the button is pinned; the guidance card was a bright
blue slab at night, so it now uses `--guide-bg` per theme; the console rail glared in dark mode for the same reason;
search moved from the top of the phone screen into the sheet for one-handed reach. After the plain-and-uncluttered
rule: route cards cut to one reason plus time and distance, with "Why this route?" collapsed; every percentage, tier,
timestamp and data-source name removed from the phone mocks (a script over the mocks finds only the required
"© OpenStreetMap" credit link); console coverage keeps its number beside a plain label; the 30% expansion test now
pads with breakable words and holds at 360 px with no clipped string.

## 17. Decisions left to later tasks (owners named)

- The mascot is settled as a matte Blender render (rendered mascot, section 15). The logo and app icons are built from it (`docs/brand/logo/`). The `<Turtle>` player that
  plays the loops from `src/ui/mascot/pawikan.json` and the 2.5D brand renders build from sections 6 and
  15 and the assets in `src/ui/mascot/`; the flat glyphs are done.
- Exact haptic timings and prompt lead times are starting values; the persona walkthroughs with blind walkers confirm
  or change them (Review, after the guidance milestone).
- The `standards.json` limit values shown in profile settings come from the architect's OCR of the 2024 BP 344 IRR.
- The custom icon kit and the SDF sprite are drawn in the interface build from section 6's list.
