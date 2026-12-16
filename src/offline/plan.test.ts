import { describe, expect, test } from 'vitest';
import { planArea, type AreaChoice } from './plan';
import { flatSource, sourceFromLatest } from './source';

/** Minimal valid PMTiles v3 archive with zero tiles so archive planning succeeds in unit tests. */
function emptyPmtiles(): Uint8Array {
  const meta = new TextEncoder().encode('{}');
  const rootOff = 127;
  const rootLen = 1; // varint 0: zero directory entries
  const metaOff = rootOff + rootLen;
  const dataOff = metaOff + meta.length;
  const buf = new Uint8Array(dataOff);
  const view = new DataView(buf.buffer);
  buf.set(new TextEncoder().encode('PMTiles'), 0);
  buf[7] = 3;
  const u64 = (offset: number, value: number) => view.setBigUint64(offset, BigInt(value), true);
  u64(8, rootOff);
  u64(16, rootLen);
  u64(24, metaOff);
  u64(32, meta.length);
  u64(40, dataOff);
  u64(48, 0);
  u64(56, dataOff);
  u64(64, 0);
  buf[96] = 1;
  buf[97] = 1;
  buf[98] = 1;
  buf[99] = 1;
  buf[100] = 0;
  buf[101] = 3;
  view.setInt32(102, -1800000000, true);
  view.setInt32(106, -850000000, true);
  view.setInt32(110, 1800000000, true);
  view.setInt32(114, 850000000, true);
  buf.set(meta, metaOff);
  return buf;
}

const CHOICE: AreaChoice = {
  id: 'pateros',
  name: 'Pateros',
  kind: 'city',
  bbox: [121.06, 14.54, 121.08, 14.55],
};

function mockFetch(stopsResponse: () => Promise<Response> | Response) {
  const archive = emptyPmtiles();
  const requests: string[] = [];
  const fetchFn = async (url: string): Promise<Response> => {
    requests.push(url);
    if (url.endsWith('/basemap.pmtiles') || url.endsWith('/basemap.pmtiles.gz')) {
      return new Response(archive as BodyInit, { status: 200 });
    }
    if (url.endsWith('/places/stops.json')) {
      return stopsResponse();
    }
    return new Response(null, { status: 404 });
  };
  return { fetchFn, requests, archiveLength: archive.byteLength };
}

describe('planArea places/stops.json handling', () => {
  test('includes places/stops.json in plan.files and adds its byte length when HTTP 200 JSON', async () => {
    const stopsJson = '{"version":1,"extract_date":"2026-12-12","kinds":["bench"],"x":[12107000],"y":[1454550],"k":[0],"s":[1],"c":[0],"n":[""],"r":["n1"]}';
    const expectedBytes = new TextEncoder().encode(stopsJson);
    const { fetchFn, requests, archiveLength } = mockFetch(
      () => new Response(expectedBytes, { status: 200, headers: { 'Content-Type': 'application/json' } }),
    );

    const plan = await planArea(CHOICE, {
      source: flatSource('https://data.test'),
      fetchFn,
    });

    expect(requests).toContain('https://data.test/places/stops.json');
    const stopsFile = plan.files.find((f) => f.path === 'places/stops.json');
    expect(stopsFile).toBeDefined();
    expect(stopsFile?.url).toBe('https://data.test/places/stops.json');
    expect(stopsFile?.bytes).toBe(expectedBytes.byteLength);
    expect(stopsFile?.body).toEqual(expectedBytes);
    expect(plan.bytes).toBe(archiveLength + expectedBytes.byteLength);
  });

  test('prefixes places/stops.json with the data version folder when published', async () => {
    const stopsJson = '{"version":1,"extract_date":null,"kinds":[],"x":[],"y":[],"k":[],"s":[],"c":[],"n":[],"r":[]}';
    const expectedBytes = new TextEncoder().encode(stopsJson);
    const source = sourceFromLatest('https://data.test', {
      format: 'landas-latest',
      data_version: 20261216,
      path: 'data/v20261216',
      archives: {
        basemap: 'data/v20261216/basemap.pmtiles.gz',
        pedestrian: 'data/v20261216/pedestrian.pmtiles.gz',
        flood: 'data/v20261216/flood.pmtiles.gz',
      },
    });
    expect(source).not.toBeNull();
    const { fetchFn, archiveLength } = mockFetch(
      () => new Response(expectedBytes, { status: 200, headers: { 'Content-Type': 'application/json' } }),
    );

    const plan = await planArea(CHOICE, { source: source!, fetchFn });
    const stopsFile = plan.files.find((f) => f.path === 'data/v20261216/places/stops.json');
    expect(stopsFile).toBeDefined();
    expect(stopsFile?.url).toBe('https://data.test/data/v20261216/places/stops.json');
    expect(stopsFile?.bytes).toBe(expectedBytes.byteLength);
    expect(plan.bytes).toBe(archiveLength + expectedBytes.byteLength);
  });

  test('degrades cleanly when places/stops.json returns 404', async () => {
    const { fetchFn, archiveLength } = mockFetch(() => new Response('Not found', { status: 404 }));

    const plan = await planArea(CHOICE, {
      source: flatSource('https://data.test'),
      fetchFn,
    });

    expect(plan.files.some((f) => f.path.endsWith('places/stops.json'))).toBe(false);
    expect(plan.bytes).toBe(archiveLength);
  });

  test('ignores non-JSON HTML fallback responses for places/stops.json', async () => {
    const { fetchFn, archiveLength } = mockFetch(
      () => new Response('<!doctype html><html><body>fallback</body></html>', { status: 200, headers: { 'Content-Type': 'text/html' } }),
    );

    const plan = await planArea(CHOICE, {
      source: flatSource('https://data.test'),
      fetchFn,
    });

    expect(plan.files.some((f) => f.path.endsWith('places/stops.json'))).toBe(false);
    expect(plan.bytes).toBe(archiveLength);
  });

  test('ignores truncated or invalid JSON starting with { for places/stops.json', async () => {
    const { fetchFn, archiveLength } = mockFetch(
      () => new Response('{"version":1,"kinds":[', { status: 200, headers: { 'Content-Type': 'application/json' } }),
    );

    const plan = await planArea(CHOICE, {
      source: flatSource('https://data.test'),
      fetchFn,
    });

    expect(plan.files.some((f) => f.path.endsWith('places/stops.json'))).toBe(false);
    expect(plan.bytes).toBe(archiveLength);
  });

  test('degrades cleanly when fetching places/stops.json throws a network error', async () => {
    const { fetchFn, archiveLength } = mockFetch(() => Promise.reject(new Error('network down')));

    const plan = await planArea(CHOICE, {
      source: flatSource('https://data.test'),
      fetchFn,
    });

    expect(plan.files.some((f) => f.path.endsWith('places/stops.json'))).toBe(false);
    expect(plan.bytes).toBe(archiveLength);
  });
});
