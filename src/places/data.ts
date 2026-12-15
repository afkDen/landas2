/**
 * Static place data: the curated stations (data/stations/stations.json, bundled as its own lazy chunk so it works
 * offline once loaded) and the national rest stops and transit stops (`places/stops.json`, published with the map
 * data and read from the same versioned folder as the map archives).
 */
import { resolveArchives } from '../map/archives';
import { dataBaseUrl } from '../map/data-url';
import type { Known, Station, StationsData } from './stations-types';

export const STOP_KINDS = ['bench', 'shade', 'water', 'toilets', 'shelter', 'bus_stop', 'jeepney_stop', 'terminal', 'station'] as const;
export type StopKind = (typeof STOP_KINDS)[number];
export const REST_KINDS: ReadonlySet<StopKind> = new Set(['bench', 'shade', 'water', 'toilets', 'shelter']);

export interface Stop {
  /** The map element ("n123"); the place page's address. */
  ref: string;
  kind: StopKind;
  lon: number;
  lat: number;
  name: string;
  stepFree: Known;
  covered: boolean | null;
}

let stationsPromise: Promise<StationsData> | null = null;
export function loadStations(): Promise<StationsData> {
  stationsPromise ??= import('../../data/stations/stations.json').then((mod) => mod.default as unknown as StationsData);
  return stationsPromise;
}

/** Metres between two points (equirectangular, fine within a city). */
export function distanceM(a: { lon: number; lat: number }, b: { lon: number; lat: number }): number {
  const k = Math.cos(((a.lat + b.lat) / 2) * (Math.PI / 180));
  return Math.hypot((a.lon - b.lon) * 111_320 * k, (a.lat - b.lat) * 110_574);
}

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** The curated station a search result or map feature means: same name (or other name) within 400 m. */
export function matchStation(data: StationsData, place: { name: string; lon: number; lat: number }): Station | null {
  const want = fold(place.name).replace(/\b(lrt|mrt|station|line|[123])\b/g, ' ').replace(/\s+/g, ' ').trim();
  let best: Station | null = null;
  let bestD = 400;
  for (const s of data.stations) {
    const names = [s.name, ...s.alt].map(fold);
    if (!names.some((n) => n === want || n.includes(want) || want.includes(n))) continue;
    const d = distanceM(s, place);
    if (d < bestD) {
      best = s;
      bestD = d;
    }
  }
  return best;
}

/** The versioned data folder the map uses (`…/data/v7/` in production, `/data/` locally). */
let folderPromise: Promise<string | null> | null = null;
export function dataFolder(): Promise<string | null> {
  folderPromise ??= resolveArchives(dataBaseUrl()).then(
    (a) => (a ? a.coverage.replace(/coverage\.json$/, '') : null),
    () => null,
  );
  return folderPromise;
}

const STEP: Known[] = ['unknown', 'yes', 'no', 'no'];

interface StopsFile {
  version: number;
  extract_date: string | null;
  kinds: string[];
  x: number[];
  y: number[];
  k: number[];
  s: number[];
  c: number[];
  n: string[];
  r: string[];
}

export interface StopsIndex {
  extractDate: string | null;
  stops: Stop[];
  byRef: Map<string, Stop>;
}

export function parseStops(j: StopsFile): StopsIndex {
  const stops: Stop[] = [];
  for (let i = 0; i < j.x.length; i++) {
    const kind = j.kinds[j.k[i]!] as StopKind | undefined;
    if (!kind || !STOP_KINDS.includes(kind)) continue;
    const c = j.c[i];
    stops.push({
      ref: j.r[i]!, kind, lon: j.x[i]! / 1e5, lat: j.y[i]! / 1e5, name: j.n[i] ?? '',
      stepFree: STEP[j.s[i] ?? 0] ?? 'unknown', covered: c === 1 ? true : c === 2 ? false : null,
    });
  }
  return { extractDate: j.extract_date, stops, byRef: new Map(stops.map((s) => [s.ref, s])) };
}

let stopsPromise: Promise<StopsIndex | null> | null = null;
export function loadStops(): Promise<StopsIndex | null> {
  stopsPromise ??= dataFolder().then(async (folder) => {
    if (!folder) return null;
    const res = await fetch(`${folder}places/stops.json`);
    if (!res.ok) return null;
    return parseStops((await res.json()) as StopsFile);
  }).catch(() => {
    stopsPromise = null;
    return null;
  });
  return stopsPromise;
}

/** About 30 m: one plate stands for a row of benches or a cluster of the same kind (one plate is ~35 m wide at z16.5). */
const MERGE_DEG = 0.00028;

/** GeoJSON for the map's rest-stop and transit layers. Stations of the curated lines come from stations.json. */
export function stopsGeoJSON(index: StopsIndex, stations: StationsData | null) {
  const near = (s: Stop) => stations?.stations.some((st) => distanceM(st, s) < 250);
  // Same-kind places a few metres apart share one plate, so a park full of benches reads calmly; a step-free one is
  // kept in preference, so the plate never hides the one that fits.
  const cells = new Map<string, Stop>();
  for (const s of index.stops) {
    // Rail stations of the three lines are drawn from the curated dataset, with their step-free badge.
    if (s.kind === 'station' && near(s)) continue;
    const key = `${s.kind}:${Math.floor(s.lon / MERGE_DEG)}:${Math.floor(s.lat / MERGE_DEG)}`;
    const had = cells.get(key);
    if (!had || (had.stepFree !== 'yes' && s.stepFree === 'yes') || (!had.name && s.name && had.stepFree === s.stepFree)) cells.set(key, s);
  }
  return {
    type: 'FeatureCollection' as const,
    features: [...cells.values()]
      .map((s) => ({
        type: 'Feature' as const,
        properties: { ref: s.ref, kind: s.kind, group: REST_KINDS.has(s.kind) ? 'rest' : 'transit', step: s.stepFree, name: s.name },
        geometry: { type: 'Point' as const, coordinates: [s.lon, s.lat] },
      })),
  };
}

export function stationsGeoJSON(data: StationsData) {
  return {
    type: 'FeatureCollection' as const,
    features: data.stations.map((s) => ({
      type: 'Feature' as const,
      properties: { id: s.id, name: s.name, step: s.stepFree },
      geometry: { type: 'Point' as const, coordinates: [s.lon, s.lat] },
    })),
  };
}
