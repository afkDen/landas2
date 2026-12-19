// icons: build the LANDAS icon set from pipeline/brand/icons-def.mjs. Run from the app root:
//   node pipeline/brand/build-icons.mjs
//
// Writes:
//   src/ui/icons/glyphs/24/<id>.svg   UI master, 24 grid, stroke 2, currentColor
//   src/ui/icons/glyphs/16/<id>.svg   small master, same drawing, stroke 2.4, fine parts dropped
//   src/ui/icons/sprite.svg           inline SVG sprite: <symbol id="i-<id>"> (24) and <symbol id="i16-<id>"> (16)
//   src/ui/icons/manifest.json        every icon: group, layers, accessible-name key, files, map use, 2.5D status
//   public/sprites/landas.{json,png}, landas@2x.{json,png}   MapLibre sprite sheets (SDF, tinted in the style)
//   messages/en.json                  the `app_icon_<id>_aria` accessible names (only those keys are touched)
//
// The SDF sheets are rasterised in Chromium through Playwright (already a dev dependency): each image is drawn 8x
// oversampled, a signed distance field is computed (Felzenszwalb and Huttenlocher's exact Euclidean distance
// transform) and stored in the alpha channel the way MapLibre reads it: edge at 0.75, 1/8 per screen pixel
// (SDF_PX = 8 in the symbol_sdf shader), so `icon-halo-width` is in screen pixels at icon-size 1.
import { writeFileSync, mkdirSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { gzipSync, deflateSync } from 'node:zlib';
import { chromium } from 'playwright';
import { ICONS } from './icons-def.mjs';
import { THEMES as MASTER_THEMES, BUDGET as MASTER_BUDGET, masterFiles } from './icon-masters-def.mjs';

const OUT = 'src/ui/icons';
const ROOT_ATTRS = 'fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"';
// 24: 1.75 since design system v2 (DESIGN section 7, Atkinson's stem at 18 px); 16 keeps 2.4 (1.6 px on screen)
const STROKE = { 24: 1.75, 16: 2.4, map: 2.4, hazard: 3 };

// one drawing -> markup for a given render
function body(icon, render) {
  return icon.parts
    .filter((el) => render === '24' || !el.includes('data-x16="1"'))
    .map((el) => {
      let e = el.replace(' data-x16="1"', '');
      if (e.includes('data-f="1"')) {
        e = e.includes('data-fixed="1"')
          ? e.replace(' data-f="1"', '').replace(' data-fixed="1"', '').replace(/^<(\w+)/, '<$1 fill="currentColor"')
          : e.replace(' data-f="1"', '').replace(/^<(\w+)/, '<$1 fill="currentColor" stroke="none"');
      }
      return e;
    })
    .join('');
}
const svgFile = (icon, render) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" ${ROOT_ATTRS} stroke-width="${STROKE[render]}">${body(icon, render)}</svg>\n`;

// ---------------------------------------------------------------------------------------------------- UI glyphs
rmSync(`${OUT}/glyphs`, { recursive: true, force: true });
for (const s of ['24', '16']) mkdirSync(`${OUT}/glyphs/${s}`, { recursive: true });
const ids = new Set();
for (const icon of ICONS) {
  if (ids.has(icon.id)) throw new Error(`duplicate icon id ${icon.id}`);
  ids.add(icon.id);
  writeFileSync(`${OUT}/glyphs/24/${icon.id}.svg`, svgFile(icon, '24'));
  writeFileSync(`${OUT}/glyphs/16/${icon.id}.svg`, svgFile(icon, '16'));
}
const symbols = ICONS.map((i) =>
  `<symbol id="i-${i.id}" viewBox="0 0 24 24" ${ROOT_ATTRS} stroke-width="${STROKE[24]}">${body(i, '24')}</symbol>` +
  `<symbol id="i16-${i.id}" viewBox="0 0 24 24" ${ROOT_ATTRS} stroke-width="${STROKE[16]}">${body(i, '16')}</symbol>`).join('\n');
const sprite = `<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style="display:none">\n${symbols}\n</svg>\n`;
writeFileSync(`${OUT}/sprite.svg`, sprite);

// ---------------------------------------------------------------------------------------------------- names
const ariaKey = (id) => `app_icon_${id.replace(/-/g, '_')}_aria`;
const msgPath = 'messages/en.json';
const messages = JSON.parse(readFileSync(msgPath, 'utf8')); // re-read right before the edit (shared file)
const iconKeys = Object.keys(messages).filter((k) => k.startsWith('app_icon_') && k.endsWith('_aria'));
const namesCurrent = iconKeys.length === ICONS.length && ICONS.every((i) => messages[ariaKey(i.id)] === i.name);
if (!namesCurrent) {   // only touch the shared file when a name actually changed
  for (const k of iconKeys) delete messages[k];
  for (const icon of ICONS) messages[ariaKey(icon.id)] = icon.name;
  writeFileSync(msgPath, JSON.stringify(messages, null, 2) + '\n');
}

// ---------------------------------------------------------------------------------------------------- map sprite
const PAD = 3; // px at 1x around every image: room for a 2 px halo
const CELL = 24 + 2 * PAD;
const black = (inner, sw = STROKE.map) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-PAD} ${-PAD} ${CELL} ${CELL}" width="${CELL}" height="${CELL}" style="color:#000" ${ROOT_ATTRS} stroke-width="${sw}">${inner}</svg>`;
// a solid shape with a mark knocked out (one tint reads at badge size)
const knock = (id, solid, cut) =>
  `<defs><mask id="${id}" maskUnits="userSpaceOnUse" x="${-PAD}" y="${-PAD}" width="${CELL}" height="${CELL}">` +
  `<rect x="${-PAD}" y="${-PAD}" width="${CELL}" height="${CELL}" fill="#fff" stroke="none"/>` +
  `<g stroke="#000" fill="none">${cut}</g></mask></defs><g mask="url(#${id})" fill="#000" stroke="none">${solid}</g>`;

