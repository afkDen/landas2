import { describe, expect, test } from 'vitest';
import { doorNames, nearestStations, stationAccess, stationDoor } from './station-facts';
import type { Station } from './stations-types';

const base = { lon: 120.98, lat: 14.58, stepFree: 'unknown', entrances: [], facilities: [] } as unknown as Station;
const entrance = (id: string, stepFree: string, dx: number, label: string | null = null) => ({
  id, label, lon: 120.98 + dx, lat: 14.58, stepFree, sources: [],
});
const lift = (dx: number | null) => ({
  id: 'elevator-1', kind: 'elevator', where: null, lon: dx === null ? null : 120.98 + dx, lat: dx === null ? null : 14.58, sources: [],
});
const station = (patch: object) => ({ ...base, ...patch }) as Station;

describe('the door a walk to a station ends at', () => {
  const s = station({
    entrances: [entrance('a', 'no', 0.0001), entrance('b', 'unknown', 0.0005), entrance('c', 'yes', 0.001)],
    facilities: [lift(0.0007)],
  });
  test('someone who avoids steps is never sent to a door with steps while a better one is known', () => {
    expect(stationDoor(s, true)).toMatchObject({ stepFree: 'yes' });
    const noRamp = { ...s, entrances: s.entrances.slice(0, 2) };
    expect(stationDoor(noRamp, true).lon).toBeCloseTo(120.9807);
    expect(stationDoor({ ...noRamp, facilities: [lift(null)] as never }, true).lon).toBeCloseTo(120.9805);
    expect(stationDoor({ ...s, entrances: s.entrances.slice(0, 1), facilities: [] }, true)).toMatchObject({ stepFree: 'no' });
  });
  test('anyone else gets the door closest to where they start', () => {
    expect(stationDoor(s, false, { lon: 120.9815, lat: 14.58 }).lon).toBeCloseTo(120.981);
    expect(stationDoor(s, false, { lon: 120.979, lat: 14.58 }).lon).toBeCloseTo(120.9801);
  });
  test('a station with no mapped door falls back to its own point, marked unknown', () => {
    expect(stationDoor(base, true)).toEqual({ lon: 120.98, lat: 14.58, stepFree: 'unknown' });
  });
});

test('how you get in: a gap in the data is never read as stairs or as step-free', () => {
  expect(stationAccess(base)).toBe('unknown');
  expect(stationAccess(station({ stepFree: 'no' }))).toBe('stairs');
  expect(stationAccess(station({ facilities: [lift(null)] }))).toBe('elevator');
  expect(stationAccess(station({ entrances: [entrance('c', 'yes', 0)] }))).toBe('ramp');
});

test('entrance codes are not shown as names', () => {
  expect(doorNames([{ label: 'E4' }, { label: null }, { label: 'EDSA corner Quezon Avenue' }, { label: '2A' }])).toEqual([
    'EDSA corner Quezon Avenue',
  ]);
});

test('nearest stations stop at the walking reach', () => {
  const at = (id: string, dx: number) => station({ id, lon: 120.98 + dx });
  expect(nearestStations([at('far', 0.1), at('b', 0.01), at('a', 0.001)], base, 3, 3000).map((x) => x.id)).toEqual(['a', 'b']);
});
