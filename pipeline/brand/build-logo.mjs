// The LANDAS logo, app icons, Android adaptive icon layers, favicon and splash, built from committed sources.
// Run from the app root:   node pipeline/brand/build-logo.mjs
//
// Sources (all in the repo, so the output is reproducible without Blender):
//   src/ui/mascot/pawikan-heading-{light,dark,lowglare}-512.png   the round 3 matte render, pose D
//   src/ui/mascot/pawikan-rest-{light,dark}-256.png               the round 3 render, pose B (splash)
//   src/ui/mascot/pawikan-16.svg                                  the simple drawing (16-24 px, one-colour, monochrome)
//   Atkinson Hyperlegible Next ExtraBold + Medium TTFs, pinned commit, hash-checked (pipeline/brand/logo-font.mjs)
// Outputs:
//   docs/brand/logo/logo-*.svg, mark-mono.svg       logo lockups (wordmark and tagline outlined as paths)
//   public/icons/*.png, public/favicon.svg, public/favicon.ico
//   docs/brand/logo/android/res/...                 adaptive icon layers for the Android wrapper
//   docs/brand/logo/splash-snippet.html             the inline splash (pasted into index.html)
//   docs/brand/logo/splash-test.html                standalone splash test page
//   docs/brand/logo/numbers.json, index.html        measurements and the evidence sheet
// Encoding: sharp (pinned devDependency).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import sharp from 'sharp';
import { fetchFont, parseFont, outline, inkBox, FONT_COMMIT } from './logo-font.mjs';

const OUT = 'docs/brand/logo';
const ICONS = 'public/icons';
const MASCOT = 'src/ui/mascot';
const THEMES = ['light', 'dark', 'lowglare'];
const INK = { light: '#172026', dark: '#E7ECE5', lowglare: '#D9D3C2' };   // --ink
const INK2 = { light: '#46524F', dark: '#A9B4AE', lowglare: '#A39E90' };  // --ink-2 (tagline)
const GROUND = { light: '#ECEFE6', dark: '#111715', lowglare: '#0B0F17' };
export const TAGLINE = 'Find a way that fits you';
const WORD = 'LANDAS';
const TRACK = 0.02;                // DESIGN section 15: letter-spacing +0.02em
const MONO_GAP = 1.4;              // knock-out gap between shell and limbs in the one-colour mark (64-unit grid)

for (const d of [OUT, `${OUT}/android`, ICONS]) mkdirSync(d, { recursive: true });
const gz = (b) => gzipSync(b, { level: 9 }).length;
const numbers = { tagline: TAGLINE, font: { commit: FONT_COMMIT }, logo: {}, markRaster: {}, icons: {}, android: {}, splash: {}, favicon: {} };
const r2 = (v) => +v.toFixed(2);

// ------------------------------------------------------------------------------------------------ fonts and type
const bold = parseFont(await fetchFont('AtkinsonHyperlegibleNext-ExtraBold.ttf'));
const medium = parseFont(await fetchFont('AtkinsonHyperlegibleNext-Medium.ttf'));
const S = 100;                                     // wordmark size in logo units
const CAP = bold.capHeight * S / bold.upm;         // 66.8
const wordBox = inkBox(bold, WORD, S, TRACK);
const WORD_W = wordBox[2] - wordBox[0];
// tagline: Medium, sized so its ink width matches the wordmark's
const tag100 = inkBox(medium, TAGLINE, 100);
const T = 100 * WORD_W / (tag100[2] - tag100[0]);
const tagBox = inkBox(medium, TAGLINE, T);
numbers.font.wordmark = { size: S, capHeight: r2(CAP), inkWidth: r2(WORD_W) };
numbers.font.tagline = { size: r2(T), ratioToWordmark: r2(T / S), capHeight: r2(medium.capHeight * T / medium.upm), xHeight: r2(medium.xHeight * T / medium.upm) };

