#!/usr/bin/env node
/**
 * Builds public/map/philippines-land.svg: the land of the Philippines, framed exactly like the map's first view
 * (PH_BOUNDS in Web Mercator), as one filled path. The home screen uses it as a CSS mask over the theme's land
 * colour, so a first visit shows the country at once while the interactive map waits for the walker (see
 * src/map/MapPreview.tsx). Drawn from the `earth` layer of our own basemap archive, so it matches the live map.
 *
 *   node scripts/build-map-preview.mjs [path/to/basemap.pmtiles] [zoom]
 *
 * Defaults: data/build/tiles/basemap.pmtiles, zoom 5 (about 16 KB gzipped; the country view never needs more).
 */
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { PMTiles } from 'pmtiles';
import { mkdirSync, openSync, readSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { gunzipSync } from 'node:zlib';

const ARCHIVE = process.argv[2] ?? 'data/build/tiles/basemap.pmtiles';
const Z = Number(process.argv[3] ?? 5);
const OUT = 'public/map/philippines-land.svg';
// Must match PH_BOUNDS in src/map/MapView.tsx.
const BOUNDS = [116.9, 4.5, 126.7, 21.2];

class FileSource {
  constructor(path) {
    this.fd = openSync(path, 'r');
    this.path = path;
  }
  getKey() {
    return this.path;
  }
  async getBytes(offset, length) {
    const buf = Buffer.alloc(length);
    readSync(this.fd, buf, 0, length, offset);
    return { data: buf.buffer.slice(buf.byteOffset, buf.byteOffset + length) };
  }
}

/** Web Mercator world pixels at zoom Z (256 px tiles). */
const WORLD = 256 * 2 ** Z;
const mx = (lon) => ((lon + 180) / 360) * WORLD;
const my = (lat) => {
  const s = Math.sin((lat * Math.PI) / 180);
  return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * WORLD;
};

const x0 = mx(BOUNDS[0]);
const x1 = mx(BOUNDS[2]);
const y0 = my(BOUNDS[3]);
const y1 = my(BOUNDS[1]);
const W = x1 - x0;
const H = y1 - y0;

const pm = new PMTiles(new FileSource(ARCHIVE));
const tx0 = Math.floor(x0 / 256);
const tx1 = Math.floor(x1 / 256);
const ty0 = Math.floor(y0 / 256);
const ty1 = Math.floor(y1 / 256);

const rings = [];
for (let tx = tx0; tx <= tx1; tx++) {
  for (let ty = ty0; ty <= ty1; ty++) {
    const res = await pm.getZxy(Z, tx, ty);
    if (!res) continue;
    let bytes = new Uint8Array(res.data);
    if (bytes[0] === 0x1f && bytes[1] === 0x8b) bytes = gunzipSync(bytes);
    const tile = new VectorTile(new PbfReader(bytes));
    const layer = tile.layers.earth;
    if (!layer) continue;
    for (let i = 0; i < layer.length; i++) {
      const f = layer.feature(i);
      if (f.type !== 3) continue;
      const k = 256 / f.extent;
      for (const ring of f.loadGeometry()) {
        const pts = ring.map((p) => [tx * 256 + p.x * k - x0, ty * 256 + p.y * k - y0]);
        rings.push(pts);
      }
    }
  }
}

/** Drops points closer than `tol` px to the previous kept one (enough at this scale; tile seams stay closed). */
function thin(pts, tol) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const [a, b] = out[out.length - 1];
    if (Math.hypot(pts[i][0] - a, pts[i][1] - b) >= tol) out.push(pts[i]);
  }
  out.push(pts[pts.length - 1]);
  return out;
}

const r1 = (n) => Math.round(n * 10) / 10;
let d = '';
let kept = 0;
for (const ring of rings) {
  // Land that runs past the frame is a neighbour's coast (Borneo, at the bottom left): the live map shows it beyond the
  // first view's edge, a cut-off copy here would show a hard straight edge, so it is left out.
  if (ring.some(([x, y]) => x < -1 || y < -1 || x > W + 1 || y > H + 1)) continue;
  const pts = thin(ring, 0.6);
  if (pts.length < 4) continue;
  // Skip specks smaller than a pixel square: invisible at any size the screen shows.
  let area = 0;
  for (let i = 0; i < pts.length - 1; i++) area += pts[i][0] * pts[i + 1][1] - pts[i + 1][0] * pts[i][1];
  if (Math.abs(area) / 2 < 0.5) continue;
  kept++;
  d += `M${pts.map(([x, y]) => `${r1(x)} ${r1(y)}`).join('L')}Z`;
}

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${r1(W)} ${r1(H)}"><path fill="#000" fill-rule="nonzero" d="${d}"/></svg>\n`;
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, svg);
console.log(`${OUT}: ${rings.length} rings, ${kept} kept, ${(svg.length / 1024).toFixed(1)} KB, viewBox ${r1(W)}×${r1(H)} (z${Z})`);
