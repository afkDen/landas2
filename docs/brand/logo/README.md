# Landas logo, app icons, favicon and splash

Everything here is built by script from files in the repository, so it can be rebuilt on any machine without
Blender:

```bash
python pipeline/brand/fraunces_instance.py  # once: Fraunces 600 from the app's woff2 (needs fontTools and brotli)
node pipeline/brand/build-logo.mjs          # logo SVGs, app icons, Android layers, favicon.ico, splash, numbers.json
node pipeline/brand/build-logo-sheet.mjs    # index.html, the sheet with every output at real sizes
node pipeline/brand/shoot-logo.mjs          # screenshots in shots/ and the splash timing test (own server on port 3102)
node scripts/check-icons.mjs                # the contract: sizes, budgets, safe zones, outlined text, splash rules
```

`build-logo.mjs` writes `public/icons/*.png`, `public/favicon.ico` and, in `index.html`, only the splash style, the
splash markup inside `#root` and the two theme-color tags. It reads `public/icons/mark.svg` and `public/favicon.svg`
and never writes them.

Open `index.html` in this folder (through any static server) to see every output on the light, dark and low-glare
grounds, the safe zones drawn over the icons, the favicon in a browser tab, and the measured sizes. Screenshots of
that page at 1440 and 390 px wide are in `shots/`.

## The parts

| Part | What it is | Source |
|---|---|---|
| Mark (colour) | The vector v2 pawikan, the same drawing as the app header (`src/ui/Pawikan.tsx`) | `public/icons/mark.svg` |
| Mark (one colour, 16 to 24 px) | The simple drawing; in one colour the flippers and head are cut free of the shell by a thin gap, and the trail and eye are knocked out | `public/favicon.svg` |
| Wordmark | "Landas" in Fraunces 600, tracking -0.02em, outlined to paths | `public/fonts/fraunces-latin-wght.woff2`, instanced at wght 600 |
| Tagline | "Find a way that fits you" in Atkinson Hyperlegible Next Medium (500), set to the wordmark's width (0.32 × its size), in `--ink-2` | font below |

The round 3 render is retired as a mark (see `docs/DECISIONS.md`, 2026-12-19). It stays the mascot's look in the
stills and the 2.5D icon masters.

**Fonts.** Fraunces is the app's own display face: `pipeline/brand/fraunces_instance.py` instances the shipped
variable woff2 at wght 600 with fontTools and saves `data/build/fonts/fraunces-600.ttf` (not committed), so the
wordmark has exactly the outlines of the in-app headings. Licence: SIL Open Font License 1.1 (Undercase Type).
Atkinson Hyperlegible Next, static TTFs from `googlefonts/atkinson-hyperlegible-next` at commit
`7925f50f649b3813257faf2f4c0b381011f434f1` (2025-02-21), checked against their git blob hashes
(Medium `2136809d…`). Licence: SIL Open Font License 1.1 (Braille Institute of America).
The OFL allows artwork such as a logo to be made from a font's outlines; no font file is shipped with the logo.
The outlines are read by our own small TrueType reader (`pipeline/brand/logo-font.mjs`), with the font's own pair
kerning (GPOS).

**Licence of the logo and icons.** Original Landas art, CC BY 4.0, like the mascot: "LANDAS pawikan mascot" by the
LANDAS project, licensed CC BY 4.0.

## Logo files

| File | Use |
|---|---|
| `logo-light.svg`, `logo-light-compact.svg` | on the light ground (`--ground` / `--surface` light) |
| `logo-dark.svg`, `logo-dark-compact.svg` | on the dark ground |
| `logo-lowglare.svg`, `logo-lowglare-compact.svg` | on the low-glare (night) ground |
| `logo-mono.svg`, `logo-mono-compact.svg` | one colour (`#1A1C23` as shipped); for print, embroidery, stamps, single-ink and any place the colour mark cannot go. Recolour by changing the one fill colour |
| `mark-mono.svg` | the one-colour mark alone, 32-unit grid |

"Compact" means no tagline. Every file is vector: the colour versions inline the mark (ids prefixed per file so two
logos on one page never clash) in a `<g id="icon">` next to `<g id="wordmark">`. No file needs a web font or loads
another file. Sizes: colour 17.9 KB (compact 11.4 KB), one colour 13.6 KB (compact 6.9 KB), mark 1.0 KB.

