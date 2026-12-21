import { describe, expect, test } from 'vitest';
import {
  archiveProtocol,
  archiveRangeReader,
  flatArchives,
  parseLatest,
  partOf,
  partReads,
  partsLayout,
  PartsSource,
  readSplit,
  resolveArchives,
  type PartsLayout,
  type RangeSource,
} from './archives';

const BASE = 'https://data.example/landas2';
const LATEST = {
  format: 'landas-latest',
  format_version: 1,
  path: 'data/v202612141143/',
  archive_suffix: '.gz',
  archives: {
    basemap: 'data/v202612141143/basemap.pmtiles.gz',
    pedestrian: 'data/v202612141143/pedestrian.pmtiles.gz',
    flood: 'data/v202612141143/flood.pmtiles.gz',
  },
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });
const html = () => new Response('<!doctype html><title>app</title>', { status: 200, headers: { 'content-type': 'text/html' } });
const bytes = (s: string, status = 206) => new Response(new TextEncoder().encode(s), { status });

function makeLayout(url: string, data: Uint8Array, partBytes: number): PartsLayout {
  return { url, bytes: data.byteLength, partBytes, dir: `${url}.parts/` };
}

function splitFetcher(layout: PartsLayout, data: Uint8Array, opts: { missing?: Set<string>; status200?: boolean; shortAt?: string } = {}) {
  const seen: Array<{ url: string; range: string | null }> = [];
  const fetchFn = async (input: string, init?: RequestInit): Promise<Response> => {
    const range = new Headers(init?.headers).get('Range');
    seen.push({ url: input, range });
    if (opts.missing?.has(input)) return new Response('', { status: 404 });
    const prefix = layout.dir;
    if (!input.startsWith(prefix) || !input.endsWith('.gz')) return new Response('', { status: 404 });
    const partStart = Number(input.slice(prefix.length, -3));
    if (!Number.isSafeInteger(partStart) || partStart < 0 || partStart >= data.byteLength || partStart % layout.partBytes !== 0) {
      return new Response('', { status: 404 });
    }
    const partEnd = Math.min(partStart + layout.partBytes, data.byteLength);
    const part = data.subarray(partStart, partEnd);
    if (opts.status200) return new Response(part.slice(), { status: 200 });
    const m = /^bytes=(\d+)-(\d+)$/.exec(range ?? '');
    if (!m) return new Response('', { status: 400 });
    const start = Number(m[1]);
    const end = Number(m[2]);
    if (start < 0 || end >= part.byteLength || end < start) return new Response('', { status: 416 });
    let slice = part.subarray(start, end + 1);
    if (opts.shortAt === input && slice.byteLength > 1) slice = slice.subarray(0, slice.byteLength - 1);
    return new Response(slice.slice(), {
      status: 206,
      headers: { 'Content-Range': `bytes ${start}-${end}/${part.byteLength}` },
    });
  };
  return { fetchFn, seen };
}

