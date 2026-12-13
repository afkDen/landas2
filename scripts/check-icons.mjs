// T047 verify: the LANDAS icon set holds its contract (DESIGN.md sections 6 and 13). Run: node scripts/check-icons.mjs
//
// Checks, from src/ui/icons/manifest.json:
//   1. every icon has its flat 24 and 16 glyph files and both sprite symbols; a 2.5D master, where DESIGN section 6
//      asks for one, is either a file or "pending-round-3" (waiting for the round 3 matte pawikan render)
//   2. gzip budgets: each glyph, the whole UI sprite, each 2.5D master, the map sprite PNGs
//   3. no filters, raster images, scripts, external references or hardcoded colours inside the shipped SVGs
//   4. every accessible-name key exists in messages/en.json and passes the banned-terms list
//   5. the MapLibre sprite JSON matches its PNG at 1x and 2x (same names, inside the image, 2x = 1x doubled) and
//      carries every map icon the manifest names
// Exit 0 when everything passes, 1 otherwise.
import { readFileSync, existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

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
    const colours = text.match(/(?:fill|stroke)="(?!none|currentColor)[^"]*"/g);
    if (colours) fail(`${label}: hardcoded colour ${colours[0]}`);
  }
}
hygiene(manifest.sprite, sprite, { flat: true });
if (gz(Buffer.from(sprite)) > B.spriteGzipMax) fail(`sprite ${gz(Buffer.from(sprite))} B gzip > ${B.spriteGzipMax}`);

// ---------------------------------------------------------------------------------------------------- 1, 2. layers and budgets
const counts = { flat: 0, master25d: 0, pending: 0 };
for (const icon of manifest.icons) {
  for (const key of ['glyph24', 'glyph16']) {
    const p = icon[key];
    if (!p || !existsSync(p)) { fail(`${icon.id}: missing ${key} ${p}`); continue; }
    const text = read(p).toString();
    if (!/viewBox="0 0 24 24"/.test(text)) fail(`${p}: not on the 24 grid`);
    hygiene(p, text, { flat: true });
    if (gz(Buffer.from(text)) > B.glyphGzipMax) fail(`${p}: ${gz(Buffer.from(text))} B gzip > ${B.glyphGzipMax}`);
  }
  for (const sym of [icon.symbol, icon.symbol16]) if (!sprite.includes(`<symbol id="${sym}"`)) fail(`${icon.id}: sprite has no symbol ${sym}`);
  counts.flat++;
  if (icon.master25d === 'pending-round-3') counts.pending++;
  else if (icon.master25d) {
    if (!existsSync(icon.master25d)) fail(`${icon.id}: missing 2.5D master ${icon.master25d}`);
    else {
      const t = read(icon.master25d).toString();
      hygiene(icon.master25d, t, { flat: false });
      if (!/viewBox="0 0 96 96"/.test(t)) fail(`${icon.master25d}: not on the 96 grid`);
      if (gz(Buffer.from(t)) > B.master25dGzipMax) fail(`${icon.master25d}: ${gz(Buffer.from(t))} B gzip > ${B.master25dGzipMax}`);
      counts.master25d++;
    }
  }
}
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

// ---------------------------------------------------------------------------------------------------- report
const s = `${manifest.icons.length} icons: ${counts.flat} flat (24 + 16), ${counts.master25d} 2.5D masters, ${counts.pending} 2.5D pending round 3; ` +
  `sprite ${gz(Buffer.from(sprite))} B gzip; map sprite PNGs ${mapBytes} B (${Object.keys(sheets[1] ?? {}).length} images)`;
if (errors.length) { console.error(`check-icons: ${errors.length} problem(s)\n- ` + errors.join('\n- ')); process.exit(1); }
console.log(`check-icons: ok. ${s}`);
