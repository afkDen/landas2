import { m } from '../i18n';
import type { SearchResult } from '../search/engine';
import type { AvoidOverride, LngLat, MessageKey, Profile, Reason, Route } from './types';

export type Places = { from?: SearchResult; to?: SearchResult };
type Walk = Required<Places> & { route: Route; profile: Profile; avoid: AvoidOverride[] };

// Keep places available across profile changes without putting a walk in the URL or storage.
export const trip: { places: Places; departure?: string; walk?: Walk } = { places: {} };

/** A spot chosen on the map, as a place. */
export function pin(point: LngLat, name: string): SearchResult {
  return {
    lon: point.lon,
    lat: point.lat,
    id: 'pin:' + point.lon + ',' + point.lat,
    name,
    area: '',
    kind: 'pin',
    approx: false,
    fromDevice: true,
  };
}

export function message(key: MessageKey, params: Reason['params'] = {}) {
  return (m[key] as (values: typeof params) => string)(params);
}

export function reasonText(reason: Reason) {
  return message(reason.key, reason.params);
}

/** Shared 6..40 cell count used by both the checked summary band and the scrubbable habi strip. */
export function routeStripCellCount(distanceM: number): number {
  if (!Number.isFinite(distanceM) || distanceM <= 0) return 0;
  return Math.min(40, Math.max(6, Math.ceil(distanceM / (distanceM > 2000 ? 100 : 50))));
}

export function checkedBand(route: Route) {
  const length = route.steps.reduce((sum, step) => sum + step.lengthM, 0);
  const count = routeStripCellCount(length);
  if (!count) return [];
  const cells = Array<boolean>(count).fill(true);
  const unknownPoints = new Set(
    route.points.filter((p) => p.issues.some((i) => i.state === 'unknown' && !i.quiet)).map((p) => p.index),
  );
  let distance = 0;
  const cell = (meters: number) => Math.min(count - 1, Math.floor((meters * count) / length));
  for (const step of route.steps) {
    const first = cell(distance);
    if (unknownPoints.has(step.startIndex)) cells[first] = false;
    distance += step.lengthM;
    if (step.issues.some((i) => i.state === 'unknown' && !i.quiet)) {
      cells.fill(false, first, Math.ceil((distance * count) / length));
    }
  }
  if (unknownPoints.has(route.geometry.length - 1)) cells[count - 1] = false;
  return cells;
}
