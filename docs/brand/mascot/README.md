# Landas pawikan

![Idle, sleeping, thinking, explaining, success and empty](poses.png)

The cream path bends around the indigo shell and ends at a round waypoint. A jade brow and swept front flipper give the turtle its direction. The smaller favicon uses a wider path and a single eye so it reads at 16 px.

Import the named `Turtle` from `src/ui/Turtle.tsx`. It defaults to `state="idle"`, `size={96}` and `moving={true}`. Use one moving figure at most. Keep text alongside it, as the artwork is decorative and hidden from screen readers. Keep guidance and urgent alerts free of mascot art.

| State | Body language |
| --- | --- |
| idle | Level gaze, relaxed flippers |
| sleeping | Chin down, closed eyes, two sleep marks |
| thinking | Head tilted up toward bubbles |
| explaining | Open mouth, front flipper pointing down |
| success | Chin lifted, smiling eyes, spread flippers |
| empty | Head lowered to look down |

Success and explaining move the head once over 1.2 seconds. Other poses float three times over 12 seconds. Hidden pages pause the motion. Use `moving={false}` for still placements. Reduced motion, `html[data-motion="off"]` and `html[data-low-data]` each disable it. All poses use the same inline drawing and require no image fetch.

## Rebuild

Edit the artwork in `src/ui/Pawikan.tsx`. Run these commands from the app root with the locked dependencies installed.

```sh
node --import tsx pipeline/brand/build-turtle.mjs
node scripts/check-icons.mjs
```

The first command renders the idle pose to transparent `public/icons/mark.svg`, exports the full-colour install and Apple icons on cream, and builds the monochrome icon and both favicons from the small drawing. The second checks size, opacity and safe margins. Earlier build scripts can overwrite these icons with the previous design.

## Historical studies and renders

