import { describe, expect, it } from 'vitest';
import { buildHabiStrip } from './habi';
import type { Route, RouteStep } from './types';

function makeRoute(overrides: Partial<Route> = {}): Route {
  return {
    kind: 'easiest',
    nameKey: 'route_card_name_easiest',
    distanceM: 300,
    durationS: 300,
    geometry: [
      [120.98, 14.59],
      [120.983, 14.59],
    ],
    steps: [
      {
        segment: { way: 1, seq: 0 },
        name: 'Taft Avenue',
        kind: 'sidewalk',
        lengthM: 300,
        startIndex: 0,
        issues: [
          { check: 'incline', state: 'ok' },
          { check: 'surface', state: 'ok' },
        ],
      },
    ],
    points: [],
    headline: { key: 'route_card_reason_fits' },
    reasons: [{ key: 'route_why_fits' }],
    cautions: [],
    summary: { fits: 1, blocks: 0, notChecked: 0, cautions: 0 },
    unknowns: [],
    checkedLevel: 'well',
    extraSecondsVsFastest: 0,
    _rankScore: 1,
    _confidence: 1,
    ...overrides,
  };
}

function step(partial: Partial<RouteStep> & Pick<RouteStep, 'lengthM'>): RouteStep {
  return {
    segment: { way: 10, seq: 0 },
    name: 'Mabini Street',
    kind: 'sidewalk',
    startIndex: 0,
    issues: [],
    ...partial,
  };
}

