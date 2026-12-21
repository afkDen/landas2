# Assets — landas2

> One row per shipped or reference asset: source → tool → output → size → licence. Rebuild commands run from the app
> root. The rendered mascot supersedes the vector version.

## Mascot (pawikan, matte render, rendered mascot)

Licence for every row: original LANDAS art, **CC BY 4.0**. Attribution: "LANDAS pawikan mascot" by the LANDAS project,
licensed CC BY 4.0. Rules: `DESIGN.md` §15; research and drafts: `docs/brand/mascot/README.md`.

| Asset | Source | Tool and command | Output | Size (raw / gzip) | Use |
|---|---|---|---|---|---|
| Resting pawikan stills (B, the character) | `pipeline/brand/pawikan3_blender.py` `--draft B` | Blender 5.2 headless, isolated profile, Cycles CPU 64 samples + denoise, 768 px; encoded by `node pipeline/brand/build-mascot-v3.mjs` (sharp) | `src/ui/mascot/pawikan-rest-{light,dark,lowglare}-{64,128,256}.{avif,webp}`, PNG at 256 | AVIF 1.1 / 1.9 / 3.4 KB; WebP 1.4 / 3.1 / 6.7 KB; PNG 7.3–7.7 KB | splash, empty states, onboarding, "Why?" (32), offline, About; the reduced-motion still |
| Heading pawikan stills (D, the icon pose) | same, `--draft D` | same, 1024 px | `src/ui/mascot/pawikan-heading-{theme}-{64,128,256,512}.{avif,webp}`, PNG at 512 | AVIF 1.4 / 2.3 / 4.3 / 8.2 KB; WebP 2.2 / 4.7 / 10.1 / 24.3 KB; PNG 36.6–37.9 KB | retired as the mark (2026-12-19); kept for illustration |
| Loop strips | same, `--draft B --loop {breathe,sleep,blink,nod,lift}` | same, 32 samples, 384 px frames, cropped to 240 px; one strip per loop per theme | `src/ui/mascot/pawikan-{loop}-{theme}-sprite.{avif,webp}` | AVIF 11.0–33.3 KB; WebP 13.5–54.3 KB each (decoded 0.9–2.7 MB) | lazy-loaded loops, stepped by CSS `steps()` (animation player) |
| Mascot manifest | `build-mascot-v3.mjs` | same | `src/ui/mascot/pawikan.json` | 1,867 B | files, sizes, frames, per-frame ms, repeat and reduced-motion rules for the animation player |
| Small drawing (16–24 px) | D render's figure and shell masks (`--mask`), ellipses fitted by image moments | same | `src/ui/mascot/pawikan-16.svg` | 739 B / 334 B | any mascot use below 24 px; themed by `--pw16-body` / `--pw16-shell` when inline; documented flat exception |
| Favicon | the v2 simple drawing, light and `prefers-color-scheme: dark` tones (hand-made) | `public/favicon.svg` by hand; `favicon.ico` rasterised from it by `node pipeline/brand/build-logo.mjs` (sharp) | `public/favicon.svg`, `public/favicon.ico` (16, 32, 48) | 541 B; 3.3 KB | browser tab |
| PWA and Apple icons | the vector mark (`public/icons/mark.svg`) on the cream `#FFF8E8` ground; one-colour drawing for monochrome | same (palette PNG, smallest lossless re-encode) | `public/icons/icon-{192,512}.png`, `icon-{192,512}-maskable.png`, `icon-monochrome-512.png`, `apple-touch-icon.png` | 8.6, 29.2 / 6.1, 19.6 / 3.2 / 6.7 KB | web app manifest, iOS home screen; not precached |
| Loop comparison and measurements | the strips above | same; `node pipeline/brand/measure-mascot-loops.mjs` (Playwright, 4× CPU throttle); `node pipeline/brand/shoot-drafts-v3.mjs` | `docs/brand/mascot/drafts-v3/final/` (`*-strip.png`, `*-light-animated.webp`, `numbers.json`, `loop-cost.json`, `reduced-motion.json`) | 400 KB total | evidence only, not shipped |
| Round 3 drafts and final page | `docs/brand/mascot/drafts-v3/index.html` | `node pipeline/brand/shoot-drafts-v3.mjs` | `docs/brand/mascot/drafts-v3/v3-{1440,390}-*.png` | — | evidence for visual review |
| Round 2 shipped files (superseded) | `pipeline/brand/pawikan-svg.mjs` | `build-mascot-v2.mjs` (now refuses without `--force`) | `docs/brand/mascot/drafts-v2/superseded/` | as recorded in vector mascot | record only |
| Round 2 vector drafts | `pawikan-svg.mjs` | `node pipeline/brand/build-drafts-v2.mjs` | `docs/brand/mascot/drafts-v2/vector/*.svg` | 0.7–3.6 KB each | drafts page only, not shipped |
| Round 2 Blender renders | `pipeline/brand/pawikan_blender.py` | Blender 5.2 headless, isolated profile, Cycles CPU 64 samples + denoise, 512 px, 12–15 s each (command at the top of the script) | `docs/brand/mascot/drafts-v2/render/r-{rest,icon}-{light,dark,lowglare}.png` | 158–173 KB each | drafts page and lighting reference only, not shipped |
| Drafts page screenshots | `docs/brand/mascot/drafts-v2/index.html` | `node pipeline/brand/shoot-drafts-v2.mjs` (own static server, Playwright) | `docs/brand/mascot/drafts-v2/v2-{1440,390}-*.png` | — | evidence for the maintainer |
| Round 1 (flat, superseded) | `docs/brand/mascot/build-mascot.mjs` | `node docs/brand/mascot/build-mascot.mjs` | `docs/brand/mascot/drafts/*.svg` | 0.5–1.6 KB each | record only |