describe('parseLatest', () => {
  test('turns the published pointer into absolute archive URLs and the coverage file beside them', () => {
    expect(parseLatest(LATEST, BASE)).toEqual({
      basemap: `${BASE}/data/v202612141143/basemap.pmtiles.gz`,
      pedestrian: `${BASE}/data/v202612141143/pedestrian.pmtiles.gz`,
      flood: `${BASE}/data/v202612141143/flood.pmtiles.gz`,
      coverage: `${BASE}/data/v202612141143/coverage.json`,
    });
  });

  test('rejects anything that is not a LANDAS pointer', () => {
    expect(parseLatest({ format: 'other' }, BASE)).toBeNull();
    expect(parseLatest({ ...LATEST, archives: { basemap: 'a' } }, BASE)).toBeNull();
    expect(parseLatest(null, BASE)).toBeNull();
  });

  test('records split layouts and notifies the shared pmtiles protocol', () => {
    const added: string[] = [];
    class FakePMTiles {
      constructor(readonly source: RangeSource) {}
    }
    class FakeProtocol {
      tile = () => undefined;
      add(p: unknown) {
        added.push((p as FakePMTiles).source.getKey());
      }
    }

    const v1 = 'https://data.example/split1';
    const res1 = parseLatest(
      {
        ...LATEST,
        parts: {
          basemap: { bytes: 25, part_bytes: 10, dir: 'data/v202612141143/basemap.pmtiles.gz.parts/' },
        },
      },
      v1,
    );
    expect(res1).not.toBeNull();
    expect(partsLayout(`${v1}/data/v202612141143/basemap.pmtiles.gz`)).toEqual({
      url: `${v1}/data/v202612141143/basemap.pmtiles.gz`,
      bytes: 25,
      partBytes: 10,
      dir: `${v1}/data/v202612141143/basemap.pmtiles.gz.parts/`,
    });
    expect(partsLayout(`${v1}/data/v202612141143/pedestrian.pmtiles.gz`)).toBeNull();

    archiveProtocol({ Protocol: FakeProtocol, PMTiles: FakePMTiles });
    expect(added).toContain(`${v1}/data/v202612141143/basemap.pmtiles.gz`);

    const v2 = 'https://data.example/split2';
    parseLatest(
      {
        ...LATEST,
        parts: {
          pedestrian: { bytes: 30, part_bytes: 10, dir: 'data/v202612141143/pedestrian.pmtiles.gz.parts/' },
        },
      },
      v2,
    );
    expect(added).toContain(`${v2}/data/v202612141143/pedestrian.pmtiles.gz`);
  });
});

describe('resolveArchives', () => {
  test('uses latest.json when the data root publishes one', async () => {
    const seen: string[] = [];
    const found = await resolveArchives(BASE, (url) => {
      seen.push(url);
      return Promise.resolve(json(LATEST));
    });
    expect(found?.basemap).toBe(`${BASE}/data/v202612141143/basemap.pmtiles.gz`);
    expect(seen).toEqual([`${BASE}/latest.json`]);
  });

  test('falls back to the flat local layout when its basemap answers with a PMTiles header', async () => {
    const found = await resolveArchives('http://localhost:3100/data', (url) =>
      Promise.resolve(url.endsWith('latest.json') ? new Response('', { status: 404 }) : bytes('PMTiles')),
    );
    expect(found).toEqual(flatArchives('http://localhost:3100/data'));
  });

  test('a server without data (its page served for every path) means no map, not a broken one', async () => {
    expect(await resolveArchives('http://localhost:3000/data', () => Promise.resolve(html()))).toBeNull();
  });

  test('a network failure means no map', async () => {
    expect(await resolveArchives(BASE, () => Promise.reject(new TypeError('offline')))).toBeNull();
  });

  test('an abort is passed on, so a closed screen stays quiet', async () => {
    const ctrl = new AbortController();
    ctrl.abort();
    await expect(resolveArchives(BASE, () => Promise.reject(new DOMException('aborted', 'AbortError')), ctrl.signal)).rejects.toThrow();
  });
});

