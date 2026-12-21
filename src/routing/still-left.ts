import { distE7, toE7 } from './geo';
import type { LngLat, Route } from './types';

/** A door this near the end of the way is simply there: most places stand a few metres back from their street. */
const TELL_FROM_M = 30;

/**
 * Metres from the end of a way to the place itself, in a straight line, or 0 when that is near enough to be there.
 * A way ends on the nearest street this walker can use, and that can be up to 250 m from the place.
 */
export function stillLeftM(route: Pick<Route, 'geometry'>, place: LngLat): number {
  const end = route.geometry.at(-1);
  if (!end) return 0;
  const left = distE7(toE7(end[0]), toE7(end[1]), toE7(place.lon), toE7(place.lat));
  return left >= TELL_FROM_M ? left : 0;
}
