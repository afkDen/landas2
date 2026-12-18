import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { RoutingEngine } from '../../routing/engine';
import { BASE_PROFILES } from '../../routing/profiles';
import { FileTileSource } from '../../routing/testing/file-source';
import { TileStore } from '../../routing/tiles';
import { distE7, toE7 } from '../../routing/geo';
import { LEAD_IN_MAX_M, createGuidance, joinFromPosition, updateGuidance } from './index';

test.each([
  { area: 'malate-ermita', from: { lon: 120.98859, lat: 14.57679 }, to: { lon: 120.98059, lat: 14.58205 } },
  { area: 'cebu', from: { lon: 123.9027, lat: 10.29532 }, to: { lon: 123.89474, lat: 10.30557 } },
])('walks a routed $area graph fixture with simulated phone fixes', async ({ area, from, to }) => {
  const dir = fileURLToPath(new URL('../../../tests/fixtures/routing/' + area, import.meta.url));
  const router = new RoutingEngine(new TileStore(new FileTileSource(dir)));
  const result = await router.route({ from, to, profile: BASE_PROFILES.standard });
  const route = result.routes[0]!;
  let state = createGuidance(route);
  expect(Math.abs(state.remainingM - route.distanceM)).toBeLessThan(5);
  let timestamp = 0;
  const cues = new Set<string>();
  function move(longitude: number, latitude: number) {
    timestamp += 1000;
    state = updateGuidance(state, { timestamp, coords: { longitude, latitude, accuracy: 5, speed: 1 } });
    if (state.cue) cues.add(state.cue.kind);
  }
  for (const [i, [lon, lat]] of route.geometry.entries()) {
    const [x, y] = route.geometry[i - 1] ?? [lon, lat];
    const steps = Math.max(1, Math.ceil(distE7(toE7(x), toE7(y), toE7(lon), toE7(lat))));
    for (let j = 1; j <= steps; j++) move(x + ((lon - x) * j) / steps, y + ((lat - y) * j) / steps);
  }
  move(...route.geometry.at(-1)!);
  expect(cues.has('off-route')).toBe(false);
  expect(cues.has('left') || cues.has('right')).toBe(true);
  expect(state.status).toBe('arrived');
});

test.each([
  { area: 'malate-ermita', from: { lon: 120.987639, lat: 14.581112 }, to: { lon: 120.983292, lat: 14.586257 }, signal: 'traffic', markings: 'unknown' },
  { area: 'cebu', from: { lon: 123.890946, lat: 10.297589 }, to: { lon: 123.896158, lat: 10.300775 }, signal: 'unknown', markings: 'marked' },
])('carries only the recorded crossing details into $area guidance', async ({ area, from, to, signal, markings }) => {
  const dir = fileURLToPath(new URL('../../../tests/fixtures/routing/' + area, import.meta.url));
  const router = new RoutingEngine(new TileStore(new FileTileSource(dir)));
  const result = await router.route({ from, to, profile: BASE_PROFILES.standard });
  const state = createGuidance(result.routes[0]!);
  const crossing = state.internal.path.landmarks.find((landmark) => landmark.kind === 'crossing');
  expect(crossing).toMatchObject({ signal, markings });
});

test('a new route found off any mapped path in Cebu walks the walker to its first street', async () => {
  const dir = fileURLToPath(new URL('../../../tests/fixtures/routing/cebu', import.meta.url));
  const router = new RoutingEngine(new TileStore(new FileTileSource(dir)));
  // About 49 m from the nearest street the router can use, as when stepping into a plaza.
  const here = { lon: 123.8984, lat: 10.297 };
  const result = await router.route({ from: here, to: { lon: 123.89474, lat: 10.30557 }, profile: BASE_PROFILES.standard });
  const route = result.routes[0]!;
  const fix = (timestamp: number, longitude: number, latitude: number) =>
    ({ timestamp, coords: { longitude, latitude, accuracy: 5, speed: 1 } });

  // The route itself starts on the street, too far from the walker to follow.
  expect(updateGuidance(createGuidance(route), fix(1000, here.lon, here.lat)).status).toBe('drifting');

  const joined = joinFromPosition(route, here.lon, here.lat)!;
  expect(joined.geometry[0]).toEqual([here.lon, here.lat]);
  expect(joined.distanceM - route.distanceM).toBeGreaterThan(40);
  expect(joined.steps.map((s) => s.startIndex)).toEqual(route.steps.map((s) => s.startIndex + 1));
  let state = updateGuidance(createGuidance(joined), fix(1000, here.lon, here.lat));
  expect(state.status).toBe('tracking');
  let timestamp = 1000;
  for (const [i, [lon, lat]] of joined.geometry.entries()) {
    const [x, y] = joined.geometry[i - 1] ?? [lon, lat];
    const steps = Math.max(1, Math.ceil(distE7(toE7(x), toE7(y), toE7(lon), toE7(lat))));
    for (let j = 1; j <= steps; j++) {
      timestamp += 1000;
      state = updateGuidance(state, fix(timestamp, x + ((lon - x) * j) / steps, y + ((lat - y) * j) / steps));
      expect(state.cue?.kind).not.toBe('off-route');
    }
  }
  expect(state.status).toBe('arrived');

  // A start farther away than a short lead-in is not joined.
  const [sx, sy] = route.geometry[0]!;
  const k = (LEAD_IN_MAX_M + 20) / distE7(toE7(sx), toE7(sy), toE7(here.lon), toE7(here.lat));
  const far = { lon: sx + (here.lon - sx) * k, lat: sy + (here.lat - sy) * k };
  expect(joinFromPosition(route, far.lon, far.lat)).toBeNull();
});