// ------------------------------------------------------------------------------------------------ the rendered mark
async function rgba(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height };
}
// minimal enclosing circle of the pixels above an alpha threshold (grid search, 1 px), and the tight box
async function geometry(file, th = 0.04) {
  const { data, w, h } = await rgba(file);
  const pts = []; let b = [w, h, 0, 0];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > th * 255) {
    // boundary pixels only (enough for the enclosing circle)
    const edge = x === 0 || y === 0 || x === w - 1 || y === h - 1 || [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => data[((y + dy) * w + x + dx) * 4 + 3] <= th * 255);
    if (edge) pts.push([x + 0.5, y + 0.5]);
    b = [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x + 1), Math.max(b[3], y + 1)];
  }
  const far = (cx, cy) => { let m = 0; for (const [x, y] of pts) { const d = (x - cx) ** 2 + (y - cy) ** 2; if (d > m) m = d; } return Math.sqrt(m); };
  let best = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]; let r = far(...best);
  for (let step = 16; step >= 0.5; step /= 2) {
    let moved = true;
    while (moved) {
      moved = false;
      for (const [dx, dy] of [[step, 0], [-step, 0], [0, step], [0, -step], [step, step], [-step, -step], [step, -step], [-step, step]]) {
        const rr = far(best[0] + dx, best[1] + dy);
        if (rr < r - 1e-9) { r = rr; best = [best[0] + dx, best[1] + dy]; moved = true; }
      }
    }
  }
  return { w, h, box: b, cx: best[0], cy: best[1], r };
}
const head = {};
for (const t of THEMES) head[t] = { file: `${MASCOT}/pawikan-heading-${t}-512.png`, g: await geometry(`${MASCOT}/pawikan-heading-${t}-512.png`) };
const HG = head.light.g;          // the three renders share one camera; the light one sets the layout
numbers.markRaster.source = { file: head.light.file, enclosingRadius: r2(HG.r), centre: [r2(HG.cx), r2(HG.cy)], box: HG.box };

// figure-only alpha (Android layers must not carry a shadow around the outline): alpha below 0.45 -> 0, above 0.6 -> 1
async function figureOnly(buf) {
  const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 3; i < data.length; i += 4) { const a = data[i] / 255, k = Math.min(1, Math.max(0, (a - 0.45) / 0.15)); data[i] = Math.round(255 * k * k * (3 - 2 * k)); }
  return sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer();
}
// the turtle placed on a square canvas of `size` with its enclosing circle centred and of radius `radius`
async function placed(theme, size, radius, { shadow = true } = {}) {
  const g = head[theme].g, k = radius / g.r;
  const side = Math.round(g.w * k);
  let t = await sharp(head[theme].file).resize(side, side, { kernel: 'lanczos3' }).png().toBuffer();
  if (!shadow) t = await figureOnly(t);
  const left = Math.round(size / 2 - g.cx * k), top = Math.round(size / 2 - g.cy * k);
  // crop what falls outside the canvas (only transparent margin of the source frame)
  const cl = Math.max(0, -left), ct = Math.max(0, -top);
  const cw = Math.min(side - cl, size - Math.max(0, left)), ch = Math.min(side - ct, size - Math.max(0, top));
  const piece = await sharp(t).extract({ left: cl, top: ct, width: cw, height: ch }).png().toBuffer();
  return { input: piece, left: Math.max(0, left), top: Math.max(0, top) };
}

// ------------------------------------------------------------------------------------------------ the simple drawing
const small = readFileSync(`${MASCOT}/pawikan-16.svg`, 'utf8');
const ellipses = [...small.matchAll(/<ellipse class="pw16-(body|shell)" cx="([\d.-]+)" cy="([\d.-]+)" rx="([\d.-]+)" ry="([\d.-]+)"(?: transform="rotate\(([\d.-]+) [\d.-]+ [\d.-]+\)")?\/>/g)]
  .map((m) => ({ part: m[1], cx: +m[2], cy: +m[3], rx: +m[4], ry: +m[5], rot: +(m[6] ?? 0) }));