### Construction

- Wordmark size S. Cap height C = 0.70 S. Letter-spacing -0.02 S.
- Compact: colour mark height = 1.55 C, centred on the capitals; one-colour mark 1.25 C; gap from mark to wordmark
  = 0.36 C.
- With tagline: the tagline sits 0.30 C under the wordmark baseline; the colour mark is 1.18 × the height from the
  wordmark's top to the tagline's bottom (one colour: 0.98 ×), centred on that block.

### Clear space

Keep a free margin of **C (the height of the capital L)** on every side. Nothing else (text, edges, other logos)
enters it. `index.html` draws the keep-out area.

### Minimum size

| Version | Smallest | Why |
|---|---|---|
| With tagline (colour or one colour) | 250 px wide | the tagline is then 14.2 px; 14 px is the smallest size in the type scale (`--fs-cap`) |
| Compact, colour | 24 px tall | the mark's shading and scutes close up below that |
| Compact, one colour | 96 px wide | the drawing stays a turtle down to 16 px |
| Mark alone | 24 px (colour), 16 px (the simple drawing) | the favicon and anything under 24 px use the drawing |

### Do and don't

- Use the version made for the ground it sits on; on any other ground use one colour.
- Never put it on a tayum, achuete or luyang fill, never on a photo without a calm plate behind it.
- Don't recolour the mark, stretch, rotate, outline, add shadows, glows or effects, or retype the wordmark in live
  text in place of the outlined one. (The name in running text and headings is plain text, not the logo.)
- Don't put the logo in the guidance screen, alerts or 911 (the mascot rule applies to the mark too).

### Tagline

**"Find a way that fits you"**: six short, everyday words; uses the app's own word for its promise ("fits you" is
the state the routing gives), makes no safety claim, and reads the same said aloud.
Rejected: **"Walk your way"** (an idiom; says nothing about what the app does, and VOICE rules out idioms) and
**"Safe walking for everyone"** (a safety claim, banned by VOICE section 9.2; and "everyone" over-promises).
Also considered and dropped: "Accessible walking navigation" (a category label, not a promise; "navigation" is a
technical word for a first-time user). If the tagline appears in the interface as text, it needs a message key in
`messages/en.json` like every other string.

## App icons (`public/icons/`)

Light always: launchers are not ours to theme. Ground: cream `#FFF8E8`, as the icons shipped with design system v2.
The vector mark is placed by its smallest enclosing circle (ground shadow included), centred on the icon.

| File | Size | Purpose | Turtle | Bytes |
|---|---|---|---|---|
| `icon-192.png` | 192 | `any` | rounded square (22% radius), circle 44% | 8.6 KB |
| `icon-512.png` | 512 | `any` | same | 29.2 KB |
| `icon-192-maskable.png` | 192 | `maskable` | full bleed, circle 32% (safe zone 40%); measured reach 32.3% | 6.1 KB |
| `icon-512-maskable.png` | 512 | `maskable` | same; measured reach 32.0% | 19.6 KB |
| `icon-monochrome-512.png` | 512 | `monochrome` | the one-colour drawing in white, circle 38%; only its alpha is used | 3.2 KB |
| `apple-touch-icon.png` | 180 | iOS home screen | opaque square (iOS rounds the corners), circle 38% | 6.7 KB |

`scripts/check-icons.mjs` fails a maskable icon whose turtle reaches past 35%.

**Size.** PNGs are palette-quantised (the one lossy step; mean error 0.2 to 0.4 of 255 per channel, invisible), then
the smallest of the lossless encodings of those exact pixels is kept. Unquantised they would be about 4 times
larger. **They are not precached** by the service worker: the browser fetches manifest icons once, when the app is
installed (online), and the operating system keeps its own copy. The favicon (SVG, under 1 KB) stays precached.

## Android adaptive icon (`android/res/`)

For the Android wrapper: copy `android/res/` into the wrapper project's `app/src/main/res/` and point
`android:icon` at `@mipmap/ic_launcher`.

