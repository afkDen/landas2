import { m } from '../i18n';
import { formatDistance } from '../i18n/format';
import type { Station } from '../places/stations-types';
import { type StationAccess, stationAccess } from '../places/station-facts';
import type { StopKind } from '../places/data';
import type { KnownReport } from '../modes/reports';
import type { DirectionKey } from './a11y/around';

/** Small phrases the map screens share: directions, how far away, station access and stop names. */
export const DIRECTION: Record<DirectionKey, () => string> = {
  north: m.map_dir_north, northeast: m.map_dir_northeast, east: m.map_dir_east, southeast: m.map_dir_southeast,
  south: m.map_dir_south, southwest: m.map_dir_southwest, west: m.map_dir_west, northwest: m.map_dir_northwest,
};

/** "40 m north", or "Right here" for a step or two. "south-east" stays on one line. */
export function away(distanceM: number, direction: DirectionKey): string {
  return distanceM < 6 ? m.find_right_here() : m.find_away({ distance: formatDistance(distanceM), direction: DIRECTION[direction]().replace('-', '\u2011') });
}

const ACCESS: Record<StationAccess, () => string> = {
  ramp: m.find_station_ramp, elevator: m.find_station_elevator, stairs: m.find_station_stairs, unknown: m.find_station_unknown,
};
export const accessWords = (s: Station) => ACCESS[stationAccess(s)]();

/** Whether people say it is still there, in one plain line (no counts, no times). */
export function reportStanding(r: Pick<KnownReport, 'lasting' | 'confirmed'>): string {
  if (r.lasting) return r.confirmed ? m.map_report_lasting_confirmed() : m.map_report_lasting_waiting();
  return r.confirmed ? m.map_report_still_there() : m.map_report_not_confirmed();
}

const STOPS: Record<StopKind, [string, () => string]> = {
  bench: ['bench', m.place_kind_bench], shade: ['shade', m.place_kind_shade], water: ['water', m.place_kind_water],
  toilets: ['toilet', m.place_kind_toilets], shelter: ['shelter', m.place_kind_shelter], bus_stop: ['bus', m.place_kind_bus_stop],
  jeepney_stop: ['jeepney', m.place_kind_jeepney_stop], terminal: ['bus', m.place_kind_terminal], station: ['station', m.place_kind_station],
};
export const stopIcon = (kind: StopKind) => STOPS[kind][0];
export const stopLabel = (kind: StopKind) => STOPS[kind][1]();
export const isStopKind = (kind: string): kind is StopKind => Object.hasOwn(STOPS, kind);