if (ellipses.length < 3 || !ellipses.some((e) => e.part === 'shell')) throw new Error('could not read the ellipses of pawikan-16.svg');
const ell = (e, extra = '', grow = 0) => `<ellipse cx="${e.cx}" cy="${e.cy}" rx="${r2(e.rx + grow)}" ry="${r2(e.ry + grow)}"${e.rot ? ` transform="rotate(${e.rot} ${e.cx} ${e.cy})"` : ''}${extra}/>`;
const shellE = ellipses.find((e) => e.part === 'shell'), limbs = ellipses.filter((e) => e.part === 'body');
// one-colour mark: limbs knocked out around the shell so the shell still reads as its own shape (64-unit grid)
const monoMark = (id, fill, tx = 0, ty = 0, sc = 1) =>
  `<g transform="translate(${r2(tx)} ${r2(ty)}) scale(${+sc.toFixed(4)})" fill="${fill}"><mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64"><rect width="64" height="64" fill="#fff"/>${ell(shellE, ' fill="#000"', MONO_GAP)}</mask><g mask="url(#${id})">${limbs.map((e) => ell(e)).join('')}</g>${ell(shellE)}</g>`;
// bounding box of the drawing (ellipse extents)
const ext = (e) => { const t = e.rot * Math.PI / 180, ex = Math.hypot(e.rx * Math.cos(t), e.ry * Math.sin(t)), ey = Math.hypot(e.rx * Math.sin(t), e.ry * Math.cos(t)); return [e.cx - ex, e.cy - ey, e.cx + ex, e.cy + ey]; };
const SB = ellipses.map(ext).reduce((m, e) => [Math.min(m[0], e[0]), Math.min(m[1], e[1]), Math.max(m[2], e[2]), Math.max(m[3], e[3])]);

// ------------------------------------------------------------------------------------------------ logo lockups
// raster mark: the tight box of the render (alpha > 4%), 256 px tall, measured in AVIF, WebP and PNG
const MARK_PX = 256;
const tb = HG.box, tbW = tb[2] - tb[0], tbH = tb[3] - tb[1], ASPECT = tbW / tbH;
const markRaster = {};
for (const t of THEMES) {
  const base = sharp(head[t].file).extract({ left: tb[0], top: tb[1], width: tbW, height: tbH }).resize(Math.round(MARK_PX * ASPECT), MARK_PX, { kernel: 'lanczos3' });
  const avif = await base.clone().avif({ quality: 62, effort: 7, chromaSubsampling: '4:4:4' }).toBuffer();
  const webp = await base.clone().webp({ quality: 84, alphaQuality: 90, effort: 6, smartSubsample: true }).toBuffer();
  const png = await base.clone().png({ palette: true, quality: 90, effort: 10, compressionLevel: 9 }).toBuffer();
  markRaster[t] = { avif, webp, png };
  numbers.markRaster[t] = { avif: avif.length, webp: webp.length, png: png.length };
}
// Pick: WebP. It is read inside an SVG by every engine that shows the logo (Chromium, Firefox, Safari 14+, and the
// SVG import of design tools that read data URIs), where AVIF fails silently on Safari below 16.4 and in most tools;
// PNG is more than twice the size. The measured numbers are in numbers.json.
const MARK_FMT = 'webp';

