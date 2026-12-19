// The Landas logo (v2 lockup), app icons, Android adaptive icon layers and inline splash, built from committed sources.
// Run from the app root:   node pipeline/brand/build-logo.mjs
//
// The mark is the vector v2 pawikan (DESIGN.md sections 14 and 15; docs/DECISIONS.md 2026-12-19). Sources:
//   public/icons/mark.svg        the colour mark, the same drawing as src/ui/Pawikan.tsx (idle pose); used as is,
//                                inlined as vector into the lockups and the splash, rasterised for the app icons
//   public/favicon.svg           the simple drawing of the same turtle (one shell, flippers, head, trail, eye) on a 32
//                                grid: source of the one-colour mark, the monochrome icons and favicon.ico. It is read,
//                                never written.
//   public/fonts/fraunces-latin-wght.woff2   the app's own Fraunces: the wordmark "Landas" at the header's weight
//                                (600), outlined; instanced to a static TTF by fraunces_instance.py (fontTools, cached
//                                in data/build/fonts/)
//   Atkinson Hyperlegible Next Medium TTF, pinned commit, hash-checked (logo-font.mjs): the tagline, outlined
// Outputs:
//   docs/brand/logo/logo-{light,dark,lowglare}[-compact].svg, logo-mono[-compact].svg, mark-mono.svg
//   public/icons/icon-{192,512}[-maskable].png, apple-touch-icon.png, icon-monochrome-512.png, public/favicon.ico
//   docs/brand/logo/android/res/...              adaptive icon layers for the Android wrapper
//   docs/brand/logo/splash-snippet.html          the inline splash (pasted into index.html), splash-test*.html
//   docs/brand/logo/numbers.json                 measurements (build-logo-sheet.mjs makes the sheet from them)
//   index.html                                   only the splash style, the splash markup in #root and theme-color
// Encoding: sharp (pinned devDependency).
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import sharp from 'sharp';
import { fetchFont, parseFont, outline, inkBox, FONT_COMMIT } from './logo-font.mjs';

const OUT = 'docs/brand/logo';
const ICONS = 'public/icons';
const THEMES = ['light', 'dark', 'lowglare'];
const INK = { light: '#1A1C23', dark: '#E6EAF2', lowglare: '#D8D3C6' };   // --ink (design system v2)
const INK2 = { light: '#4C4F58', dark: '#AAB4CB', lowglare: '#A39E91' };  // --ink-2 (tagline)
const GROUND = { light: '#F0F0EB', dark: '#0B1020', lowglare: '#080B14' };   // --ground (v2: Papel, Gabi, night)
// app icon ground: the warm paper of the shipped v2 icons (pairs with the turtle's cream belly; launchers are not ours
// to theme, so one light ground everywhere)
const ICON_GROUND = '#FFF8E8';
export const TAGLINE = 'Find a way that fits you';
const WORD = 'Landas';
const TRACK = -0.02;               // the header title tracking (--tr-title)
const WEIGHT = 600;                // the header wordmark weight (src/app/shell.css .app-brand)
const MONO_GAP = 1.1;              // knock-out gap between the shell and the limbs in the one-colour mark (32 grid)

for (const d of [OUT, `${OUT}/android`, ICONS]) mkdirSync(d, { recursive: true });
const gz = (b) => gzipSync(b, { level: 9 }).length;
const numbers = { mark: 'public/icons/mark.svg', tagline: TAGLINE, font: { atkinsonCommit: FONT_COMMIT }, logo: {}, icons: {}, android: {}, splash: {}, favicon: {} };
const r2 = (v) => +v.toFixed(2);