> **Archive only.** Do not run the build scripts below. They can overwrite the current icons. Use [Rebuild](#rebuild) above.

The following notes describe earlier designs. The inline drawing above replaces the sprite player and themed stills.

# The pawikan: LANDAS mascot

The original flat and layered vector studies are preserved below. Round 3 contains the approved renders.
Design rules: `DESIGN.md` §15 (mascot), §6 (icons), §13 (budget).

## Status

**Round 3 was the approved direction (rendered mascot, 2026-12-13).** The approved Blender render replaces the round 2 vector drawing: one chunky, rounded, matte turtle in the feel of the Thocci sleepy cat (feel only).
The final design uses **B. Pahinga** as the character, **D. Lakad** as the app-icon pose, and C's chin-down head for the
sleeping loop. Final assets are in `src/ui/mascot/` (stills, loop sprites, the small drawing, `pawikan.json`) and
`public/` (icons, favicon). Rounds 1 and 2 stay below as the record; the round 2 vector files that shipped are kept in
`drafts-v2/superseded/`.

- Round 3 drafts and final page: `drafts-v3/index.html` (open it over http from the app root, for example
  `python -m http.server` in `apps/landas2`, then `/docs/brand/mascot/drafts-v3/index.html`).
- Archived round 3 build: `node pipeline/brand/build-mascot-v3.mjs` (headless Blender renders, then encoding with sharp;
  `--encode` re-encodes from the render cache, `--resume` renders only what an interrupted run left out), `node pipeline/brand/measure-mascot-loops.mjs` (loop playing cost),
  `node pipeline/brand/shoot-drafts-v3.mjs` (screenshots). Drafts only: the Blender command at the top of
  `pipeline/brand/pawikan3_blender.py` and `python pipeline/brand/crop-drafts-v3.py`.

## Round 3 (matte render, rendered mascot)

### The feeling, in one sentence

What creates the Thocci feeling: one simple, heavy, rounded shape that reads from its outline alone, very still, small
inside a lot of quiet space, with tiny closed eyes and one slow, small sign of life, so it asks nothing of you. (From
the round 1 look, recorded below; the site was not opened again in round 3, and nothing was captured.) Copied:
nothing. The turtle's shape comes from green-turtle anatomy, its colours from our tokens, its light from round 2.

### What changed from round 2's render

| Round 2 render (R1) | Round 3 |
|---|---|
| Glossy vinyl look: coat on the plates, specular 0.35 | Matte: roughness 0.88, specular 0.12, a little sheen and subsurface, no coat |
| Seven raised plates that read as spots when small | None (A, C, D) or barely-there soft grooves (B), 5% darker, gone below about 96 px |
| Separate spheres for head, neck and flippers, with creases | One metaball skin (head, neck, belly, shoulders melt together) and shaped mesh paddles |
| Two eye arcs, the far one showing as a dot on the head's edge | One closed arc on the camera side; a tiny dot only when awake |
| Long thin fore-flippers | Stubby, flat paddles that widen to a rounded tip: the "sea" in the silhouette |
| Contact shadow could pool black | Shadow alpha capped per theme from a shadow-free coverage pass |

### Drafts (all from `pipeline/brand/pawikan3_blender.py`)

| Draft | One line | Verdict |
|---|---|---|
| A. Bilog | The chunkiest: tall dome, smallest head, plain shell, short paddles | The most blob-like; at 48 px the short paddles start to read as feet |
| **B. Pahinga** | Lower, wider dome, barely-there plate grooves, rounder head, longer flat paddles | **The pick (character).** The clearest sea turtle at 48 and 32 px |
| C. Tulog | Roundest dome, chin on the ground, flippers folded | The sleepiest, but could be any turtle; its head pose became the sleeping loop |
| **D. Lakad** | B from above and behind, heading up and to the right | **The pick (icon).** Refined after the pick: wider paddles, head pulled in |

Checks on the page: each draft at 192, 96, 48 and 32 px and as a one-colour outline at 48 on light, dark and low
glare; B beside an empty state, a "Why?" panel and a quiet corner presence with "z z z"; A and C in the empty state;
D as an app icon and on a home screen; B and D at map-marker size (a size check only). Screenshots:
`drafts-v3/v3-{1440,390}-*.png`.

Refinements after the pick (visual review): B's grooves softened (they read a little as drawn lines at 192 px), the dark
render tamed (it was brighter and more saturated than light), D's paddles widened and head pulled in (it read as an
egg at 48 px).

### Final set (rendered mascot, approved)

- **Stills**: one render per theme (light, dark, low glare) for the resting pose (B, 64/128/256 px) and the heading
  pose (D, 64 to 512 px), AVIF and WebP, PNG fallback at the largest size. AVIF 1.1 to 8.2 KB each.