const mapImages = [];
for (const icon of ICONS.filter((i) => i.map)) {
  const render = icon.map === 'hazard' ? 'hazard' : 'map';
  mapImages.push({ name: icon.id, kind: icon.map, svg: black(body(icon, '16'), STROKE[render]) });
}
const shapes = {
  plate: { kind: 'plate-shape', svg: black('<rect x="0.6" y="0.6" width="22.8" height="22.8" rx="6.4" fill="#000" stroke="none"/>') },
  'badge-ok': { kind: 'badge', svg: black(knock('k1', '<circle cx="12" cy="12" r="10.6"/>', '<path d="M7.2 12.4L10.6 15.6L16.8 8.8" stroke-width="3.2"/>')) },
  'badge-problem': { kind: 'badge', svg: black(knock('k2', '<rect x="1.8" y="1.8" width="20.4" height="20.4" rx="5"/>', '<path d="M7 12H17" stroke-width="3.4"/>')) },
  // unknown keeps the dashed ring of the UI glyph: a dashed circle with a bold question mark, no solid fill
  'badge-unknown': { kind: 'badge', svg: black('<circle cx="12" cy="12" r="9.6" stroke-dasharray="4.2 2.6" stroke-width="3"/>' +
    '<path d="M9.4 9.6a2.7 2.7 0 1 1 3.9 2.3c-.8.4-1.3 1-1.3 1.8v.2" stroke-width="2.8"/><circle cx="12" cy="17.4" r="1.7" fill="#000" stroke="none"/>') },
  'report-tri': { kind: 'report', svg: black('<path d="M12 2.4L22.4 20.4H1.6Z" fill="#000" stroke-width="2.6"/>') },
  'report-ring': { kind: 'report', svg: black('<path d="M12 3.2L21.6 19.8H2.4Z" stroke-width="2.8"/>') },
  chevron: { kind: 'line', svg: black('<path d="M8.6 5.6L15 12L8.6 18.4" stroke-width="3.2"/>') },
};
for (const [name, s] of Object.entries(shapes)) mapImages.push({ name, ...s });
// flood-area hatch for `fill-pattern` (not SDF: patterns cannot be tinted). One per theme, coloured --ink-2; the
// style sets `fill-opacity` (0.25, rain mode 0.4).
const HATCH = { light: '#46524F', dark: '#A9B4AE', night: '#A39E90' };
const patterns = Object.entries(HATCH).map(([t, c]) => ({ name: `pattern-flood-${t}`, kind: 'pattern', color: c, size: 16 }));

