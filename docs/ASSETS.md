# Assets — landas2

> One row per shipped or reference asset: source → tool → output → size → licence. Rebuild commands run from the app
> root. The rendered mascot supersedes the vector version.

## Mascot (pawikan, 2.5D, vector mascot)

Licence for every row: original LANDAS art, **CC BY 4.0**. Attribution: "LANDAS pawikan mascot" by the LANDAS project,
licensed CC BY 4.0. Rules: `DESIGN.md` §15; research and drafts: `docs/brand/mascot/README.md`.

| Asset | Source | Tool and command | Output | Size (raw / gzip) | Use |
|---|---|---|---|---|---|
| Resting pawikan (character) | `pipeline/brand/pawikan-svg.mjs` `pahinga()` | Node, `node pipeline/brand/build-mascot-v2.mjs` | `src/ui/mascot/pawikan-rest.svg` | 3,436 B / 1,139 B | splash, empty states, onboarding, "Why?" (32), arrival; poses by group transforms |
| Heading pawikan (icon pose) | same, `lakad()` | same | `src/ui/mascot/pawikan-heading.svg` | 3,543 B / 1,129 B | app icon, logo mark, About |
| 16 px drawing | same, `small16()` | same | `src/ui/mascot/pawikan-16.svg` | 664 B / 368 B | any mascot use below 24 px; documented flat exception |
| Mascot tokens | same, `THEMES` | same | `src/ui/mascot/pawikan-tokens.css` | 1,436 B / 512 B | `--pw-*` per theme (light, dark/auto, night = low glare) |
| App icon source | same | same | `src/ui/mascot/app-icon.svg`, `app-icon-maskable.svg` | ~3.8 KB / ~1.2 KB each | sources for the PNGs below and for logo |
| Favicon | same, `small16({ plate: true })` | same | `public/favicon.svg` | 687 B / 379 B | browser tab |
| PWA icons | `app-icon*.svg` | same (rasterised in Chromium via Playwright) | `public/icons/icon-192.png`, `icon-512.png`, `icon-512-maskable.png` | 33 KB, 174 KB, 142 KB | web app manifest; currently precached by the service worker (logo: shrink or exclude) |
| Round 2 vector drafts | `pawikan-svg.mjs` | `node pipeline/brand/build-drafts-v2.mjs` | `docs/brand/mascot/drafts-v2/vector/*.svg` | 0.7–3.6 KB each | drafts page only, not shipped |
| Round 2 Blender renders | `pipeline/brand/pawikan_blender.py` | Blender 5.2 headless, isolated profile, Cycles CPU 64 samples + denoise, 512 px, 12–15 s each (command at the top of the script) | `docs/brand/mascot/drafts-v2/render/r-{rest,icon}-{light,dark,lowglare}.png` | 158–173 KB each | drafts page and lighting reference only, not shipped |
| Drafts page screenshots | `docs/brand/mascot/drafts-v2/index.html` | `node pipeline/brand/shoot-drafts-v2.mjs` (own static server, Playwright) | `docs/brand/mascot/drafts-v2/v2-{1440,390}-*.png` | — | evidence for the maintainer |
| Round 1 (flat, superseded) | `docs/brand/mascot/build-mascot.mjs` | `node docs/brand/mascot/build-mascot.mjs` | `docs/brand/mascot/drafts/*.svg` | 0.5–1.6 KB each | record only |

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