function lockup({ theme, mono, tagline }) {
  const id = `landas-logo-${mono ? 'mono' : theme}${tagline ? '' : '-compact'}`;
  // the text block: wordmark cap top at y = -CAP, baseline 0; tagline below
  const lineGap = CAP * 0.34;
  const tagCapTop = lineGap;                                  // tagline ascender top sits lineGap under the baseline
  const tagBase = tagCapTop - tagBox[1];                      // tagBox[1] is negative (ascender height)
  const blockTop = -CAP, blockBottom = tagline ? tagBase : 0;
  const markH = tagline ? (blockBottom - blockTop) * 1.06 : CAP * 1.4;
  const markW = markH * ASPECT;
  const markY = (blockTop + blockBottom) / 2 - markH / 2;
  const gap = CAP * 0.42;
  const textX = markW + gap - wordBox[0];
  const word = outline(bold, WORD, S, { x: textX, y: 0, tracking: TRACK }).d;
  const tag = tagline ? outline(medium, TAGLINE, T, { x: textX + wordBox[0] - tagBox[0], y: tagBase }).d : '';
  const fg = mono ? '#172026' : INK[theme], fg2 = mono ? '#172026' : INK2[theme];
  let markSvg;
  if (mono) {
    const k = markH / (SB[3] - SB[1]);
    markSvg = monoMark(`${id}-k`, fg, -SB[0] * k + (markW - (SB[2] - SB[0]) * k) / 2, markY - SB[1] * k, k);
  } else {
    const data = markRaster[theme][MARK_FMT].toString('base64');
    markSvg = `<image href="data:image/${MARK_FMT};base64,${data}" x="0" y="${r2(markY)}" width="${r2(markW)}" height="${r2(markH)}"/>`;
  }
  const top = Math.min(markY, blockTop), bottom = Math.max(markY + markH, tagline ? tagBase + tagBox[3] : 0);
  const W = textX + wordBox[2], H = bottom - top;
  const vb = `0 ${r2(top)} ${r2(W)} ${r2(H)}`;
  const label = tagline ? `LANDAS. ${TAGLINE}` : 'LANDAS';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" width="${r2(W * 0.64)}" height="${r2(H * 0.64)}" role="img" aria-label="${label}">` +
    `<title>${label}</title><g id="icon">${markSvg}</g><path id="wordmark" fill="${fg}" d="${word}"/>` +
    (tagline ? `<path id="tagline" fill="${fg2}" d="${tag}"/>` : '') + `</svg>\n`;
  return { svg, W, H, markH, cap: CAP, tagSize: T, textX, markW };
}
const logoFiles = [];
for (const t of THEMES) for (const tagline of [true, false]) logoFiles.push({ file: `${OUT}/logo-${t}${tagline ? '' : '-compact'}.svg`, theme: t, mono: false, tagline });
for (const tagline of [true, false]) logoFiles.push({ file: `${OUT}/logo-mono${tagline ? '' : '-compact'}.svg`, theme: 'light', mono: true, tagline });
let geo;
for (const L of logoFiles) {
  const out = lockup(L);
  writeFileSync(L.file, out.svg);
  numbers.logo[L.file] = { bytes: Buffer.byteLength(out.svg), gzip: gz(Buffer.from(out.svg)), viewBox: [r2(out.W), r2(out.H)] };
  if (L.theme === 'light' && !L.mono) geo = { ...geo, [L.tagline ? 'tagline' : 'compact']: { W: r2(out.W), H: r2(out.H), markH: r2(out.markH), cap: r2(out.cap), tagSize: r2(out.tagSize) } };
}
numbers.logo.geometry = geo;
// the one-colour mark on its own (64 grid), for inline use and the monochrome icons
writeFileSync(`${OUT}/mark-mono.svg`, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="LANDAS"><title>LANDAS</title>${monoMark('landas-mark-k', '#172026')}</svg>\n`);

// ------------------------------------------------------------------------------------------------ icons
// the pale ground (light always: launchers are not ours to theme). DESIGN section 15.
const groundSvg = (size, radius) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><defs><radialGradient id="g" cx="35%" cy="30%" r="80%"><stop offset="0" stop-color="#FAFBF7"/><stop offset="1" stop-color="#DDE3D6"/></radialGradient></defs><rect width="${size}" height="${size}" rx="${radius}" fill="url(#g)"/></svg>`);
const PNG_Q = { palette: true, quality: 90, effort: 10, compressionLevel: 9, dither: 0.6 };
// palette PNG (the one lossy step), then the smallest of the lossless re-encodes of those exact pixels
async function savePng(img, file, { opaque = false } = {}) {
  const raw = await img.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const src = sharp(raw.data, { raw: { width: raw.info.width, height: raw.info.height, channels: 4 } });
  const q = await (opaque ? src.clone().removeAlpha() : src.clone()).png(PNG_Q).toBuffer();
  // lossless candidates from the quantised pixels: truecolour with adaptive filtering, and the palette file as is
  const qRaw = await sharp(q).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const qs = sharp(qRaw.data, { raw: { width: qRaw.info.width, height: qRaw.info.height, channels: 4 } });
  const cands = [q, await (opaque ? qs.clone().removeAlpha() : qs.clone()).png({ compressionLevel: 9, adaptiveFiltering: true, effort: 10 }).toBuffer()];
  const best = cands.reduce((a, b) => (b.length < a.length ? b : a));
  writeFileSync(file, best);
  // quantisation error against the unquantised pixels (mean absolute, 0-255), recorded as evidence
  // (colour weighted by alpha, so fully transparent pixels do not count; alpha error counted on its own channel)
  let err = 0, wsum = 0;
  for (let i = 0; i < raw.data.length; i += 4) {
    const a = raw.data[i + 3] / 255;
    for (let c = 0; c < 3; c++) err += a * Math.abs(raw.data[i + c] - qRaw.data[i + c]);
    err += Math.abs(raw.data[i + 3] - qRaw.data[i + 3]);
    wsum += 3 * a + 1;
  }
  return { bytes: best.length, meanError: +(err / wsum).toFixed(2), unquantised: (await src.clone().png({ compressionLevel: 9 }).toBuffer()).length };
}
async function appIcon(file, size, { radius = 0, turtleR, opaque = false }) {
  const img = sharp(groundSvg(size, radius)).composite([await placed('light', size, turtleR)]);
  const m = await savePng(img, file, { opaque });
  numbers.icons[file] = { size, turtleRadiusPct: r2(100 * turtleR / size), ...m };
}
// "any": rounded square (radius 22%), turtle enclosing circle 44% of the side
await appIcon(`${ICONS}/icon-192.png`, 192, { radius: 42, turtleR: 192 * 0.44 });
await appIcon(`${ICONS}/icon-512.png`, 512, { radius: 112, turtleR: 512 * 0.44 });
// maskable: full bleed; the whole turtle inside a circle of 32% (the safe zone is 40%; in an earlier build the paddle tips
// were too close to it). The enclosing circle includes the soft shadow (alpha > 4%).
await appIcon(`${ICONS}/icon-192-maskable.png`, 192, { turtleR: 192 * 0.32 });
await appIcon(`${ICONS}/icon-512-maskable.png`, 512, { turtleR: 512 * 0.32 });
// Apple touch icon: 180, opaque, square (iOS applies its own corner mask), turtle inside 38%
await appIcon(`${ICONS}/apple-touch-icon.png`, 180, { turtleR: 180 * 0.38, opaque: true });

