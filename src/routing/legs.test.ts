import { describe, expect, it } from 'vitest';
import { alongLine, bearing, headingAlong, legs, pointAlong, streetOnto } from './legs';
import type { Route, RouteStep } from './types';

// About 111 m of latitude per 0.001 degree.
const line: Route['geometry'] = [[121, 14], [121, 14.001], [121.001, 14.001], [121.002, 14.001]];
const step = (kind: string, name: string | null, startIndex: number, lengthM: number, crossing?: RouteStep['crossing']): RouteStep => ({
  segment: { way: 1, seq: startIndex }, kind, name, startIndex, lengthM, issues: [], crossing,
});

describe('positions along the walk', () => {
  const along = alongLine(line);
  it('measures from the start and holds to both ends', () => {
    expect(along[0]).toBe(0);
    expect(along[1]).toBeCloseTo(111.2, 0);
    expect(pointAlong(line, along, -5)).toEqual([121, 14]);
    expect(pointAlong(line, along, 9999)).toEqual([121.002, 14.001]);
    expect(pointAlong(line, along, along[1]! / 2)[1]).toBeCloseTo(14.0005, 6);
  });
  it('faces the way the walk goes, also at the very end', () => {
    expect(headingAlong(line, along, 0)).toBeCloseTo(0, 5);
    expect(headingAlong(line, along, along[1]! + 1)).toBeCloseTo(90, 0);
    expect(headingAlong(line, along, along.at(-1)!)).toBeCloseTo(90, 0);
    expect(bearing([121, 14], [121, 14])).toBeNull();
  });
});

describe('legs', () => {
  it('joins parts of one street, keeps crossings, and leaves out short unnamed links', () => {
    const out = legs({
      geometry: line,
      steps: [
        step('footway', null, 0, 10), step('sidewalk', 'Taft Avenue', 0, 60), step('sidewalk', 'Taft Avenue', 1, 40),
        step('crossing', null, 1, 12, { signal: 'traffic' }), step('footway', null, 2, 30), step('footway', null, 2, 20),
        step('steps', null, 2, 8),
      ],
    });
    expect(out.map((l) => [l.kind, l.name, l.lengthM, !!l.signal])).toEqual([
      ['street', 'Taft Avenue', 100, false], ['crossing', null, 12, true], ['path', null, 50, false], ['steps', null, 8, false],
    ]);
  });
  it('keeps a crossing in the middle of a street as its own leg', () => {
    const out = legs({ geometry: line, steps: [step('sidewalk', 'A', 0, 50), step('crossing', null, 1, 9), step('sidewalk', 'A', 2, 50)] });
    expect(out.map((l) => l.kind)).toEqual(['street', 'crossing', 'street']);
    expect(out[1]!.signal).toBeUndefined();
  });
  it('says which way a clear turn goes, and nothing where the walk runs straight on', () => {
    const steps = [step('sidewalk', 'A', 0, 111), step('sidewalk', 'B', 1, 108), step('sidewalk', 'C', 2, 108)];
    expect(legs({ geometry: line, steps }).map((l) => l.turn)).toEqual([undefined, 'right', undefined]);
    const west = line.map(([lon, lat]) => [242 - lon, lat] as [number, number]);
    expect(legs({ geometry: west, steps })[1]!.turn).toBe('left');
  });
});

describe('unnamed parts', () => {
  it('joins them while nothing changes underfoot and says what most of it is', () => {
    const out = legs({ geometry: line, steps: [step('footway', null, 0, 20), step('sidewalk', null, 1, 60), step('path', null, 2, 15)] });
    expect(out.map((l) => [l.kind, l.path, l.lengthM])).toEqual([['path', 'sidewalk', 95]]);
  });
  it('never joins away stairs, an elevator, a crossing or a steep part, however short', () => {
    const steep = { ...step('footway', null, 2, 6), ground: { incline: 'steep', surface: 'unknown' } as const };
    const out = legs({
      geometry: line,
      steps: [
        step('footway', null, 0, 40), step('steps', null, 1, 4), step('footway', null, 1, 40), step('elevator', null, 2, 2),
        step('footway', null, 2, 40), step('crossing', null, 2, 5), step('footway', null, 2, 40), steep, step('footway', null, 2, 40),
      ],
    });
    expect(out.map((l) => (l.steep ? 'steep' : l.kind))).toEqual([
      'path', 'steps', 'path', 'elevator', 'path', 'crossing', 'path', 'steep', 'path',
    ]);
  });
});

describe('streetOnto', () => {
  const route = { steps: [step('sidewalk', 'A', 0, 50), step('sidewalk', 'B', 1, 50), step('footway', null, 2, 50)] };
  it('names a new street only at the point where it begins', () => {
    expect(streetOnto(route, 1)).toBe('B');
    expect(streetOnto(route, 2)).toBeNull();
    expect(streetOnto({ steps: [step('a', 'A', 0, 1), step('a', 'A', 1, 1)] }, 1)).toBeNull();
  });
});