describe('buildHabiStrip', () => {
  it('returns an empty array for zero-length or empty routes', () => {
    expect(buildHabiStrip(makeRoute({ distanceM: 0 }))).toEqual([]);
    expect(buildHabiStrip(makeRoute({ distanceM: -5 }))).toEqual([]);
    expect(buildHabiStrip(makeRoute({ steps: [] }))).toEqual([]);
    expect(buildHabiStrip(makeRoute({ geometry: [] }))).toEqual([]);
    expect(buildHabiStrip(makeRoute({ steps: [step({ lengthM: 0 })] }))).toEqual([]);
  });

  it('uses the 6..40 cell sizing rule for short, medium, and long routes', () => {
    expect(buildHabiStrip(makeRoute({ distanceM: 120, steps: [step({ lengthM: 120 })] }))).toHaveLength(6);
    expect(buildHabiStrip(makeRoute({ distanceM: 600, steps: [step({ lengthM: 600 })] }))).toHaveLength(12);
    expect(buildHabiStrip(makeRoute({ distanceM: 2500, steps: [step({ lengthM: 2500 })] }))).toHaveLength(25);
    expect(buildHabiStrip(makeRoute({ distanceM: 9000, steps: [step({ lengthM: 9000 })] }))).toHaveLength(40);
  });

  it('marks explicit non-inferred flat and smooth steps as known', () => {
    const cells = buildHabiStrip(makeRoute());
    expect(cells).toHaveLength(6);
    for (const cell of cells) {
      expect(cell.steepness).toBe('flat');
      expect(cell.surface).toBe('smooth');
      expect(cell.known).toBe(true);
      expect(cell.street).toBe('Taft Avenue');
      expect(cell.segment).toEqual({ way: 1, seq: 0 });
    }
  });

  it('never presents inferred or missing slope/surface as flat or smooth', () => {
    const cells = buildHabiStrip(
      makeRoute({
        distanceM: 300,
        steps: [
          step({
            lengthM: 150,
            name: 'Inferred Street',
            issues: [
              { check: 'incline', state: 'ok', inferred: true },
              { check: 'surface', state: 'ok', inferred: true },
            ],
          }),
          step({
            lengthM: 150,
            name: null,
            issues: [],
          }),
        ],
      }),
    );

    expect(cells).toHaveLength(6);
    for (const cell of cells) {
      expect(cell.steepness).toBe('unknown');
      expect(cell.surface).toBe('unknown');
      expect(cell.known).toBe(false);
    }
    expect(cells[3]!.street).toBeNull();
  });

  it('reads mapped ground facts when the profile does not check slope or surface', () => {
    const cells = buildHabiStrip(
      makeRoute({
        distanceM: 300,
        steps: [
          step({ lengthM: 100, issues: [], ground: { incline: 'flat', surface: 'smooth' } }),
          step({ lengthM: 100, issues: [], ground: { incline: 'steep', surface: 'rough' } }),
          step({ lengthM: 100, issues: [], ground: { incline: 'unknown', surface: 'unknown' } }),
        ],
      }),
    );
    expect(cells[0]).toMatchObject({ steepness: 'flat', surface: 'smooth', known: true });
    expect(cells[2]).toMatchObject({ steepness: 'steep', surface: 'rough', known: true });
    expect(cells[4]).toMatchObject({ steepness: 'unknown', surface: 'unknown', known: false });
  });

  it("lets the profile's own check outrank the mapped facts", () => {
    const [cell] = buildHabiStrip(
      makeRoute({
        steps: [
          step({
            lengthM: 300,
            issues: [
              { check: 'incline', state: 'ok', caution: true },
              { check: 'surface', state: 'unknown', inferred: true },
            ],
            ground: { incline: 'flat', surface: 'smooth' },
          }),
        ],
      }),
    );
    expect(cell).toMatchObject({ steepness: 'steep', surface: 'unknown' });
  });

  it('detects steep slopes, rough surfaces, and steps from kind or issues', () => {
    const cells = buildHabiStrip(
      makeRoute({
        distanceM: 400,
        steps: [
          step({
            segment: { way: 1, seq: 0 },
            name: 'Padre Faura Street',
            lengthM: 100,
            issues: [
              { check: 'incline', state: 'ok' },
              { check: 'surface', state: 'ok' },
            ],
          }),
          step({
            segment: { way: 2, seq: 1 },
            name: 'Slope Street',
            lengthM: 100,
            issues: [
              { check: 'incline', state: 'ok', caution: true },
              { check: 'surface', state: 'bad' },
            ],
          }),
          step({
            segment: { way: 3, seq: 0 },
            name: 'Footbridge',
            kind: 'steps',
            lengthM: 100,
            issues: [{ check: 'steps', state: 'bad' }],
          }),
          step({
            segment: { way: 4, seq: 2 },
            name: 'Quiet Alley',
            lengthM: 100,
            issues: [{ check: 'steps', state: 'ok', caution: true }],
          }),
        ],
      }),
    );

    expect(cells).toHaveLength(8);
    expect(cells[0]).toMatchObject({ steepness: 'flat', surface: 'smooth', known: true, street: 'Padre Faura Street' });
    expect(cells[2]).toMatchObject({ steepness: 'steep', surface: 'rough', known: true, street: 'Slope Street' });
    expect(cells[4]).toMatchObject({ steepness: 'steps', surface: 'unknown', known: true, street: 'Footbridge' });
    expect(cells[6]).toMatchObject({ steepness: 'steps', surface: 'unknown', known: true, street: 'Quiet Alley' });
  });

  it('preserves a short hazard step overlapping a cell and selects its segment', () => {
    const cells = buildHabiStrip(
      makeRoute({
        distanceM: 300,
        steps: [
          step({
            segment: { way: 1, seq: 0 },
            name: 'Ermita Sidewalk',
            lengthM: 105,
            issues: [
              { check: 'incline', state: 'ok' },
              { check: 'surface', state: 'ok' },
            ],
          }),
          step({
            segment: { way: 2, seq: 4 },
            name: 'Corner Steps',
            kind: 'steps',
            lengthM: 10,
            issues: [{ check: 'steps', state: 'ok', caution: true }],
          }),
          step({
            segment: { way: 3, seq: 0 },
            name: 'Del Pilar Street',
            lengthM: 185,
            issues: [
              { check: 'incline', state: 'ok' },
              { check: 'surface', state: 'ok' },
            ],
          }),
        ],
      }),
    );

    // Cell 2 spans 100m..150m, which contains the 10m Corner Steps (105m..115m).
    expect(cells[2]!.steepness).toBe('steps');
    expect(cells[2]!.street).toBe('Corner Steps');
    expect(cells[2]!.segment).toEqual({ way: 2, seq: 4 });
  });

  it('interpolates cell coordinates cleanly around multi-vertex bends', () => {
    // Equidistant L-bend along constant-cos latitude ~14.59deg:
    // Leg 1: east by deltaLon = 0.001 / cos(14.59deg), Leg 2: north by deltaLat = 0.001.
    const lat = 14.59;
    const dLon = 0.001 / Math.cos((lat * Math.PI) / 180);
    const cells = buildHabiStrip(
      makeRoute({
        distanceM: 300,
        geometry: [
          [120.98, lat],
          [120.98 + dLon, lat],
          [120.98 + dLon, lat + 0.001],
        ],
        steps: [step({ lengthM: 300 })],
      }),
    );

    expect(cells).toHaveLength(6);
    // Cell 0 mid = 1/12 of total -> 1/6 along leg 1
    expect(cells[0]!.at.lat).toBeCloseTo(lat, 6);
    expect(cells[0]!.at.lon).toBeCloseTo(120.98 + dLon / 6, 5);
    // Cell 2 mid = 5/12 of total -> 5/6 along leg 1
    expect(cells[2]!.at.lat).toBeCloseTo(lat, 6);
    expect(cells[2]!.at.lon).toBeCloseTo(120.98 + (5 * dLon) / 6, 5);
    // Cell 3 mid = 7/12 of total -> 1/6 along leg 2 (on the vertical segment!)
    expect(cells[3]!.at.lon).toBeCloseTo(120.98 + dLon, 5);
    expect(cells[3]!.at.lat).toBeCloseTo(lat + 0.001 / 6, 5);
    // Cell 5 mid = 11/12 of total -> 5/6 along leg 2
    expect(cells[5]!.at.lon).toBeCloseTo(120.98 + dLon, 5);
    expect(cells[5]!.at.lat).toBeCloseTo(lat + (5 * 0.001) / 6, 5);
  });
});
