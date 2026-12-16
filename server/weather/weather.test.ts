import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { parseCell } from '../../src/modes/grid.js';
import type { Db } from '../db.js';
import { dispatch } from '../http/router.js';
import { resetLocalCounters } from '../ratelimit.js';
import { routes } from '../routes.js';
import { FRESH_MS, STALE_MS, clearWeatherCache, parseOpenMeteo, readingFor, upstreamUrl } from './open-meteo.js';
import { buildReport } from './routes.js';

// Recorded shape of a real answer (2026-12-14, Manila cell centre, `current=` + timeformat=unixtime).
const DRY = {
  latitude: 14.586995, longitude: 121.002785, utc_offset_seconds: 0, timezone: 'GMT',
  current_units: { time: 'unixtime', interval: 'seconds', precipitation: 'mm', rain: 'mm', showers: 'mm', weather_code: 'wmo code' },
  current: { time: 1797261300, interval: 900, precipitation: 0, rain: 0, showers: 0, weather_code: 0 },
};
const withCurrent = (c: Partial<typeof DRY.current>) => ({ ...DRY, current: { ...DRY.current, ...c } });
const CELL = parseCell('145_1209')!;

beforeAll(() => {
  process.env.AUTH_SECRET ??= 'test-only-auth-secret-0123456789abcdef';
  process.env.APP_ORIGINS = 'http://localhost:4173';
});
beforeEach(() => {
  clearWeatherCache();
  resetLocalCounters();
  delete process.env.WEATHER_UPSTREAM;
});
afterEach(() => vi.restoreAllMocks());

describe('reading the weather service answer', () => {
  test('dry, light rain, heavy rain and thunderstorms', () => {
    expect(parseOpenMeteo(DRY)).toEqual({ rain: false, heavy: false, observedAt: 1797261300_000 });
    // 0.2 mm in 15 minutes = 0.8 mm/h: rain mode on, not heavy.
    expect(parseOpenMeteo(withCurrent({ precipitation: 0.2 }))).toMatchObject({ rain: true, heavy: false });
    // 2 mm in 15 minutes = 8 mm/h: PAGASA yellow-warning rate.
    expect(parseOpenMeteo(withCurrent({ precipitation: 2 }))).toMatchObject({ rain: true, heavy: true });
    expect(parseOpenMeteo(withCurrent({ weather_code: 95 }))).toMatchObject({ rain: true, heavy: true });
    // Drizzle alone does not turn rain mode on.
    expect(parseOpenMeteo(withCurrent({ weather_code: 53, precipitation: 0.05 }))).toMatchObject({ rain: false });
  });
  test('an hourly interval is scaled to a rate', () => {
    expect(parseOpenMeteo(withCurrent({ interval: 3600, precipitation: 0.4 }))).toMatchObject({ rain: false });
  });
  test('an answer of another shape is not trusted', () => {
    expect(parseOpenMeteo({ error: true, reason: 'x' })).toBeNull();
    expect(parseOpenMeteo(null)).toBeNull();
  });
  test('the service is asked for the cell centre only', () => {
    const u = new URL(upstreamUrl(CELL, 'https://weather.test/v1/forecast'));
    expect(u.searchParams.get('latitude')).toBe('14.55');
    expect(u.searchParams.get('longitude')).toBe('120.95');
    expect(u.searchParams.get('current')).toContain('precipitation');
  });
});

describe('the per-cell cache', () => {
  const ok = (body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status: 200 }));

  test('a fresh answer is reused for 15 minutes, then asked again', async () => {
    const f = ok(DRY);
    const t0 = 1797261300_000;
    await readingFor(CELL, { fetch: f as never, now: t0 });
    await readingFor(CELL, { fetch: f as never, now: t0 + FRESH_MS - 1 });
    expect(f).toHaveBeenCalledTimes(1);
    await readingFor(CELL, { fetch: f as never, now: t0 + FRESH_MS + 1 });
    expect(f).toHaveBeenCalledTimes(2);
  });

  test('when the service fails, a recent answer is kept; an old one is dropped', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const t0 = 1797261300_000;
    await readingFor(CELL, { fetch: ok(withCurrent({ precipitation: 1 })) as never, now: t0 });
    const down = vi.fn(async () => new Response('busy', { status: 503 }));
    expect(await readingFor(CELL, { fetch: down as never, now: t0 + FRESH_MS + 1 })).toMatchObject({ rain: true });
    expect(await readingFor(CELL, { fetch: down as never, now: t0 + STALE_MS + 1 })).toBeNull();
  });

  test('when the shared daily budget is spent the service is not called', async () => {
    const f = ok(DRY);
    expect(await readingFor(CELL, { fetch: f as never, budget: async () => false })).toBeNull();
    expect(f).not.toHaveBeenCalled();
  });

  test('the local and e2e server answers from a fixture, without the network', async () => {
    process.env.WEATHER_UPSTREAM = 'fixture';
    const f = ok(DRY);
    expect(await readingFor(CELL, { fetch: f as never })).toMatchObject({ rain: false });
    expect(f).not.toHaveBeenCalled();
  });
});

describe('the walker-facing answer', () => {
  const reading = { rain: false, heavy: false, observedAt: Date.UTC(2026, 11, 14, 10) };
  test('an override wins over a dry reading', () => {
    const r = buildReport('145_1209', reading, { mode: 'typhoon', by: 'lgu', until: '2026-12-14T15:00:00.000Z' }, []);
    expect(r).toMatchObject({ rain: true, heavy: true, source: 'override' });
  });
  test('the reading decides when there is no override', () => {
    expect(buildReport('145_1209', reading, null, [])).toMatchObject({ rain: false, source: 'weather', observedAt: '2026-12-14T10:00:00.000Z' });
  });
  test('no reading and no override is "we do not know", not "dry"', () => {
    expect(buildReport('145_1209', null, null, [])).toMatchObject({ rain: null, source: 'none' });
  });
});

describe('GET /api/weather', () => {
  const dialect = new PgDialect();
  const queries: string[] = [];
  const db = {
    execute: async (q: SQL) => {
      const text = dialect.sqlToQuery(q).sql;
      queries.push(text);
      if (text.includes('rate_limits')) return { rows: [{ count: 1 }] };
      if (text.includes('weather_overrides')) return { rows: [{ mode: 'rain', source: 'moderator', until: '2026-12-14T15:00:00Z' }] };
      if (text.includes('from reports')) return { rows: [{ lon: 120.9876543, lat: 14.5712345 }] };
      return { rows: [] };
    },
  } as unknown as Db;
  const get = (path: string) => dispatch(new Request(`http://localhost:4173${path}`, { headers: { 'x-real-ip': '10.1.1.1' } }), routes, { db });

  test('answers for a cell id, with the override and the reported floods', async () => {
    process.env.WEATHER_UPSTREAM = 'fixture';
    const res = await get('/api/weather?cell=145_1209');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ cell: '145_1209', rain: true, source: 'override', override: { mode: 'rain', by: 'moderator' } });
    expect(body.floods).toEqual([{ lon: 120.98765, lat: 14.57123 }]);
  });

  test('refuses anything that is not a cell id (no positions accepted)', async () => {
    for (const q of ['', '?cell=14.5826,120.9787', '?lat=14.58&lon=120.97', '?cell=999_9999']) {
      expect((await get(`/api/weather${q}`)).status, q).toBe(422);
    }
  });
});
