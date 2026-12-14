# Assets — landas2

> One row per shipped or reference asset: source → tool → output → size → licence. Rebuild commands run from the app
> root. The rendered mascot supersedes the vector version.

## Mascot (pawikan, matte render, rendered mascot)

Licence for every row: original LANDAS art, **CC BY 4.0**. Attribution: "LANDAS pawikan mascot" by the LANDAS project,
licensed CC BY 4.0. Rules: `DESIGN.md` §15; research and drafts: `docs/brand/mascot/README.md`.

| Asset | Source | Tool and command | Output | Size (raw / gzip) | Use |
|---|---|---|---|---|---|
| Resting pawikan stills (B, the character) | `pipeline/brand/pawikan3_blender.py` `--draft B` | Blender 5.2 headless, isolated profile, Cycles CPU 64 samples + denoise, 768 px; encoded by `node pipeline/brand/build-mascot-v3.mjs` (sharp) | `src/ui/mascot/pawikan-rest-{light,dark,lowglare}-{64,128,256}.{avif,webp}`, PNG at 256 | AVIF 1.1 / 1.9 / 3.4 KB; WebP 1.4 / 3.1 / 6.7 KB; PNG 7.3–7.7 KB | splash, empty states, onboarding, "Why?" (32), offline, About; the reduced-motion still |
| Heading pawikan stills (D, the icon pose) | same, `--draft D` | same, 1024 px | `src/ui/mascot/pawikan-heading-{theme}-{64,128,256,512}.{avif,webp}`, PNG at 512 | AVIF 1.4 / 2.3 / 4.3 / 8.2 KB; WebP 2.2 / 4.7 / 10.1 / 24.3 KB; PNG 36.6–37.9 KB | app icon source, logo mark |
| Loop strips | same, `--draft B --loop {breathe,sleep,blink,nod,lift}` | same, 32 samples, 384 px frames, cropped to 240 px; one strip per loop per theme | `src/ui/mascot/pawikan-{loop}-{theme}-sprite.{avif,webp}` | AVIF 11.0–33.3 KB; WebP 13.5–54.3 KB each (decoded 0.9–2.7 MB) | lazy-loaded loops, stepped by CSS `steps()` (animation player) |
| Mascot manifest | `build-mascot-v3.mjs` | same | `src/ui/mascot/pawikan.json` | 1,867 B | files, sizes, frames, per-frame ms, repeat and reduced-motion rules for the animation player |
| Small drawing (16–24 px) | D render's figure and shell masks (`--mask`), ellipses fitted by image moments | same | `src/ui/mascot/pawikan-16.svg` | 739 B / 334 B | any mascot use below 24 px; themed by `--pw16-body` / `--pw16-shell` when inline; documented flat exception |
| Favicon | the small drawing (`src/ui/mascot/pawikan-16.svg`), light and `prefers-color-scheme: dark` tones | `node pipeline/brand/build-logo.mjs` (sharp) | `public/favicon.svg`, `public/favicon.ico` (16, 32, 48) | 706 B; 3.2 KB | browser tab |
| PWA and Apple icons | heading render (`pawikan-heading-light-512.png`) on the pale ground; one-colour drawing for monochrome | same (palette PNG, smallest lossless re-encode) | `public/icons/icon-{192,512}.png`, `icon-{192,512}-maskable.png`, `icon-monochrome-512.png`, `apple-touch-icon.png` | 7.0, 34.8 / 5.0, 23.5 / 2.9 / 5.0 KB | web app manifest, iOS home screen; not precached |
| Loop comparison and measurements | the strips above | same; `node pipeline/brand/measure-mascot-loops.mjs` (Playwright, 4× CPU throttle); `node pipeline/brand/shoot-drafts-v3.mjs` | `docs/brand/mascot/drafts-v3/final/` (`*-strip.png`, `*-light-animated.webp`, `numbers.json`, `loop-cost.json`, `reduced-motion.json`) | 400 KB total | evidence only, not shipped |
| Round 3 drafts and final page | `docs/brand/mascot/drafts-v3/index.html` | `node pipeline/brand/shoot-drafts-v3.mjs` | `docs/brand/mascot/drafts-v3/v3-{1440,390}-*.png` | — | evidence for visual review |
| Round 2 shipped files (superseded) | `pipeline/brand/pawikan-svg.mjs` | `build-mascot-v2.mjs` (now refuses without `--force`) | `docs/brand/mascot/drafts-v2/superseded/` | as recorded in vector mascot | record only |
| Round 2 vector drafts | `pawikan-svg.mjs` | `node pipeline/brand/build-drafts-v2.mjs` | `docs/brand/mascot/drafts-v2/vector/*.svg` | 0.7–3.6 KB each | drafts page only, not shipped |
| Round 2 Blender renders | `pipeline/brand/pawikan_blender.py` | Blender 5.2 headless, isolated profile, Cycles CPU 64 samples + denoise, 512 px, 12–15 s each (command at the top of the script) | `docs/brand/mascot/drafts-v2/render/r-{rest,icon}-{light,dark,lowglare}.png` | 158–173 KB each | drafts page and lighting reference only, not shipped |
| Drafts page screenshots | `docs/brand/mascot/drafts-v2/index.html` | `node pipeline/brand/shoot-drafts-v2.mjs` (own static server, Playwright) | `docs/brand/mascot/drafts-v2/v2-{1440,390}-*.png` | — | evidence for the maintainer |
| Round 1 (flat, superseded) | `docs/brand/mascot/build-mascot.mjs` | `node docs/brand/mascot/build-mascot.mjs` | `docs/brand/mascot/drafts/*.svg` | 0.5–1.6 KB each | record only |

