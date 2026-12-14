import { describe, expect, test } from 'vitest';
import { flatArchives, parseLatest, resolveArchives } from './archives';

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