## Logo, Android icon and splash

Licence: original LANDAS art, CC BY 4.0 (as the mascot). The mark is the vector v2 pawikan (`public/icons/mark.svg`). Wordmark
outlines from Fraunces 600 (the app's own woff2, instanced by `pipeline/brand/fraunces_instance.py`, fontTools); tagline from Atkinson
Hyperlegible Next Medium (pinned commit 7925f50f, hash-checked); both SIL OFL 1.1. Rules: `docs/brand/logo/README.md`.

| Asset | Source | Tool | Output | Size | Used in |
|---|---|---|---|---|---|
| Logo, colour (light, dark, low glare; with and without tagline) | vector mark inlined + outlined "Landas" wordmark and tagline | `node pipeline/brand/build-logo.mjs` (sharp, `pipeline/brand/logo-font.mjs`) | `docs/brand/logo/logo-{light,dark,lowglare}[-compact].svg` | 17.9 KB / 11.4 KB, all vector | About, README, LGU console rail, press |
| Logo, one colour | one-colour mark from `favicon.svg` + outlined type | same | `docs/brand/logo/logo-mono[-compact].svg`, `mark-mono.svg` | 13.6 / 6.9 / 1.0 KB | single-colour uses, print |
| Android adaptive icon | vector mark (foreground, no ground shadow, 62 dp circle), cream ground (background), one-colour drawing (monochrome, 60 dp) | same | `docs/brand/logo/android/res/mipmap-*/ic_launcher_{foreground,background,monochrome}.png`, `ic_launcher.png`, `mipmap-anydpi-v26/ic_launcher.xml` | xxxhdpi 13.0 / 0.3 / 2.1 / 8.8 KB | Android wrapper (copy `res/`) |
| Splash | vector mark + outlined wordmark, inline | same | `docs/brand/logo/splash-snippet.html` (written into `index.html` with the theme-color tags) | 11.2 KB raw, 4.4 KB gzip | first paint |
| Logo sheet and evidence | all of the above | `node pipeline/brand/build-logo-sheet.mjs`; `node pipeline/brand/shoot-logo.mjs` | `docs/brand/logo/index.html`, `shots/*.png`, `splash-timing.json`, `numbers.json` | — | evidence |

## Icon set

Licence: the drawings, flat glyphs, UI sprite and map sprites are original LANDAS work. The drawing engines that render
them are copies of kubai-line and kubai-duotone under the Kubai Icons License (source-available; terms and how they are
met in `docs/design/round2/icons/work/NOTICE.md`). The 2.5D brand masters will be CC BY 4.0 like the mascot.
Rules: `DESIGN.md` and `docs/design/round2/DIRECTION.md`; manifest `src/ui/icons/manifest.json`; specimen
`docs/design/round2/icons/specimen.html`. Rebuild: `node docs/design/round2/icons/build-icons.mjs` (the old
`node pipeline/brand/build-icons.mjs` forwards to it); screenshots: `node docs/design/round2/icons/shoot.mjs`; verify:
`node scripts/check-icons.mjs` and `src/ui/icons/icons.test.ts`. Tool: Node + Playwright Chromium (no Blender, no new
dependency).

| Asset | Source | Tool and command | Output | Size (raw / gzip) | Use |
|---|---|---|---|---|---|
| 85 line drawings (87 names with 2 aliases), 24 grid | `docs/design/round2/icons/work/line/icons.mjs` | `node docs/design/round2/icons/build-icons.mjs` | `src/ui/icons/glyphs/24/*.svg` (stroke 2), `glyphs/16/*.svg` (stroke 2.25) | max 900 B each gzip | UI icons, `currentColor`, sized in rem so they grow with text |
| 14 duotone drawings, 16 grid | `docs/design/round2/icons/work/duotone/icons.mjs` | same | sprite `id-<name>` | in the sprite | bottom bar and rail tabs, feature tiles, empty states |
| UI sprite | both families | same | `src/ui/icons/sprite.svg`: `i-` regular, `ib-` bold, `it-` two-tone, `id-` duotone; 275 symbols | 18.3 KB gzip (budget 20 KB) | one request; masks and theme variables work through the external reference |
| Icon manifest | same | same | `src/ui/icons/manifest.json` (version 2) | — | names, forms, aliases, map use, decal, empty-state objects, budgets, 2.5D master paths |
| Shell decal | `src/ui/icons/decals/shell-pattern.svg` | hand drawn | used as a CSS mask | — | once per hero card on Help out and Saved; never on map screens or behind text |
| 19 2.5D brand masters | each icon's round 2 line drawing (`docs/design/round2/icons/work/line/icons.mjs`, laid out at stroke 2.75 by the line engine) inflated into soft tubes, filled parts and a few listed parts as solid slabs, heads as spheres, on a family plate; rules in `pipeline/brand/icon-masters-def.mjs` | `node pipeline/brand/build-icon-masters.mjs` (Chromium samples the paths; Blender 5.2 headless, isolated profile, Cycles CPU 48 samples + denoise, 384 px, about 5 to 10 s an icon, one run per theme, 7 min 40 s for all three; sharp encodes) | `src/ui/icons/masters/{light,dark,night}/<id>-{96,192}.{webp,avif}`, `<id>-192.png` | per file max: WebP 2.8 / 5.9 KB, AVIF 1.7 / 3.2 KB, PNG 10.0 KB (budgets 3 / 7 / 2.5 / 4 / 14 KB); 1.2 MB for all 285 files, one 2-6 KB file per icon reaches a phone | brand placements at 32 px and up (profile choices, report hazard art in `src/reports/HazardArt.tsx`, mode cards, store and docs); flat glyphs stay at 16-24 px; not precached. Old and new side by side: `docs/evidence/redesign2/masters/` |
| Accessible names | manifest | added by hand in `messages/en.json` and `fil.json`, checked by `check-icons` | `messages/*.json` | one `app_icon_<name>_aria` key per icon | `aria-label` text |
| MapLibre sprite 1x | line drawings + map shapes in `docs/design/round2/icons/build-icons.mjs` | same (Chromium raster, 8x oversampled SDF, in-repo PNG writer) | `public/sprites/landas.png`, `.json` | 47.7 KB for 1x and 2x together (budget 50 KB) | 41 SDF images (new: lamp, tree, entrances, landmark, button to cross, beeps, lanes) + 3 flood hatch patterns |
| MapLibre sprite 2x | same | same | `public/sprites/landas@2x.png`, `@2x.json` | see 1x | retina |
| Specimen screenshots | `docs/design/round2/icons/specimen.html` | `node docs/design/round2/icons/shoot.mjs` | `docs/design/round2/icons/shots/*` | — | evidence (light and night, phone and desktop, 200% text, before and after) |

## Search test data

| Asset | Source | Tool and command | Output | Size | Use |
|---|---|---|---|---|---|
| Search fixture | national search build (OSM © OpenStreetMap contributors, ODbL; PSGC 2Q 2026, PSA), cut to the six z13 shards meeting 120.975,14.555–121.000,14.605 plus the national gazetteer | `cd pipeline && .venv/Scripts/python.exe -m search fixture` (after `python -m search build …`) | `tests/fixtures/search/gazetteer.json.gz`, `13-{6848,6849}-{3759,3760,3761}.json.gz`, `README.md` (attribution) | 474,634 B | unit tests (`src/search/*.test.ts`) and `@search` e2e; ODbL derived database |
| Shared normalisation cases | hand-written | — | `tests/fixtures/search/normalize-cases.json` | 1,077 B | Python and TypeScript key tests agree |
| Search evidence | `tests/e2e/search.spec.ts` | `E2E_DIST=… npx playwright test --grep @search` | `docs/evidence/search/*.png` (14) | — | evidence only, not shipped |

## Fonts and map glyphs

| Asset | Path | Source / licence | Size | How made |
|---|---|---|---|---|
| UI font, Latin | public/fonts/atkinson-hyperlegible-next-latin.woff2 | Braille Institute, OFL 1.1 (public/fonts/OFL.txt) | 34,112 B (sha256 e8154bbf…) | Google Fonts CSS2 v7 subset, variable 200–800; the hyphen also serves U+2010 and U+2011 (no line break after "I‑" in Filipino) |
| UI font, Latin Ext | public/fonts/atkinson-hyperlegible-next-latin-ext.woff2 | same | 19,092 B (sha256 7dae0c6c…) | same |
| Map glyphs | public/glyphs/Atkinson Hyperlegible Next {Regular,SemiBold,Italic}/{0-255,256-511,7680-7935,8192-8447}.pbf | OFL 1.1, from googlefonts repo @7925f50f | 12 files, 425,953 B raw / 76,807 B gzip | `node scripts/build-glyphs.mjs` (TinySDF 24 px, buffer 3, radius 8) |
