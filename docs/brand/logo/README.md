# LANDAS logo, app icons, favicon and splash

Everything here is built by script from files in the repository, so it can be rebuilt on any machine without
Blender:

```bash
node pipeline/brand/build-logo.mjs         # logo SVGs, app icons, Android layers, favicons, splash, numbers.json
node pipeline/brand/build-logo-sheet.mjs   # index.html, the sheet with every output at real sizes
node pipeline/brand/shoot-logo.mjs         # screenshots in shots/ and the splash timing test (own server on port 3102)
node scripts/check-icons.mjs               # the contract: sizes, budgets, safe zones, outlined text, splash rules
```

Open `index.html` in this folder (through any static server) to see every output on the light, dark and low-glare
grounds, the safe zones drawn over the icons, the favicon in a browser tab, and the measured sizes. Screenshots of
that page at 1440 and 390 px wide are in `shots/`.

## The parts

| Part | What it is | Source |
|---|---|---|
| Mark (colour) | The round 3 matte pawikan render, heading pose (from above, heading up and to the right) | `src/ui/mascot/pawikan-heading-{light,dark,lowglare}-512.png` |
| Mark (one colour, 16 to 24 px) | The simple drawing: the same turtle as flat ellipses; in one colour the flippers and head are cut free of the shell by a thin gap | `src/ui/mascot/pawikan-16.svg` |
| Wordmark | "LANDAS" in Atkinson Hyperlegible Next ExtraBold (800), letter-spacing +0.02em, outlined to paths | font below |
| Tagline | "Find a way that fits you" in Atkinson Hyperlegible Next Medium (500), set to the wordmark's width (0.39 × its size), in `--ink-2` | font below |

The resting pose (pahinga) is used for the splash; the heading pose (lakad) is the mark and the app icon.

**Font.** Atkinson Hyperlegible Next, static TTFs from `googlefonts/atkinson-hyperlegible-next` at commit
`7925f50f649b3813257faf2f4c0b381011f434f1` (2025-02-21), checked against their git blob hashes
(ExtraBold `b6005d11…`, Medium `2136809d…`). Licence: SIL Open Font License 1.1 (Braille Institute of America).
The OFL allows artwork such as a logo to be made from the font's outlines; no font file is shipped with the logo.
The outlines are read by our own small TrueType reader (`pipeline/brand/logo-font.mjs`), with the font's own pair
kerning (GPOS), checked pair by pair against fontTools.

**Licence of the logo and icons.** Original LANDAS art, CC BY 4.0, like the mascot: "LANDAS pawikan mascot" by the
LANDAS project, licensed CC BY 4.0.

## Logo files

| File | Use |
|---|---|
| `logo-light.svg`, `logo-light-compact.svg` | on the light ground (`--ground` / `--surface` light) |
| `logo-dark.svg`, `logo-dark-compact.svg` | on the dark ground |
| `logo-lowglare.svg`, `logo-lowglare-compact.svg` | on the low-glare (night) ground |
| `logo-mono.svg`, `logo-mono-compact.svg` | one colour (`#172026` as shipped); for print, embroidery, stamps, single-ink and any place a raster cannot go. Recolour by changing the one fill colour |
| `mark-mono.svg` | the one-colour mark alone, 64-unit grid |

"Compact" means no tagline. Colour versions carry the render as a WebP inside the SVG (256 px tall) next to a vector
wordmark; one-colour versions are all vector. No file needs a web font.

**Why WebP inside the SVG** (measured, light theme, 256 px tall): AVIF 5.1 KB, WebP 12.7 KB, PNG 14.5 KB. An SVG used
as an image cannot load a sibling file, so the mark must be embedded. WebP is read inside an SVG by every current
browser and most design tools; AVIF is not shown by Safari before 16.4 and by many tools, and the logo is never on the
app's first-paint path, so the 7.6 KB saving is not worth a blank mark.

### Construction

- Wordmark size S. Cap height C = 0.668 S. Letter-spacing 0.02 S.
- Compact: mark height = 1.4 C, centred on the capitals; gap from mark to wordmark = 0.42 C.
- With tagline: tagline cap top sits 0.34 C under the wordmark baseline; the mark is 1.06 × the height from the
  wordmark's cap top to the tagline baseline, centred on that block.

### Clear space

Keep a free margin of **C (the height of the capital L)** on every side. Nothing else (text, edges, other logos)
enters it. `index.html` draws the keep-out area.

### Minimum size

| Version | Smallest | Why |
|---|---|---|
| With tagline (colour or one colour) | 210 px wide | the tagline is then 14.5 px; 14 px is the smallest size in the type scale (`--fs-cap`) |
| Compact, colour | 24 px tall | below 24 px the render turns to mud (mascot rule) |
| Compact, one colour | 96 px wide (about 17 px tall) | the drawing stays a turtle down to 16 px |
| Mark alone | 24 px (render), 16 px (drawing) | the favicon and anything under 24 px use the drawing |

### Do and don't

- Use the version made for the ground it sits on; on any other ground use one colour.
- Never put it on a tayum, achuete or luyang fill, never on a photo without a calm plate behind it.
- Don't recolour the render, stretch, rotate, outline, add shadows, glows or effects, or retype the wordmark in live
  text in place of the outlined one. (The name "LANDAS" in running text and headings is plain text, not the logo.)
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