## Logo, Android icon and splash

Licence: original LANDAS art, CC BY 4.0 (as the mascot). Wordmark outlines from Atkinson Hyperlegible Next (SIL OFL 1.1),
pinned commit 7925f50f, hash-checked. Rules: `docs/brand/logo/README.md`.

| Asset | Source | Tool | Output | Size | Used in |
|---|---|---|---|---|---|
| Logo, colour (light, dark, low glare; with and without tagline) | heading render + outlined wordmark and tagline | `node pipeline/brand/build-logo.mjs` (sharp, `pipeline/brand/logo-font.mjs`) | `docs/brand/logo/logo-{light,dark,lowglare}[-compact].svg` | 25.5–25.9 KB / 18.8–19.1 KB (WebP mark inside) | About, README, LGU console rail, press |
| Logo, one colour | small drawing + outlined type | same | `docs/brand/logo/logo-mono[-compact].svg`, `mark-mono.svg` | 9.3 / 2.6 / 0.9 KB | single-colour uses, print |
| Android adaptive icon | heading render (foreground, no shadow), pale ground (background), one-colour drawing (monochrome) | same | `docs/brand/logo/android/res/mipmap-*/ic_launcher_{foreground,background,monochrome}.png`, `ic_launcher.png`, `mipmap-anydpi-v26/ic_launcher.xml` | xxxhdpi 6.4 / 16.4 / 1.9 / 7.0 KB | Android wrapper (copy `res/`) |
| Splash | resting render (AVIF 2x, inline) + outlined wordmark | same | `docs/brand/logo/splash-snippet.html` (pasted into `index.html`) | 9.5 KB raw, 6.4 KB gzip | first paint |
| Logo sheet and evidence | all of the above | `node pipeline/brand/build-logo-sheet.mjs`; `node pipeline/brand/shoot-logo.mjs` | `docs/brand/logo/index.html`, `shots/*.png`, `splash-timing.json`, `numbers.json` | — | evidence |

## Icon set

Licence: flat glyphs and map sprites **CC0 1.0**; the 2.5D brand masters will be CC BY 4.0 like the mascot.
Rules: `DESIGN.md` §6; manifest `src/ui/icons/manifest.json`; contact sheet `docs/brand/icons/index.html`; map test
`docs/brand/icons/map-test.html`. Rebuild: `node pipeline/brand/build-icons.mjs`; screenshots:
`node pipeline/brand/shoot-icons.mjs`; verify: `node scripts/check-icons.mjs`. Tool: Node + Playwright Chromium (no
Blender, no new dependency).