// ------------------------------------------------------------------------------------------------ fonts and type
const FR = `data/build/fonts/fraunces-${WEIGHT}.ttf`;
if (!existsSync(FR)) {
  const py = spawnSync('python', ['pipeline/brand/fraunces_instance.py', FR, String(WEIGHT)], { encoding: 'utf8' });
  if (py.status !== 0) throw new Error(`fraunces_instance.py failed (needs fontTools with brotli):\n${py.stderr}`);
}
const title = parseFont(readFileSync(FR));
const medium = parseFont(await fetchFont('AtkinsonHyperlegibleNext-Medium.ttf'));
const S = 100;                                     // wordmark size in logo units
const wordBox = inkBox(title, WORD, S, TRACK);     // [x0, top (negative), x1, bottom]
const WORD_W = wordBox[2] - wordBox[0];
const CAP = title.capHeight * S / title.upm;
// tagline: Atkinson Medium, sized so its ink width matches the wordmark's
const tag100 = inkBox(medium, TAGLINE, 100);
const T = 100 * WORD_W / (tag100[2] - tag100[0]);
const tagBox = inkBox(medium, TAGLINE, T);
numbers.font.wordmark = { family: 'Fraunces', weight: WEIGHT, tracking: TRACK, size: S, capHeight: r2(CAP), inkWidth: r2(WORD_W) };
numbers.font.tagline = { family: 'Atkinson Hyperlegible Next Medium', size: r2(T), ratioToWordmark: r2(T / S) };

// ------------------------------------------------------------------------------------------------ the vector mark
const MARK = readFileSync('public/icons/mark.svg', 'utf8');
const markBody = MARK.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '').replace(/<title>[\s\S]*?<\/title>/, '')
  .replace(/ class="[^"]*"/g, '');
const GROUND_SHADOW = /<ellipse fill="url\(#_R_2_shadow\)" cx="129" cy="211"[^>]*><\/ellipse>/;
if (!GROUND_SHADOW.test(markBody)) throw new Error('mark.svg: ground shadow ellipse not found (the Android foreground drops it)');
// the mark's inner markup with ids made unique for the file or page it is inlined into
const markInner = (prefix, { shadow = true } = {}) => (shadow ? markBody : markBody.replace(GROUND_SHADOW, '')).replace(/_R_2_/g, `${prefix}-`);
const markSvg = (opts) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">${markInner('m', opts)}</svg>`;
const MARK_RASTER = 1024;          // rasterised once per variant for geometry and the icons
const markPng = async (opts) => sharp(Buffer.from(markSvg(opts)), { density: 72 * MARK_RASTER / 256 }).resize(MARK_RASTER, MARK_RASTER).png().toBuffer();
const markFull = await markPng({ shadow: true }), markFig = await markPng({ shadow: false });

