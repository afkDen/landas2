/**
 * Search over real data: tests/fixtures/search is the national gazetteer plus the central-Manila shards, cut from
 * the national build by `python -m search fixture` (pipeline/search/fixture.py).
 */
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { MessageChannel } from 'node:worker_threads';
import * as Comlink from 'comlink';
import { afterAll, describe, expect, test } from 'vitest';
import { SearchApi } from './api';
import { wrapSearch } from './client';
import { DataUnavailableError, type DataFile } from './data';
import { SearchEngine, editDistance, type LngLat, type ReadFile } from './engine';

const root = fileURLToPath(new URL('../../tests/fixtures/search', import.meta.url));
const QUIAPO: LngLat = [120.9842, 14.5995];

function fileReader(from: DataFile['from'] = 'network', missing: (p: string) => boolean = () => false): ReadFile & { reads: string[] } {
  const reads: string[] = [];
  const read: ReadFile = async (path: string) => {
    reads.push(path);
    if (missing(path)) throw new DataUnavailableError(path, true);
    return { bytes: new Uint8Array(readFileSync(`${root}/${path.replace(/^search\//, '')}`)), from };
  };
  return Object.assign(read, { reads });
}

const engine = new SearchEngine(fileReader());
const names = async (q: string, near: LngLat = QUIAPO) => (await engine.search(q, { near })).results.map((r) => `${r.name} | ${r.kind}`);

describe('finds places by English and Filipino names and place words', () => {
  test('a landmark by name', async () => {
    expect((await names('Quiapo Church'))[0]).toBe('Quiapo Church | church');
  });
  test('Filipino place words find places of that kind: palengke, simbahan, ospital, munisipyo, barangay hall', async () => {
    const kindsOf = async (q: string) => (await engine.search(q, { near: QUIAPO })).results.map((r) => r.kind);
    expect((await kindsOf('palengke')).slice(0, 5)).toEqual(Array(5).fill('market'));
    expect((await kindsOf('simbahan')).slice(0, 5)).toEqual(Array(5).fill('church'));
    expect((await kindsOf('ospital')).slice(0, 5)).toEqual(Array(5).fill('hospital'));
    expect((await kindsOf('munisipyo'))[0]).toBe('city_hall');
    expect((await kindsOf('barangay hall')).slice(0, 5)).toEqual(Array(5).fill('barangay_hall'));
    expect((await kindsOf('brgy hall')).slice(0, 3)).toEqual(Array(3).fill('barangay_hall'));
  });
  test('a place word plus a name: "simbahan quiapo" puts Quiapo Church first', async () => {
    expect((await names('simbahan quiapo'))[0]).toBe('Quiapo Church | church');
  });
  test('a place comes before the bus or jeepney stop named after it', async () => {
    for (const place of ['Swiss-Belhotel Blulane', 'Padre Herrera Street', 'National Museum of Natural History']) {
      const got = (await names(place)).filter((n) => n.startsWith(`${place} |`));
      expect(got.length).toBeGreaterThan(1);
      expect(got[0]).not.toBe(`${place} | stop`);
    }
  });
  test('rail stations by name, with or without the line', async () => {
    expect(await names('Pedro Gil')).toContain('Pedro Gil | station');
    expect((await names('LRT Pedro Gil'))[0]).toBe('Pedro Gil | station');
    expect((await names('LRT-1 United Nations'))[0]).toBe('United Nations | station');
    expect((await names('MRT Taft'))[0]).toBe('Taft Avenue | station');
  });
  test('curated everyday names: Taft, EDSA, Luneta', async () => {
    expect((await names('Taft'))[0]).toBe('Taft Avenue | street');
    expect(await names('EDSA')).toContain('EDSA | street');
    expect((await names('Luneta'))[0]).toMatch(/Rizal \| (park|landmark)/);
  });
  test('cities, towns, barangays and Manila districts anywhere in the Philippines', async () => {
    expect((await names('Davao'))[0]).toBe('Davao City | city');
    expect((await names('Cebu City'))[0]).toBe('Cebu City | city');
    expect((await names('Ermita'))[0]).toBe('Ermita | district');
    expect(await names('Barangay 649')).toContain('Barangay 649 | barangay');
  });
});

