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
