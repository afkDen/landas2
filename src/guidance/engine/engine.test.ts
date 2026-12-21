import { expect, test } from 'vitest';
import { createGuidance, updateGuidance, updateClosures, type Closure } from './index';
import type { Walk } from './path';
import type { Route } from '../../routing/types';

const point = (east: number, north = 0): [number, number] => [121 + east / 107600, 14.6 + north / 111195];
function route(...geometry: Route['geometry']) {
  return { geometry, steps: [], points: [], distanceM: 100, durationS: 100 };
}
function fix(seconds: number, east: number, north = 0, accuracy = 4, speed: number | null = null) {
  const [longitude, latitude] = point(east, north);
  return { timestamp: seconds * 1000, coords: { longitude, latitude, accuracy, speed } };
}
const straight = route(point(0), point(200));
test('uses geometry and 30 moving seconds, excludes stops, and delivers each turn stage once', () => {
  let s = createGuidance(route(point(0), point(75), point(75, 40)));
  for (let i = 0; i <= 25; i += 5) s = updateGuidance(s, fix(i, i * 2));
  expect(s.speedMps).toBe(1);
  s = updateGuidance(s, fix(30, 50, 0, 4, 0));
  s = updateGuidance(s, fix(35, 60));
  expect(s.speedMps).toBeCloseTo(2);
  expect(s.remainingM).toBeCloseTo(55, 0);
  expect(s.cue).toMatchObject({ kind: 'left', phase: 'prepare' });
  s = updateGuidance(s, fix(39, 68));
  expect(s.cue).toBeNull();
  expect(updateGuidance(s, fix(41, 72)).cue).toMatchObject({ kind: 'left', phase: 'now' });
});
test('rejects stale, imprecise and implausible fixes and confirms drift for ten seconds', () => {
  const s = updateGuidance(createGuidance(straight), fix(1, 10));
  expect(updateGuidance(s, fix(2, 200)).progressM).toBe(s.progressM);
  expect(updateGuidance(s, fix(17, 200, 0, 65)).status).toBe('weak');
  expect(updateGuidance(s, fix(3, 20), 30000).status).toBe('weak');
  expect(updateGuidance(s, fix(0, 90)).progressM).toBe(s.progressM);
  let drift = updateGuidance(s, fix(25, 10, 45));
  drift = updateGuidance(drift, fix(34, 10, 45));
  expect(drift.status).not.toBe('off-route');
  drift = updateGuidance(drift, fix(35, 10, 45));
  expect(drift.cue?.kind).toBe('off-route');
  expect(updateGuidance(drift, fix(36, 10, 45)).cue).toBeNull();
});
test('does not skip to a nearby return leg and requires two good destination fixes', () => {
  let s = createGuidance(route(point(0), point(50), point(50, 8), point(0, 8)));
  s = updateGuidance(s, fix(0, 0, 6));
  s = updateGuidance(s, fix(2, 1, 7));
  expect(s.remainingM).toBeGreaterThan(100);
  for (const p of [fix(25, 50), fix(30, 50, 8), fix(50, 8, 8)]) s = updateGuidance(s, p);
  expect(s.status).not.toBe('arrived');
  s = updateGuidance(s, fix(55, 1, 8));
  expect(s.cue?.kind).toBe('arrived');
  expect(updateGuidance(s, fix(56, 0, 8)).cue).toBeNull();
});
test('intersects the remaining portion of long edges and ignores pre-existing and passed floods', () => {
  function flood(x: number): Closure {
    const [lon, lat] = point(x);
    return { type: 'closure', cause: 'flood', x: Math.round(lon * 1e7), y: Math.round(lat * 1e7), radiusM: 20 };
  }
  const s = updateGuidance(createGuidance(straight, { closures: [flood(180)] }), fix(1, 80));
  expect(updateClosures(s, [flood(20), flood(180)]).closure).toBeNull();
  const blocked = updateClosures(s, [flood(140)]);
  expect(blocked.closure).toEqual(flood(140));
  expect(blocked.cue?.kind).toBe('hazard');
  expect(updateClosures(blocked, [flood(140)]).cue).toBeNull();
  expect(updateClosures(blocked, []).closure).toBeNull();
});