- `mipmap-anydpi-v26/ic_launcher.xml`: `<adaptive-icon>` with background, foreground and monochrome layers.
- `mipmap-{mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}/`: `ic_launcher_background.png` (the cream ground),
  `ic_launcher_foreground.png` (the vector mark), `ic_launcher_monochrome.png` (the one-colour drawing) at 108 dp
  (108, 162, 216, 324, 432 px), and the legacy `ic_launcher.png` (48 dp) for Android 7 and older.
- Rules followed (Android Developers, adaptive icons): layers are 108 × 108 dp; the outer 18 dp on each side is for
  masks and motion, so 72 dp shows; the centre 66 dp is never clipped; the logo is at least 48 dp and no more than
  66 dp; layers have clean edges and no shadow around the outline. The turtle's enclosing circle is 62 dp across
  (foreground) and 60 dp (monochrome), measured by the check; the foreground drops the mark's ground shadow.
- Android 13+ themed icons tint the `monochrome` layer with the wallpaper colours; `index.html` shows four tints.
- If the wrapper is generated by a tool that builds launcher icons from the web app manifest instead, it can take
  `icon-512-maskable.png` (and `icon-monochrome-512.png` for the themed icon) from the manifest.

## Favicon

- `public/favicon.svg`: the simple drawing, light tones, lighter tones under `prefers-color-scheme: dark`; 541 B.
  Hand-made with the v2 mark; the build reads it and never writes it.
- `public/favicon.ico`: 16, 32 and 48 px PNG entries rasterised from `favicon.svg`, for tools and browsers that ask
  for `/favicon.ico`; 3.3 KB.
- Seen at 16, 24, 32 and 64 px in a light and a dark tab: `shots/favicon-{light,dark}.png` and the sheet.

## Splash

Pure HTML and CSS, no script and no request: `splash-snippet.html` holds a `<style>` block for the end of `<head>`
and a `<div class="ls-splash">` for inside `<div id="root">`; the build writes both into `index.html`.

- The theme's ground paints at once (`#F0F0EB` light or `#0B1020` dark, from the system setting; the low-glare theme
  is chosen by script later, so before the app runs a night user sees the dark ground). The two theme-color tags use
  the same values through `media` queries, so the browser bar matches.
- After 400 ms the vector mark (120 × 85 CSS px) and the outlined wordmark (30 px tall) fade in, so a fast start shows
  only the ground (VOICE 8.8: under a second, show nothing but the frame). The turtle rises 3 px and settles three
  times (4 s, transform only), then stays still. Reduced motion: no fade and no movement.
- It is decorative (`aria-hidden`). React's first render replaces everything inside `#root`, so the splash is gone
  the moment the app is on screen. Nothing waits for it and no code removes it.
- Size: 11.2 KB raw, 4.4 KB gzip in total. Budget: 30 KB.

**Measured** (`splash-timing.json`, `pipeline/brand/shoot-logo.mjs`): Chromium at 390 × 844, 150 ms latency,
1.6 Mbps down, 4× CPU slowdown, no cache, seven alternating runs each, with the real React 19 runtime as the app.
The page paints its ground at about 200 ms with the splash, against about 1,580 ms (the app's own first paint)
without it. The splash was gone and `#root` held only the app in every run.

`splash-test.html` (with `splash-test-app.js`) is the standalone test page: add `?hold=5000` to keep the splash up
for five seconds. `splash-test-baseline.html` is the same page without the splash.

## Sources (read 2026-12-14)

- Android Developers, "Adaptive icons": https://developer.android.com/develop/ui/views/launch/icon_design_adaptive
- W3C, "Web Application Manifest", Working Draft 2026-12-04, icon `purpose` (`any`, `maskable`, `monochrome`) and
  the safe zone (a centred circle of radius 40%): https://www.w3.org/TR/appmanifest/
- web.dev, "Adaptive icon support in PWAs with maskable icons": https://web.dev/articles/maskable-icon
- Apple, Safari Web Content Guide, "Configuring Web Applications" (`apple-touch-icon`, 180 × 180 for iPhone):
  https://developer.apple.com/library/archive/documentation/AppleApplications/Reference/SafariWebContent/ConfiguringWebApplications/ConfiguringWebApplications.html
- Apple, Human Interface Guidelines, "App icons" (square artwork, the system applies the corner mask):
  https://developer.apple.com/design/human-interface-guidelines/app-icons
- SIL Open Font License 1.1: https://openfontlicense.org/