| Asset | Source | Tool and command | Output | Size (raw / gzip) | Use |
|---|---|---|---|---|---|
| 67 flat glyphs, 24 px master | `pipeline/brand/icons-def.mjs` | `node pipeline/brand/build-icons.mjs` | `src/ui/icons/glyphs/24/*.svg` | 0.2–0.5 KB / max 258 B each | UI at 20–32 px, `currentColor` |
| 67 flat glyphs, 16 px master | same drawing, stroke 2.4, `x16` parts dropped | same | `src/ui/icons/glyphs/16/*.svg` | similar | UI at 16–19 px |
| UI sprite | same | same | `src/ui/icons/sprite.svg` (`i-<id>`, `i16-<id>`) | ~37.8 KB / ~3.9 KB | inline sprite; tree-shake to the icons a screen uses (budget 12 KB gzip) |
| Icon manifest | same | same | `src/ui/icons/manifest.json` | — | ids, groups, name keys, map use, 2.5D status (19 "pending-round-3" for icon masters) |
| Accessible names | same | same (rewrites only `app_icon_*_aria` keys) | `messages/en.json` | 67 keys | `aria-label` text |
| MapLibre sprite 1x | same + map shapes in `build-icons.mjs` | same (Chromium raster, 8x oversampled SDF, in-repo PNG writer) | `public/sprites/landas.png`, `.json` | 9.7 KB + 2.7 KB | 32 SDF images + 3 flood hatch patterns |
| MapLibre sprite 2x | same | same | `public/sprites/landas@2x.png`, `@2x.json` | 22.6 KB + 2.8 KB | retina |
| Contact sheet and map screenshots | `docs/brand/icons/index.html`, `map-test.html` | `node pipeline/brand/shoot-icons.mjs` | `docs/brand/icons/shots/*.png` | — | evidence (light, dark, night; 1280 and 390) |

## Search test data

| Asset | Source | Tool and command | Output | Size | Use |
|---|---|---|---|---|---|
| Search fixture | national search build (OSM © OpenStreetMap contributors, ODbL; PSGC 2Q 2026, PSA), cut to the six z13 shards meeting 120.975,14.555–121.000,14.605 plus the national gazetteer | `cd pipeline && .venv/Scripts/python.exe -m search fixture` (after `python -m search build …`) | `tests/fixtures/search/gazetteer.json.gz`, `13-{6848,6849}-{3759,3760,3761}.json.gz`, `README.md` (attribution) | 474,634 B | unit tests (`src/search/*.test.ts`) and `@search` e2e; ODbL derived database |
| Shared normalisation cases | hand-written | — | `tests/fixtures/search/normalize-cases.json` | 1,077 B | Python and TypeScript key tests agree |
| Search evidence | `tests/e2e/search.spec.ts` | `E2E_DIST=… npx playwright test --grep @search` | `docs/evidence/search/*.png` (14) | — | evidence only, not shipped |

## Fonts and map glyphs

| Asset | Path | Source / licence | Size | How made |
|---|---|---|---|---|
| UI font, Latin | public/fonts/atkinson-hyperlegible-next-latin.woff2 | Braille Institute, OFL 1.1 (public/fonts/OFL.txt) | 33,996 B (sha256 18b2a1a3…) | Google Fonts CSS2 v7 subset, variable 200–800 |
| UI font, Latin Ext | public/fonts/atkinson-hyperlegible-next-latin-ext.woff2 | same | 19,092 B (sha256 7dae0c6c…) | same |
| Map glyphs | public/glyphs/Atkinson Hyperlegible Next {Regular,SemiBold,Italic}/{0-255,256-511,7680-7935,8192-8447}.pbf | OFL 1.1, from googlefonts repo @7925f50f | 12 files, 425,953 B raw / 76,807 B gzip | `node scripts/build-glyphs.mjs` (TinySDF 24 px, buffer 3, radius 8) |
