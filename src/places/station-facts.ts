/**
 * What the lists and "Directions" need to know about a station: how you get in, in one phrase, and which door suits
 * this walker. Pure; every answer comes from the curated station data, and a gap stays "unknown".
 */
import { distanceM } from './data';
import type { Known, Station, StationEntrance } from './stations-types';

export interface Door {
  lon: number;
  lat: number;
  stepFree: Known;
}

/** `ramp`: a step-free entrance is known. `elevator`: one is known. `stairs`: known to have neither. */
export type StationAccess = 'ramp' | 'elevator' | 'stairs' | 'unknown';

export function stationAccess(s: Pick<Station, 'entrances' | 'facilities' | 'stepFree'>): StationAccess {
  if (s.entrances.some((e) => e.stepFree === 'yes')) return 'ramp';
  if (s.facilities.some((f) => f.kind === 'elevator')) return 'elevator';
  return s.stepFree === 'no' ? 'stairs' : 'unknown';
}

/**
 * The door a walk should end at. Someone who avoids steps gets a step-free entrance, then an elevator, then a door
 * nobody has checked, and a door with steps only when nothing else is known. Anyone else gets the closest door. The
 * station's own point comes last: it often sits over the road, where no walk can end.
 */
export function stationDoor(
  s: Pick<Station, 'entrances' | 'facilities' | 'lon' | 'lat'>,
  avoidsSteps: boolean,
  from?: { lon: number; lat: number } | null,
): Door {
  const start = from ?? s;
  const near = <T extends { lon: number; lat: number }>(doors: T[]): T | undefined =>
    [...doors].sort((a, b) => distanceM(start, a) - distanceM(start, b))[0];
  const door = (e: StationEntrance | undefined): Door | undefined => e && { lon: e.lon, lat: e.lat, stepFree: e.stepFree };
  const own: Door = { lon: s.lon, lat: s.lat, stepFree: 'unknown' };
  if (!avoidsSteps) return door(near(s.entrances)) ?? own;
  const lift = near(
    s.facilities.flatMap((f) => (f.kind === 'elevator' && f.lon !== null && f.lat !== null ? [{ lon: f.lon, lat: f.lat }] : [])),
  );
  return (
    door(near(s.entrances.filter((e) => e.stepFree === 'yes'))) ??
    (lift && { ...lift, stepFree: 'unknown' as const }) ??
    door(near(s.entrances.filter((e) => e.stepFree === 'unknown'))) ??
    door(near(s.entrances)) ??
    own
  );
}

/** Entrance names that mean something on the street ("EDSA corner Quezon Avenue"); bare codes ("E4") do not. */
export function doorNames(entrances: ReadonlyArray<Pick<StationEntrance, 'label'>>): string[] {
  return [
    ...new Set(
      entrances.map((e) => e.label?.trim() ?? '').filter((l) => l.length > 3 && !/^[A-Z]{0,2}\s?\d+[A-Z]?$/i.test(l)),
    ),
  ];
}

/** The closest stations to a spot, within `maxM` metres in a straight line. */
export function nearestStations(
  stations: readonly Station[],
  at: { lon: number; lat: number },
  limit: number,
  maxM: number,
): Station[] {
  return stations
    .map((s) => ({ s, d: distanceM(at, s) }))
    .filter((x) => x.d <= maxM)
    .sort((a, b) => a.d - b.d)
    .slice(0, limit)
    .map((x) => x.s);
}
