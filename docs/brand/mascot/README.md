# The pawikan: LANDAS mascot

Task mascot sketches (mascot research and drafts). Art direction: `SPEC.md` §0.16. Design rules: `DESIGN.md` §15, §6, §2.

## Status

**Round 1 is flat and superseded.** On 2026-12-13, after seeing these drafts, the maintainer changed §0.16 to **2.5D, not
flat**. They want soft volume like a modern 3D-style icon, with gentle gradients, a soft highlight on the shell and head,
subtle shading and rim light, a soft contact shadow, and a friendly three-quarter view with some depth. Flat
single-colour silhouettes are rejected. The maintainer likes the calm, sleepy, rounded feel of round 1 and wants to keep it.

Nothing from round 1 ships. `src/ui/mascot/turtle.svg` has not been made. The round 1 pick and its poses live under
`drafts/` as the record and as a geometry reference for round 2, which is a new task.

- Drafts page: `drafts/index.html`. Open it over http from the app root (it fetches the SVG files), for example
  `python -m http.server` in `apps/landas2`, then `/docs/brand/mascot/drafts/index.html`.
- Rebuild the round 1 refinement: `node docs/brand/mascot/build-mascot.mjs`, run from `apps/landas2`.

## Starting points for round 2 (the sleepy, rounded feel)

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

## Research log (all accessed 2026-12-13)

### Anatomy, and the pawikan of the Philippines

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

### Simple, friendly app characters (principles, not looks)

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

### The mood reference: Thocci (looked at once, 2026-12-13, https://trythocci.app/#desktop)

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

## Round 1 (flat, superseded): the drafts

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

## Screenshots (Playwright, Chromium)

1440×900: `drafts/round1-1440-top.png`, `round1-1440-pick.png`, `round1-1440-pick-grounds.png`,
`round1-1440-poses.png`, `round1-1440-full.png`.
360×800: `drafts/round1-360-top.png`, `round1-360-pick.png`, `round1-360-pick-grounds.png`, `round1-360-poses.png`,
`round1-360-full.png`.

## Sizes (bytes, raw / gzip -9)

The five drafts are 836 to 1,160 raw and 469 to 516 gzip each. `c-refined.svg` is 1,283 / 656. The six poses are
1,292 to 1,600 raw and 653 to 755 gzip each, 1,069 gzip all together, well inside §15's budget of 4 KB per pose and
20 KB in total.

## Notes for round 2

- DESIGN §15 still says "two flat tones at most… no gradients, shadows, highlights or outlines" and "one flat
  silhouette". That now contradicts the brief and needs rewriting before round 2: gradient stops per theme, highlight and
  rim tokens, and a contact-shadow token.
- The 4 KB per pose budget holds for layered vector 2.5D, using linear and radial gradients with no filters. A rendered
  raster from Blender would need a new budget, and dark and low-glare versions rendered separately, because bitmaps
  cannot take the theme tokens.
- Keep a separate small-size drawing. Gradients and highlights do not survive 16 px, so the favicon and notification
  icon stay a simplified two-tone form, which the brief's "readable at tiny sizes" requires.

## Licence

The mascot artwork (all drafts, refinements and poses in this folder) is original LANDAS work, licensed
**CC BY 4.0** (https://creativecommons.org/licenses/by/4.0/).

Attribution line: **"LANDAS pawikan mascot" by the LANDAS project, licensed CC BY 4.0.**

DESIGN §15 still says "CC BY-SA 4.0 or CC0". It should be updated to match.