// one-colour drawing rasterised (white on transparent: monochrome icons use the alpha only)
async function monoPng(size, radius, fill = '#FFFFFF') {
  const k = 2 * radius / (SB[2] - SB[0] > SB[3] - SB[1] ? Math.hypot(SB[2] - SB[0], SB[3] - SB[1]) : Math.hypot(SB[2] - SB[0], SB[3] - SB[1]));
  const cx = (SB[0] + SB[2]) / 2, cy = (SB[1] + SB[3]) / 2;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${monoMark('k', fill, size / 2 - cx * k, size / 2 - cy * k, k)}</svg>`;
  return sharp(Buffer.from(svg));
}
// manifest "monochrome" (W3C purpose): alpha only; same safe circle as maskable
{
  const m = await savePng(await monoPng(512, 512 * 0.38), `${ICONS}/icon-monochrome-512.png`);
  numbers.icons[`${ICONS}/icon-monochrome-512.png`] = { size: 512, ...m };
}

// ------------------------------------------------------------------------------------------------ Android adaptive layers
// 108 x 108 dp layers; the inner 72 dp shows through the mask; the 66 dp centre circle is never clipped
// (developer.android.com/develop/ui/views/launch/icon_design_adaptive). The logo must be at least 48 dp and not
// exceed 66 dp: the turtle's enclosing circle is 31 dp in radius (62 dp across), the foreground has no shadow.
const DENS = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
const AND = `${OUT}/android/res`;
const FG_R_DP = 31, MONO_R_DP = 30;
for (const [d, s] of Object.entries(DENS)) {
  const dir = `${AND}/mipmap-${d}`; mkdirSync(dir, { recursive: true });
  const px = Math.round(108 * s);
  const fg = sharp({ create: { width: px, height: px, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite([await placed('light', px, FG_R_DP * s, { shadow: false })]);
  const files = {
    [`${dir}/ic_launcher_foreground.png`]: await savePng(fg, `${dir}/ic_launcher_foreground.png`),
    [`${dir}/ic_launcher_background.png`]: await savePng(sharp(groundSvg(px, 0)), `${dir}/ic_launcher_background.png`, { opaque: true }),
    [`${dir}/ic_launcher_monochrome.png`]: await savePng(await monoPng(px, MONO_R_DP * s), `${dir}/ic_launcher_monochrome.png`),
  };
  // legacy launcher icon (API < 26): 48 dp, rounded square
  const lp = Math.round(48 * s);
  files[`${dir}/ic_launcher.png`] = await savePng(sharp(groundSvg(lp, Math.round(lp * 0.22))).composite([await placed('light', lp, lp * 0.44)]), `${dir}/ic_launcher.png`);
  numbers.android[d] = Object.fromEntries(Object.entries(files).map(([f, m]) => [f.split('/').pop(), m.bytes]));
  numbers.android[d].px = px;
}
mkdirSync(`${AND}/mipmap-anydpi-v26`, { recursive: true });
writeFileSync(`${AND}/mipmap-anydpi-v26/ic_launcher.xml`, `<?xml version="1.0" encoding="utf-8"?>
<!-- LANDAS adaptive launcher icon. Layers: mipmap-*/ic_launcher_{background,foreground,monochrome}.png -->
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@mipmap/ic_launcher_background" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground" />
    <monochrome android:drawable="@mipmap/ic_launcher_monochrome" />
</adaptive-icon>
`);

// ------------------------------------------------------------------------------------------------ favicon
// SVG: the simple drawing, light tones with a dark-scheme variant (as before), rebuilt from pawikan-16.svg
const favSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><style>.b{fill:#5A8C85}.s{fill:#2F5E5C}@media (prefers-color-scheme:dark){.b{fill:#86BCB2}.s{fill:#5A948B}}</style>${limbs.map((e) => ell(e, ' class="b"')).join('')}${ell(shellE, ' class="s"')}</svg>\n`;
writeFileSync('public/favicon.svg', favSvg);
numbers.favicon.svg = { bytes: Buffer.byteLength(favSvg), gzip: gz(Buffer.from(favSvg)) };
// ICO (16, 32, 48 PNG entries) for browsers and tools that ask for /favicon.ico
{
  const lightSvg = favSvg.replace(/@media[^}]*}[^}]*}}/, '');
  const pngs = [];
  for (const s of [16, 32, 48]) pngs.push({ s, b: await sharp(Buffer.from(lightSvg), { density: 72 * s / 64 * 4 }).resize(s, s).png({ palette: true, compressionLevel: 9, effort: 10 }).toBuffer() });
  const head = Buffer.alloc(6 + 16 * pngs.length);
  head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(pngs.length, 4);
  let off = head.length;
  pngs.forEach(({ s, b }, i) => {
    const e = 6 + 16 * i;
    head.writeUInt8(s, e); head.writeUInt8(s, e + 1); head.writeUInt8(0, e + 2); head.writeUInt8(0, e + 3);
    head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6); head.writeUInt32LE(b.length, e + 8); head.writeUInt32LE(off, e + 12);
    off += b.length;
  });
  const ico = Buffer.concat([head, ...pngs.map((p) => p.b)]);
  writeFileSync('public/favicon.ico', ico);
  numbers.favicon.ico = { bytes: ico.length, sizes: [16, 32, 48] };
}

