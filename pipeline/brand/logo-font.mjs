// A tiny TrueType reader, just enough to outline the LANDAS wordmark and tagline as SVG paths.
// Reads cmap (format 4), hmtx, loca/glyf (simple and composite glyphs, quadratic curves) and GPOS pair kerning
// (lookup type 2, formats 1 and 2, XAdvance only; the font's 'kern' feature). No dependencies.
// Fonts: Atkinson Hyperlegible Next static TTFs, pinned to one commit of googlefonts/atkinson-hyperlegible-next and
// checked against their git blob hashes (same pin as scripts/build-glyphs.mjs). Licence: SIL Open Font License 1.1.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const FONT_COMMIT = '7925f50f649b3813257faf2f4c0b381011f434f1'; // 2025-02-21
export const FONT_BLOBS = {
  'AtkinsonHyperlegibleNext-ExtraBold.ttf': 'b6005d11f605f49a1a8f9e968c3941f340088b52',
  'AtkinsonHyperlegibleNext-Medium.ttf': '2136809d5d1b43eae0fd82976f4c060134b0b910',
};
const CACHE = 'data/raw/fonts';
const blobSha = (b) => createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');

export async function fetchFont(file) {
  const path = join(CACHE, file);
  if (!existsSync(path)) {
    mkdirSync(CACHE, { recursive: true });
    const url = `https://raw.githubusercontent.com/googlefonts/atkinson-hyperlegible-next/${FONT_COMMIT}/fonts/ttf/${file}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`download failed: ${url} (${res.status})`);
    writeFileSync(path, Buffer.from(await res.arrayBuffer()));
  }
  const buf = readFileSync(path);
  if (blobSha(buf) !== FONT_BLOBS[file]) throw new Error(`${file}: hash does not match the pinned commit`);
  return buf;
}

export function parseFont(buf) {
  const tables = {};
  const n = buf.readUInt16BE(4);
  for (let i = 0; i < n; i++) {
    const o = 12 + i * 16;
    tables[buf.toString('ascii', o, o + 4)] = buf.readUInt32BE(o + 8);
  }
  const u16 = (o) => buf.readUInt16BE(o), i16 = (o) => buf.readInt16BE(o), u32 = (o) => buf.readUInt32BE(o);
  const head = tables.head, upm = u16(head + 18), locFmt = i16(head + 50);
  const numGlyphs = u16(tables.maxp + 4), numH = u16(tables.hhea + 34);
  const os2 = tables['OS/2'], capHeight = i16(os2 + 88), xHeight = i16(os2 + 86);
  const advance = (g) => u16(tables.hmtx + 4 * Math.min(g, numH - 1));

  // cmap format 4 (BMP)
  let cmap4 = null;
  const cm = tables.cmap;
  for (let i = 0; i < u16(cm + 2); i++) {
    const r = cm + 4 + i * 8, sub = cm + u32(r + 4);
    if (u16(sub) === 4 && u16(r) === 3 && u16(r + 2) === 1) cmap4 = sub;
  }
  const glyphOf = (code) => {
    const segX2 = u16(cmap4 + 6), ends = cmap4 + 14, starts = ends + segX2 + 2, deltas = starts + segX2, ranges = deltas + segX2;
    for (let s = 0; s < segX2; s += 2) {
      if (code > u16(ends + s)) continue;
      if (code < u16(starts + s)) return 0;
      const ro = u16(ranges + s);
      if (!ro) return (code + i16(deltas + s)) & 0xffff;
      const g = u16(ranges + s + ro + 2 * (code - u16(starts + s)));
      return g ? (g + i16(deltas + s)) & 0xffff : 0;
    }
    return 0;
  };
  const loca = (g) => (locFmt ? u32(tables.loca + 4 * g) : u16(tables.loca + 2 * g) * 2);

  // glyph outline -> contours of {x, y, on}
  function contours(g) {
    const start = loca(g), end = loca(g + 1);
    if (end === start) return [];
    const o = tables.glyf + start, nc = i16(o);
    if (nc < 0) { // composite
      const out = [];
      let p = o + 10, more = true;
      while (more) {
        const flags = u16(p), gi = u16(p + 2);
        p += 4;
        let dx, dy;
        if (flags & 1) { dx = i16(p); dy = i16(p + 2); p += 4; } else { dx = buf.readInt8(p); dy = buf.readInt8(p + 1); p += 2; }
        if (flags & 8) p += 2; else if (flags & 0x40) p += 4; else if (flags & 0x80) p += 8; // scales: not used by this font's letters
        for (const c of contours(gi)) out.push(c.map((pt) => ({ ...pt, x: pt.x + dx, y: pt.y + dy })));
        more = !!(flags & 0x20);
      }
      return out;
    }
    const endPts = [];
    for (let i = 0; i < nc; i++) endPts.push(u16(o + 10 + 2 * i));
    const nPts = endPts[nc - 1] + 1;
    let p = o + 10 + 2 * nc;
    p += 2 + u16(p); // instructions
    const flags = [];
    while (flags.length < nPts) {
      const f = buf[p++];
      flags.push(f);
      if (f & 8) { let r = buf[p++]; while (r--) flags.push(f); }
    }
    const coord = (short, same) => {
      const vals = [];
      let v = 0;
      for (const f of flags) {
        if (f & short) { const d = buf[p++]; v += f & same ? d : -d; } else if (!(f & same)) { v += i16(p); p += 2; }
        vals.push(v);
      }
      return vals;
    };
    const xs = coord(2, 16), ys = coord(4, 32);
    const out = [];
    let s = 0;
    for (const e of endPts) {
      const c = [];
      for (let i = s; i <= e; i++) c.push({ x: xs[i], y: ys[i], on: !!(flags[i] & 1) });
      out.push(c);
      s = e + 1;
    }
    return out;
  }

  // GPOS pair kerning (XAdvance of the first glyph)
  const kernPairs = new Map();
  const classDef = (off) => {
    const m = new Map(), f = u16(off);
    if (f === 1) { const sg = u16(off + 2), c = u16(off + 4); for (let i = 0; i < c; i++) m.set(sg + i, u16(off + 6 + 2 * i)); }
    else { for (let i = 0; i < u16(off + 2); i++) { const r = off + 4 + 6 * i; for (let g = u16(r); g <= u16(r + 2); g++) m.set(g, u16(r + 4)); } }
    return m;
  };
  const coverage = (off) => {
    const list = [], f = u16(off);
    if (f === 1) for (let i = 0; i < u16(off + 2); i++) list.push(u16(off + 4 + 2 * i));
    else for (let i = 0; i < u16(off + 2); i++) { const r = off + 4 + 6 * i; for (let g = u16(r); g <= u16(r + 2); g++) list.push(g); }
    return list;
  };
  const vfSize = (vf) => 2 * [...Array(8).keys()].filter((b) => vf & (1 << b)).length;
  const xAdv = (vf, off) => { if (!(vf & 4)) return 0; let o = off; if (vf & 1) o += 2; if (vf & 2) o += 2; return i16(o); };
  const gpos = tables.GPOS;
  if (gpos) {
    const featList = gpos + u16(gpos + 6), lookupList = gpos + u16(gpos + 8);
    const lookups = new Set();
    for (let i = 0; i < u16(featList); i++) {
      const r = featList + 2 + 6 * i;
      if (buf.toString('ascii', r, r + 4) !== 'kern') continue;
      const f = featList + u16(r + 4);
      for (let j = 0; j < u16(f + 2); j++) lookups.add(u16(f + 4 + 2 * j));
    }
    for (const li of [...lookups].sort((a, b) => a - b)) {
      const l = lookupList + u16(lookupList + 2 + 2 * li);
      let type = u16(l);
      for (let s = 0; s < u16(l + 4); s++) {
        let st = l + u16(l + 6 + 2 * s);
        if (type === 9) { type = u16(st + 2); st += u32(st + 4); }
        if (type !== 2) continue;
        const fmt = u16(st), cov = coverage(st + u16(st + 2)), vf1 = u16(st + 4), vf2 = u16(st + 6);
        const recSize = vfSize(vf1) + vfSize(vf2);
        if (fmt === 1) {
          cov.forEach((g1, ci) => {
            const ps = st + u16(st + 10 + 2 * ci);
            for (let k = 0; k < u16(ps); k++) {
              const r = ps + 2 + k * (2 + recSize), g2 = u16(r), key = g1 * 65536 + g2;
              if (!kernPairs.has(key)) kernPairs.set(key, xAdv(vf1, r + 2));
            }
          });
        } else if (fmt === 2) {
          const cd1 = classDef(st + u16(st + 8)), cd2 = classDef(st + u16(st + 10)), c1n = u16(st + 12), c2n = u16(st + 14);
          const covSet = new Set(cov);
          const lookup = (g1, g2) => {
            if (!covSet.has(g1)) return undefined;
            const c1 = cd1.get(g1) ?? 0, c2 = cd2.get(g2) ?? 0;
            if (c1 >= c1n || c2 >= c2n) return undefined;
            return xAdv(vf1, st + 16 + (c1 * c2n + c2) * recSize);
          };
          kernPairs.set(`class:${li}:${s}`, lookup);
        }
      }
    }
  }
  const kern = (g1, g2) => {
    const direct = kernPairs.get(g1 * 65536 + g2);
    if (direct !== undefined) return direct;
    for (const fn of kernPairs.values()) if (typeof fn === 'function') { const v = fn(g1, g2); if (v !== undefined && v !== 0) return v; }
    return 0;
  };
  return { upm, capHeight, xHeight, numGlyphs, glyphOf, advance, contours, kern };
}

// Contours -> SVG path data at (x, baseline) with scale k (font units -> output units), y flipped.
function contourPath(c, ox, oy, k) {
  const P = (pt) => [ox + pt.x * k, oy - pt.y * k];
  const pts = [];
  for (let i = 0; i < c.length; i++) {
    const a = c[i], b = c[(i + 1) % c.length];
    pts.push(a);
    if (!a.on && !b.on) pts.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, on: true });
  }
  let si = pts.findIndex((p) => p.on);
  if (si < 0) si = 0;
  const seq = [...pts.slice(si), ...pts.slice(0, si)];
  const r = (v) => +v.toFixed(1);
  const [sx, sy] = P(seq[0]);
  let d = `M${r(sx)} ${r(sy)}`;
  for (let i = 1; i <= seq.length; i++) {
    const p = seq[i % seq.length];
    if (p.on) { const [x, y] = P(p); d += `L${r(x)} ${r(y)}`; }
    else { const q = seq[(i + 1) % seq.length]; const [cx, cy] = P(p), [x, y] = P(q); d += `Q${r(cx)} ${r(cy)} ${r(x)} ${r(y)}`; i++; }
  }
  return d + 'Z';
}

/** Lays out `text` with kerning and letter-spacing (em). Returns { d, width } in output units, origin at the baseline. */
export function outline(font, text, size, { x = 0, y = 0, tracking = 0 } = {}) {
  const k = size / font.upm;
  const glyphs = [...text].map((ch) => font.glyphOf(ch.codePointAt(0)));
  let pen = 0, d = '';
  glyphs.forEach((g, i) => {
    for (const c of font.contours(g)) d += contourPath(c, x + pen * k, y, k);
    pen += font.advance(g) + (i < glyphs.length - 1 ? font.kern(g, glyphs[i + 1]) + tracking * font.upm : 0);
  });
  return { d, width: pen * k };
}

/** Ink box of laid-out text (font units scaled), for exact alignment. */
export function inkBox(font, text, size, tracking = 0) {
  const k = size / font.upm;
  const glyphs = [...text].map((ch) => font.glyphOf(ch.codePointAt(0)));
  let pen = 0, b = [Infinity, Infinity, -Infinity, -Infinity];
  glyphs.forEach((g, i) => {
    for (const c of font.contours(g)) for (const p of c) {
      const X = (pen + p.x) * k, Y = -p.y * k;
      b = [Math.min(b[0], X), Math.min(b[1], Y), Math.max(b[2], X), Math.max(b[3], Y)];
    }
    pen += font.advance(g) + (i < glyphs.length - 1 ? font.kern(g, glyphs[i + 1]) + tracking * font.upm : 0);
  });
  return b; // [minX, minY(top, negative = above baseline), maxX, maxY]
}