test('prioritizes barriers, coalesces crossing edges and nodes, and keeps unknowns explicit', () => {
  const walk: Pick<Route, 'geometry' | 'steps' | 'points' | 'durationS' | 'distanceM'> = route(
    point(0),
    point(20),
    point(25),
    point(35),
    point(150),
  );
  walk.steps = ['sidewalk', 'crossing', 'crossing', 'footway'].map((kind, startIndex) => ({
    kind,
    startIndex,
    segment: { way: 1, seq: startIndex },
    name: null,
    issues: [],
    lengthM: 10,
  }));
  walk.points = ['barrier', 'crossing', 'kerb'].map((kind, i) => ({ index: i + 1, kind, x: 0, y: 0, issues: [] }));
  let s = updateGuidance(createGuidance(walk, { ramps: [3] }), fix(0, 0));
  expect(s.cue?.kind).toBe('barrier');
  walk.points[0]!.barrier = 'gate';
  expect(createGuidance(walk).internal.path.landmarks.find((l) => l.kind === 'barrier')).toMatchObject({ what: 'gate' });
  s = updateGuidance(s, fix(4, 4));
  expect(s.cue).toMatchObject({ kind: 'crossing', signal: 'unknown', markings: 'unknown', phase: 'ahead' });
  s = updateGuidance(s, fix(8, 8));
  expect(s.cue?.kind).toBe('kerb');
  s = updateGuidance(s, fix(12, 12));
  expect(s.cue?.kind).toBe('ramp');
  expect(updateGuidance(s, fix(19, 19)).cue).toMatchObject({ kind: 'crossing', phase: 'now' });
  const enriched = createGuidance(walk, { crossings: { 2: { signal: 'audible', markings: 'marked' } } });
  expect(enriched.internal.path.landmarks.filter((l) => l.kind === 'crossing')).toMatchObject([
    { index: 1, signal: 'audible', markings: 'marked' },
  ]);
});

test('a nearby destination beyond a final right turn is not arrival', () => {
  let s = createGuidance(route(point(0), point(50), point(50, -5)));
  s = updateGuidance(s, fix(0, 47));
  expect(s.cue?.kind).toBe('right');
  expect(updateGuidance(s, fix(2, 48)).status).toBe('tracking');
});

test('recovers after returning to the path and re-arms drift detection', () => {
  let s = createGuidance(straight);
  for (const t of [0, 10]) s = updateGuidance(s, fix(t, 20, 40));
  expect(s.status).toBe('off-route');
  s = updateGuidance(s, fix(20, 20));
  expect(s.status).toBe('tracking');
  for (const t of [30, 40]) s = updateGuidance(s, fix(t, 20, 40));
  expect(s.cue?.kind).toBe('off-route');
});

test('combines mapped markings and signals without inferring pedestrian or audible signals', () => {
  const step: Walk['steps'][number] = {
    kind: 'crossing',
    startIndex: 1,
    segment: { way: 1, seq: 1 },
    lengthM: 10,
    issues: [],
    name: null,
    crossing: { markings: 'marked', signal: 'traffic' },
  };
  const node: Walk['points'][number] = {
    kind: 'crossing',
    index: 2,
    x: 0,
    y: 0,
    issues: [],
    crossing: { signal: 'audible' },
  };
  const walk = { ...route(point(0), point(20), point(30)), steps: [step] };
  const first = updateGuidance(createGuidance(walk), fix(0, 0));
  expect(first.cue).toMatchObject({ kind: 'crossing', markings: 'marked', signal: 'traffic' });
  const audible = updateGuidance(
    createGuidance({ ...walk, steps: [{ ...step, crossing: { markings: 'unmarked' } }], points: [node] }),
    fix(0, 0),
  );
  expect(audible.cue).toMatchObject({ kind: 'crossing', markings: 'unmarked', signal: 'audible' });
  const pointOnly = updateGuidance(createGuidance({ ...walk, steps: [], points: [node] }), fix(0, 0));
  expect(pointOnly.cue).toMatchObject({ kind: 'crossing', markings: 'unknown', signal: 'audible' });
});

test('retraces an overlapping leg after the turnaround', () => {
  let s = createGuidance(route(point(0), point(40), point(0)));
  for (const p of [fix(0, 0), fix(20, 40), fix(25, 30)]) s = updateGuidance(s, p);
  expect(s.progressM).toBeCloseTo(50, 0);
});

test('uses phone speed and keeps recent movement when the walker pauses', () => {
  let s = createGuidance(straight);
  for (let i = 0; i <= 30; i += 5) s = updateGuidance(s, fix(i, i, 0, 4, 0.8));
  expect(s.speedMps).toBeCloseTo(0.8);
  s = updateGuidance(s, fix(40, 30, 0, 4, 0));
  s = updateGuidance(s, fix(50, 45, 0, 4, 2));
  expect(s.speedMps).toBeCloseTo(1.2);
});

test('conflicting facts remain unknown and a destination across the crossing stays pending', () => {
  const walk: Walk = {
    ...route(point(0), point(30), point(37)),
    steps: [
      {
        kind: 'crossing',
        startIndex: 1,
        segment: { way: 5, seq: 0 },
        issues: [],
        name: null,
        lengthM: 7,
        crossing: { markings: 'marked', signal: 'traffic' },
      },
    ],
    points: [
      { kind: 'crossing', index: 2, x: 0, y: 0, issues: [], crossing: { markings: 'unmarked', signal: 'none' } },
    ],
  };
  let s = updateGuidance(createGuidance(walk), fix(0, 0));
  expect(s.cue).toMatchObject({ kind: 'crossing', markings: 'unknown', signal: 'unknown' });
  s = updateGuidance(s, fix(30, 31));
  s = updateGuidance(s, fix(32, 33));
  expect(s.status).toBe('tracking');
  s = updateGuidance(s, fix(36, 37));
  expect(updateGuidance(s, fix(38, 37)).status).toBe('arrived');
});