const COLS = 8;
const layout = [];
mapImages.forEach((img, i) => layout.push({ ...img, x: (i % COLS) * CELL, y: Math.floor(i / COLS) * CELL, w: CELL, h: CELL, sdf: true }));
const rowsY = Math.ceil(mapImages.length / COLS) * CELL;
patterns.forEach((p, i) => layout.push({ ...p, x: i * p.size, y: rowsY, w: p.size, h: p.size, sdf: false }));
const W = COLS * CELL, H = rowsY + 16;

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent('<html><body></body></html>');
const sheets = await page.evaluate(async ({ layout, W, H }) => {
  const OS = 8; // oversampling
  function edt1d(f, n, d, v, z) {
    let k = 0; v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
    for (let q = 1; q < n; q++) {
      let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
      k++; v[k] = q; z[k] = s; z[k + 1] = Infinity;
    }
    k = 0;
    for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) * (q - v[k]) + f[v[k]]; }
  }
  function edt(grid, w, h) { // squared distance to the nearest 0 cell
    const n = Math.max(w, h), f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
    for (let x = 0; x < w; x++) { for (let y = 0; y < h; y++) f[y] = grid[y * w + x]; edt1d(f, h, d, v, z); for (let y = 0; y < h; y++) grid[y * w + x] = d[y]; }
    for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) f[x] = grid[y * w + x]; edt1d(f, w, d, v, z); for (let x = 0; x < w; x++) grid[y * w + x] = Math.sqrt(d[x]); }
    return grid;
  }
  const load = (svg) => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); });
  const out = {};
  for (const pr of [1, 2]) {
    const sheet = document.createElement('canvas'); sheet.width = W * pr; sheet.height = H * pr;
    const sc = sheet.getContext('2d');
    const out1 = sc.createImageData(W * pr, H * pr);
    for (const it of layout) {
      if (!it.sdf) continue;
      const im = await load(it.svg);
      const n = it.w * pr * OS;
      const c = document.createElement('canvas'); c.width = c.height = n;
      const cx = c.getContext('2d'); cx.drawImage(im, 0, 0, n, n);
      const a = cx.getImageData(0, 0, n, n).data;
      const INF = 1e20, outside = new Float64Array(n * n), inside = new Float64Array(n * n);
      for (let i = 0; i < n * n; i++) { const on = a[i * 4 + 3] >= 128; outside[i] = on ? 0 : INF; inside[i] = on ? INF : 0; }
      edt(outside, n, n); edt(inside, n, n);
      const m = it.w * pr;
      for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) {
        const sx = Math.floor((x + 0.5) * OS), sy = Math.floor((y + 0.5) * OS), i = sy * n + sx;
        const dHi = outside[i] > 0 ? outside[i] - 0.5 : -(inside[i] - 0.5); // signed, + outside, hi-res px
        const dScreen = dHi / (OS * pr);
        // keep only the band MapLibre reads (halo up to 2 px outside, the anti-aliased edge inside) and step the
        // values by 4/255 (about 0.13 screen px): flat runs compress far better, the edge does not move visibly
        const ds = Math.max(-1.5, Math.min(2.6, dScreen));
        let val = ds >= 2.6 ? 0 : ds <= -1.5 ? 255 : Math.round((255 * (0.75 - ds / 8)) / 4) * 4;
        val = Math.max(0, Math.min(255, val));
        const o = ((it.y * pr + y) * W * pr + (it.x * pr + x)) * 4;
        out1.data[o + 3] = val; // rgb stay 0
      }
    }
    sc.putImageData(out1, 0, 0);
    for (const it of layout) {
      if (it.sdf) continue;
      const s = it.size * pr, x0 = it.x * pr, y0 = it.y * pr;
      sc.save(); sc.beginPath(); sc.rect(x0, y0, s, s); sc.clip();
      sc.strokeStyle = it.color; sc.lineWidth = 1.25 * pr; sc.lineCap = 'round';
      for (const yy of [4, 12]) { // two gentle wave lines per tile, seamless across tiles
        sc.beginPath();
        for (let t = 0; t <= s; t++) { const yv = y0 + yy * pr + Math.sin((t / s) * Math.PI * 2) * 1.2 * pr; if (t) sc.lineTo(x0 + t, yv); else sc.moveTo(x0 + t, yv); }
        sc.stroke();
      }
      sc.restore();
    }
    // raw RGBA back to Node, which writes a smaller PNG than canvas.toDataURL does
    const raw = sc.getImageData(0, 0, W * pr, H * pr).data;
    let bin = ''; for (let i = 0; i < raw.length; i += 0x8000) bin += String.fromCharCode.apply(null, raw.subarray(i, i + 0x8000));
    out[pr] = btoa(bin);
  }
  return out;
}, { layout, W, H });
await browser.close();

