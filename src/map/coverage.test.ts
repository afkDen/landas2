import { describe, expect, test } from 'vitest';
import { areaAt, parseCoverage } from './coverage';

const fixture = {
  format: 'landas-coverage',
  version: 1,
  extract_date: '2026-12-12',
  levels: { well: 0.8, partly: 0.4 },
  cities: {
    columns: ['id', 'psgc', 'name', 'key', 'region', 'type', 'tier', 'bbox', 'walk_km', 'road_km', 'sidewalk', 'lit', 'crossings', 'crossing_known', 'tactile', 'checked', 'level'],
    rows: [
      ['r103703', '1380600000', 'Manila', 'manila', 'Metro Manila', 'highly_urbanized_city', 1, [120.7917, 14.5551, 121.0262, 14.6395], 1100.5, 911.5, 0.41, 0.45, 1626, 0.65, 0.11, 0.48, 'partly'],
      ['r1', null, 'Small Town', 'small town', 'Metro Manila', null, 1, [120.98, 14.57, 120.99, 14.58], 10, 9, 0.9, 0.9, 10, 1, 1, 0.85, 'well'],
      ['r2', null, 'Broken', 'broken', 'X', null, 3, null, 1, 1, 0, 0, 0, null, null, 0, 'not'],
      ['r3477345', null, 'Roxas City', 'roxas city', 'Western Visayas', null, 3, [122.6109, 11.4783, 122.9367, 11.7809], 624.4, 596.4, 0.01, 0.01, 52, 0.92, 0, 0.05, 'not'],
    ],
  },
  barangays: { columns: [], rows: [] },
};

describe('coverage index', () => {
  const index = parseCoverage(fixture);

  test('reads cities with a box and a level, skipping rows without a box', () => {
    expect(index.extractDate).toBe('2026-12-12');
    expect(index.areas.map((a) => a.name)).toEqual(['Manila', 'Small Town', 'Roxas City']);
  });

  test('picks the smallest area that holds the point', () => {
    expect(areaAt(index, 120.985, 14.575)?.name).toBe('Small Town');
    expect(areaAt(index, 120.98, 14.6)).toMatchObject({ name: 'Manila', level: 'partly', tier: 1, checked: 0.48 });
    expect(areaAt(index, 122.75, 11.58)).toMatchObject({ name: 'Roxas City', level: 'not', tier: 3 });
  });

  test('a point outside every area has none', () => {
    expect(areaAt(index, 125, 8)).toBeNull();
  });

  test('refuses a file that is not a coverage file', () => {
    expect(() => parseCoverage({ format: 'other' })).toThrow();
  });
});
