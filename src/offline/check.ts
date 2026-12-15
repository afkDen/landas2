/**
 * "Test without signal": tries what a walker relies on in a downloaded area, using only what is on the phone.
 * A short walk inside the area, then a new way from a point beside it (what happens when a walker leaves the route),
 * then a place search inside the area. The service worker answers every read from the saved files; with no signal
 * nothing else can.
 */
import { createRouter } from '../routing/client';
import { BASE_PROFILES } from '../routing/profiles';
import type { LngLat, Route } from '../routing/types';
import { getSearch } from '../search/client';
import type { SavedArea } from './db';
import { flatSource, sourceFromLatest } from './source';
import { dataBaseUrl } from '../map/data-url';

export interface CheckResult {
  route: boolean;
  newWay: boolean;
  search: boolean | null; // null: this area has no saved search data
}

function candidates(area: SavedArea): Array<[LngLat, LngLat]> {
  const [w, s, e, n] = area.bbox;
  const cx = (w + e) / 2;
  const cy = (s + n) / 2;
  const dx = Math.min(0.004, (e - w) / 4);
  const dy = Math.min(0.003, (n - s) / 4);
  const p = (lon: number, lat: number): LngLat => ({ lon, lat });
  return [
    [p(cx, cy), p(cx + dx, cy + dy)],
    [p(cx - dx, cy - dy), p(cx, cy)],
    [p(cx + dx, cy - dy), p(cx - dx, cy + dy)],
    [p(cx - dx, cy + dy), p(cx + dx, cy - dy)],
  ];
}

/** A point about 60 m beside the middle of the route: the walker took a wrong turn there. */
export function besideRoute(r: Route): LngLat {
  const mid = r.geometry[Math.floor(r.geometry.length / 2)] ?? r.geometry[0]!;
  return { lon: mid[0] + 0.0004, lat: mid[1] + 0.0004 };
}

export async function checkArea(area: SavedArea): Promise<CheckResult> {
  const root = dataBaseUrl();
  const src = (area.latest ? sourceFromLatest(root, area.latest) : null) ?? flatSource(root);
  const router = createRouter({ dataBaseUrl: src.folder });
  const profile = BASE_PROFILES.standard;
  const result: CheckResult = { route: false, newWay: false, search: null };
  try {
    for (const [from, to] of candidates(area)) {
      const first = await router.route({ from, to, profile });
      const r = first.routes[0];
      if (!r) continue;
      result.route = true;
      const again = await router.route({ from: besideRoute(r), to, profile });
      result.newWay = again.routes.length > 0;
      if (result.newWay) break;
    }
  } catch {
    /* a missing file: the check fails */
  } finally {
    router.terminate();
  }
  if (area.files.some((f) => f.includes('search/'))) {
    try {
      const res = await getSearch().search('school', { bbox: area.bbox, limit: 3 });
      result.search = res.results.length > 0;
    } catch {
      result.search = false;
    }
  }
  return result;
}