mkdirSync('public/sprites', { recursive: true });
for (const pr of [1, 2]) {
  const suffix = pr === 2 ? '@2x' : '';
  writeFileSync(`public/sprites/landas${suffix}.png`, encodePng(Buffer.from(sheets[pr], 'base64'), W * pr, H * pr));
  const index = {};
  for (const it of layout) index[it.name] = { x: it.x * pr, y: it.y * pr, width: it.w * pr, height: it.h * pr, pixelRatio: pr, ...(it.sdf ? { sdf: true } : {}) };
  writeFileSync(`public/sprites/landas${suffix}.json`, JSON.stringify(index) + '\n');
}

// Minimal PNG writer: RGBA 8-bit, per-row adaptive filter (least sum of absolute values), zlib level 9.
function encodePng(rgba, w, h) {
  const bpp = 4, stride = w * bpp, rows = [];
  const paeth = (a, b, c) => { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); return pa <= pb && pa <= pc ? a : pb <= pc ? b : c; };
  for (let y = 0; y < h; y++) {
    const cur = rgba.subarray(y * stride, (y + 1) * stride), prev = y ? rgba.subarray((y - 1) * stride, y * stride) : Buffer.alloc(stride);
    let best = null, bestSum = Infinity;
    for (let f = 0; f < 5; f++) {
      const line = Buffer.alloc(stride + 1); line[0] = f; let sum = 0;
      for (let i = 0; i < stride; i++) {
        const a = i >= bpp ? cur[i - bpp] : 0, b = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
        const pred = f === 0 ? 0 : f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : paeth(a, b, c);
        const v = (cur[i] - pred) & 255; line[i + 1] = v; sum += v < 128 ? v : 256 - v;
      }
      if (sum < bestSum) { bestSum = sum; best = line; }
    }
    rows.push(best);
  }
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.concat(rows), { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

// ---------------------------------------------------------------------------------------------------- manifest
const manifest = {
  version: 1,
  generatedBy: 'pipeline/brand/build-icons.mjs',
  design: 'DESIGN.md section 6',
  grid: 24,
  strokes: { 24: STROKE[24], 16: STROKE[16], map: STROKE.map, mapHazard: STROKE.hazard },
  licence: { glyphs: 'CC0-1.0', masters25d: 'CC-BY-4.0' },
  budgets: { glyphGzipMax: 600, spriteGzipMax: 12288, mapSpriteTotalMax: 40960 },
  // 2.5D masters: raster renders per theme (pipeline/brand/build-icon-masters.mjs), bytes per file
  masterBudgets: MASTER_BUDGET,
  sprite: `${OUT}/sprite.svg`,
  mapSprite: { base: 'public/sprites/landas', url: '/sprites/landas', images: layout.map((l) => l.name) },
  icons: ICONS.map((i) => ({
    id: i.id,
    group: i.group,
    name: i.name,
    aria: ariaKey(i.id),
    glyph24: `${OUT}/glyphs/24/${i.id}.svg`,
    glyph16: `${OUT}/glyphs/16/${i.id}.svg`,
    symbol: `i-${i.id}`,
    symbol16: `i16-${i.id}`,
    // the 2.5D brand master, one render per theme (build-icon-masters.mjs); "missing" until it is rendered
    master25d: i.master25d ? (MASTER_THEMES.every((t) => Object.values(masterFiles(i.id)[t]).every((p) => existsSync(p))) ? masterFiles(i.id) : 'missing') : null,
    map: i.map ?? null,
  })),
};
writeFileSync(`${OUT}/manifest.json`, JSON.stringify(manifest, null, 2) + '\n');

// ---------------------------------------------------------------------------------------------------- report
const gz = (s) => gzipSync(s, { level: 9 }).length;
const g24 = ICONS.map((i) => gz(svgFile(i, '24')));
console.log(`icons: ${ICONS.length} flat glyphs x 2 sizes; 2.5D masters: ${manifest.icons.filter((i) => typeof i.master25d === 'object' && i.master25d).length} rendered, ${manifest.icons.filter((i) => i.master25d === 'missing').length} missing`);
console.log(`glyph gzip: max ${Math.max(...g24)} B, mean ${Math.round(g24.reduce((a, b) => a + b) / g24.length)} B`);
console.log(`sprite.svg: ${Buffer.byteLength(sprite)} B raw, ${gz(sprite)} B gzip`);
for (const f of ['landas.png', 'landas@2x.png', 'landas.json', 'landas@2x.json']) console.log(`public/sprites/${f}: ${readFileSync(`public/sprites/${f}`).length} B`);
console.log(`map images: ${layout.length} (${mapImages.length} SDF, ${patterns.length} patterns), sheet ${W}x${H} @1x`);
