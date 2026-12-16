import type { Cell } from '../../src/modes/grid.js';

/**
 * Current rainfall for one coarse cell from the Open-Meteo forecast API (https://open-meteo.com/en/docs, `current=`
 * variables; data CC BY 4.0, credited on the data page and in the rain-mode More info panel). Only the server calls
 * it, with the cell's centre, never a walker's position. Answers are kept 15 minutes per cell (the forecast's own
 * 15-minute step), and an older answer is still used for up to 3 hours when the service cannot be reached.
 *
 * Thresholds (docs/DECISIONS.md, modes): rain mode at 0.5 mm/h or a rain, shower or thunderstorm weather code;
 * "heavy" from 7.5 mm/h, the lower bound of PAGASA's yellow rainfall warning.
 */

export const OPEN_METEO_URL = 'https://api.open-meteo.com/v1/forecast';
export const FRESH_MS = 15 * 60_000;
export const STALE_MS = 3 * 60 * 60_000;
const TIMEOUT_MS = 4000;
export const RAIN_MM_H = 0.5;
export const HEAVY_MM_H = 7.5;
/** WMO weather codes for rain (61–67), rain showers (80–82) and thunderstorms (95–99). Drizzle (51–57) is not rain mode. */
const RAIN_CODES = new Set([61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99]);
const HEAVY_CODES = new Set([65, 67, 82, 95, 96, 99]);

export interface Reading {
  rain: boolean;
  heavy: boolean;
  /** Epoch ms the reading is valid for. */
  observedAt: number;
}

/** Reads the `current` block of an Open-Meteo answer (timeformat=unixtime). Null when the shape is not as documented. */
export function parseOpenMeteo(body: unknown): Reading | null {
  const cur = (body as { current?: Record<string, unknown> } | null)?.current;
  if (!cur || typeof cur.time !== 'number') return null;
  const interval = typeof cur.interval === 'number' && cur.interval > 0 ? cur.interval : 900;
  const mm = typeof cur.precipitation === 'number' ? cur.precipitation : null;
  const code = typeof cur.weather_code === 'number' ? cur.weather_code : null;
  if (mm === null && code === null) return null;
  const rate = mm === null ? 0 : (mm * 3600) / interval;
  const rain = rate >= RAIN_MM_H || (code !== null && RAIN_CODES.has(code));
  const heavy = rate >= HEAVY_MM_H || (code !== null && HEAVY_CODES.has(code));
  return { rain, heavy: rain && heavy, observedAt: cur.time * 1000 };
}

export function upstreamUrl(cell: Cell, base = process.env.OPEN_METEO_URL || OPEN_METEO_URL): string {
  const q = new URLSearchParams({
    latitude: String(cell.lat),
    longitude: String(cell.lon),
    current: 'precipitation,rain,showers,weather_code',
    timeformat: 'unixtime',
  });
  return `${base}?${q}`;
}

type Entry = { reading: Reading | null; fetchedAt: number };
const cache = new Map<string, Entry>();
const MAX_CELLS = 2000;

export function clearWeatherCache(): void {
  cache.clear();
}

export interface UpstreamDeps {
  fetch?: typeof fetch;
  now?: number;
  /** Asked before each call to the weather service; false = the shared daily budget is spent (serve stale or nothing). */
  budget?: () => Promise<boolean>;
}

/**
 * The reading for a cell: from the cache when fresh, else from the weather service. `WEATHER_UPSTREAM=fixture` (the
 * local server and e2e runs) answers "dry" without any network call.
 */
export async function readingFor(cell: Cell, deps: UpstreamDeps = {}): Promise<Reading | null> {
  const now = deps.now ?? Date.now();
  if (process.env.WEATHER_UPSTREAM === 'fixture') return { rain: false, heavy: false, observedAt: now - 5 * 60_000 };
  const have = cache.get(cell.id);
  if (have && now - have.fetchedAt < FRESH_MS) return have.reading;
  const stale = have?.reading && now - have.reading.observedAt < STALE_MS ? have.reading : null;
  if (deps.budget && !(await deps.budget())) return stale;
  try {
    const res = await (deps.fetch ?? fetch)(upstreamUrl(cell), {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`weather service answered ${res.status}`);
    const reading = parseOpenMeteo(await res.json());
    if (!reading) throw new Error('weather answer not understood');
    if (cache.size >= MAX_CELLS) cache.clear();
    cache.set(cell.id, { reading, fetchedAt: now });
    return reading;
  } catch (err) {
    // Log the kind of failure only (no cell, no coordinates).
    console.error('[weather] upstream failed:', err instanceof Error ? err.name : 'unknown');
    return stale;
  }
}
