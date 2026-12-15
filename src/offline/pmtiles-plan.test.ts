import { PMTiles, zxyToTileId, type Source } from 'pmtiles';
import { describe, expect, test } from 'vitest';
import { countTiles, deserializeDirectory, HEAD_BYTES, planArchive, tileSpan, AreaTooBigError } from './pmtiles-plan';
import { findBlock, mergeRanges, parseRangeHeader, resolveRead, totalBytes, type ByteRange } from './ranges';

// --- a tiny PMTiles v3 writer for tests (spec: https://github.com/protomaps/PMTiles/blob/main/spec/v3/spec.md) ---
type E = { tileId: number; offset: number; length: number; runLength: number };

function varints(values: number[]): number[] {
  const out: number[] = [];
  for (let v of values) {
    while (v >= 0x80) {
      out.push((v % 0x80) | 0x80);
      v = Math.floor(v / 0x80);
    }
    out.push(v);
  }
  return out;
}

function serializeDir(entries: E[]): Uint8Array {
  const ids: number[] = [];
  let last = 0;
  for (const e of entries) {
    ids.push(e.tileId - last);
    last = e.tileId;
  }
  return new Uint8Array(
    varints([entries.length, ...ids, ...entries.map((e) => e.runLength), ...entries.map((e) => e.length), ...entries.map((e) => e.offset + 1)]),
  );
}

/** Builds an archive. With `leafEvery`, the root points to leaf directories of that many entries each. */
function buildArchive(tiles: Map<number, Uint8Array>, leafEvery?: number): Uint8Array {
  const ids = [...tiles.keys()].sort((a, b) => a - b);
  const data: number[] = [];
  const entries: E[] = ids.map((id) => {
    const body = tiles.get(id)!;
    const e = { tileId: id, offset: data.length, length: body.length, runLength: 1 };
    data.push(...body);
    return e;
  });
  let root: Uint8Array;
  let leaves = new Uint8Array(0);
  if (leafEvery) {
    const rootEntries: E[] = [];
    const parts: number[] = [];
    for (let i = 0; i < entries.length; i += leafEvery) {
      const leaf = serializeDir(entries.slice(i, i + leafEvery));
      rootEntries.push({ tileId: entries[i]!.tileId, offset: parts.length, length: leaf.length, runLength: 0 });
      parts.push(...leaf);
    }
    root = serializeDir(rootEntries);
    leaves = new Uint8Array(parts);
  } else root = serializeDir(entries);
  const meta = new TextEncoder().encode('{"name":"test"}');
  const rootOff = 127;
  const metaOff = rootOff + root.length;
  const leafOff = metaOff + meta.length;
  const dataOff = leafOff + leaves.length;
  const buf = new Uint8Array(dataOff + data.length);
  const v = new DataView(buf.buffer);
  buf.set(new TextEncoder().encode('PMTiles'), 0);
  buf[7] = 3;
  const u64 = (o: number, n: number) => v.setBigUint64(o, BigInt(n), true);
  u64(8, rootOff); u64(16, root.length); u64(24, metaOff); u64(32, meta.length);
  u64(40, leafOff); u64(48, leaves.length); u64(56, dataOff); u64(64, data.length);
  u64(72, ids.length); u64(80, ids.length); u64(88, ids.length);
  buf[96] = 1; buf[97] = 1; buf[98] = 1; buf[99] = 1; buf[100] = 0; buf[101] = 3;
  v.setInt32(102, -1800000000, true); v.setInt32(106, -850000000, true);
  v.setInt32(110, 1800000000, true); v.setInt32(114, 850000000, true);
  buf.set(root, rootOff);
  buf.set(meta, metaOff);
  buf.set(leaves, leafOff);
  buf.set(new Uint8Array(data), dataOff);
  return buf;
}

function everyTile(maxZ: number): Map<number, Uint8Array> {
  const m = new Map<number, Uint8Array>();
  for (let z = 0; z <= maxZ; z++)
    for (let x = 0; x < 2 ** z; x++)
      for (let y = 0; y < 2 ** z; y++) m.set(zxyToTileId(z, x, y), new Uint8Array(1000 + z * 10 + x).fill(z * 16 + x));
  return m;
}

/** A reader over the archive that records what it served. */
function reader(archive: Uint8Array) {
  const reads: ByteRange[] = [];
  const read = async (start: number, length: number) => {
    reads.push({ start, length });
    return archive.slice(start, start + length);
  };
  return { read, reads };
}

