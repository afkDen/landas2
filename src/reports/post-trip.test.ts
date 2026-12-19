import { expect, test } from 'vitest';
import { addFix, closestApproach, MAX_QUESTIONS, pickQuestions, type Candidate, type Fix } from './post-trip';

// A straight walk east along a street in Ermita, a fix about every 10 m.
const start = { lon: 120.98, lat: 14.58 };
const east = (m: number, north = 0): Fix => ({ lon: start.lon + m / 107_700, lat: start.lat + north / 110_574 });
const track: Fix[] = Array.from({ length: 41 }, (_, i) => east(i * 10));
const report = (id: string, at: Fix, over: Partial<Candidate> = {}): Candidate => ({
  id, hazard: 'blocked_sidewalk', lasting: false, confirmed: true, ...at, ...over,
});

test('the closest approach is measured to the walked line, and the answer carries a real fix', () => {
  const pass = closestApproach(track, east(105, 12))!;
  expect(pass.distance).toBeGreaterThan(11);
  expect(pass.distance).toBeLessThan(13);
  expect(track).toContainEqual(pass.at);
  expect(closestApproach([], start)).toBeNull();
});

test('never more than two questions, however many problems the walk passed', () => {
  const many = Array.from({ length: 6 }, (_, i) => report('r' + i, east(i * 60, 5), { hazard: ['flooding', 'construction', 'light_out'][i % 3]! }));
  expect(pickQuestions(track, many, new Set())).toHaveLength(MAX_QUESTIONS);
});

test('places off the walk are never asked about', () => {
  expect(pickQuestions(track, [report('far', east(200, 80))], new Set())).toEqual([]);
  expect(pickQuestions(track, [report('near', east(200, 25))], new Set())).toHaveLength(1);
  // Beyond the end of the walk.
  expect(pickQuestions(track, [report('past', east(470))], new Set())).toEqual([]);
});

test('the phone never asks about its own reports', () => {
  expect(pickQuestions(track, [report('mine', east(100))], new Set(['mine']))).toEqual([]);
});

test('reports that still need checking come first, then the nearest; no repeats of one problem', () => {
  const picked = pickQuestions(track, [
    report('checked-near', east(50, 2)),
    report('unchecked-far', east(300, 20), { confirmed: false }),
    report('dup', east(52, 3)),
    report('checked-other', east(150, 10), { hazard: 'light_out' }),
  ], new Set());
  expect(picked.map((q) => q.id)).toEqual(['unchecked-far', 'checked-near']);
});

test('the in-memory walk keeps fixes about 8 m apart and stays bounded', () => {
  const kept: Fix[] = [];
  for (let m = 0; m < 100; m++) addFix(kept, east(m));
  expect(kept.length).toBeGreaterThan(10);
  expect(kept.length).toBeLessThan(14);
  const small: Fix[] = [];
  for (let m = 0; m < 50; m++) addFix(small, east(m * 10), 8, 20);
  expect(small).toHaveLength(20);
  expect(small[0]).toEqual(east(0));
});