describe('accents and ñ (NFC names, accent-free keys)', () => {
  test.each([
    ['Paranaque', 'Parañaque | city'],
    ['Parañaque', 'Parañaque | city'],
    ['PARAÑAQUE', 'Parañaque | city'],
    ['Las Pinas', 'Las Piñas | city'],
    ['Las Piñas', 'Las Piñas | city'], // a decomposed ñ, as some keyboards type it
  ])('%s finds %s', async (q, want) => {
    expect((await names(q))[0]).toBe(want);
  });
  test('names are shown precomposed (NFC)', async () => {
    const r = (await engine.search('Las Pinas', { near: QUIAPO })).results[0]!;
    expect(r.name.normalize('NFC')).toBe(r.name);
  });
});

describe('typo tolerance', () => {
  test.each([
    ['Quaipo chruch', 'Quiapo Church | church'],
    ['Paranake', 'Parañaque | city'],
    ['Pedro Gill', 'Pedro Gil | station'],
    ['palenke', null],
  ])('%s', async (q, want) => {
    const got = await names(q);
    if (want) expect(got.slice(0, 3)).toContain(want);
    else expect(got.length).toBeGreaterThan(0);
  });
  test('a two-typo look-alike near the focus does not push out the real places ("Paranaque" vs "Aranque")', async () => {
    const top = (await names('Paranaque')).slice(0, 5);
    expect(top.every((n) => !n.startsWith('Aranque'))).toBe(true);
  });
  test('edit distance counts a swap of neighbours as one typo', () => {
    expect(editDistance('chruch', 'church')).toBe(1);
    expect(editDistance('paranake', 'paranaque')).toBe(2);
    expect(editDistance('aranque', 'paranaque')).toBe(2);
    expect(editDistance('gil', 'gill')).toBe(1);
  });
  test('results appear while typing (the last word matches as a prefix)', async () => {
    expect((await names('Quiapo Chu'))[0]).toBe('Quiapo Church | church');
  });
  test('nonsense finds nothing', async () => {
    expect(await names('zzqxv wqqq')).toEqual([]);
  });
});

describe('data loading', () => {
  test('the gazetteer loads first; shards only near the focus, at most six', async () => {
    const read = fileReader();
    const e = new SearchEngine(read);
    await e.search('Parañaque');
    expect(read.reads).toEqual(['search/gazetteer.json.gz']);
    await e.search('palengke', { near: QUIAPO });
    expect(read.reads[0]).toBe('search/gazetteer.json.gz');
    expect(read.reads.length).toBeGreaterThan(1);
    expect(read.reads.length).toBeLessThanOrEqual(7);
  });
  test('results read from device copies say so', async () => {
    const e = new SearchEngine(fileReader('device'));
    const r = await e.search('palengke', { near: QUIAPO });
    expect(r.results.length).toBeGreaterThan(0);
    expect(r.results.every((x) => x.fromDevice)).toBe(true);
    expect(r.offline).toBe(false);
  });
  test('a shard missing without signal: national results still come, marked incomplete and offline', async () => {
    const e = new SearchEngine(fileReader('device', (p) => p !== 'search/gazetteer.json.gz'));
    const r = await e.search('Pedro Gil', { near: QUIAPO });
    expect(r.results[0]?.kind).toBe('station');
    expect(r).toMatchObject({ incomplete: true, offline: true });
  });
  test('no gazetteer and no signal: an empty, offline answer instead of an error', async () => {
    const e = new SearchEngine(fileReader('network', () => true));
    expect(await e.search('Quiapo')).toEqual({ query: 'Quiapo', results: [], incomplete: true, offline: true });
  });
});

