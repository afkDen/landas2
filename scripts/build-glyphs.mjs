// Builds the map's self-hosted glyph PBFs (DESIGN.md §4 "Map labels and glyphs") from the Atkinson Hyperlegible
// Next static TTFs, pinned to one commit of the font's repository and checked against their git blob hashes.
//
//   node scripts/build-glyphs.mjs
//
// Output: public/glyphs/{font stack}/{start}-{end}.pbf for the ranges DESIGN.md lists (0-255, 256-511, 7680-7935,
// 8192-8447). The SDF is drawn by Chromium (Playwright, already a dev dependency) with the TinySDF algorithm
// (BSD-2-Clause, github.com/mapbox/tiny-sdf), the same rasteriser MapLibre uses for local glyphs, at the server-glyph
// parameters MapLibre expects: 24 px, buffer 3, radius 8, cutoff 0.25. Glyphs the font does not have are left out,
// so MapLibre falls back to a local font for them instead of drawing a system-font look-alike from our files.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const COMMIT = '7925f50f649b3813257faf2f4c0b381011f434f1'; // googlefonts/atkinson-hyperlegible-next, 2025-02-21
const FONTS = [
  { stack: 'Atkinson Hyperlegible Next Regular', file: 'AtkinsonHyperlegibleNext-Regular.ttf', blob: 'd0982cdce554149011bec58b21ac4a1bf8ee9ff5' },
  { stack: 'Atkinson Hyperlegible Next SemiBold', file: 'AtkinsonHyperlegibleNext-SemiBold.ttf', blob: '44dcac96670c984b947b8a14c7733e7ba06a820d' },
  { stack: 'Atkinson Hyperlegible Next Italic', file: 'AtkinsonHyperlegibleNext-Italic.ttf', blob: '6d09ee04da6cdd33e507fee27c48bdcff133051d' },
];
const RANGES = [0, 256, 7680, 8192];
const CACHE = 'data/raw/fonts';
const OUT = 'public/glyphs';

const gitBlobSha = (buf) => createHash('sha1').update(`blob ${buf.length}\0`).update(buf).digest('hex');

