import { describe, expect, test } from 'vitest';
import type { Stop, StopsIndex } from '../../places/data';
import type { Station, StationsData } from '../../places/stations-types';
import { compassDirection, nearbyStops, selectAroundCallouts, type DirectionKey } from './around';

const origin = { lon: 120.982, lat: 14.59 };

function offset(metersEast: number, metersNorth: number) {
  const k = Math.cos((origin.lat * Math.PI) / 180);
  return {
    lon: origin.lon + metersEast / (111_320 * k),
    lat: origin.lat + metersNorth / 110_574,
  };
}

function makeStations(stations: Partial<Station>[]): StationsData {
  return {
    version: 1,
    checked: '2026-12-14',
    extract_date: '2026-12-12',
    lines: {
      lrt1: { name: 'LRT-1', operator: 'LRMC', sources: [] },
      lrt2: { name: 'LRT-2', operator: 'LRTA', sources: [] },
      mrt3: { name: 'MRT-3', operator: 'DOTr', sources: [] },
    },
    sources: {},
    stations: stations.map((s, idx) => ({
      id: s.id ?? `lrt1-s-${idx}`,
      line: s.line ?? 'lrt1',
      name: s.name ?? `Station ${idx}`,
      alt: [],
      lon: s.lon ?? origin.lon,
      lat: s.lat ?? origin.lat,
      psgc: '1380000000',
      city: 'Manila',
      osm: `n${idx}`,
      order: idx + 1,
      stepFree: s.stepFree ?? 'yes',
      entrances: [],
      facilities: [],
      sources: [],
    })),
  };
}

function makeStops(list: Partial<Stop>[]): StopsIndex {
  const stops: Stop[] = list.map((s, idx) => ({
    ref: s.ref ?? `n${100 + idx}`,
    kind: s.kind ?? 'bus_stop',
    lon: s.lon ?? origin.lon,
    lat: s.lat ?? origin.lat,
    name: s.name ?? '',
    stepFree: s.stepFree ?? 'unknown',
    covered: s.covered ?? null,
  }));
  return { extractDate: '2026-12-12', stops, byRef: new Map(stops.map((s) => [s.ref, s])) };
}

describe('compassDirection', () => {
  test.each<[number, number, DirectionKey]>([
    [0, 100, 'north'],
    [100, 100, 'northeast'],
    [100, 0, 'east'],
    [100, -100, 'southeast'],
    [0, -100, 'south'],
    [-100, -100, 'southwest'],
    [-100, 0, 'west'],
    [-100, 100, 'northwest'],
  ])('(%s m east, %s m north) is %s', (e, n, dir) => {
    expect(compassDirection(origin, offset(e, n))).toBe(dir);
  });

  test('identical points default to north', () => {
    expect(compassDirection(origin, origin)).toBe('north');
  });
});

describe('nearbyStops', () => {
  test('merges curated stations and stops, deduplicates station nodes within 200 m, and sorts ascending', () => {
    const pStation = offset(0, 180);
    const pDupNode = offset(80, 180); // 80 m from curated station -> skipped
    const pFarNode = offset(230, 180); // 230 m from curated station, ~292 m from origin -> kept
    const pBus = offset(60, 0); // 60 m east
    const pBench = offset(0, -110); // 110 m south
    const pOutside = offset(340, 0); // > 300 m -> excluded

    const stations = makeStations([
      { id: 'lrt1-central', name: 'Central Terminal', ...pStation, stepFree: 'no' },
    ]);
    const stops = makeStops([
      { ref: 'n1', kind: 'station', name: 'Central LRT', ...pDupNode },
      { ref: 'n2', kind: 'station', name: 'Other Rail', ...pFarNode, stepFree: 'unknown' },
      { ref: 'n3', kind: 'bus_stop', name: 'City Hall Stop', ...pBus, stepFree: 'yes' },
      { ref: 'n4', kind: 'bench', name: '', ...pBench, stepFree: 'yes' },
      { ref: 'n5', kind: 'toilets', name: 'Far Toilet', ...pOutside },
    ]);

    const result = nearbyStops(origin, stops, stations, 300, 12);
    expect(result.map((r) => r.id)).toEqual(['n3', 'n4', 'lrt1-central', 'n2']);
    expect(result[0]).toMatchObject({
      id: 'n3',
      type: 'stop',
      href: '/place/n3',
      distanceM: 60,
      direction: 'east',
      stepFree: 'yes',
    });
    expect(result[2]).toMatchObject({
      id: 'lrt1-central',
      type: 'station',
      href: '/station/lrt1-central',
      distanceM: 180,
      direction: 'north',
      stepFree: 'no',
    });
  });

  test('respects limit parameter and null inputs', () => {
    const stops = makeStops([
      { ref: 'n1', ...offset(10, 0) },
      { ref: 'n2', ...offset(20, 0) },
      { ref: 'n3', ...offset(30, 0) },
    ]);
    expect(nearbyStops(origin, stops, null, 300, 2).map((r) => r.id)).toEqual(['n1', 'n2']);
    expect(nearbyStops(origin, null, null)).toEqual([]);
  });
});

describe('selectAroundCallouts', () => {
  test('announces newly reached stops within radius once and never repeats as position advances', () => {
    const stopA = offset(50, 0);
    const stopB = offset(190, 0);
    const stopFar = offset(280, 0);

    const stops = makeStops([
      { ref: 'a', name: 'Stop A', ...stopA },
      { ref: 'b', name: 'Stop B', ...stopB },
      { ref: 'c', name: 'Stop C', ...stopFar },
    ]);
    const list = nearbyStops(origin, stops, null, 300, 12);
    const announced = new Set<string>();

    // At origin: only Stop A is within 120 m.
    const step1 = selectAroundCallouts(origin, list, announced, 120);
    expect(step1.map((s) => s.id)).toEqual(['a']);
    expect(announced.has('a')).toBe(true);

    // Small step forward (still within 120 m of A, still > 120 m from B): no duplicate announcement.
    const pos2 = offset(60, 0);
    const step2 = selectAroundCallouts(pos2, list, announced, 120);
    expect(step2).toEqual([]);

    // Walk closer to B (now within 120 m of both A and B): only B is announced, with updated distance & direction.
    const pos3 = offset(130, 0);
    const step3 = selectAroundCallouts(pos3, list, announced, 120);
    expect(step3.map((s) => s.id)).toEqual(['b']);
    expect(step3[0]!.distanceM).toBe(60);
    expect(step3[0]!.direction).toBe('east');
  });
});