describe('search worker API over a MessageChannel', () => {
  const { port1, port2 } = new MessageChannel();
  const api = new SearchApi();
  api.init({ dataBaseUrl: 'unused' }, fileReader());
  Comlink.expose(api, port1 as unknown as Comlink.Endpoint);
  const client = wrapSearch(Comlink.wrap<SearchApi>(port2 as unknown as Comlink.Endpoint));
  afterAll(() => {
    port1.close();
    port2.close();
  });

  test('answers with plain, cloneable results', async () => {
    expect(await client.ready()).toBe(true);
    const r = await client.search('Quiapo Church', { near: QUIAPO });
    expect(r.results[0]).toMatchObject({ name: 'Quiapo Church', kind: 'church', area: 'Quiapo, Manila' });
    expect(r.stale).toBe(false);
  });
  test('an older reply arriving after a newer query is marked stale', async () => {
    const fresh = new SearchApi(); // it still has to read its data when the second query comes
    fresh.init({ dataBaseUrl: 'unused' }, fileReader());
    const [a, b] = await Promise.all([
      fresh.search('Quiapo', { near: QUIAPO }, 1), fresh.search('Quiapo Church', { near: QUIAPO }, 2),
    ]);
    expect(b.stale).toBe(false);
    expect(a.stale).toBe(true);
  });
});

describe('a place whose name holds the name of a town or province', () => {
  test('"Rizal Park" from Ermita is the park nearby, not a park in Rizal', async () => {
    const ermita: LngLat = [120.985, 14.582];
    const first = async (english: boolean) => (await engine.search('Rizal Park', { near: ermita, english })).results[0];
    expect(await first(true)).toMatchObject({ name: 'Rizal Park', kind: 'park', area: 'Ermita, Manila' });
    expect(await first(false)).toMatchObject({ name: 'Parkeng Rizal', kind: 'park', area: 'Ermita, Manila' });
  });
});

describe('area names inside landmark queries', () => {
  test('a municipality inside a landmark name does not redirect the search', async () => {
    const offline = new SearchEngine(fileReader('device'));
    for (const query of ['Ermita Gat Andres Bonifacio Building', 'Gat Andres Bonifacio Building Ermita']) {
      expect((await offline.search(query)).results[0], query).toMatchObject({
        name: 'Gat Andres Bonifacio Building', area: 'Ermita, Manila', fromDevice: true,
      });
    }
  });

  test.each([
    ['Bonifacio', 'Bonifacio', 'town', 'Misamis Occidental'],
    ['Bonifacio Misamis Occidental', 'Bonifacio', 'town', 'Misamis Occidental'],
    ['San Jose del Monte', 'San Jose del Monte', 'city', 'Bulacan'],
    ['General Trias', 'General Trias', 'city', 'Cavite'],
  ])('%s still finds the municipality', async (query, name, kind, area) => {
    const offline = new SearchEngine(fileReader('device', (p) => !p.endsWith('gazetteer.json.gz')));
    expect((await offline.search(query)).results[0]).toMatchObject({ name, kind, area, fromDevice: true });
  });

  // The small checked-in fixture stops west of Taguig. Use the national build when available.
  const build = fileURLToPath(new URL('../../data/build/', import.meta.url));
  test.skipIf(!existsSync(build + 'search/gazetteer.json.gz'))('both word orders find the Taguig mall offline', async () => {
    const offline = new SearchEngine(async (path) => ({
      bytes: new Uint8Array(readFileSync(build + path)), from: 'device',
    }));
    for (const query of ['Taguig One Bonifacio High Street', 'One Bonifacio High Street Taguig']) {
      const response = await offline.search(query);
      expect(response.results[0], query).toMatchObject({
        name: 'One Bonifacio High Street', kind: 'mall', area: 'Bonifacio Global City, Taguig', fromDevice: true,
      });
    }
  }, 20_000);
});