/** A pmtiles Source that only answers from the given blocks, as the service worker does offline. */
function blockSource(archive: Uint8Array, blocks: ByteRange[]): Source {
  return {
    getKey: () => 'test',
    async getBytes(offset: number, length: number) {
      const ok = resolveRead(blocks, offset, length);
      if (!ok) throw new Error(`not saved: ${offset}+${length}`);
      const d = archive.slice(offset, offset + ok.length);
      return { data: d.buffer };
    },
  };
}

describe('byte ranges', () => {
  test('joins neighbours and overlaps, keeps far ones apart', () => {
    expect(mergeRanges([{ start: 100, length: 10 }, { start: 0, length: 10 }, { start: 12, length: 5 }, { start: 105, length: 20 }], 4)).toEqual([
      { start: 0, length: 17 },
      { start: 100, length: 25 },
    ]);
  });
  test('a joined block stays under the size cap', () => {
    const r = mergeRanges([{ start: 0, length: 60 }, { start: 60, length: 60 }], 10, 100);
    expect(r).toHaveLength(2);
  });
  test('finds the block that holds a range, and only a whole hold counts', () => {
    const blocks = [{ start: 0, length: 50 }, { start: 100, length: 50 }];
    expect(findBlock(blocks, 110, 10)).toBe(blocks[1]);
    expect(findBlock(blocks, 40, 20)).toBeNull();
    expect(findBlock(blocks, 200, 1)).toBeNull();
    expect(totalBytes(blocks)).toBe(100);
  });
  test('reads a plain Range header', () => {
    expect(parseRangeHeader('bytes=0-16383')).toEqual({ start: 0, length: 16384 });
    expect(parseRangeHeader('bytes=5-')).toBeNull();
    expect(parseRangeHeader(null)).toBeNull();
  });
});

describe('tile spans', () => {
  test('Manila at zoom 14 is a handful of tiles', () => {
    const s = tileSpan([120.97, 14.57, 121.0, 14.6], 14);
    expect(s.x1 - s.x0 + 1).toBeGreaterThanOrEqual(2);
    expect(s.y1 - s.y0 + 1).toBeGreaterThanOrEqual(2);
    expect(countTiles([120.97, 14.57, 121.0, 14.6], 0, 0)).toBe(1);
  });
});

describe('planning a download from an archive', () => {
  const bbox: [number, number, number, number] = [10, 10, 20, 20]; // north-east of 0,0: one quadrant per zoom

  for (const leafEvery of [undefined, 7]) {
    test(`plans exactly the bytes the map reads (${leafEvery ? 'leaf directories' : 'root directory only'})`, async () => {
      const archive = buildArchive(everyTile(3), leafEvery);
      const { read } = reader(archive);
      const plan = await planArchive(read, bbox);
      expect(plan.tiles).toBe(4); // one tile at each of z0..z3
      expect(plan.bytes).toBe(totalBytes(plan.blocks));
      expect(plan.blocks[0]!.start).toBe(0);

      // The map's own reader, served only from the planned blocks, finds every tile of the area.
      const p = new PMTiles(blockSource(archive, plan.blocks));
      for (let z = 0; z <= 3; z++) {
        const s = tileSpan(bbox, z);
        const t = await p.getZxy(z, s.x0, s.y0);
        expect(t?.data.byteLength).toBe(1000 + z * 10 + s.x0);
      }
      expect(await p.getMetadata()).toEqual({ name: 'test' });
      // …and a tile outside the area is not on the phone.
      await expect(p.getZxy(3, 0, 7)).rejects.toThrow(/not saved/);
    });
  }

  test('decodes directories as the reader does', () => {
    const d = serializeDir([{ tileId: 5, offset: 0, length: 9, runLength: 1 }, { tileId: 6, offset: 9, length: 3, runLength: 2 }]);
    expect(deserializeDirectory(d)).toEqual([
      { tileId: 5, offset: 0, length: 9, runLength: 1 },
      { tileId: 6, offset: 9, length: 3, runLength: 2 },
    ]);
  });

  test('a small archive is read whole in the first read', async () => {
    const archive = buildArchive(everyTile(1));
    expect(archive.length).toBeLessThan(HEAD_BYTES);
    const { read, reads } = reader(archive);
    await planArchive(read, bbox);
    expect(reads).toHaveLength(1);
  });

  test('stops when the area passes the size limit', async () => {
    const { read } = reader(buildArchive(everyTile(3)));
    await expect(planArchive(read, [-180, -85, 180, 85], { maxBytes: 500 })).rejects.toBeInstanceOf(AreaTooBigError);
  });
});
