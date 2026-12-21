/**
 * The worker boundary: RouterApi exposed with Comlink over a MessageChannel and driven through `wrapRouter`, exactly
 * as `createRouter()` drives the Web Worker in the browser (structured clone both ways, cancel by request id).
 */
import { fileURLToPath } from 'node:url';
import { MessageChannel } from 'node:worker_threads';
import * as Comlink from 'comlink';
import { afterAll, describe, expect, test } from 'vitest';
import { RouterApi } from './api';
import { wrapRouter } from './client';
import { BASE_PROFILES } from './profiles';
import { FileTileSource } from './testing/file-source';

const root = fileURLToPath(new URL('../../tests/fixtures/routing/malate-ermita', import.meta.url));
const from = { lon: 120.98859, lat: 14.57679 };
const to = { lon: 120.98059, lat: 14.58205 };

const { port1, port2 } = new MessageChannel();
const api = new RouterApi();
api.init({ dataBaseUrl: 'unused' }, new FileTileSource(root));
Comlink.expose(api, port1 as unknown as Comlink.Endpoint);
const router = wrapRouter(Comlink.wrap<RouterApi>(port2 as unknown as Comlink.Endpoint), () => {
  port1.close();
  port2.close();
});
afterAll(() => router.terminate());

describe('router worker API', () => {
  test('routes across the message boundary with plain, cloneable results', async () => {
    const r = await router.route({ from, to, profile: BASE_PROFILES.wheelchair });
    expect(r.routes.length).toBe(3);
    expect(r.routes[0]!.geometry.length).toBeGreaterThan(2);
    const step = r.routes[0]!.steps[3]!;
    const [lon, lat] = r.routes[0]!.geometry[step.startIndex]!;
    const ex = await router.explainSegment({ ...step.segment, at: { lon, lat } }, BASE_PROFILES.wheelchair);
    expect(ex?.segment).toEqual(step.segment);
    const why = await router.whyNot({ ...step.segment, at: { lon, lat } }, BASE_PROFILES.wheelchair);
    expect(['costlier', 'fits']).toContain(why?.verdict);
  });

  test('names the street closest to a spot, and none where there is none', async () => {
    expect(await router.streetAt(from)).toMatch(/\w+ (Street|Avenue)$/);
    expect(await router.streetAt({ lon: 120.9, lat: 14.5 })).toBeNull();
  });

  test('an aborted request rejects with AbortError at once', async () => {
    const ctl = new AbortController();
    const p = router.route({ from, to, profile: BASE_PROFILES.standard }, { signal: ctl.signal });
    ctl.abort();
    await expect(p).rejects.toMatchObject({ name: 'AbortError' });
    // an already-aborted signal never starts work
    await expect(router.route({ from, to, profile: BASE_PROFILES.standard }, { signal: ctl.signal })).rejects.toMatchObject({ name: 'AbortError' });
    // and the router keeps working afterwards
    expect((await router.route({ from, to, profile: BASE_PROFILES.standard })).routes.length).toBeGreaterThan(0);
  });

  test('calls before init fail with a clear error', async () => {
    await expect(new RouterApi().route({ from, to, profile: BASE_PROFILES.standard })).rejects.toThrow(/init/);
  });
});