// ------------------------------------------------------------------------------------------------ splash
// Inline HTML + CSS that paints before any script: the theme's ground, then (after 400 ms, so a fast start shows only
// the ground) the resting turtle and the wordmark fade in; the turtle breathes 3 times. It sits inside #root, so
// React's first render replaces it: nothing waits for it and no code removes it.
// the resting render cropped to the turtle and its shadow (alpha > 4%), 104 CSS px wide at 2x
const restG = await geometry(`${MASCOT}/pawikan-rest-light-256.png`);
const rb = restG.box.map((v, i) => (i < 2 ? Math.max(0, v - 12) : Math.min(256, v + 12)));   // room for the faint shadow tail
const SPLASH_W = 104, SPLASH_H = Math.round(SPLASH_W * (rb[3] - rb[1]) / (rb[2] - rb[0]));
const splashImg = {};
for (const t of ['light', 'dark']) {
  splashImg[t] = await sharp(`${MASCOT}/pawikan-rest-${t}-256.png`).extract({ left: rb[0], top: rb[1], width: rb[2] - rb[0], height: rb[3] - rb[1] })
    .resize(SPLASH_W * 2, SPLASH_H * 2, { kernel: 'lanczos3' }).avif({ quality: 60, effort: 9, chromaSubsampling: '4:4:4' }).toBuffer();
  numbers.splash[`turtle-${t}-avif`] = splashImg[t].length;
}
numbers.splash.turtleCss = [SPLASH_W, SPLASH_H];
const sW = WORD_W, sWord = outline(bold, WORD, S, { x: -wordBox[0], y: CAP, tracking: TRACK }).d;
const splashCss = `<style id="landas-splash-css">` +
  `.ls-splash{position:fixed;inset:0;z-index:2147483647;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:20px;background:${GROUND.light};color:${INK.light}}` +
  `.ls-splash>*{opacity:0;animation:ls-in .3s ease-out .4s forwards}` +
  `.ls-turtle{width:${SPLASH_W}px;height:${SPLASH_H}px;background:url(data:image/avif;base64,${splashImg.light.toString('base64')}) center/contain no-repeat;transform-origin:50% 75%;animation:ls-in .3s ease-out .4s forwards,ls-breathe 4s ease-in-out .7s 3}` +
  `.ls-word{width:${r2(sW * 0.24)}px;height:${r2(CAP * 0.24)}px;fill:currentColor}` +
  `@keyframes ls-in{to{opacity:1}}@keyframes ls-breathe{50%{transform:scale(1.012,1.025)}}` +
  `@media (prefers-color-scheme:dark){.ls-splash{background:${GROUND.dark};color:${INK.dark}}.ls-turtle{background-image:url(data:image/avif;base64,${splashImg.dark.toString('base64')})}}` +
  `@media (prefers-reduced-motion:reduce){.ls-splash>*,.ls-turtle{animation:none;opacity:1}}` +
  `</style>`;
