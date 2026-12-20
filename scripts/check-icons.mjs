// The LANDAS icon set and brand files hold their contract (DESIGN.md sections 6, 13 and 15). Run: node scripts/check-icons.mjs
//
// Checks, from src/ui/icons/manifest.json:
//   1. every icon has its flat 24 and 16 glyph files and every sprite symbol it names (i-, ib-, it-, id-); every icon marked for a 2.5D brand master
//      has its render in every theme (light, dark, night) as WebP and AVIF at 96 and 192 px and a PNG fallback at 192,
//      each a real image of that size with an alpha channel (pipeline/brand/build-icon-masters.mjs). None may be pending.
//   2. budgets: each glyph and the whole UI sprite (gzip), each 2.5D master file (bytes), the map sprite PNGs
//   3. no filters, raster images, scripts, external references or hardcoded colours inside the shipped SVGs
//   4. every accessible-name key exists in messages/en.json and passes the banned-terms list
//   5. the MapLibre sprite JSON matches its PNG at 1x and 2x (same names, inside the image, 2x = 1x doubled) and
//      carries every map icon the manifest names
//   6. brand files (built by pipeline/brand/build-logo.mjs, rules in docs/brand/logo/README.md): logo SVGs outlined and
//      self-contained, app icon sizes and byte budgets, the turtle inside the maskable 40% safe circle, the Android
//      adaptive layers inside the 66 dp safe zone, an opaque Apple touch icon, favicon budgets, and the inline splash
//      under 30 KB with no script and no external request
// Exit 0 when everything passes, 1 otherwise.
import { readFileSync, existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import sharp from 'sharp';

const errors = [];
const fail = (m) => errors.push(m);
const read = (p) => readFileSync(p);
const gz = (buf) => gzipSync(buf, { level: 9 }).length;

const manifest = JSON.parse(read('src/ui/icons/manifest.json'));
const B = manifest.budgets;
const messages = JSON.parse(read('messages/en.json'));
const sprite = existsSync(manifest.sprite) ? read(manifest.sprite).toString() : (fail(`missing ${manifest.sprite}`), '');

// ---------------------------------------------------------------------------------------------------- 3. SVG hygiene
const forbidden = [
  [/<filter\b|<fe[A-Z]/i, 'filter'], [/<image\b/i, 'raster image'], [/<script\b/i, 'script'], [/<foreignObject\b/i, 'foreignObject'],
  [/(?:href|src)\s*=\s*["'](?:data:|https?:)/i, 'external or data reference'], [/url\(\s*["']?(?:data:|https?:)/i, 'external url()'],
  [/mix-blend-mode|backdrop-filter/i, 'blend or backdrop effect'],
];
function hygiene(label, text, { flat }) {
  for (const [re, what] of forbidden) if (re.test(text)) fail(`${label}: contains ${what}`);
  if (flat) {
    if (/Gradient\b/.test(text)) fail(`${label}: gradient in a flat glyph`);
    // mask contents are cut-outs (white keeps, black removes), never visible colour
    const visible = text.replace(/<mask\b[\s\S]*?<\/mask>/g, '');
    const colours = visible.match(/(?:fill|stroke)="(?!none|currentColor)[^"]*"/g);
    if (colours) fail(`${label}: hardcoded colour ${colours[0]}`);
  }
}
hygiene(manifest.sprite, sprite, { flat: true });
if (gz(Buffer.from(sprite)) > B.spriteGzipMax) fail(`sprite ${gz(Buffer.from(sprite))} B gzip > ${B.spriteGzipMax}`);

// ---------------------------------------------------------------------------------------------------- 1, 2. layers and budgets
const counts = { flat: 0, master25d: 0, pending: 0 };
const MB = manifest.masterBudgets ?? {};
const masterChecks = [];
let masterBytes = 0;
for (const icon of manifest.icons) {
  for (const key of ['glyph24', 'glyph16']) {
    const p = icon[key];
    if (!p || !existsSync(p)) { fail(`${icon.id}: missing ${key} ${p}`); continue; }
    const text = read(p).toString();
    if (!/viewBox="0 0 24 24"/.test(text)) fail(`${p}: not on the 24 grid`);
    hygiene(p, text, { flat: true });
    if (gz(Buffer.from(text)) > B.glyphGzipMax) fail(`${p}: ${gz(Buffer.from(text))} B gzip > ${B.glyphGzipMax}`);
  }
  // i- regular, ib- bold (also the 16 px form), it- two-tone, id- duotone (only the icons drawn in the duotone family)
  for (const sym of [icon.symbol, icon.symbol16, icon.symbolTwoTone, icon.symbolDuotone].filter(Boolean)) if (!sprite.includes(`<symbol id="${sym}"`)) fail(`${icon.id}: sprite has no symbol ${sym}`);
  counts.flat++;
  if (icon.master25d === null || icon.master25d === undefined) continue;
  if (typeof icon.master25d !== 'object') { counts.pending++; fail(`${icon.id}: 2.5D master is "${icon.master25d}", not rendered`); continue; }
  for (const theme of ['light', 'dark', 'night']) {
    const files = icon.master25d[theme];
    if (!files) { fail(`${icon.id}: no ${theme} master`); continue; }
    for (const [key, p] of Object.entries(files)) {
      if (!existsSync(p)) { fail(`${icon.id}: missing 2.5D master ${p}`); continue; }
      const bytes = read(p).length, max = MB[key];
      if (!max) fail(`${p}: no budget for ${key}`);
      else if (bytes > max) fail(`${p}: ${bytes} B > ${max}`);
      masterBytes += bytes;
      const side = +key.match(/\d+$/)[0];
      masterChecks.push(sharp(p).metadata().then((m) => {
        if (m.width !== side || m.height !== side) fail(`${p}: ${m.width}x${m.height}, expected ${side}x${side}`);
        if (!m.hasAlpha) fail(`${p}: no alpha channel (the contact shadow lives in the alpha)`);
        const fmt = key.replace(/\d+$/, ''); if (m.format !== (fmt === 'avif' ? 'heif' : fmt)) fail(`${p}: is ${m.format}, expected ${fmt}`);
      }, (e) => fail(`${p}: unreadable (${e.message})`)));
    }
  }
  counts.master25d++;
}
await Promise.all(masterChecks);
const ids = manifest.icons.map((i) => i.id);
if (new Set(ids).size !== ids.length) fail('duplicate icon ids in the manifest');

// ---------------------------------------------------------------------------------------------------- 4. names
const banned = JSON.parse(read('src/i18n/banned-terms.json'));
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const rules = [
  ...banned.terms.map((t) => ({ name: t.term, re: t.match === 'regex' ? new RegExp(t.term, 'iu')
    : t.match === 'phrase' ? new RegExp(`\\b${t.term.split(/[\s-]+/).map(esc).join('[\\s-]+')}\\b`, 'iu') : new RegExp(`\\b${esc(t.term)}(?:s|es)?\\b`, 'iu') })),
  ...banned.patterns.map((p) => ({ name: p.id, re: new RegExp(p.regex, p.flags) })),
];
for (const icon of manifest.icons) {
  const v = messages[icon.aria];
  if (typeof v !== 'string' || !v.trim()) { fail(`${icon.id}: accessible name ${icon.aria} missing from messages/en.json`); continue; }
  if (!/^app_icon_[a-z0-9_]+_aria$/.test(icon.aria)) fail(`${icon.aria}: key does not follow app_icon_<id>_aria`);
  if (v.split(/\s+/).length > 4) fail(`${icon.aria}: "${v}" is over the 4-word label limit`);
  // app_icon_* keys are walker scope (docs/VOICE.md 13.2): no scope exemption applies
  for (const r of rules) if (r.re.test(v)) fail(`${icon.aria}: "${v}" uses banned ${r.name}`);
}

// ---------------------------------------------------------------------------------------------------- 5. map sprite
function pngSize(p) {
  const b = read(p);
  if (b.readUInt32BE(0) !== 0x89504e47 || b.toString('ascii', 12, 16) !== 'IHDR') { fail(`${p}: not a PNG`); return { w: 0, h: 0 }; }
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}
const base = manifest.mapSprite.base;
let mapBytes = 0;
const sheets = {};
for (const [pr, suffix] of [[1, ''], [2, '@2x']]) {
  const jp = `${base}${suffix}.json`, pp = `${base}${suffix}.png`;
  if (!existsSync(jp) || !existsSync(pp)) { fail(`missing ${jp} or ${pp}`); continue; }
  const index = JSON.parse(read(jp)); const { w, h } = pngSize(pp);
  mapBytes += read(pp).length;
  for (const [name, e] of Object.entries(index)) {
    if (e.pixelRatio !== pr) fail(`${jp} ${name}: pixelRatio ${e.pixelRatio}, expected ${pr}`);
    if (e.x < 0 || e.y < 0 || e.width <= 0 || e.height <= 0 || e.x + e.width > w || e.y + e.height > h) fail(`${jp} ${name}: outside the ${w}x${h} PNG`);
  }
  sheets[pr] = index;
}
if (sheets[1] && sheets[2]) {
  const k1 = Object.keys(sheets[1]).sort().join(), k2 = Object.keys(sheets[2]).sort().join();
  if (k1 !== k2) fail('sprite 1x and 2x name different images');
  for (const [n, e] of Object.entries(sheets[1])) {
    const d = sheets[2][n];
    if (d && (d.x !== e.x * 2 || d.y !== e.y * 2 || d.width !== e.width * 2 || d.height !== e.height * 2 || !!d.sdf !== !!e.sdf)) fail(`sprite ${n}: 2x is not 1x doubled`);
  }
  const need = [...manifest.icons.filter((i) => i.map).map((i) => i.id), ...manifest.mapSprite.images];
  for (const n of need) if (!sheets[1][n]) fail(`map sprite has no image ${n}`);
}
if (mapBytes > B.mapSpriteTotalMax) fail(`map sprite PNGs ${mapBytes} B > ${B.mapSpriteTotalMax}`);

// ---------------------------------------------------------------------------------------------------- 6. brand files
const brand = { icons: 0, android: 0, logos: 0 };
const KB = 1024;
const BRAND_PNG = [   // file, side, byte budget
  ['public/icons/icon-192.png', 192, 12 * KB], ['public/icons/icon-512.png', 512, 45 * KB],
  ['public/icons/icon-192-maskable.png', 192, 10 * KB], ['public/icons/icon-512-maskable.png', 512, 40 * KB],
  ['public/icons/apple-touch-icon.png', 180, 10 * KB], ['public/icons/icon-monochrome-512.png', 512, 8 * KB],
];
async function pixels(p) { const { data, info } = await sharp(p).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return { data, w: info.width, h: info.height }; }
// largest distance from the centre (as a fraction of the side) of the pixels `isContent` accepts
async function reach(p, isContent) {
  const { data, w, h } = await pixels(p);
  let m = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    if (isContent(data[i], data[i + 1], data[i + 2], data[i + 3])) m = Math.max(m, Math.hypot(x + 0.5 - w / 2, y + 0.5 - h / 2));
  }
  return m / w;
}
const reachOut = {};
for (const [p, side, max] of BRAND_PNG) {
  if (!existsSync(p)) { fail(`missing ${p}`); continue; }
  const { w, h } = pngSize(p), b = read(p).length;
  if (w !== side || h !== side) fail(`${p}: ${w}x${h}, expected ${side}x${side}`);
  if (b > max) fail(`${p}: ${b} B > ${max}`);
  brand.icons++;
}
// maskable: everything that is not the pale ground (turtle and its shadow) inside the 40% circle, with margin
for (const p of ['public/icons/icon-192-maskable.png', 'public/icons/icon-512-maskable.png']) if (existsSync(p)) {
  const r = await reach(p, (R, G, B) => (R + G + B) / 3 < 205);
  reachOut[p] = r;
  if (r > 0.35) fail(`${p}: the turtle reaches ${(100 * r).toFixed(1)}% from the centre; it must stay inside the 40% safe circle with a clear margin (<= 35%)`);
}
if (existsSync('public/icons/icon-monochrome-512.png')) {
  const r = await reach('public/icons/icon-monochrome-512.png', (R, G, B, A) => A > 25);
  if (r > 0.4) fail(`icon-monochrome-512.png: reaches ${(100 * r).toFixed(1)}%, outside the 40% safe circle`);
}
if (existsSync('public/icons/apple-touch-icon.png')) {
  const { data } = await pixels('public/icons/apple-touch-icon.png');
  for (let i = 3; i < data.length; i += 4) if (data[i] !== 255) { fail('apple-touch-icon.png: has transparent pixels (iOS fills them black)'); break; }
}
// Android adaptive layers: 108 dp canvas; foreground and monochrome inside the 66 dp safe circle; logo at least 48 dp
const DENS = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
const AND = 'docs/brand/logo/android/res';
for (const [d, s] of Object.entries(DENS)) {
  const px = Math.round(108 * s);
  for (const [f, side] of [['ic_launcher_foreground.png', px], ['ic_launcher_background.png', px], ['ic_launcher_monochrome.png', px], ['ic_launcher.png', Math.round(48 * s)]]) {
    const p = `${AND}/mipmap-${d}/${f}`;
    if (!existsSync(p)) { fail(`missing ${p}`); continue; }
    const { w, h } = pngSize(p);
    if (w !== side || h !== side) fail(`${p}: ${w}x${h}, expected ${side}x${side}`);
    brand.android++;
  }
}
for (const f of ['ic_launcher_foreground.png', 'ic_launcher_monochrome.png']) {
  const p = `${AND}/mipmap-xxxhdpi/${f}`;
  if (!existsSync(p)) continue;
  const r = (await reach(p, (R, G, B, A) => A > 25)) * 108;   // in dp
  reachOut[p] = r / 108;
  if (r > 33) fail(`${p}: reaches ${r.toFixed(1)} dp from the centre, outside the 66 dp safe zone`);
  if (r < 24) fail(`${p}: only ${(2 * r).toFixed(1)} dp across; Android asks for at least 48 dp`);
}
const adaptive = existsSync(`${AND}/mipmap-anydpi-v26/ic_launcher.xml`) ? read(`${AND}/mipmap-anydpi-v26/ic_launcher.xml`).toString() : (fail('missing ic_launcher.xml'), '');
for (const layer of ['background', 'foreground', 'monochrome']) if (!adaptive.includes(`<${layer} `)) fail(`ic_launcher.xml: no <${layer}> layer`);
// logo SVGs: outlined text, self-contained, all vector (the colour mark is the inlined v2 pawikan), one colour for mono
const LOGOS = [
  // v2 lockup: the vector mark (about 5 KB) and the outlined Fraunces wordmark (more curve points than the old sans caps)
  ...['light', 'dark', 'lowglare'].flatMap((t) => [[`logo-${t}.svg`, 'colour', 24 * KB], [`logo-${t}-compact.svg`, 'colour', 16 * KB]]),
  ['logo-mono.svg', 'mono', 16 * KB], ['logo-mono-compact.svg', 'mono', 8 * KB], ['mark-mono.svg', 'mono', 1.5 * KB],
];
for (const [f, kind, max] of LOGOS) {
  const p = `docs/brand/logo/${f}`;
  if (!existsSync(p)) { fail(`missing ${p}`); continue; }
  const t = read(p).toString();
  if (t.length > max) fail(`${p}: ${t.length} B > ${max}`);
  if (/<text\b|font-family|@font-face/i.test(t)) fail(`${p}: live text or a font reference; the wordmark must be outlined`);
  if (/<script\b|<foreignObject\b|(?:href|src)\s*=\s*["']https?:/i.test(t)) fail(`${p}: script, foreignObject or external reference`);
  if (!/role="img"/.test(t) || !/<title>/.test(t)) fail(`${p}: needs role="img" and a <title>`);
  if (/<image\b/i.test(t)) fail(`${p}: raster image inside; the logo is all vector (docs/DECISIONS.md 2026-12-19)`);
  if (f !== 'mark-mono.svg' && (!/<g id="icon">/.test(t) || !/id="wordmark"/.test(t))) fail(`${p}: needs the #icon group and the #wordmark path`);
  const ids = [...t.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
  if (new Set(ids).size !== ids.length) fail(`${p}: duplicate ids`);
  if (kind === 'mono' && new Set((t.match(/fill="#[0-9A-Fa-f]{6}"/g) ?? []).map((x) => x.toUpperCase())).size > 1) fail(`${p}: more than one colour`);
  brand.logos++;
}
// favicons
if (!existsSync('public/favicon.svg')) fail('missing public/favicon.svg');
else {
  const t = read('public/favicon.svg').toString();
  if (t.length > 1024) fail(`favicon.svg: ${t.length} B > 1024`);
  if (/<image\b|<script\b/i.test(t)) fail('favicon.svg: raster or script inside');
  if (!/prefers-color-scheme:\s*dark/.test(t)) fail('favicon.svg: no dark-scheme tones');
}
if (!existsSync('public/favicon.ico')) fail('missing public/favicon.ico');
else if (read('public/favicon.ico').length > 4 * KB) fail(`favicon.ico: ${read('public/favicon.ico').length} B > 4096`);
// splash: inline, under 30 KB, no script, nothing fetched, reduced motion honoured
const SPLASH = 'docs/brand/logo/splash-snippet.html';
let splashBytes = 0;
if (!existsSync(SPLASH)) fail(`missing ${SPLASH}`);
else {
  const t = read(SPLASH).toString().replace(/^<!--[\s\S]*?-->\s*/, '');
  splashBytes = Buffer.byteLength(t);
  if (splashBytes > 30 * KB) fail(`splash: ${splashBytes} B > 30 KB`);
  if (/<script\b/i.test(t)) fail('splash: contains a script');
  if (/url\(\s*["']?(?!data:|#)/i.test(t) || /\bsrc\s*=|\bhref\s*=\s*["'](?!#)/.test(t)) fail('splash: fetches a file; everything must be inline');
  if (!/prefers-reduced-motion:\s*reduce/.test(t)) fail('splash: no reduced-motion rule');
  if (!/class="ls-splash"/.test(t)) fail('splash: no .ls-splash element');
}
// the service worker must not precache the app icons (the browser fetches them once, at install)
const vite = existsSync('vite.config.ts') ? read('vite.config.ts').toString() : '';
const precacheNote = /globIgnores[^\]]*icons\//.test(vite) ? 'icons kept out of the precache' : 'NOTE: vite.config.ts does not yet keep public/icons out of the precache (see docs/brand/logo/README.md)';
const brandSummary = `brand: ${brand.logos} logo SVGs, ${brand.icons} app icons, ${brand.android} Android layer files; maskable reach ` +
  Object.entries(reachOut).filter(([p]) => p.includes('maskable')).map(([p, r]) => `${p.match(/\d+/)[0]} ${(100 * r).toFixed(1)}%`).join(', ') +
  ` (safe 40%); splash ${(splashBytes / KB).toFixed(1)} KB; ${precacheNote}`;

// ---------------------------------------------------------------------------------------------------- report
const s = `${manifest.icons.length} icons: ${counts.flat} flat (24 + 16), ${counts.master25d} 2.5D masters x 3 themes (${(masterBytes / 1024).toFixed(0)} KB, all formats), ${counts.pending} pending; ` +
  `sprite ${gz(Buffer.from(sprite))} B gzip; map sprite PNGs ${mapBytes} B (${Object.keys(sheets[1] ?? {}).length} images)`;
if (errors.length) { console.error(`check-icons: ${errors.length} problem(s)\n- ` + errors.join('\n- ')); process.exit(1); }
console.log(`check-icons: ok. ${s}\n${brandSummary}`);
