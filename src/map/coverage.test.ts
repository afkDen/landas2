import { describe, expect, test } from 'vitest';
import { areaAt, needsOutlines, outlineContains, outlinesUrl, parseCoverage, parseOutlines } from './coverage';
// Real rows and outlines (2026-12-12 extract) of every city whose box holds one of the points below.
import real from './coverage.fixture.json';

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
    expect(index.areas[0]!.id).toBe('r103703');
  });

  test('ignores facility ways in older extracts while retaining city boundaries', () => {
    const cities = {
      columns: ['id', 'name', 'psgc', 'type', 'bbox', 'level'],
      rows: [
        ['w402566579', 'Cebu City Health Department', 'DOH000000000023729', null, [123.89, 10.30, 123.90, 10.31], 'not'],
        ['r1', 'Cebu', null, null, [123.8, 10.2, 124, 10.5], 'partly'],
        ['w2', 'City', '1380600000', null, [120, 14, 121, 15], 'well'],
        ['w3', 'Legacy', '133900000', null, [120, 14, 121, 15], 'well'],
        ['w4', 'Town', null, 'municipality', [120, 14, 121, 15], 'well'],
        ['w5', 'Office', '1234', null, [120, 14, 121, 15], 'not'],
      ],
    };
    const parsed = parseCoverage({ ...fixture, cities });
    expect(parsed.areas.map((a) => a.id)).toEqual(['r1', 'w2', 'w3', 'w4']);
    expect(areaAt(parsed, 123.895, 10.305)?.name).toBe('Cebu');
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

describe('city outlines where boxes overlap', () => {
  const index = parseCoverage(real.coverage);
  const outlines = parseOutlines(real.areas);
  const CUBAO = [121.0527, 14.6205] as const; // Araneta Center: inside Pasig's box, in Quezon City
  const AYALA = [121.0244, 14.5567] as const; // Ayala Triangle: four boxes hold it
  const ERMITA = [120.983, 14.583] as const;
  const FUENTE = [123.8913, 10.311] as const; // Fuente Osmeña, Cebu City

  test('Cubao is in Quezon City, not Pasig, whose box is smaller', () => {
    expect(needsOutlines(index, ...CUBAO)).toBe(true);
    expect(areaAt(index, ...CUBAO, outlines)?.name).toBe('Quezon City');
  });

  test('Makati, Ermita (Manila) and Cebu City', () => {
    expect(areaAt(index, ...AYALA, outlines)?.name).toBe('Makati');
    expect(areaAt(index, ...ERMITA, outlines)?.name).toBe('Manila');
    expect(areaAt(index, ...FUENTE, outlines)?.name).toBe('Cebu City');
    // one box holds them: no need to fetch the outlines at all
    expect(needsOutlines(index, ...ERMITA)).toBe(false);
    expect(needsOutlines(index, ...FUENTE)).toBe(false);
  });

  test('without outlines the smallest box still answers', () => {
    expect(areaAt(index, ...CUBAO)?.name).toBe('Pasig');
    expect(areaAt(index, ...CUBAO, null)?.name).toBe('Pasig');
    expect(areaAt(index, ...FUENTE, null)?.name).toBe('Cebu City');
  });

  test('outlines live next to coverage.json', () => {
    expect(outlinesUrl('https://x.test/data/v3/coverage.json')).toBe('https://x.test/data/v3/coverage-areas.json');
    expect(outlinesUrl('/data/coverage.json')).toBe('/data/coverage-areas.json');
  });

  test('refuses a file that is not an outlines file', () => {
    expect(() => parseOutlines({ format: 'landas-coverage', areas: {} })).toThrow();
  });
});

describe('outline tests: holes, parts and fallbacks', () => {
  // A ring city with a hole, the town in its hole, and an island town in two parts; delta-encoded at scale 10.
  const rect = (x0: number, y0: number, w: number, h: number) => [x0, y0, w, 0, 0, h, -w, 0];
  const index = parseCoverage({
    format: 'landas-coverage',
    cities: {
      columns: ['id', 'name', 'tier', 'bbox', 'level', 'checked'],
      rows: [
        ['ring', 'Ring City', 1, [0, 0, 10, 10], 'partly', 0.5],
        ['hole', 'Hole Town', 1, [4, 4, 6, 6], 'well', 0.9],
        ['isles', 'Isle Town', 3, [0, 0, 10, 2], 'not', 0.1],
        ['bldg', 'Mistagged Building', 3, [8.5, 8.5, 8.6, 8.6], 'not', 0],
      ],
    },
  });
  const outlines = parseOutlines({
    format: 'landas-coverage-areas',
    scale: 10,
    areas: {
      ring: [[rect(0, 30, 100, 70), rect(40, 40, 20, 20)]], // 0..10 x 3..10 with a hole at 4..6 x 4..6 (deltas restart per ring)
      hole: [[rect(40, 40, 20, 20)]],
      isles: [[rect(0, 0, 10, 10)], [rect(80, 0, 10, 10)]], // two islands, 0..1 and 8..9, along the bottom
    },
  });

  test('the even-odd rule respects holes', () => {
    const ring = outlines.get('ring')!;
    expect(outlineContains(ring, 2, 8)).toBe(true);
    expect(outlineContains(ring, 5, 5)).toBe(false);
    expect(areaAt(index, 5, 5, outlines)?.name).toBe('Hole Town');
    expect(areaAt(index, 2, 8, outlines)?.name).toBe('Ring City');
  });

  test('each part of a multipolygon counts', () => {
    expect(areaAt(index, 0.5, 0.5, outlines)?.name).toBe('Isle Town');
    expect(areaAt(index, 8.5, 0.5, outlines)?.name).toBe('Isle Town');
  });

  test('a point in no outline takes an area without one, else the smallest box', () => {
    // inside the mistagged building's box and Ring City's outline: the outline wins over the tiny box
    expect(areaAt(index, 8.55, 8.55, outlines)?.name).toBe('Ring City');
    // between the islands, in no outline: the smallest box (Isle Town's) as before
    expect(areaAt(index, 5, 1, outlines)?.name).toBe('Isle Town');
  });
});