async function rgba(input) {
  const { data, info } = await sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height };
}
// minimal enclosing circle of the pixels above an alpha threshold (grid search, 1 px), and the tight box
async function geometry(input, th = 0.04) {
  const { data, w, h } = await rgba(input);
  const pts = []; let b = [w, h, 0, 0];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > th * 255) {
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
const GF = await geometry(markFull), GN = await geometry(markFig);
const U = 256 / MARK_RASTER;       // raster px -> mark units
numbers.markGeometry = { withShadow: { box: GF.box.map((v) => r2(v * U)), radius: r2(GF.r * U) }, figure: { box: GN.box.map((v) => r2(v * U)), radius: r2(GN.r * U) } };

// the mark placed on a square canvas of `size` with its enclosing circle centred and of radius `radius`
async function placed(size, radius, { shadow = true } = {}) {
  const g = shadow ? GF : GN, src = shadow ? markFull : markFig;
  const k = radius / g.r, side = Math.round(MARK_RASTER * k);
  const t = await sharp(src).resize(side, side, { kernel: 'lanczos3' }).png().toBuffer();
  const left = Math.round(size / 2 - g.cx * k), top = Math.round(size / 2 - g.cy * k);
  const cl = Math.max(0, -left), ct = Math.max(0, -top);
  const cw = Math.min(side - cl, size - Math.max(0, left)), ch = Math.min(side - ct, size - Math.max(0, top));
  const piece = await sharp(t).extract({ left: cl, top: ct, width: cw, height: ch }).png().toBuffer();
  return { input: piece, left: Math.max(0, left), top: Math.max(0, top) };
}

// ------------------------------------------------------------------------------------------------ the simple drawing
// public/favicon.svg: rear flippers, shell (fill), trail (stroke), front flipper, head, eye (fill) on a 32 grid
const FAV = readFileSync('public/favicon.svg', 'utf8');
const favParts = [...FAV.matchAll(/<(path|circle)\b([^>]*?)\/?>/g)].map((m) => ({ tag: m[1], attrs: m[2] }));
const attr = (p, n) => (p.attrs.match(new RegExp(`\\b${n}="([^"]*)"`)) ?? [])[1];
const shellP = favParts.find((p) => p.tag === 'path' && attr(p, 'fill') && attr(p, 'fill') !== 'none');
const trailP = favParts.find((p) => p.tag === 'path' && attr(p, 'stroke'));
const eyeP = favParts.find((p) => p.tag === 'circle' && attr(p, 'fill'));
const limbP = favParts.filter((p) => p !== shellP && p !== trailP && p !== eyeP);
if (!shellP || !trailP || !eyeP || limbP.length < 3) throw new Error('could not read the parts of public/favicon.svg');
const geom = (p) => (p.tag === 'path' ? `<path d="${attr(p, 'd')}"/>` : `<circle cx="${attr(p, 'cx')}" cy="${attr(p, 'cy')}" r="${attr(p, 'r')}"/>`);
// one-colour mark (32 grid): limbs and head cut free of the shell by a thin gap; trail and eye knocked out
const monoMark = (id, fill, tx = 0, ty = 0, sc = 1) =>
  `<g transform="translate(${r2(tx)} ${r2(ty)}) scale(${+sc.toFixed(4)})" fill="${fill}">` +
  `<mask id="${id}-a" maskUnits="userSpaceOnUse" x="-2" y="-2" width="36" height="36"><rect x="-2" y="-2" width="36" height="36" fill="#fff"/>` +
  `<path d="${attr(shellP, 'd')}" fill="#000" stroke="#000" stroke-width="${MONO_GAP * 2}" stroke-linejoin="round"/>${geom(eyeP).replace('/>', ' fill="#000"/>')}</mask>` +
  `<mask id="${id}-b" maskUnits="userSpaceOnUse" x="-2" y="-2" width="36" height="36"><rect x="-2" y="-2" width="36" height="36" fill="#fff"/>` +
  `<path d="${attr(trailP, 'd')}" fill="none" stroke="#000" stroke-width="${attr(trailP, 'stroke-width') ?? 2.4}" stroke-linecap="round"/></mask>` +
  `<g mask="url(#${id}-a)">${limbP.map(geom).join('')}</g><g mask="url(#${id}-b)">${geom(shellP)}</g></g>`;
const SB = [0, 3.9, 32, 28.6];     // ink box of the simple drawing on its 32 grid (measured once, checked below)
{
  const g = await geometry(await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">${monoMark('t', '#000')}</svg>`), { density: 72 * 16 }).resize(512, 512).png().toBuffer(), 0.25);
  const box = g.box.map((v) => v / 16);
  for (let i = 0; i < 4; i++) SB[i] = r2(box[i]);
  numbers.monoGeometry = { box: SB };
}

// ------------------------------------------------------------------------------------------------ logo lockups
const MB = GF.box.map((v) => v * U);                 // the mark's box in mark units (with its soft shadow)
const MW = MB[2] - MB[0], MH = MB[3] - MB[1];
function lockup({ theme, mono, tagline }) {
  const id = `landas-logo-${mono ? 'mono' : theme}${tagline ? '' : '-compact'}`;
  // text block: wordmark ink top to baseline 0; tagline below
  const top = wordBox[1];
  const lineGap = CAP * 0.30;
  const tagBase = lineGap - tagBox[1];
  const blockBottom = tagline ? tagBase + Math.max(0, tagBox[3]) : Math.max(0, wordBox[3]);
  const blockH = blockBottom - top;
  let markW, markH, markG;
  if (mono) {
    markH = tagline ? blockH * 0.98 : CAP * 1.25;
    const k = markH / (SB[3] - SB[1]); markW = (SB[2] - SB[0]) * k;
    const y = top + blockH / 2 - markH / 2;
    markG = monoMark(`${id}-k`, '#1A1C23', -SB[0] * k, y - SB[1] * k, k);
  } else {
    markH = tagline ? blockH * 1.18 : CAP * 1.55;
    const k = markH / MH; markW = MW * k;
    const y = top + blockH / 2 - markH / 2 + (tagline ? 0 : CAP * 0.06);
    markG = `<g transform="translate(${r2(-MB[0] * k)} ${r2(y - MB[1] * k)}) scale(${+k.toFixed(4)})">${markInner(id)}</g>`;
  }
  const gap = CAP * 0.36;
  const textX = markW + gap - wordBox[0];
  const word = outline(title, WORD, S, { x: textX, y: 0, tracking: TRACK }).d;
  const tag = tagline ? outline(medium, TAGLINE, T, { x: textX + wordBox[0] - tagBox[0], y: tagBase }).d : '';
  const fg = mono ? '#1A1C23' : INK[theme], fg2 = mono ? '#1A1C23' : INK2[theme];
  const markTop = top + blockH / 2 - markH / 2 + (!mono && !tagline ? CAP * 0.06 : 0);
  const vTop = Math.min(markTop, top), vBottom = Math.max(markTop + markH, blockBottom);
  const W = textX + wordBox[2], H = vBottom - vTop;
  const vb = `0 ${r2(vTop)} ${r2(W)} ${r2(H)}`;
  const label = tagline ? `Landas. ${TAGLINE}` : 'Landas';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" width="${r2(W * 0.6)}" height="${r2(H * 0.6)}" role="img" aria-label="${label}">` +
    `<title>${label}</title><g id="icon">${markG}</g><path id="wordmark" fill="${fg}" d="${word}"/>` +
    (tagline ? `<path id="tagline" fill="${fg2}" d="${tag}"/>` : '') + `</svg>\n`;
  return { svg, W, H, markH, cap: CAP, tagSize: T };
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
writeFileSync(`${OUT}/mark-mono.svg`, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" role="img" aria-label="Landas"><title>Landas</title>${monoMark('landas-mark-k', '#1A1C23')}</svg>\n`);

// ------------------------------------------------------------------------------------------------ icons
const groundSvg = (size, radius) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${radius}" fill="${ICON_GROUND}"/></svg>`);
const PNG_Q = { palette: true, quality: 90, effort: 10, compressionLevel: 9, dither: 0.6 };
// palette PNG (the one lossy step), then the smallest of the lossless re-encodes of those exact pixels
async function savePng(img, file, { opaque = false } = {}) {
  const raw = await img.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const src = sharp(raw.data, { raw: { width: raw.info.width, height: raw.info.height, channels: 4 } });
  const q = await (opaque ? src.clone().removeAlpha() : src.clone()).png(PNG_Q).toBuffer();
  const qRaw = await sharp(q).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const qs = sharp(qRaw.data, { raw: { width: qRaw.info.width, height: qRaw.info.height, channels: 4 } });
  const cands = [q, await (opaque ? qs.clone().removeAlpha() : qs.clone()).png({ compressionLevel: 9, adaptiveFiltering: true, effort: 10 }).toBuffer()];
  const best = cands.reduce((a, b) => (b.length < a.length ? b : a));
  writeFileSync(file, best);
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
  const img = sharp(groundSvg(size, radius)).composite([await placed(size, turtleR)]);
  const m = await savePng(img, file, { opaque });
  numbers.icons[file] = { size, turtleRadiusPct: r2(100 * turtleR / size), ...m };
}
// "any": full square (launchers and browsers apply their own mask), turtle enclosing circle 44% of the side
await appIcon(`${ICONS}/icon-192.png`, 192, { turtleR: 192 * 0.44 });
await appIcon(`${ICONS}/icon-512.png`, 512, { turtleR: 512 * 0.44 });
// maskable: the whole turtle, soft shadow included, inside a circle of 32% (the safe zone is 40%)
await appIcon(`${ICONS}/icon-192-maskable.png`, 192, { turtleR: 192 * 0.32 });
await appIcon(`${ICONS}/icon-512-maskable.png`, 512, { turtleR: 512 * 0.32 });
// Apple touch icon: 180, opaque, square (iOS applies its own corner mask), turtle inside 38%
await appIcon(`${ICONS}/apple-touch-icon.png`, 180, { turtleR: 180 * 0.38, opaque: true });

// one-colour drawing rasterised (white on transparent: monochrome icons use the alpha only), its box's half-diagonal
// fitted to `radius` and centred
async function monoPng(size, radius, fill = '#FFFFFF') {
  const k = 2 * radius / Math.hypot(SB[2] - SB[0], SB[3] - SB[1]);
  const cx = (SB[0] + SB[2]) / 2, cy = (SB[1] + SB[3]) / 2;
  return sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${monoMark('k', fill, size / 2 - cx * k, size / 2 - cy * k, k)}</svg>`));
}
{
  const m = await savePng(await monoPng(512, 512 * 0.38), `${ICONS}/icon-monochrome-512.png`);
  numbers.icons[`${ICONS}/icon-monochrome-512.png`] = { size: 512, ...m };
}

// ------------------------------------------------------------------------------------------------ Android adaptive layers
// 108 x 108 dp layers; the inner 72 dp shows through the mask; the 66 dp centre circle is never clipped
// (developer.android.com/develop/ui/views/launch/icon_design_adaptive). The turtle's enclosing circle is 31 dp in
// radius (62 dp across, inside 66 and over the 48 dp minimum); the foreground drops the ground shadow.
const DENS = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
const AND = `${OUT}/android/res`;
const FG_R_DP = 31, MONO_R_DP = 30;
for (const [d, s] of Object.entries(DENS)) {
  const dir = `${AND}/mipmap-${d}`; mkdirSync(dir, { recursive: true });
  const px = Math.round(108 * s);
  const fg = sharp({ create: { width: px, height: px, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite([await placed(px, FG_R_DP * s, { shadow: false })]);
  const files = {
    [`${dir}/ic_launcher_foreground.png`]: await savePng(fg, `${dir}/ic_launcher_foreground.png`),
    [`${dir}/ic_launcher_background.png`]: await savePng(sharp(groundSvg(px, 0)), `${dir}/ic_launcher_background.png`, { opaque: true }),
    [`${dir}/ic_launcher_monochrome.png`]: await savePng(await monoPng(px, MONO_R_DP * s), `${dir}/ic_launcher_monochrome.png`),
  };
  const lp = Math.round(48 * s);    // legacy launcher icon (API < 26): 48 dp, rounded square
  files[`${dir}/ic_launcher.png`] = await savePng(sharp(groundSvg(lp, Math.round(lp * 0.22))).composite([await placed(lp, lp * 0.42)]), `${dir}/ic_launcher.png`);
  numbers.android[d] = Object.fromEntries(Object.entries(files).map(([f, m]) => [f.split('/').pop(), m.bytes]));
  numbers.android[d].px = px;
}
mkdirSync(`${AND}/mipmap-anydpi-v26`, { recursive: true });
writeFileSync(`${AND}/mipmap-anydpi-v26/ic_launcher.xml`, `<?xml version="1.0" encoding="utf-8"?>
<!-- Landas adaptive launcher icon. Layers: mipmap-*/ic_launcher_{background,foreground,monochrome}.png -->
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@mipmap/ic_launcher_background" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground" />
    <monochrome android:drawable="@mipmap/ic_launcher_monochrome" />
</adaptive-icon>
`);

// ------------------------------------------------------------------------------------------------ favicon
// public/favicon.svg is the source drawing (kept as committed); favicon.ico is rasterised from its light tones
numbers.favicon.svg = { bytes: Buffer.byteLength(FAV), gzip: gz(Buffer.from(FAV)) };
{
  const lightSvg = FAV.replace(/<style>[\s\S]*?<\/style>/, '');
  const pngs = [];
  for (const s of [16, 32, 48]) pngs.push({ s, b: await sharp(Buffer.from(lightSvg), { density: 72 * s / 32 * 4 }).resize(s, s).png({ palette: true, compressionLevel: 9, effort: 10 }).toBuffer() });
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
// Inline HTML + CSS that paints before any script: the theme's ground at once, then (after 400 ms, so a fast start shows
// only the ground) the vector mark and the wordmark fade in; the turtle breathes 3 times. It sits inside #root, so
// React's first render replaces it: nothing waits for it and no code removes it. No image is fetched: the mark is
// inline SVG (its gradients are referenced by local #ids only).
const SPLASH_W = 120;
const sb = MB.map((v, i) => (i < 2 ? v - 2 : v + 2));
const SPLASH_H = Math.round(SPLASH_W * (sb[3] - sb[1]) / (sb[2] - sb[0]));
const sWord = outline(title, WORD, S, { x: -wordBox[0], y: -wordBox[1], tracking: TRACK }).d;
const sWH = wordBox[3] - wordBox[1];
const WORD_PX = 30;                // the wordmark's ink height on the splash, in CSS px
const splashCss = `<style id="landas-splash-css">` +
  `.ls-splash{position:fixed;inset:0;z-index:2147483647;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:${GROUND.light};color:${INK.light}}` +
  `.ls-splash>*{opacity:0;animation:ls-in .3s ease-out .4s forwards}` +
  `.ls-mark{width:${SPLASH_W}px;height:${SPLASH_H}px;transform-origin:50% 80%;animation:ls-in .3s ease-out .4s forwards,ls-breathe 4s ease-in-out .7s 3}` +
  `.ls-word{width:${r2(WORD_W * WORD_PX / sWH)}px;height:${WORD_PX}px;fill:currentColor}` +
  `@keyframes ls-in{to{opacity:1}}@keyframes ls-breathe{50%{transform:translateY(-3px)}}` +
  `@media (prefers-color-scheme:dark){.ls-splash{background:${GROUND.dark};color:${INK.dark}}}` +
  `@media (prefers-reduced-motion:reduce){.ls-splash>*,.ls-mark{animation:none;opacity:1}}` +
  `</style>`;
const splashHtml = `<div class="ls-splash" aria-hidden="true">` +
  `<svg class="ls-mark" viewBox="${r2(sb[0])} ${r2(sb[1])} ${r2(sb[2] - sb[0])} ${r2(sb[3] - sb[1])}">${markInner('ls')}</svg>` +
  `<svg class="ls-word" viewBox="0 0 ${r2(WORD_W)} ${r2(sWH)}"><path d="${sWord}"/></svg></div>`;
numbers.splash.markCss = [SPLASH_W, SPLASH_H];
numbers.splash.css = { bytes: Buffer.byteLength(splashCss), gzip: gz(Buffer.from(splashCss)) };
numbers.splash.html = { bytes: Buffer.byteLength(splashHtml), gzip: gz(Buffer.from(splashHtml)) };
numbers.splash.total = { bytes: Buffer.byteLength(splashCss + splashHtml), gzip: gz(Buffer.from(splashCss + splashHtml)) };
writeFileSync(`${OUT}/splash-snippet.html`, `<!-- Landas splash. 1) Paste the <style> block at the end of <head> in index.html.\n     2) Paste the <div class="ls-splash"> inside <div id="root"></div>. React's first render replaces it. -->\n${splashCss}\n${splashHtml}\n`);
const testPage = (titleText, body) => `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${titleText}</title>
<script type="module" src="./splash-test-app.js"></script>
${body ? splashCss : ''}
</head>
<body style="margin:0">
<div id="root">${body ? splashHtml : ''}</div>
</body>
</html>
`;
writeFileSync(`${OUT}/splash-test.html`, testPage('Landas splash test', true));
writeFileSync(`${OUT}/splash-test-baseline.html`, testPage('Landas splash test baseline', false));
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

// index.html: the splash style block, the splash markup inside #root and the theme-color metas (v2 grounds), replaced
// in place; nothing else in the file is touched
{
  const p = 'index.html';
  let html = readFileSync(p, 'utf8');
  const before = html;
  html = html.replace(/<style id="landas-splash-css">[\s\S]*?<\/style>/, splashCss);
  html = html.replace(/<div id="root"><div class="ls-splash"[\s\S]*?<\/svg><\/div><\/div>/, `<div id="root">${splashHtml}</div>`);
  html = html.replace(/[ \t]*<meta name="theme-color"[^>]*\/>\r?\n(?:[ \t]*<meta name="theme-color"[^>]*\/>\r?\n)*/,
    `    <meta name="theme-color" content="${GROUND.light}" media="(prefers-color-scheme: light)" />\n` +
    `    <meta name="theme-color" content="${GROUND.dark}" media="(prefers-color-scheme: dark)" />\n`);
  if (!html.includes(splashCss) || !html.includes(splashHtml) || !html.includes(`content="${GROUND.dark}"`)) throw new Error('index.html: splash or theme-color not found to replace');
  if (html !== before) writeFileSync(p, html);
  numbers.splash.indexHtml = 'splash and theme-color in index.html match the snippet';
}

writeFileSync(`${OUT}/numbers.json`, JSON.stringify(numbers, null, 1) + '\n');
console.log(JSON.stringify({ logo: geo, icons: numbers.icons, splash: numbers.splash, favicon: numbers.favicon }, null, 1));