async function fetchFont({ file, blob }) {
  const path = join(CACHE, file);
  if (!existsSync(path)) {
    mkdirSync(CACHE, { recursive: true });
    const url = `https://raw.githubusercontent.com/googlefonts/atkinson-hyperlegible-next/${COMMIT}/fonts/ttf/${file}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`download failed: ${url} (${res.status})`);
    writeFileSync(path, Buffer.from(await res.arrayBuffer()));
  }
  const buf = readFileSync(path);
  if (gitBlobSha(buf) !== blob) throw new Error(`${file}: hash does not match the pinned commit`);
  return buf;
}

/** Code points in the font's cmap (formats 4 and 12). */
function cmapCodepoints(buf) {
  const numTables = buf.readUInt16BE(4);
  let cmap = -1;
  for (let i = 0; i < numTables; i++) {
    const rec = 12 + i * 16;
    if (buf.toString('latin1', rec, rec + 4) === 'cmap') cmap = buf.readUInt32BE(rec + 8);
  }
  if (cmap < 0) throw new Error('no cmap table');
  const cps = new Set();
  const n = buf.readUInt16BE(cmap + 2);
  for (let i = 0; i < n; i++) {
    const off = cmap + buf.readUInt32BE(cmap + 4 + i * 8 + 4);
    const format = buf.readUInt16BE(off);
    if (format === 4) {
      const segX2 = buf.readUInt16BE(off + 6);
      const ends = off + 14;
      const starts = ends + segX2 + 2;
      const deltas = starts + segX2;
      const rangeOffsets = deltas + segX2;
      for (let s = 0; s < segX2 / 2; s++) {
        const end = buf.readUInt16BE(ends + s * 2);
        const start = buf.readUInt16BE(starts + s * 2);
        const delta = buf.readInt16BE(deltas + s * 2);
        const ro = buf.readUInt16BE(rangeOffsets + s * 2);
        for (let c = start; c <= end && c !== 0xffff; c++) {
          let gid;
          if (ro === 0) gid = (c + delta) & 0xffff;
          else {
            const g = buf.readUInt16BE(rangeOffsets + s * 2 + ro + (c - start) * 2);
            gid = g === 0 ? 0 : (g + delta) & 0xffff;
          }
          if (gid !== 0) cps.add(c);
        }
      }
    } else if (format === 12) {
      const groups = buf.readUInt32BE(off + 12);
      for (let g = 0; g < groups; g++) {
        const base = off + 16 + g * 12;
        const start = buf.readUInt32BE(base);
        const end = buf.readUInt32BE(base + 4);
        if (buf.readUInt32BE(base + 8) !== 0) for (let c = start; c <= end; c++) cps.add(c);
      }
    }
  }
  return cps;
}

// --- minimal protobuf writer for the glyphs.proto MapLibre reads -------------------------------------------------
function varint(n, out) {
  let v = n >>> 0;
  while (v > 127) {
    out.push((v & 127) | 128);
    v >>>= 7;
  }
  out.push(v);
}
const zigzag = (n) => ((n << 1) ^ (n >> 31)) >>> 0;
function field(no, type, out) {
  varint((no << 3) | type, out);
}
function bytesField(no, bytes, out) {
  field(no, 2, out);
  varint(bytes.length, out);
  for (const b of bytes) out.push(b);
}
function encodeGlyph(g) {
  const out = [];
  field(1, 0, out); varint(g.id, out);
  if (g.bitmap.length) bytesField(2, g.bitmap, out);
  field(3, 0, out); varint(g.width, out);
  field(4, 0, out); varint(g.height, out);
  field(5, 0, out); varint(zigzag(g.left), out);
  field(6, 0, out); varint(zigzag(g.top), out);
  field(7, 0, out); varint(g.advance, out);
  return out;
}
function encodeRange(stack, start, glyphs) {
  const fs = [];
  bytesField(1, Buffer.from(stack, 'utf8'), fs);
  bytesField(2, Buffer.from(`${start}-${start + 255}`, 'utf8'), fs);
  for (const g of glyphs) bytesField(3, encodeGlyph(g), fs);
  const out = [];
  bytesField(1, fs, out);
  return Buffer.from(out);
}

// --- TinySDF in the page ----------------------------------------------------------------------------------------
function pageDraw({ family, chars }) {
  const INF = 1e20;
  const fontSize = 24, buffer = 3, radius = 8, cutoff = 0.25;
  const size = fontSize + buffer * 4;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.font = `${fontSize}px "${family}"`;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillStyle = 'black';
  const gridOuter = new Float64Array(size * size);
  const gridInner = new Float64Array(size * size);
  const f = new Float64Array(size), z = new Float64Array(size + 1), v = new Uint16Array(size);
  function edt1d(grid, offset, stride, length) {
    v[0] = 0; z[0] = -INF; z[1] = INF; f[0] = grid[offset];
    for (let q = 1, k = 0; q < length; q++) {
      f[q] = grid[offset + q * stride];
      const q2 = q * q;
      let s;
      do {
        const r = v[k];
        s = (f[q] - f[r] + q2 - r * r) / (q - r) / 2;
      } while (s <= z[k] && --k > -1);
      k++; v[k] = q; z[k] = s; z[k + 1] = INF;
    }
    for (let q = 0, k = 0; q < length; q++) {
      while (z[k + 1] < q) k++;
      const r = v[k], qr = q - r;
      grid[offset + q * stride] = f[r] + qr * qr;
    }
  }
  function edt(data, x0, y0, width, height, gridSize) {
    for (let x = x0; x < x0 + width; x++) edt1d(data, y0 * gridSize + x, gridSize, height);
    for (let y = y0; y < y0 + height; y++) edt1d(data, y * gridSize + x0, 1, width);
  }
  return chars.map((id) => {
    const ch = String.fromCodePoint(id);
    const m = ctx.measureText(ch);
    const glyphTop = Math.ceil(m.actualBoundingBoxAscent);
    const glyphWidth = Math.max(0, Math.min(size - buffer, Math.ceil(m.actualBoundingBoxRight - m.actualBoundingBoxLeft)));
    const glyphHeight = Math.max(0, Math.min(size - buffer, glyphTop + Math.ceil(m.actualBoundingBoxDescent)));
    const advance = Math.round(m.width);
    if (glyphWidth === 0 || glyphHeight === 0) return { id, bitmap: [], width: 0, height: 0, left: 0, top: -27, advance };
    const width = glyphWidth + 2 * buffer, height = glyphHeight + 2 * buffer, len = width * height;
    ctx.clearRect(0, 0, size, size);
    // Draw with the left bearing inside the bitmap, as TinySDF does, so glyphs that start left of the pen are kept.
    ctx.fillText(ch, buffer + m.actualBoundingBoxLeft, buffer + glyphTop);
    const img = ctx.getImageData(buffer, buffer, glyphWidth, glyphHeight);
    gridOuter.fill(INF, 0, len);
    gridInner.fill(0, 0, len);
    for (let y = 0; y < glyphHeight; y++) {
      for (let x = 0; x < glyphWidth; x++) {
        const a = img.data[4 * (y * glyphWidth + x) + 3] / 255;
        if (a === 0) continue;
        const j = (y + buffer) * width + x + buffer;
        if (a === 1) { gridOuter[j] = 0; gridInner[j] = INF; } else {
          const d = 0.5 - a;
          gridOuter[j] = d > 0 ? d * d : 0;
          gridInner[j] = d < 0 ? d * d : 0;
        }
      }
    }
    edt(gridOuter, 0, 0, width, height, width);
    edt(gridInner, buffer, buffer, glyphWidth, glyphHeight, width);
    const bitmap = new Array(len);
    for (let i = 0; i < len; i++) {
      const d = Math.sqrt(gridOuter[i]) - Math.sqrt(gridInner[i]);
      bitmap[i] = Math.max(0, Math.min(255, Math.round(255 - 255 * (d / radius + cutoff))));
    }
    // MapLibre's local-glyph metrics: top = glyphTop - 27 (its topAdjustment), left = -bearing.
    return { id, bitmap, width: glyphWidth, height: glyphHeight, left: Math.round(-m.actualBoundingBoxLeft), top: glyphTop - 27, advance };
  });
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.setContent('<!doctype html><title>glyphs</title>');
  let files = 0, bytes = 0;
  for (const font of FONTS) {
    const buf = await fetchFont(font);
    const cps = cmapCodepoints(buf);
    const family = `glyph-${font.file}`;
    await page.evaluate(async ({ family, b64 }) => {
      const data = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const face = new FontFace(family, data);
      await face.load();
      document.fonts.add(face);
    }, { family, b64: buf.toString('base64') });
    mkdirSync(join(OUT, font.stack), { recursive: true });
    for (const start of RANGES) {
      const chars = [];
      for (let c = start; c < start + 256; c++) if (cps.has(c)) chars.push(c);
      const glyphs = await page.evaluate(pageDraw, { family, chars });
      const pbf = encodeRange(font.stack, start, glyphs);
      writeFileSync(join(OUT, font.stack, `${start}-${start + 255}.pbf`), pbf);
      files++;
      bytes += pbf.length;
      console.log(`${font.stack} ${start}-${start + 255}: ${glyphs.length} glyphs, ${pbf.length} B`);
    }
  }
  console.log(`glyphs: ${files} files, ${bytes} B total`);
} finally {
  await browser.close();
}
