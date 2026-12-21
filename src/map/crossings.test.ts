import { describe, expect, test } from 'vitest';
import { distanceM } from '../places/data';
import { crossingShape, spotCrossings } from './crossings';
import type { StreetFeature } from './inspect';

const LAT = 14.58;
const road = (props = {}): StreetFeature => ({
  layer: 'ways', props: { kind: 'residential', ...props }, geometry: { type: 'LineString', coordinates: [[120.98, LAT], [120.982, LAT]] },
});
const spot = (lon: number, lat = LAT, props = {}): StreetFeature => ({
  layer: 'points', props: { kind: 'crossing', ...props }, geometry: { type: 'Point', coordinates: [lon, lat] },
});
const ends = (f: StreetFeature) => {
  const [a, b] = f.geometry.coordinates as Array<[number, number]>;
  return [{ lon: a![0], lat: a![1] }, { lon: b![0], lat: b![1] }] as const;
};

describe('crossings mapped only as a spot', () => {
  test('run straight over the road, a little past each edge, and keep what the crossing says', () => {
    const [line] = spotCrossings([road({ road_width: 1000 }), spot(120.981, LAT, { crossing: 'marked' })]);
    const [a, b] = ends(line!);
    expect(a.lon).toBeCloseTo(b.lon, 7);
    expect(distanceM(a, b)).toBeCloseTo(11.6, 0);
    expect(line!.props).toMatchObject({ kind: 'crossing', crossing: 'marked' });
  });

  test('a guessed road width is not used', () => {
    const [line] = spotCrossings([road({ road_width: 3000, inferred: 'road_width' }), spot(120.981)]);
    expect(distanceM(...ends(line!))).toBeCloseTo(7.6, 0);
  });

  test('are left out where there is a line already, no road, no crossing allowed, or a repeat from the next tile', () => {
    const way: StreetFeature = { layer: 'ways', props: { kind: 'crossing' }, geometry: { type: 'LineString', coordinates: [[120.981, LAT - 0.0001], [120.981, LAT + 0.0001]] } };
    expect(spotCrossings([road(), way, spot(120.981)])).toEqual([]);
    expect(spotCrossings([road(), spot(120.981, LAT + 0.001)])).toEqual([]);
    expect(spotCrossings([road(), spot(120.981, LAT, { crossing: 'prohibited' })])).toEqual([]);
    expect(spotCrossings([road(), spot(120.981), spot(120.981)])).toHaveLength(1);
  });

  test('a picked spot is drawn as its whole crossing', () => {
    const half = (to: number): StreetFeature => ({ layer: 'ways', props: { kind: 'crossing' }, geometry: { type: 'LineString', coordinates: [[120.981, LAT], [120.981, LAT + to]] } });
    const at = spot(120.981);
    expect((crossingShape([half(0.0001), half(-0.0001), at], at.geometry).coordinates as unknown[]).length).toBe(2);
    expect(crossingShape([road(), at], at.geometry).type).toBe('LineString');
    expect(crossingShape([at], at.geometry)).toBe(at.geometry);
  });
});