test('keeps a flight of stairs distinct from a walked ramp', () => {
  const walk: Walk = {
    ...route(point(0), point(20), point(35)),
    steps: [
      {
        kind: 'steps',
        startIndex: 1,
        segment: { way: 5, seq: 0 },
        issues: [{ check: 'steps', state: 'ok' }],
        name: null,
        lengthM: 15,
      },
    ],
  };
  let s = updateGuidance(createGuidance(walk), fix(0, 0));
  expect(s.cue?.kind).toBe('steps');
  s = updateGuidance(s, fix(5, 5));
  expect(s.cue).toBeNull();
});

test('turn now beats a distant crossing, which waits for its own advance prompt', () => {
  const walk: Walk = {
    ...route(point(0), point(20), point(20, 42), point(20, 95)),
    points: [{ kind: 'crossing', index: 2, x: 0, y: 0, issues: [] }],
  };
  let s = updateGuidance(createGuidance(walk), fix(0, 19));
  expect(s.cue).toMatchObject({ kind: 'left', phase: 'now' });
  s = updateGuidance(s, fix(1, 20));
  expect(s.cue).toBeNull();
  expect(updateGuidance(s, fix(4, 20, 3)).cue).toMatchObject({ kind: 'crossing', phase: 'ahead' });
});

test.each(['crossing', 'right'])('imminent %s beats a barrier over 30 metres away', (kind) => {
  const walk: Walk = {
    ...route(point(0), point(20), point(20, -40), point(20, -80)),
    points: [{ kind: 'barrier', index: 2, x: 0, y: 0, issues: [] }],
  };
  if (kind === 'crossing') walk.points.push({ kind, index: 1, x: 0, y: 0, issues: [] });
  const s = updateGuidance(createGuidance(walk), fix(0, 19));
  expect(s.cue).toMatchObject({ kind, phase: 'now' });
});

test('a now cue can follow prepare within four seconds without repeating after a weak fix', () => {
  const walk = route(point(0), point(20), point(20, 60));
  let s = updateGuidance(createGuidance(walk), fix(0, 16));
  expect(s.cue).toMatchObject({ kind: 'left', phase: 'prepare' });
  s = updateGuidance(s, fix(2, 19));
  expect(s.cue).toMatchObject({ kind: 'left', phase: 'now' });
  expect(updateGuidance(s, fix(3, 20, 0, 70)).cue).toBeNull();
  s = updateGuidance(s, fix(17, 20, 0, 70));
  expect(s).toMatchObject({ status: 'weak', cue: null, next: null });
  expect(updateGuidance(s, fix(2, 19)).cue).toBeNull();
  expect(updateGuidance(s, fix(21, 19)).cue).toBeNull();
});

test('the crossing itself can follow its heads-up within four seconds', () => {
  const walk: Walk = {
    ...route(point(0), point(20), point(70)),
    points: [{ kind: 'crossing', index: 1, x: 0, y: 0, issues: [] }],
  };
  const s = updateGuidance(createGuidance(walk), fix(0, 16));
  expect(s.cue).toMatchObject({ kind: 'crossing', phase: 'ahead' });
  expect(updateGuidance(s, fix(3, 19)).cue).toMatchObject({ kind: 'crossing', phase: 'now' });
});

test('goes on from the last good reading through a poor one, and turns weak once that one is 15 seconds old', () => {
  let s = createGuidance(straight);
  // Nothing good yet: a poor reading is weak at once.
  expect(updateGuidance(s, fix(0, 0, 0, 30)).status).toBe('weak');
  for (const t of [1, 2]) s = updateGuidance(s, fix(t, t));
  const poor = updateGuidance(s, fix(3, 90, 40, 30));
  expect(poor).toMatchObject({ status: 'tracking', progressM: s.progressM, next: s.next, cue: null });
  expect(poor.internal.observed).toBe(2000);
  // A good reading taken just before the poor one still counts.
  expect(updateGuidance(poor, fix(2.5, 3)).progressM).toBeCloseTo(3, 0);
  expect(updateGuidance(poor, fix(16.9, 20, 0, 30)).status).toBe('tracking');
  const weak = updateGuidance(poor, fix(17, 20, 0, 30));
  expect(weak).toMatchObject({ status: 'weak', next: null });
  expect(updateGuidance(weak, fix(18, 18)).status).toBe('tracking');
});
