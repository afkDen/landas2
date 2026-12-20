#!/usr/bin/env node
// Builds every LANDAS icon output from the drawings in work/ (run from the app root):
//
//   node docs/design/round2/icons/build-icons.mjs
//
// Writes
//   src/ui/icons/sprite.svg            one <symbol> per icon and form, drawn in currentColor
//   src/ui/icons/glyphs/24|16/*.svg    standalone glyphs (regular stroke 2, bold stroke 2.25)
//   src/ui/icons/manifest.json         names, forms, files, map images, budgets
//   public/sprites/landas[@2x].png|json  the MapLibre sprite: SDF symbols + flood hatch patterns
//
// The drawings: work/line/icons.mjs (24 grid line family) and work/duotone/icons.mjs (16 grid
// duotone family). Both are checked by the engines' own check.mjs before a build.
//
// Symbol ids in the sprite
//   i-<name>    line, stroke 2: beside regular text, 20 to 24 px
//   ib-<name>   line, stroke 2.25: beside bold labels and at 16 px
//   it-<name>   line two-tone (a plain reference to i- when the icon has no secondary part): the secondary part takes
//               var(--icon-tint), the rest currentColor; plain outline when --icon-tint is unset
//   id-<name>   duotone: accent in currentColor, body in var(--icon-duo-body) at
//               var(--icon-duo-alpha) (defaults: currentColor at 0.36)
// Status icons (state-*, checked-partly) carry a light tint of currentColor inside their shape;
// report-confirmed is the report triangle drawn solid.
//
// Masters (the 2.5D rasters in src/ui/icons/masters/) are not touched; their manifest entries
// are carried over from the manifest this script last wrote.
import fs from 'node:fs';
import path from 'node:path';
import { gzipSync, deflateSync } from 'node:zlib';
import { chromium } from 'playwright';
import { render, shell, line } from './work/line/kit.mjs';
import { P } from './work/line/parts.mjs';
import { ICONS as LINE, ALIASES, geo } from './work/line/icons.mjs';
import { render as renderDuo } from './work/duotone/kit.mjs';
import { ICONS as DUO } from './work/duotone/icons.mjs';

const OUT = 'src/ui/icons';
const STROKE = { regular: 2, bold: 2.25, map: 2.5 };
const ROOT = 'src/ui/icons/manifest.json';
if (!fs.existsSync('package.json') || !fs.existsSync(OUT)) throw new Error('Run from the app root.');

// ------------------------------------------------------------------------------------ names
// Every name the app can ask for: the drawings plus the aliases (one drawing, two names).
const NAMES = [...Object.keys(LINE), ...Object.keys(ALIASES)];
const drawing = (name) => LINE[ALIASES[name] ?? name];
const STATUS = new Set(['state-ok', 'state-problem', 'state-unknown', 'checked-partly']);
const variantOf = (name) => (STATUS.has(name) ? 'solid-tint' : name === 'report-confirmed' ? 'fill' : 'outline');

// Groups, plain names and map use of the names added in this round (the names kept from the
// first set take theirs from the previous manifest, so the aria keys do not change).
const NEW = {
  'chevron-right': ['actions', 'Open', null],
  'more-info': ['actions', 'More details', null],
  swap: ['actions', 'Swap from and to', null],
  map: ['nav', 'Map', null],
  saved: ['nav', 'Saved', null],
  'help-out': ['nav', 'Help out', null],
  you: ['nav', 'You', null],
  eye: ['profiles', 'Look', null],
  lamp: ['facilities', 'Street light', 'plate'],
  tree: ['rest', 'Tree', 'plate'],
  'button-to-cross': ['facilities', 'Button to cross', 'bare'],
  beeps: ['facilities', 'Beeps when safe', 'bare'],
  lanes: ['facilities', 'Lanes', 'bare'],
  entrance: ['facilities', 'Entrance', 'plate'],
  'entrance-steps': ['facilities', 'Entrance with steps', 'plate'],
  'entrance-step-free': ['facilities', 'Step-free entrance', 'plate'],
  landmark: ['places', 'Landmark', 'plate'],
  sun: ['light', 'Daylight', null],
  sunset: ['light', 'Sunset light', null],
  moon: ['light', 'Night', null]
};
const prev = fs.existsSync(ROOT) ? JSON.parse(fs.readFileSync(ROOT, 'utf8')) : { icons: [] };
const prevById = Object.fromEntries(prev.icons.map((i) => [i.id, i]));
for (const name of NAMES) if (!prevById[name] && !NEW[name]) throw new Error(`No group or name for ${name}: add it to NEW.`);