Light always: launchers are not ours to theme. Ground: radial `#FAFBF7` to `#DDE3D6`. The turtle is placed by its
smallest enclosing circle (shadow included), centred on the icon.

| File | Size | Purpose | Turtle | Bytes |
|---|---|---|---|---|
| `icon-192.png` | 192 | `any` | rounded square (22% radius), circle 44% | 7.0 KB |
| `icon-512.png` | 512 | `any` | same | 34.8 KB |
| `icon-192-maskable.png` | 192 | `maskable` | full bleed, circle 32% (safe zone 40%) | 5.0 KB |
| `icon-512-maskable.png` | 512 | `maskable` | same; measured reach 31.9% | 23.5 KB |
| `icon-monochrome-512.png` | 512 | `monochrome` | the one-colour drawing in white; only its alpha is used | 2.9 KB |
| `apple-touch-icon.png` | 180 | iOS home screen | opaque square (iOS rounds the corners), circle 38% | 5.0 KB |

The maskable turtle was pulled in from about 36% to 32% so the paddle tips no longer come near the 40% safe circle;
`scripts/check-icons.mjs` now fails above 35%.

**Size.** PNGs are palette-quantised (the one lossy step; mean error 0.6 to 0.7 of 255 per channel, invisible), then
the smallest of the lossless encodings of those exact pixels is kept. Unquantised they would be about 3.5 times
larger. **They are not precached** by the service worker: the browser fetches manifest icons once, when the app is
installed (online), and the operating system keeps its own copy, so precaching them would only add about 78 KB to
every first visit. The favicon (SVG, under 1 KB) stays precached.

## Android adaptive icon (`android/res/`)

For the Android wrapper: copy `android/res/` into the wrapper project's `app/src/main/res/` and point
`android:icon` at `@mipmap/ic_launcher`.

- `mipmap-anydpi-v26/ic_launcher.xml`: `<adaptive-icon>` with background, foreground and monochrome layers.
- `mipmap-{mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}/`: `ic_launcher_background.png`, `ic_launcher_foreground.png`,
  `ic_launcher_monochrome.png` (108 dp: 108, 162, 216, 324, 432 px) and the legacy `ic_launcher.png` (48 dp) for
  Android 7 and older.
- Rules followed (Android Developers, adaptive icons): layers are 108 × 108 dp; the outer 18 dp on each side is for
  masks and motion, so 72 dp shows; the centre 66 dp is never clipped; the logo is at least 48 dp and no more than
  66 dp; layers have clean edges and no shadow around the outline. The turtle's enclosing circle is 62 dp across
  (foreground) and 60 dp (monochrome), measured by the check; the foreground drops the render's soft contact shadow.
- Android 13+ themed icons tint the `monochrome` layer with the wallpaper colours; `index.html` shows four tints.
- If the wrapper is generated by a tool that builds launcher icons from the web app manifest instead, it can take
  `icon-512-maskable.png` (and `icon-monochrome-512.png` for the themed icon) from the manifest.

## Favicon

- `public/favicon.svg`: the simple drawing, light tones, lighter tones under `prefers-color-scheme: dark`; 706 B.
- `public/favicon.ico`: 16, 32 and 48 px PNG entries for tools and browsers that ask for `/favicon.ico`; 3.1 KB.
- Seen at 16, 24, 32 and 64 px in a light and a dark tab: `shots/favicon-{light,dark}.png` and the sheet.

## Splash

Pure HTML and CSS, no script and no request: `splash-snippet.html` holds a `<style>` block for the end of `<head>`
and a `<div class="ls-splash">` for inside `<div id="root">`.

- The theme's ground paints at once (light or dark, from the system setting; the low-glare theme is chosen by script
  later, so before the app runs a night user sees the dark ground).
- After 400 ms the resting turtle (104 × 63 CSS px, AVIF at 2x, inline) and the outlined wordmark fade in, so a fast
  start shows only the ground (VOICE 8.8: under a second, show nothing but the frame). The turtle breathes three
  times (4 s, transform only), then stays still. Reduced motion: no fade and no breathing.
- It is decorative (`aria-hidden`). React's first render replaces everything inside `#root`, so the splash is gone
  the moment the app is on screen. Nothing waits for it and no code removes it.
- Size: 9.5 KB raw, 6.4 KB gzip in total (two AVIF turtles of 2.9 and 2.6 KB as data URIs). Budget: 30 KB.

**Measured** (`splash-timing.json`, `pipeline/brand/shoot-logo.mjs`): Chromium at 390 × 844, 150 ms latency,
1.6 Mbps down, 4× CPU slowdown, no cache, seven alternating runs each, with the real React 19 runtime as the app.
The page paints its ground at about 230 ms with the splash, against about 1,560 ms (the app's own first paint)
without it. The app's first render lands at the same time with or without the splash: the median difference was
between -29 and +18 ms over six repeated sessions, inside the 50 to 80 ms run-to-run spread. The splash was gone and
`#root` held only the app in every run.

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