const splashHtml = `<div class="ls-splash" aria-hidden="true"><div class="ls-turtle"></div><svg class="ls-word" viewBox="0 0 ${r2(sW)} ${r2(CAP)}"><path d="${sWord}"/></svg></div>`;
numbers.splash.css = { bytes: Buffer.byteLength(splashCss), gzip: gz(Buffer.from(splashCss)) };
numbers.splash.html = { bytes: Buffer.byteLength(splashHtml), gzip: gz(Buffer.from(splashHtml)) };
numbers.splash.total = { bytes: Buffer.byteLength(splashCss + splashHtml), gzip: gz(Buffer.from(splashCss + splashHtml)) };
writeFileSync(`${OUT}/splash-snippet.html`, `<!-- LANDAS splash. 1) Paste the <style> block at the end of <head> in index.html.\n     2) Paste the <div class="ls-splash"> inside <div id="root"></div>. React's first render replaces it. -->\n${splashCss}\n${splashHtml}\n`);
// standalone test page: the same head and splash; a fake app replaces #root after ?hold= ms (default: at once)
writeFileSync(`${OUT}/splash-test.html`, `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>LANDAS splash test</title>
<script type="module" src="./splash-test-app.js"></script>
${splashCss}
</head>
<body style="margin:0">
<div id="root">${splashHtml}</div>
</body>
</html>
`);
writeFileSync(`${OUT}/splash-test-baseline.html`, `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>LANDAS splash test baseline</title>
<script type="module" src="./splash-test-app.js"></script>
</head>
<body style="margin:0">
<div id="root"></div>
</body>
</html>
`);
writeFileSync(`${OUT}/splash-test-app.js`, `// Fake app for the splash test pages: waits ?hold= ms (default 0), then replaces #root like a first React render.
const hold = Number(new URLSearchParams(location.search).get('hold') ?? 0);
const mount = () => {
  const root = document.getElementById('root');
  const app = document.createElement('main');
  app.textContent = 'App mounted';
  app.style.cssText = 'font:600 20px system-ui;padding:24px';
  root.replaceChildren(app);
  requestAnimationFrame(() => { performance.mark('app-mounted'); window.__mounted = performance.now(); });
};
setTimeout(mount, hold);
`);

writeFileSync(`${OUT}/numbers.json`, JSON.stringify(numbers, null, 1) + '\n');
console.log(JSON.stringify({ logo: geo, markRaster: numbers.markRaster, icons: numbers.icons, splash: numbers.splash, favicon: numbers.favicon }, null, 1));