// ------------------------------------------------------------------------------------ colours
// The engines take hex tones; placeholders are swapped for currentColor and CSS custom
// properties (which reach into <use> trees) after rendering.
const PH = { dark: '#0D0D0D', light: '#0E0E0E', fill: '#0F0F0F', a: '#0A0A0A', b: '#0B0B0B' };
const VALUE = {
  [PH.dark]: 'currentColor',
  [PH.a]: 'currentColor',
  [PH.light]: 'var(--icon-tint,currentColor)',
  [PH.b]: 'var(--icon-duo-body,currentColor)'
};
function theme(svg) {
  return svg.replace(/<(path|circle|rect)\b([^>]*?)(\/?)>/g, (all, tag, attrs, close) => {
    const style = [];
    let a = attrs.replace(/\s(fill|stroke)="(#[0-9A-F]{6})"/gi, (m, prop, hex) => {
      const up = hex.toUpperCase();
      if (up === PH.fill) return ` ${prop}="currentColor" ${prop}-opacity=".22"`;
      const v = VALUE[up];
      if (!v) return m; // mask paint (#000, #fff) stays as it is
      if (!v.startsWith('var(')) return ` ${prop}="${v}"`;
      style.push(`${prop}:${v}`);
      if (up === PH.b) style.push(`${prop}-opacity:var(--icon-duo-alpha,.36)`);
      return ` ${prop}="currentColor"`;
    });
    if (style.length) a += ` style="${style.join(';')}"`;
    return `<${tag}${a}${close}>`;
  });
}
const inner = (svg) => svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '');
// Two decimals are a hundredth of a pixel at 24 px: enough. Path data is rewritten with
// relative commands and short numbers; the pen position is tracked from the rounded values, so
// rounding never adds up along a path.
const num = (v) => { const t = String(+v.toFixed(2)); return t.replace(/^(-?)0\./, '$1.'); };
function shortPath(d) {
  const tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/g) ?? [];
  const ARGS = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };
  let i = 0, cmd = '', x = 0, y = 0, sx = 0, sy = 0, out = '', last = '';
  const put = (c, vals) => {
    let s = c === last && c !== 'm' ? '' : c;
    for (const v of vals) { const t = num(v); s += (s && !/[a-zA-Z]$/.test(s) && !t.startsWith('-') && !(t.startsWith('.') && /\.\d*$/.test(s)) ? ' ' : '') + t; }
    if (s && !/^[a-zA-Z]/.test(s) && out && !s.startsWith('-') && !(s.startsWith('.') && /\.\d*$/.test(out))) s = ' ' + s;
    out += s; last = c === 'm' ? 'l' : c;
  };
  while (i < tokens.length) {
    if (/[a-zA-Z]/.test(tokens[i])) cmd = tokens[i++];
    const U = cmd.toUpperCase(), rel = cmd !== U, k = ARGS[U];
    if (U === 'Z') { out += 'z'; last = 'z'; x = sx; y = sy; if (!/[a-zA-Z]/.test(tokens[i] ?? 'Z')) cmd = 'L'; continue; }
    const a = tokens.slice(i, i + k).map(Number); i += k;
    const ax = (v) => (rel ? x + v : v), ay = (v) => (rel ? y + v : v);
    const rx = (v) => +(v - x).toFixed(2), ry = (v) => +(v - y).toFixed(2);
    if (U === 'H') { const d1 = rx(ax(a[0])); put('h', [d1]); x += d1; }
    else if (U === 'V') { const d1 = ry(ay(a[0])); put('v', [d1]); y += d1; }
    else if (U === 'A') { const ex = rx(ax(a[5])), ey = ry(ay(a[6])); put('a', [a[0], a[1], a[2], a[3], a[4], ex, ey]); x += ex; y += ey; }
    else {
      const vals = [];
      for (let j = 0; j < k; j += 2) vals.push(rx(ax(a[j])), ry(ay(a[j + 1])));
      put(U.toLowerCase(), vals);
      x += vals[k - 2]; y += vals[k - 1];
      if (U === 'M') { sx = x; sy = y; cmd = rel ? 'l' : 'L'; }
    }
  }
  return out;
}
// Mask shapes name their own stroke: inside a <use> they would otherwise inherit the stroke
// set on the host <svg> and paint into the mask.
const sealMasks = (svg) => svg.replace(/<mask\b[^>]*>.*?<\/mask>/g, (m) => m.replace(/<(path|circle|rect)\b([^>]*?)\/>/g, (all, tag, a) => (/\sstroke="/.test(a) ? all : `<${tag}${a} stroke="none"/>`)));
const round = (svg) => sealMasks(svg
  .replace(/ d="([^"]*)"/g, (m, d) => ` d="${shortPath(d)}"`)
  .replace(/-?\d+\.\d{3,}/g, (v) => num(+v)));
// The paint every line stroke shares moves to one group round the drawing (masks stay outside
// it, so they never inherit a stroke); each shape keeps only what differs.
function compact(body, s) {
  const DEF = { fill: 'none', stroke: 'currentColor', 'stroke-width': String(s), 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
  const defs = body.match(/^<defs>.*?<\/defs>/)?.[0] ?? '';
  const art = body.slice(defs.length).replace(/<(path|circle|rect)\b([^>]*?)\/>/g, (all, tag, attrs) => {
    const has = Object.fromEntries([...attrs.matchAll(/\s([a-z-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
    let a = attrs;
    for (const [k, v] of Object.entries(DEF)) if (has[k] === v) a = a.replace(` ${k}="${v}"`, '');
    if (!('stroke' in has)) a += ' stroke="none"';
    if (!('fill' in has)) a += ' fill="currentColor"';
    return `<${tag}${a}/>`;
  });
  return `${defs}<g fill="none" stroke="currentColor" stroke-width="${s}" stroke-linecap="round" stroke-linejoin="round">${art}</g>`;
}
const tones = { dark: PH.dark, light: PH.light, fill: PH.fill };
const lineSvg = (name, s, variant, id) => theme(render(drawing(name), { s, variant, tones, color: PH.dark, id }));

// ------------------------------------------------------------------------------------ sprite
const symbols = [];
const twoTone = [];
const sym = (id, body, box = 24) => `<symbol id="${id}" viewBox="0 0 ${box} ${box}">${body}</symbol>`;
for (const name of NAMES) {
  const v = variantOf(name);
  symbols.push(sym(`i-${name}`, compact(round(inner(lineSvg(name, STROKE.regular, v, `i-${name}`))), STROKE.regular)));
  symbols.push(sym(`ib-${name}`, compact(round(inner(lineSvg(name, STROKE.bold, v, `ib-${name}`))), STROKE.bold)));
  if (v !== 'outline') symbols.push(sym(`it-${name}`, `<use href="#i-${name}"/>`));
  else {
    const duo = render(drawing(name), { s: STROKE.regular, variant: 'line-duo', tones, color: PH.dark, id: `it-${name}` });
    if (duo.includes(PH.light)) { symbols.push(sym(`it-${name}`, compact(round(inner(theme(duo))), STROKE.regular))); twoTone.push(name); }
    // no secondary part: the two-tone form is the line form, so every name has an it- symbol
    else symbols.push(sym(`it-${name}`, `<use href="#i-${name}"/>`));
  }
}
for (const name of Object.keys(DUO)) {
  const svg = theme(renderDuo(DUO[name], { size: 16, a: PH.a, b: PH.b, id: `id-${name}` }));
  symbols.push(sym(`id-${name}`, `<g stroke="none">${round(inner(svg))}</g>`, 16));
}
const sprite = `<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style="display:none">\n${symbols.join('\n')}\n</svg>\n`;
fs.writeFileSync(`${OUT}/sprite.svg`, sprite);

// ------------------------------------------------------------------------------------ glyphs
// Standalone files for docs, tests and tools: the regular and the bold form, currentColor.
const glyph = (name, s) => round(lineSvg(name, s, variantOf(name), `g-${name}`)
  .replace(/ width="24" height="24"/, '')) // sized by whoever embeds it
  + '\n';
for (const [dir, s] of [['24', STROKE.regular], ['16', STROKE.bold]]) {
  const d = `${OUT}/glyphs/${dir}`;
  fs.mkdirSync(d, { recursive: true });
  for (const f of fs.readdirSync(d)) if (f.endsWith('.svg') && !NAMES.includes(f.slice(0, -4))) fs.rmSync(path.join(d, f));
  for (const name of NAMES) fs.writeFileSync(`${d}/${name}.svg`, glyph(name, s));
}

// ------------------------------------------------------------------------------------ decal
// The shell decal: the scutes of a sea-turtle shell, rounded like the icons' corners, fading out
// from one corner. Alpha only (black on clear), meant as a CSS mask over a theme colour, so one
// file serves every theme:
//   .hero::after { background: var(--tayum); mask: url(shell-pattern.svg) top right / 20rem auto no-repeat; opacity: .12 }
// Once per content page, in the hero card, away from text; never on map screens.
{
  const R = 15, GAP = 3.5, CR = 3.5, Wd = 360, Ht = 220, cx0 = Wd + 6, cy0 = -10, FADE = 300;
  const hex = (cx, cy) => {
    const r = R - GAP / 2 / Math.cos(Math.PI / 6);
    const v = Array.from({ length: 6 }, (_, k) => { const a = (Math.PI / 3) * k - Math.PI / 2; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });
    let d = '';
    v.forEach((p, k) => {
      const a = v[(k + 5) % 6], b = v[(k + 1) % 6], t = CR / r;
      const p0 = [p[0] + (a[0] - p[0]) * t, p[1] + (a[1] - p[1]) * t], p1 = [p[0] + (b[0] - p[0]) * t, p[1] + (b[1] - p[1]) * t];
      d += `${k ? 'L' : 'M'}${num(p0[0])} ${num(p0[1])}Q${num(p[0])} ${num(p[1])} ${num(p1[0])} ${num(p1[1])}`;
    });
    return d + 'Z';
  };
  const dx = Math.sqrt(3) * R, dy = 1.5 * R, cells = [];
  for (let row = -1; row * dy < Ht + R; row++) for (let col = -1; col * dx < Wd + dx; col++) {
    const cx = col * dx + (row % 2 ? dx / 2 : 0), cy = row * dy;
    const f = 1 - Math.hypot(cx - cx0, cy - cy0) / FADE;
    if (f > 0.06) cells.push(`<use href="#s" x="${num(cx)}" y="${num(cy)}" fill-opacity="${num(Math.min(1, f * 1.15))}"/>`);
  }
  fs.mkdirSync(`${OUT}/decals`, { recursive: true });
  fs.writeFileSync(`${OUT}/decals/shell-pattern.svg`, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${Wd} ${Ht}" width="${Wd}" height="${Ht}" aria-hidden="true"><defs><path id="s" d="${hex(0, 0)}"/></defs><g fill="#000">${cells.join('')}</g></svg>\n`);
}

// ------------------------------------------------------------------------------------ map sprite
// Cells stay 30 px (24 + 3 px each side for the halo), so the map style's s / 24 icon sizes
// keep their meaning. Map symbols use the solid (fill) form at the map stroke: they are read
// at 10 to 26 px on a busy map, day and night.
const PAD = 3, CELL = 24 + 2 * PAD;
const cell = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-PAD} ${-PAD} ${CELL} ${CELL}" width="${CELL}" height="${CELL}">${body}</svg>`;
const black = (icon, variant, s = STROKE.map, id = 'm') => cell(inner(render(icon, { s, variant, tones: { dark: '#000000', light: '#000000', fill: '#000000' }, color: '#000000', id })));

// Shapes only the map uses, drawn with the same engine. The report triangle matches the
// report icon's outline (corner radius 2.25, rounded with the triangle's own angle).
function triangle(g) {
  const { h } = g, base = 22 - h, rc = 2.25;
  let ya = 0, xr = 23;
  for (let k = 0; k < 20; k++) {
    const al = Math.atan2(base - ya, xr - 12);
    xr = 23 - h - rc + rc / Math.tan(al / 2);
    ya = 1.5 + h + rc - rc / Math.sin(Math.PI / 2 - al);
  }
  return g.polygon([[12, ya], [xr, base], [24 - xr, base]], [rc, rc, rc]);
}
const MAP_SHAPES = {
  // the white plate under a point symbol (tinted by the style): a soft square, like the tiles
  plate: { kind: 'plate-shape', icon: { key: 'square', draw: (g) => [shell(g.box(1, 1, 22, 22, 6.5), { n: 'p', role: P })] }, variant: 'fill' },
  'badge-ok': { kind: 'badge', icon: LINE['state-ok'], variant: 'fill' },
  'badge-problem': { kind: 'badge', icon: LINE['state-problem'], variant: 'fill' },
  'badge-unknown': { kind: 'badge', icon: LINE['state-unknown'], variant: 'outline' },
  'report-tri': { kind: 'report', icon: { key: 'live', draw: (g) => [shell(triangle(g), { n: 't', role: P })] }, variant: 'fill' },
  'report-ring': { kind: 'report', icon: { key: 'live', draw: (g) => [shell(triangle(g), { n: 't', role: P })] }, variant: 'outline', s: 2.75 },
  chevron: { kind: 'line', icon: { key: 'square', draw: (g) => [line(g.pl([[9, 5.5], [15.5, 12], [9, 18.5]]), { n: 'c', role: P })] }, variant: 'outline', s: 3 }
};
void geo;
const mapIcon = (name) => (prevById[name]?.map ?? NEW[name]?.[2] ?? null);
const mapImages = [];
for (const name of NAMES) {
  const kind = mapIcon(name);
  if (!kind) continue;
  mapImages.push({ name, kind, svg: black(drawing(name), 'fill', STROKE.map, `m-${name}`) });
}
for (const [name, m] of Object.entries(MAP_SHAPES)) mapImages.push({ name, kind: m.kind, svg: black(m.icon, m.variant, m.s ?? STROKE.map, `m-${name}`) });
// Flood-area hatch for fill-pattern (not SDF: patterns cannot be tinted), one per theme in the
// theme's secondary ink; the style sets fill-opacity.
const HATCH = { light: '#46524F', dark: '#A9B4AE', night: '#A39E90' };
const patterns = Object.entries(HATCH).map(([t, c]) => ({ name: `pattern-flood-${t}`, kind: 'pattern', color: c, size: 16 }));

const COLS = 8;
const layout = [];
mapImages.forEach((img, i) => layout.push({ ...img, x: (i % COLS) * CELL, y: Math.floor(i / COLS) * CELL, w: CELL, h: CELL, sdf: true }));
const rowsY = Math.ceil(mapImages.length / COLS) * CELL;
patterns.forEach((p, i) => layout.push({ ...p, x: i * p.size, y: rowsY, w: p.size, h: p.size, sdf: false }));
const W = COLS * CELL, H = rowsY + 16;

const launch = process.env.CHROME ? { executablePath: process.env.CHROME } : {};
const browser = await chromium.launch(launch);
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
  function edt(grid, w, h) { // distance to the nearest 0 cell (Felzenszwalb and Huttenlocher)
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
    const img = sc.createImageData(W * pr, H * pr);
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
        const dHi = outside[i] > 0 ? outside[i] - 0.5 : -(inside[i] - 0.5); // signed, + outside
        const ds = Math.max(-1.5, Math.min(2.6, dHi / (OS * pr)));
        // only the band MapLibre reads (a halo up to 2 px outside, the edge inside), in steps of
        // 4/255: flat runs compress far better and the edge does not move visibly
        let val = ds >= 2.6 ? 0 : ds <= -1.5 ? 255 : Math.round((255 * (0.75 - ds / 8)) / 4) * 4;
        val = Math.max(0, Math.min(255, val));
        img.data[((it.y * pr + y) * W * pr + (it.x * pr + x)) * 4 + 3] = val;
      }
    }
    sc.putImageData(img, 0, 0);
    for (const it of layout) {
      if (it.sdf) continue;
      const s = it.size * pr, x0 = it.x * pr, y0 = it.y * pr;
      sc.save(); sc.beginPath(); sc.rect(x0, y0, s, s); sc.clip();
      sc.strokeStyle = it.color; sc.lineWidth = 1.25 * pr; sc.lineCap = 'round';
      for (const yy of [4, 12]) { // two gentle waves per tile, seamless across tiles
        sc.beginPath();
        for (let t = 0; t <= s; t++) { const yv = y0 + yy * pr + Math.sin((t / s) * Math.PI * 2) * 1.2 * pr; if (t) sc.lineTo(x0 + t, yv); else sc.moveTo(x0 + t, yv); }
        sc.stroke();
      }
      sc.restore();
    }
    const raw = sc.getImageData(0, 0, W * pr, H * pr).data;
    let bin = ''; for (let i = 0; i < raw.length; i += 0x8000) bin += String.fromCharCode.apply(null, raw.subarray(i, i + 0x8000));
    out[pr] = btoa(bin);
  }
  return out;
}, { layout, W, H });
await browser.close();

fs.mkdirSync('public/sprites', { recursive: true });
for (const pr of [1, 2]) {
  const suffix = pr === 2 ? '@2x' : '';
  fs.writeFileSync(`public/sprites/landas${suffix}.png`, encodePng(Buffer.from(sheets[pr], 'base64'), W * pr, H * pr));
  const index = {};
  for (const it of layout) index[it.name] = { x: it.x * pr, y: it.y * pr, width: it.w * pr, height: it.h * pr, pixelRatio: pr, ...(it.sdf ? { sdf: true } : {}) };
  fs.writeFileSync(`public/sprites/landas${suffix}.json`, JSON.stringify(index) + '\n');
}
// the cells as SVG, for the specimen sheet
fs.mkdirSync('docs/design/round2/icons/work/map-cells', { recursive: true });
fs.writeFileSync('docs/design/round2/icons/work/map-cells/cells.json', JSON.stringify(mapImages.map(({ name, kind, svg }) => ({ name, kind, svg }))));

// Minimal PNG writer: RGBA 8-bit, per-row adaptive filter, zlib level 9.
function encodePng(rgba, w, h) {
  const bpp = 4, stride = w * bpp, rows = [];
  const paeth = (a, b, c) => { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); return pa <= pb && pa <= pc ? a : pb <= pc ? b : c; };
  for (let y = 0; y < h; y++) {
    const cur = rgba.subarray(y * stride, (y + 1) * stride), prevRow = y ? rgba.subarray((y - 1) * stride, y * stride) : Buffer.alloc(stride);
    let best = null, bestSum = Infinity;
    for (let f = 0; f < 5; f++) {
      const ln = Buffer.alloc(stride + 1); ln[0] = f; let sum = 0;
      for (let i = 0; i < stride; i++) {
        const a = i >= bpp ? cur[i - bpp] : 0, b = prevRow[i], c = i >= bpp ? prevRow[i - bpp] : 0;
        const pred = f === 0 ? 0 : f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : paeth(a, b, c);
        const v = (cur[i] - pred) & 255; ln[i + 1] = v; sum += v < 128 ? v : 256 - v;
      }
      if (sum < bestSum) { bestSum = sum; best = ln; }
    }
    rows.push(best);
  }
  const crcTable = Array.from({ length: 256 }, (_, k) => { let c = k; for (let j = 0; j < 8; j++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.concat(rows), { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

// ------------------------------------------------------------------------------------ manifest
const gz = (s) => gzipSync(s, { level: 9 }).length;
const glyphGz = NAMES.map((n) => gz(fs.readFileSync(`${OUT}/glyphs/24/${n}.svg`)));
const spriteGz = gz(sprite);
const mapBytes = ['landas.png', 'landas@2x.png', 'landas.json', 'landas@2x.json'].reduce((t, f) => t + fs.statSync(`public/sprites/${f}`).size, 0);
const ariaKey = (id) => `app_icon_${id.replace(/-/g, '_')}_aria`;
const manifest = {
  version: 2,
  generatedBy: 'docs/design/round2/icons/build-icons.mjs',
  design: 'DESIGN.md section 6; docs/design/round2/DIRECTION.md section 9',
  grid: 24,
  strokes: { regular: STROKE.regular, bold: STROKE.bold, map: STROKE.map },
  // the symbol prefixes in the sprite; Icon.tsx picks one from weight and variant
  forms: {
    line: { prefix: 'i-', stroke: STROKE.regular, use: 'beside regular text, 20 to 24 px' },
    bold: { prefix: 'ib-', stroke: STROKE.bold, use: 'beside bold labels and at 16 px' },
    twoTone: { prefix: 'it-', stroke: STROKE.regular, use: 'row leading tiles: the secondary part in var(--icon-tint)', names: twoTone },
    duotone: { prefix: 'id-', grid: 16, use: 'bottom navigation and feature tiles: accent currentColor, body var(--icon-duo-body) at var(--icon-duo-alpha)', names: Object.keys(DUO) }
  },
  aliases: ALIASES,
  licence: { glyphs: 'original LANDAS drawings', engine: 'Kubai Icons License (source-available), see the notice in each file under docs/design/round2/icons/work', masters25d: 'CC-BY-4.0' },
  budgets: { glyphGzipMax: 900, spriteGzipMax: 20480, mapSpriteTotalMax: 51200 },
  masterBudgets: prev.masterBudgets,
  sprite: `${OUT}/sprite.svg`,
  mapSprite: { base: 'public/sprites/landas', url: '/sprites/landas', images: layout.map((l) => l.name) },
  icons: NAMES.map((id) => {
    const old = prevById[id];
    const [group, name, map] = old ? [old.group, old.name, old.map] : NEW[id];
    return {
      id,
      group,
      name,
      aria: ariaKey(id),
      glyph24: `${OUT}/glyphs/24/${id}.svg`,
      glyph16: `${OUT}/glyphs/16/${id}.svg`,
      symbol: `i-${id}`,
      symbol16: `ib-${id}`,
      symbolTwoTone: `it-${id}`,
      ...(DUO[id] ? { symbolDuotone: `id-${id}` } : {}),
      ...(ALIASES[id] ? { aliasOf: ALIASES[id] } : {}),
      master25d: old?.master25d ?? null,
      map: map ?? null
    };
  }),
  // duotone drawings that are not app icon names of their own (tiles and empty states)
  duotoneOnly: Object.keys(DUO).filter((d) => !NAMES.includes(d)),
  decals: {
    'shell-pattern': { file: `${OUT}/decals/shell-pattern.svg`, use: 'alpha mask over a theme colour, once per content page in the hero card, never behind text or on map screens' }
  },
  // the one duotone object that stands beside the turtle in each empty state (4 to 6 rem)
  emptyStates: { saved: 'saved', reports: 'report', offline: 'download', streetChecks: 'check-street', mapathons: 'mapathon' }
};
fs.writeFileSync(ROOT, JSON.stringify(manifest, null, 2) + '\n');

console.log(`names: ${NAMES.length} (${Object.keys(LINE).length} drawings + ${Object.keys(ALIASES).length} aliases); two-tone: ${twoTone.length}; duotone: ${Object.keys(DUO).length}`);
console.log(`symbols: ${symbols.length}; sprite.svg ${Buffer.byteLength(sprite)} B raw, ${spriteGz} B gzip`);
console.log(`glyph gzip: max ${Math.max(...glyphGz)} B, mean ${Math.round(glyphGz.reduce((a, b) => a + b) / glyphGz.length)} B`);
console.log(`map sprite: ${mapImages.length} SDF + ${patterns.length} patterns, ${W}x${H} @1x, ${mapBytes} B total`);
const missing = NAMES.filter((n) => !prevById[n]).map((n) => `${ariaKey(n)}: "${NEW[n][1]}"`);
if (missing.length) console.log(`aria keys to add to messages/en.json:\n  ${missing.join('\n  ')}`);
