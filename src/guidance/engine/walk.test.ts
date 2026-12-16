import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { RoutingEngine } from '../../routing/engine';
import { BASE_PROFILES } from '../../routing/profiles';
import { FileTileSource } from '../../routing/testing/file-source';
import { TileStore } from '../../routing/tiles';
import { distE7, toE7 } from '../../routing/geo';
import { createGuidance, updateGuidance } from './index';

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