describe('split archives', () => {
  const payload = Uint8Array.from({ length: 25 }, (_, i) => (i * 17 + 3) & 0xff);
  const layout = makeLayout('https://data.example/v1/basemap.pmtiles.gz', payload, 10);

  test('reads inside a part, ending on a boundary, and starting on a boundary', async () => {
    const { fetchFn, seen } = splitFetcher(layout, payload);
    expect(await readSplit(layout, 2, 4, fetchFn)).toEqual(payload.subarray(2, 6));
    expect(await readSplit(layout, 5, 5, fetchFn)).toEqual(payload.subarray(5, 10));
    expect(await readSplit(layout, 10, 10, fetchFn)).toEqual(payload.subarray(10, 20));
    expect(await readSplit(layout, 20, 5, fetchFn)).toEqual(payload.subarray(20, 25));
    expect(seen).toEqual([
      { url: `${layout.dir}0.gz`, range: 'bytes=2-5' },
      { url: `${layout.dir}0.gz`, range: 'bytes=5-9' },
      { url: `${layout.dir}10.gz`, range: 'bytes=0-9' },
      { url: `${layout.dir}20.gz`, range: 'bytes=0-4' },
    ]);
  });

  test('reassembles reads that cross one or multiple part boundaries', async () => {
    const { fetchFn } = splitFetcher(layout, payload);
    expect(await readSplit(layout, 8, 5, fetchFn)).toEqual(payload.subarray(8, 13));
    expect(await readSplit(layout, 7, 16, fetchFn)).toEqual(payload.subarray(7, 23));
    expect(await readSplit(layout, 0, 25, fetchFn)).toEqual(payload);
  });

  test('clamps an initial header read past EOF only at offset 0 and rejects out-of-bounds reads elsewhere', async () => {
    const { fetchFn } = splitFetcher(layout, payload);
    expect(await readSplit(layout, 0, 16384, fetchFn)).toEqual(payload);
    expect(() => partReads(layout, 20, 6)).toThrow(RangeError);
    expect(() => partReads(layout, -1, 4)).toThrow(RangeError);
    expect(() => partReads(layout, 0, 0)).toThrow(RangeError);
  });

  test('fails loudly on a missing part or a truncated part response', async () => {
    const missing = splitFetcher(layout, payload, { missing: new Set([`${layout.dir}10.gz`]) });
    await expect(readSplit(layout, 8, 5, missing.fetchFn)).rejects.toThrow(/10\.gz.*HTTP 404/);

    const truncated = splitFetcher(layout, payload, { shortAt: `${layout.dir}20.gz` });
    await expect(readSplit(layout, 18, 5, truncated.fetchFn)).rejects.toThrow(/20\.gz.*sent 2 bytes for 3/);
  });

  test('a short answer from the browser cache is read again past the cache', async () => {
    const whole = splitFetcher(layout, payload);
    const cached = splitFetcher(layout, payload, { shortAt: `${layout.dir}10.gz` });
    const read = (input: string, init?: RequestInit) => (init?.cache === 'no-store' ? whole : cached).fetchFn(input, init);
    expect(await readSplit(layout, 8, 5, read)).toEqual(payload.subarray(8, 13));
    expect(whole.seen).toEqual([{ url: `${layout.dir}10.gz`, range: 'bytes=0-2' }]);
  });

  test('slices HTTP 200 full-part responses and returns an exact ArrayBuffer from PartsSource', async () => {
    const { fetchFn } = splitFetcher(layout, payload, { status200: true });
    const src = new PartsSource(layout, fetchFn);
    expect(src.getKey()).toBe(layout.url);
    const { data } = await src.getBytes(3, 4);
    expect(new Uint8Array(data)).toEqual(payload.subarray(3, 7));
    expect(data.byteLength).toBe(4);
  });

  test('PartsSource reads again after a failure and says when it gives up', async () => {
    const { fetchFn } = splitFetcher(layout, payload);
    let failures = 2;
    const weak: typeof fetchFn = (url, init) => (failures-- > 0 ? Promise.reject(new TypeError('Failed to fetch')) : fetchFn(url, init));
    let gaveUp = 0;
    const src = new PartsSource(layout, weak, () => gaveUp++, [0, 0]);
    expect(new Uint8Array((await src.getBytes(3, 4)).data)).toEqual(payload.subarray(3, 7));
    expect(gaveUp).toBe(0);
    failures = 3;
    await expect(src.getBytes(3, 4)).rejects.toThrow('Failed to fetch');
    expect(gaveUp).toBe(1);
  });

  test('archiveRangeReader uses split reads only for registered split URLs, and partOf parses part paths', () => {
    const v3 = 'https://data.example/split3';
    parseLatest(
      {
        ...LATEST,
        parts: { flood: { bytes: 25, part_bytes: 10, dir: 'data/v202612141143/flood.pmtiles.gz.parts/' } },
      },
      v3,
    );
    const reader = archiveRangeReader(`${v3}/data/v202612141143/flood.pmtiles.gz`);
    expect(reader).not.toBeNull();
    expect(archiveRangeReader(`${v3}/data/v202612141143/basemap.pmtiles.gz`)).toBeNull();

    expect(partOf('data/v1/basemap.pmtiles.gz.parts/8388608.gz')).toEqual({
      archive: 'data/v1/basemap.pmtiles.gz',
      offset: 8388608,
    });
    expect(partOf('data/v1/basemap.pmtiles.gz')).toBeNull();
    expect(partOf('data/v1/basemap.pmtiles.gz.parts/not-a-number.gz')).toBeNull();
  });
});
