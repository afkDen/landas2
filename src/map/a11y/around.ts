import { distanceM, type StopKind, type StopsIndex } from '../../places/data';
import type { PlaceHint } from '../../places/links';
import type { Known, StationsData } from '../../places/stations-types';

export type DirectionKey =
  | 'north'
  | 'northeast'
  | 'east'
  | 'southeast'
  | 'south'
  | 'southwest'
  | 'west'
  | 'northwest';

export interface Point {
  lon: number;
  lat: number;
}

export interface NearbyStop {
  id: string;
  type: 'station' | 'stop';
  name: string;
  kind: StopKind;
  href: string;
  lon: number;
  lat: number;
  stepFree: Known;
  distanceM: number;
  direction: DirectionKey;
  placeHint?: PlaceHint;
}

const DIRECTIONS: readonly DirectionKey[] = [
  'north',
  'northeast',
  'east',
  'southeast',
  'south',
  'southwest',
  'west',
  'northwest',
];

const STATION_DEDUP_M = 200;

/** Eight-point compass direction from `from` toward `to`. */
export function compassDirection(from: Point, to: Point): DirectionKey {
  if (from.lon === to.lon && from.lat === to.lat) return 'north';
  const rad = Math.PI / 180;
  const phi1 = from.lat * rad;
  const phi2 = to.lat * rad;
  const dLambda = (to.lon - from.lon) * rad;
  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  const deg = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  return DIRECTIONS[Math.round(deg / 45) % 8]!;
}

/**
 * Merges curated rail stations and map rest/transit stops within `radiusM`, skipping duplicate rail-station nodes
 * within 200 m of a curated station, sorted nearest first.
 */
export function nearbyStops(
  center: Point,
  stops: StopsIndex | null,
  stations: StationsData | null,
  radiusM = 300,
  limit = 12,
): NearbyStop[] {
  const out: NearbyStop[] = [];
  const curated = stations?.stations ?? [];

  for (const st of curated) {
    const dist = Math.round(distanceM(center, st));
    if (dist > radiusM) continue;
    out.push({
      id: st.id,
      type: 'station',
      name: st.name,
      kind: 'station',
      href: `/station/${encodeURIComponent(st.id)}`,
      lon: st.lon,
      lat: st.lat,
      stepFree: st.stepFree,
      distanceM: dist,
      direction: compassDirection(center, st),
    });
  }

  for (const stop of stops?.stops ?? []) {
    if (stop.kind === 'station' && curated.some((st) => distanceM(st, stop) <= STATION_DEDUP_M)) {
      continue;
    }
    const dist = Math.round(distanceM(center, stop));
    if (dist > radiusM) continue;
    out.push({
      id: stop.ref,
      type: 'stop',
      name: stop.name,
      kind: stop.kind,
      href: `/place/${encodeURIComponent(stop.ref)}`,
      lon: stop.lon,
      lat: stop.lat,
      stepFree: stop.stepFree,
      distanceM: dist,
      direction: compassDirection(center, stop),
      placeHint: {
        id: stop.ref,
        name: stop.name,
        kind: stop.kind,
        lon: stop.lon,
        lat: stop.lat,
        stepFree: stop.stepFree,
      },
    });
  }

  out.sort((a, b) => {
    if (a.distanceM !== b.distanceM) return a.distanceM - b.distanceM;
    if (a.type !== b.type) return a.type === 'station' ? -1 : 1;
    return a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
  });

  return out.slice(0, Math.max(0, limit));
}

/**
 * Selects stops within `radiusM` of `center` that have not yet been announced, adding their IDs to `announcedIds`
 * so walking past a stop does not repeat the callout continuously.
 */
export function selectAroundCallouts(
  center: Point,
  nearby: readonly NearbyStop[],
  announcedIds: Set<string>,
  radiusM = 120,
): NearbyStop[] {
  const hits: NearbyStop[] = [];
  for (const item of nearby) {
    if (announcedIds.has(item.id)) continue;
    const dist = Math.round(distanceM(center, item));
    if (dist > radiusM) continue;
    hits.push({
      ...item,
      distanceM: dist,
      direction: compassDirection(center, item),
    });
  }
  hits.sort((a, b) => {
    if (a.distanceM !== b.distanceM) return a.distanceM - b.distanceM;
    if (a.type !== b.type) return a.type === 'station' ? -1 : 1;
    return a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
  });
  for (const hit of hits) {
    announcedIds.add(hit.id);
  }
  return hits;
}