- **Loops**: breathe (12 frames, 4 s), sleep (C's chin-down head on B, 12 frames, 5 s, "z z z" in CSS), blink (4),
  nod (10, 600 ms), lift (the gentle reaction, 12, 1.2 s); 240 px frames in one strip per loop per theme, stepped by
  CSS `steps()`. AVIF 11 to 33 KB each, lazy-loaded. Animated WebP was encoded and measured for comparison and lost
  (bigger, and it decodes every frame): `drafts-v3/final/loop-cost.json`.
- **Reduced motion**: the still only (checked in Chromium: `drafts-v3/final/reduced-motion.json`).
- **Small drawing** (16 to 24 px): six ellipses fitted by image moments to the D render's own shell and limb masks,
  with the head and paddles thickened to survive at 16 px and the tail dropped (a traced outline melted into a blob).
  334 B gzip. The favicon is the same drawing.
- **App icons**: D's light render on the pale ground, palette PNG: 192 7.1 KB, 512 31.2 KB, maskable 23.6 KB.
- **Live 3D**: measured and not used: a glTF of the same turtle (8,000 triangles) is 122.5 KB gzip before any WebGL
  runtime, more than six times all of one theme's stills.
- All numbers: `drafts-v3/final/numbers.json`; the page's "Final" section shows them. Screenshots:
  `drafts-v3/v3-{1440,390}-final*.png` and `v3-390-finalloops-{motion,reduced}.png`.

## Round 2 (2.5D, vector mascot)

### Research: what makes soft volume read at small sizes (all accessed 2026-12-13)

References were looked at for mood and technique only. Nothing was copied: no shapes, characters, poses or art from
Thocci or any commercial mascot or emoji set.

| Finding | Consequence for the pawikan | Source |
|---|---|---|
| Microsoft built the 3D look of its Fluent emoji in vector form from stacked "strictly linear and radial gradients", made reflections by blurring a drawn shape, and could not use blend modes or drop/inner shadows in the font format. Each emoji also has flat 2D and monochrome versions as fallbacks. | Soft volume does not need a renderer: a stack of linear and radial gradients carries it. Ship a flat fallback for the smallest uses. We replace blur with soft radial gradients (cheaper to paint). | [Microsoft Design, "Bringing new emoji to Windows 11", 2024-02-13](https://microsoft.design/articles/bringing-new-emoji-to-windows-11/) |
| The studio that modelled the 3D Fluent emoji started from Illustrator sketches "optimized for bold and striking silhouettes" and kept geometry simple. | Silhouette first, then volume. The pose was fixed in flat shapes (round 1, C) before any light was added. | [Tendril via School of Motion, "Eclectic, Colorful, and Heartfelt"](https://www.schoolofmotion.com/blog/eclectic-colorful-and-heartfelt) |
| Apple's app-icon guidance: light should come from just above centre, tilted slightly down; prefer top-to-bottom, light-to-dark gradients; avoid soft or feathered edges on foreground shapes; avoid large semi-transparent regions. | One light from the upper left for the whole set; gradients light at the top-left, darker at the lower right; the figure has crisp edges, and softness lives inside the shapes, not on the outline. | [Apple HIG, App icons](https://developer.apple.com/design/human-interface-guidelines/app-icons) |
| Microsoft's Windows app-icon guidance keeps layers flat and avoids gradients in high-contrast icons; GNOME designs at 128 but expects 64 and 32 px views, so fine detail is lost. | A separate, flatter small-size drawing is normal practice, not a compromise. Plates and highlights go below 24 px. | [Microsoft Learn, App icon design](https://learn.microsoft.com/windows/apps/design/iconography/app-icon-design), [GNOME HIG, App icons](https://developer.gnome.org/hig/guidelines/app-icons.html) |
| Practitioner notes on 2026 "soft 3D" icons: rounded shapes, gentle shadows, clay-like rendering; gradients get muddy when small unless the hues are close; the best ones show restraint and keep a strong foreground silhouette. | Analogous teal gradients only (no hue jumps inside the figure); value contrast between figure and ground does the work at small sizes; no gloss. | [ManyPixels, icon design trends 2026](https://www.manypixels.co/blog/post/the-key-trends-in-icon-design-in-2022) |
| Maskable (Android) icons keep the important part inside a circle of radius 40% of the icon width; the outer edge may be cropped. | The maskable icon puts the turtle inside that circle; the drafts page draws the circle to prove it. | [web.dev, Maskable icons](https://web.dev/articles/maskable-icon) |
| Duolingo found a slight quarter-turn to be the character's best angle (round 1 research). | Backs the maintainer's three-quarter view. | [Duolingo blog, "Reshaping Duo"](https://blog.duolingo.com/reshaping-duo/) |

**What makes soft volume read small, in short:** (1) a strong, simple silhouette with clear value contrast against
the ground; (2) one light direction, so the eye reads form at once; (3) close hues in the gradients, so they blend
instead of banding; (4) highlights large and soft, not small and sharp, so they survive downscaling; (5) the contact
shadow wide and short, so it grounds the figure without adding an outline; (6) below about 24 px, drop the volume and
switch to a two-tone drawing.

### Anatomy checked against the Philippine field guide

Read in full on 2026-12-13: Aragones, Navarro and Bobadilla, *Seafront Residences Pawikan Monitoring Guidebook*,
2022 ([PDF, UP IESM](https://iesm.science.upd.edu.ph/wp-content/uploads/2024/06/PawikanMonitoringGuidebook_Aragones_etal_2022.pdf)).

| Field-guide fact | In the drawing |
|---|---|
| Green turtle (*Chelonia mydas*): one pair of prefrontal scales, five central scales, four pairs of lateral scales, two claws on the fore-flippers, carapace grey-green to streaked brown and black; found throughout the Philippines. | Green-turtle proportions are the base: blunt rounded head, a few large plates (three central, two lateral a side, simplified from 5 + 4 + 4), grey-green teal shell. Claws and head scales are below the detail floor and left out. |
| Olive ridley (*Lepidochelys olivacea*): smaller, heart-shaped carapace, six or more pairs of lateral scales, olive or greyish-green; nests on many Philippine beaches including Bataan. | The rounder, softer shell of round 2 leans toward the olive ridley, which keeps the "pebble" calm without becoming a land tortoise. |
| Five of the seven species live in Philippine waters; the leatherback has no scales or claws. | A generic pawikan with hard plates, not a leatherback. |

### The drafts

All five keep round 1's calm: closed eyes or no eyes, no mouth, no big shiny eyes, lots of quiet space, one light.

| Draft | Method | One line | Verdict |
|---|---|---|---|
| R1. Pahinga, rendered | Blender 5.2 Cycles, headless | Resting, three-quarter from above, real soft light and a real contact shadow | The most solid; reads as a glossy vinyl toy; plates look like spots when small; one file per theme |
| **V1. Pahinga, drawn** | layered SVG | The same pose as gradients, one highlight, rim and shadow | **The pick.** Calm, quiet, themes itself, animatable, 1.1 KB |
| V2. Bato, drawn | layered SVG | The round pebble: taller dome, tucked head, two faint plates | The softest, but the tall dome drifts back toward a land tortoise |
| R2. Lakad, rendered | Blender 5.2 Cycles, headless | From above, heading up and to the right, for the app icon | Clear, but busy shine at 48 px and below |
| V3. Lakad, drawn | layered SVG | The same heading as vector, no eyes | Used for the app icon and as the logo mark for logo |

Starting points used: C's anatomy (long low shell, long fore-flippers, blunt head); B and E's sleepy roundness
(resting low, eyes closed, a rounder dome); A's heading for the icon. D stays dropped.

### Method comparison and why vector

Both were built from scripts and judged side by side on the drafts page at 128, 48 and 24 px on all three grounds.

| | Blender render | Layered vector |
|---|---|---|
| Look | Most solid; real soft shadow; a little glossy and toy-like | Calm; volume suggested, not simulated |
| Themes | 3 PNGs per pose | 1 SVG per pose, coloured by `--pw-*` tokens |
| Motion | Whole picture only; a blink needs new renders | Head, shell, flippers and bubbles move separately in CSS |
| Bytes | 158 to 173 KB per 512 px PNG (×3 themes) | 1.1 KB gzip per pose |
| Build time | 12 to 15 s per image (Cycles CPU, 64 samples, denoised, 512 px; about 15 s with start-up) | under 1 s for everything |
| Below 24 px | Plates become spots | Same; both switch to the 16 px drawing |

**Pick: V1 Pahinga as the character, V3 Lakad as the icon pose, both as layered vector.** The vector is calmer, which
is the maintainer's first ask ("keep the calm, sleepy, rounded feel"); it also meets the app's own rules where the raster
cannot: one file re-coloured per theme, crisp at every screen density, small enough for slow connections, and made of
named parts for the small breathing and blinking animations. The Blender script stays as the lighting reference and
for any big hero render later; vector gradients were tuned to match its key, rim and shadow.

### Size and context checks (all on the drafts page, with screenshots)

- Every draft at 192, 48, 32 and 16 px on light (`#ECEFE6`), dark (`#111715`) and low glare (`#0B0F17`), each with the
  16 px drawing beside it. Findings: all five read as a turtle at 32 and above; at 16 the full drawings become a
  blob, so the 16 px two-tone drawing (no plates, no eyes, thicker flippers) is used below 24 px.
- App icon at 512, the maskable version with the 40% safe circle drawn, and on a dark home-screen mock as a circle,
  a rounded square, 48, 32 and 16 (tab).
- Map-marker size (about 28 px on a 40 px plate) on light, dark and low glare map grounds: the heading drawing reads
  as a turtle. This is a size check only; §15 keeps the turtle off the map.
- Beside real UI: an empty state (80 px) and a "Why this route?" panel (32 px) in all three themes, using one inline
  file re-coloured by the theme, plus the Blender render in the same empty state for comparison.

Screenshots (Playwright, Chromium), 1440×900 and 390×844: `drafts-v2/v2-1440-*.png` and `drafts-v2/v2-390-*.png`
(top, drafts, compare, sizes, icon, marker, ui, full). Reviewed by eye; fixes made after looking: plates were toned
down (they read as polka dots), the rim light was thinned (it read as an outline), the dark shell lip was removed (it
read as a dark outline), the icon pose lost its eyes (they read as a frown), the maskable turtle was shrunk to sit
inside the safe circle, and the Blender shadow catcher's faint wide darkening was clipped (it showed a box edge).

### Final assets (from `pipeline/brand/build-mascot-v2.mjs`)

| File | Raw | Gzip |
|---|---|---|
| `src/ui/mascot/pawikan-rest.svg` | 3,436 B | 1,139 B |
| `src/ui/mascot/pawikan-heading.svg` | 3,543 B | 1,129 B |
| `src/ui/mascot/pawikan-16.svg` | 664 B | 368 B |
| `src/ui/mascot/pawikan-tokens.css` | 1,436 B | 512 B |
| `src/ui/mascot/app-icon.svg`, `app-icon-maskable.svg` | about 3.8 KB each | about 1.2 KB each |
| `public/favicon.svg` | 687 B | 379 B |
| `public/icons/icon-192.png` | 33 KB | — |
| `public/icons/icon-512.png`, `icon-512-maskable.png` | 174 KB, 142 KB | — |

The pick is vector, so no AVIF/WebP or @1x/@2x raster set is needed; the PNG icons exist only because the web app
manifest requires them.

## Round 1 (flat, superseded)

Round 1 was flat by design, following the old DESIGN §15. The maintainer rejected flat silhouettes after seeing it
and asked for 2.5D (§0.16, 2026-12-13). Its drafts live under `drafts/` as the record and as the geometry reference
round 2 started from. Drafts page: `drafts/index.html`. Archived round 1 build: `node docs/brand/mascot/build-mascot.mjs`.

### Starting points for round 2 (the sleepy, rounded feel)

Two drafts carry the feeling the maintainer likes most. A third supplies the anatomy.

1. **B. Pahinga (resting)** has the strongest sleepy feel. The turtle is settled low on a soft ground ellipse with its
   head resting forward and its eyes closed. It is very still, with one long calm line from tail to nose. This is the
   Thocci *mood* (a soft shape at rest, tiny closed eyes, a lot of quiet space) in a body that is clearly ours.
2. **E. Bato (pebble)** is the most rounded. It is one soft dome with a tucked head, closed eyes and no plates. It
   gives the "soft object you want to touch" quality that 2.5D volume will amplify. A pebble-round shell with a
   highlight is exactly what a modern 3D-style icon does well.
3. **C. Langoy, refined (the round 1 pick)** gives the truthful sea-turtle anatomy. It has a long, low, streamlined
   shell, one long front flipper and a blunt, rounded green-turtle head. It was the only flat draft that read
   unmistakably as a *sea* turtle at 16 px.

**Why the combination.** In flat side silhouette, B and E read as land tortoises: a domed shell on stubby legs. That
was their failure in round 1. A 2.5D three-quarter view fixes this. Volume and a slight top-down angle show the
flattened, streamlined carapace and the paddle flippers that make it a pawikan, which no flat side profile could.
Round 2 should therefore use **C's anatomy and proportions, posed and lit for B and E's sleepy roundness**. The default
should be a resting turtle seen in three-quarter from slightly above, eyes closed, settled on a soft contact shadow,
front flippers relaxed and visible.

**A. Lakad** is the reference for the three-quarter heading of the app icon ("heading up and to the right",
DESIGN §15). As a flat drawing it was busy: its seams read like a ball and its two eye arcs looked like goggles. In
2.5D, its angle with C's head and shell becomes the icon pose.

**D. Habi** should be dropped as a direction. Its woven tiles looked like a window grid, the symmetric top view felt
like a toy, and DESIGN §15 rules out a weave pattern on the shell. Keep one lesson from it: a top-leaning view stays
the easiest turtle to read at 16 px.

### Research log (all accessed 2026-12-13)

#### Anatomy, and the pawikan of the Philippines

| Finding | Consequence for the drawing | Source |
|---|---|---|
| Green turtle: a small, blunt head relative to the body, with one pair of prefrontal scales between the eyes and a serrated beak edge. The carapace has five scutes down the middle and four on each side. | The friendly default head is the green turtle's: small, blunt and rounded, not hooked. Plates are few and large. Three to five plates is an honest simplification of the 5 + 4 + 4 layout. | [NOAA Fisheries, green turtle](https://www.fisheries.noaa.gov/species/green-turtle) |
| Hawksbill: the head tapers to a point with a hawk-like beak; two pairs of prefrontal scales; overlapping scutes with serrated rear edges; four costal scutes a side. | No beak and no serrated shell edge: they read as sharp and stern, against the "no sharp corner" rule. | [NOAA Fisheries, hawksbill](https://www.fisheries.noaa.gov/species/hawksbill-turtle) |
| Olive ridley: the smallest of the three (about 60 to 75 cm, up to 45 kg); a heart-shaped, rounder carapace with 5 to 9 pairs of lateral scutes; olive to grey-green. | A rounder, more compact shell is truthful (it is the pebble of the three), and the olive and grey-green hue sits naturally with the `--pawikan` teal. | [NOAA Fisheries, olive ridley](https://www.fisheries.noaa.gov/species/olive-ridley-turtle) |
| The Philippines is home to five of the seven sea-turtle species (hawksbill, leatherback, loggerhead, green, olive ridley). | The mascot is a generic pawikan with green-turtle proportions, the most familiar to Filipino viewers. It is not a leatherback, which has no scutes. | [Inquirer, 2013](https://newsinfo.inquirer.net/372887/pawikans-survived-the-dinosaur-age-threatened-to-extinction-by-humans) |
| Morong, Bataan is the country's largest known olive ridley nesting beach. It is protected by former poachers turned *Bantay Pawikan* patrols, and hatchlings were still being released there in February 2026. | The calm, patient guide fits a real local story of care. The copy may mention it in "About"; the turtle itself carries no flags or props. | [GMA News, 2016](https://www.gmanetwork.com/news/scitech/science/557186/turtles-vulnerable-start-to-life-on-bataan-coast/story/), [Daily Tribune, 2026-02-24](https://tribune.net.ph/2026/02/24/aboitizpower-partners-release-336-olive-ridley-hatchlings-in-morong-bataan) |
| Identification rests on head scales, jaw form, the number of claws (most species have two) and the number and arrangement of scutes. Hard keratin scutes cover every species except the leatherback. | Claws and head scales are below the detail floor: leave them out. Scutes stay as a few soft plates, never outlined. | Wyneken, *The Anatomy of Sea Turtles*, NOAA TM NMFS-SEFSC-470, via [NOAA repository](https://repository.library.noaa.gov/view/noaa/4325/noaa_4325_DS1.pdf) (read as search excerpts only) |
| A Philippine field guide with a species key for marine turtles exists. | This is the local reference to check species details against in round 2. | [Aragones et al. 2022, Pawikan Monitoring Guidebook, UP IESM](https://iesm.science.upd.edu.ph/wp-content/uploads/2024/06/PawikanMonitoringGuidebook_Aragones_etal_2022.pdf) (found, not yet read in full) |

How round 1 applied this: the side profile is a streamlined, low carapace, not a domed tortoise shell. It has one long
front flipper (sea turtles swim with the fore-flippers), a small rear flipper, a blunt rounded head, three large plates
and a darker rim for the marginal scutes. There are no claws, no beak and no serrations.

#### Simple, friendly app characters (principles, not looks)

- **Silhouette first.** Duolingo's 2019 reshape of its owl made the overall outline the top priority, because good
  details cannot rescue a weak shape. The team settled on a slight quarter-turn as the character's best angle.
  [Duolingo blog, "Reshaping Duo"](https://blog.duolingo.com/reshaping-duo/). Applied: every draft was judged at 16 and
  32 px before 256. The quarter-turn finding backs the maintainer's three-quarter view for round 2.
- **Few basic shapes, repeated.** Duolingo's character guide builds head and body from one or two basic shapes each and
  repeats shapes across the design. [Duolingo design guidelines, characters](https://design.duolingo.com/illustration/characters).
  Applied: the turtle is ellipses and three soft paths (shell, flipper, flipper), and the plates echo the shell curve.
- **Simplify for every size.** Mailchimp's 2018 rebrand reduced Freddie's detail and strengthened the silhouette "to
  work at any size", next to a new wordmark. [Design Week, 2018](https://www.designweek.co.uk/issues/1-7-october-2018/mailchimp-rebrand-aims-to-unify-bran),
  [Creative Bloq](https://www.creativebloq.com/news/mailchimp-rebrand-does-away-with-script-wordmark). Applied: a
  separate 16 px hint drawing, and a one-colour version for the app icon. Round 2 needs the same: a simplified small-size
  render, because gradients and highlights turn to mud at 16 px.

#### The mood reference: Thocci (looked at once, 2026-12-13, https://trythocci.app/#desktop)

I looked once, at the desktop section only, for mood. I kept no capture of it.

**What makes the feeling:**
- One soft, dark, rounded shape, very still, resting on a pale cushion-like base.
- Tiny closed eyes, a few pixels wide: the character is *asleep*, so it asks nothing of you.
- One small sign of life near it, nothing more.
- Restraint all around: a light, airy, near-white panel with a lot of empty space, the character small in it and off to
  one side. The interface stays in charge.

**What I will not borrow:** any cat shape (ears, the blob-on-a-cushion pose, its proportions), its "z z z" (DESIGN §15
gives LANDAS three rising bubbles instead), its cushion, its colours, its layout or any of its art. The LANDAS turtle is
drawn from turtle anatomy and our own shape rules.

### Round 1 (flat, superseded): the drafts

All are hand-built SVG in a 96 grid. They use the `--pawikan-*` tokens with light-theme fallbacks, so they recolour per
theme when placed inline.

| Draft | One line | Verdict at real sizes |
|---|---|---|
| `drafts/a-lakad.svg` | Top view, slightly turned, heading up and right; five plates; closed eyes | Unbalanced; the seams read as a ball and the eyes as goggles; a splat at 16 px |
| `drafts/b-pahinga.svg` | Side view, resting low on the ground, head down, eyes closed; three plates | The sleepiest, but reads as a tortoise in flat profile |
| `drafts/c-langoy.svg` | Side view, gliding up and forward, one long front flipper, dot eye | The only clear *sea* turtle at 16 px; calm glide; **round 1 pick** |
| `drafts/d-habi.svg` | Top view, symmetric, rounded-square shell with four basket-weave plates, dot eyes | Very readable at 16 px, but toy-like; the weave looks like a window; against §15 |
| `drafts/e-bato.svg` | Tall pebble dome, plain shell, tucked head, closed eyes | The roundest and softest; tortoise or snail read in flat profile |

**Round 1 refinement of C** (`drafts/c-refined.svg`, built by `build-mascot.mjs`). Changes:
- A longer, lower carapace and a smoother rounded tail end, with no corner anywhere.
- The neck was raised and slimmed after the first render showed a lump under the throat.
- The marginal rim is kept as a darker band below the plates.
- The figure is optically centred in the 96 box, and the classes are prefixed `pw-` with no ids, so several copies can
  sit inline on one page.

Extras:
- `c-refined-16.svg`: a 16 px hint with no eyes or plates, and a thicker head and flippers.
- `c-refined-mono.svg`: one colour, with the seams and eye cut out by a mask. It is used for the app-icon idea, fixed as
  `#FAFBF7` on `#2F5E5C` and not themed.
- `poses-round1/`: idle, sleeping, thinking, explaining, success and empty. Each is the same drawing with head, flipper
  and body tilt changed about fixed pivots, plus three bubbles where §15 asks for them. The first render had two faults,
  both fixed: "explaining" looked like a leg pointing down, so the flipper now reaches forward, and the success smile
  read as teeth, so it is now a shorter arc.

**How round 1 met §0.16, and where it now falls short:**

| §0.16 point | Round 1 |
|---|---|
| Sea turtle, calm guide | Met. Green-turtle anatomy, a slow glide, no hurry. |
| Thocci feeling, not its design | Met for mood (stillness, closed eyes, bubbles as the one sign of life). Nothing of its shapes or art. |
| **2.5D, not flat** (added after round 1) | **Not met.** Round 1 is flat by design (the old §15 asked for flat). Round 2 answers this. |
| Rounded, soft, neat, readable tiny, never childish | Met. No big eyes, no blush; checked at 16, 32 and 48 on light, dark and low glare. |
| Where it appears | Tested in an empty state (80 px) and a "Why?" panel (32 px) with specimen tokens and font. The map-marker size was tested only as a size check: §15 keeps the turtle off the map. |
| Small, slow, calm animation | Prepared, not animated: named groups (`pw-body`, `pw-head`, `pw-flip-front`, `pw-flip-back`, `pw-bubbles`) with fixed pivots. |
| Process: research, drafts, look, pick, refine | Done for round 1. Round 2 repeats it in 2.5D. |

### Screenshots (Playwright, Chromium)

1440×900: `drafts/round1-1440-top.png`, `round1-1440-pick.png`, `round1-1440-pick-grounds.png`,
`round1-1440-poses.png`, `round1-1440-full.png`.
360×800: `drafts/round1-360-top.png`, `round1-360-pick.png`, `round1-360-pick-grounds.png`, `round1-360-poses.png`,
`round1-360-full.png`.

### Sizes (bytes, raw / gzip -9)

The five drafts are 836 to 1,160 raw and 469 to 516 gzip each. `c-refined.svg` is 1,283 / 656. The six poses are
1,292 to 1,600 raw and 653 to 755 gzip each, 1,069 gzip all together, well inside §15's budget of 4 KB per pose and
20 KB in total.

### Notes for round 2

- DESIGN §15 still says "two flat tones at most… no gradients, shadows, highlights or outlines" and "one flat
  silhouette". That now contradicts the brief and needs rewriting before round 2: gradient stops per theme, highlight and
  rim tokens, and a contact-shadow token.
- The 4 KB per pose budget holds for layered vector 2.5D, using linear and radial gradients with no filters. A rendered
  raster from Blender would need a new budget, and dark and low-glare versions rendered separately, because bitmaps
  cannot take the theme tokens.
- Keep a separate small-size drawing. Gradients and highlights do not survive 16 px, so the favicon and notification
  icon stay a simplified two-tone form, which the brief's "readable at tiny sizes" requires.

## Licence

The mascot artwork (all drafts, refinements, poses, masters and icons in this folder, `src/ui/mascot/` and the
PNG icons in `public/icons/`) is original LANDAS work, licensed **CC BY 4.0**
(https://creativecommons.org/licenses/by/4.0/).

Attribution line: **"LANDAS pawikan mascot" by the LANDAS project, licensed CC BY 4.0.**
