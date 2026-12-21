import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetAppLocale, setAppLocale } from '../i18n';
import { reportsAlong, type KnownReport } from '../modes/reports';
import { BASE_PROFILES } from '../routing/profiles';
import type { Route } from '../routing/types';
import type { Alerts } from './alerts';
import { watchWalk, type Snapshot, type Walk } from './session';

const found = vi.hoisted(() => ({ route: undefined as unknown }));
vi.mock('../places/data', () => ({ dataFolder: async () => '/data' }));
vi.mock('../routing/client', () => ({
  createRouter: () => ({ route: async () => ({ routes: [found.route] }), terminate: () => undefined }),
}));

type Line = Route['geometry'];
const route = (geometry: Line, distanceM: number) => ({
  kind: 'easiest', distanceM, durationS: distanceM, geometry, points: [], unknowns: [], reasons: [], cautions: [],
  steps: [{ segment: { way: 1, seq: 0 }, name: 'A', kind: 'sidewalk', lengthM: distanceM, startIndex: 0, issues: [] }],
}) as unknown as Route;

// The first way runs north for about 1,100 m; the new one leaves it to the east and then goes north.
const first = route([[121, 14], [121, 14.01]], 1112);
const second = route([[121.0015, 14.003], [121.0015, 14.01]], 778);
const profile = BASE_PROFILES.wheelchair;
const place = (lon: number, lat: number) => ({ id: 'x', name: 'X', area: '', kind: 'pin', lon, lat, approx: false, fromDevice: true });
const walk: Walk = { from: place(121, 14), to: place(121, 14.01), route: first, profile, avoid: [] };

let now = 0;
let send: (p: GeolocationPosition) => void;
let fail: (e: GeolocationPositionError) => void;
const at = (longitude: number, latitude: number, stepMs = 2000, accuracy = 4) => {
  now += stepMs;
  send({ timestamp: now, coords: { longitude, latitude, accuracy, speed: 1 } } as GeolocationPosition);
};

beforeEach(() => {
  now = 1_700_000_000_000;
  vi.spyOn(Date, 'now').mockImplementation(() => now);
  vi.stubGlobal('window', { setTimeout, clearTimeout, setInterval, clearInterval, addEventListener: () => undefined });
  vi.stubGlobal('fetch', async () => { throw new Error('offline'); });
  vi.stubGlobal('document', { hidden: false, documentElement: {}, addEventListener: () => undefined, removeEventListener: () => undefined });
  vi.stubGlobal('navigator', {
    geolocation: { watchPosition: (ok: typeof send, no: typeof fail) => { send = ok; fail = no; return 1; }, clearWatch: () => undefined },
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('after a new way is found', () => {
  it('measures progress and the problems ahead on the new way, and keeps the metres already walked', async () => {
    found.route = second;
    let last: Snapshot | undefined;
    const alerts = { play: () => undefined, cancel: () => undefined } as unknown as Alerts;
    const session = watchWalk(walk, alerts, (s) => (last = s), () => undefined);
    for (let i = 0; i <= 30; i++) at(121, 14 + i * 0.0001);
    expect(last!.route).toBe(first);
    expect(last!.guide.progressM).toBeGreaterThan(300);
    const walkedBefore = last!.guide.progressM;

    // Off to the east, long enough to count as leaving the way.
    for (let i = 0; i < 8 && last!.routing !== 'pending'; i++) at(121.0015, 14.003, 3000);
    await vi.waitFor(() => expect(last!.routing).toBe('changed'));

    expect(last!.route).toBe(second);
    expect(last!.guide.progressM).toBeLessThan(20);
    expect(last!.doneM).toBeCloseTo(walkedBefore, -1);

    // A problem about 111 m up the new way. On the old way it would sit behind or far from where the walker is.
    const report: KnownReport = { id: 'r', hazard: 'construction', lasting: false, confirmed: false, lon: 121.0015, lat: 14.004, seenAt: now };
    const [ahead] = reportsAlong(last!.route.geometry, [report], profile);
    expect(ahead!.atM - last!.guide.progressM).toBeGreaterThan(90);
    expect(ahead!.atM - last!.guide.progressM).toBeLessThan(120);
    expect(reportsAlong(first.geometry, [report], profile)).toEqual([]);
    session.stop();
  });
});

describe('when the phone cannot read its position', () => {
  it('keeps guiding on a position seconds old, and stops at once when location is turned off', () => {
    let last: Snapshot | undefined;
    const alerts = { play: () => undefined, cancel: () => undefined } as unknown as Alerts;
    const session = watchWalk(walk, alerts, (s) => (last = s), () => undefined);
    for (let i = 0; i <= 5; i++) at(121, 14 + i * 0.0001);
    expect(last!.guide.status).toBe('tracking');
    now += 3000;
    fail({ code: 3 } as GeolocationPositionError);
    expect(last!.guide.status).toBe('tracking');
    fail({ code: 1 } as GeolocationPositionError);
    expect(last!.guide.status).toBe('weak');
    at(121, 14.0006);
    now += 16_000;
    fail({ code: 2 } as GeolocationPositionError);
    expect(last!.guide.status).toBe('weak');
    session.stop();
  });

  it('keeps speaking and keeps the position through poor readings, for 15 seconds after the last good one', () => {
    let last: Snapshot | undefined;
    let cancelled = 0;
    const alerts = { play: () => undefined, cancel: () => cancelled++ } as unknown as Alerts;
    const session = watchWalk(walk, alerts, (s) => (last = s), () => undefined);
    for (let i = 0; i <= 5; i++) at(121, 14 + i * 0.0001);
    const before = last;
    for (let i = 0; i < 7; i++) at(121.002, 14.002, 2000, 40);
    expect(last).toBe(before);
    expect(cancelled).toBe(0);
    at(121.002, 14.002, 1000, 40);
    expect(last!.guide.status).toBe('weak');
    expect(cancelled).toBe(1);
    session.stop();
  });

  it('does not start the 15 seconds again with each poor reading', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    vi.stubGlobal('window', { setTimeout, clearTimeout, addEventListener: () => undefined });
    let last: Snapshot | undefined;
    const alerts = { play: () => undefined, cancel: () => undefined } as unknown as Alerts;
    const session = watchWalk(walk, alerts, (s) => (last = s), () => undefined);
    at(121, 14);
    for (let i = 0; i < 7; i++) {
      vi.advanceTimersByTime(2000);
      at(121, 14, 2000, 40);
    }
    expect(last!.guide.status).toBe('tracking');
    vi.advanceTimersByTime(1000);
    expect(last!.guide.status).toBe('weak');
    session.stop();
    vi.useRealTimers();
  });

  it('does not drop a new way being worked out when one poor reading comes in', async () => {
    found.route = second;
    let last: Snapshot | undefined;
    const alerts = { play: () => undefined, cancel: () => undefined } as unknown as Alerts;
    const session = watchWalk(walk, alerts, (s) => (last = s), () => undefined);
    for (let i = 0; i <= 5; i++) at(121, 14 + i * 0.0001);
    for (let i = 0; i < 8 && last!.routing !== 'pending'; i++) at(121.0015, 14.003, 3000);
    expect(last!.routing).toBe('pending');
    at(121.0015, 14.003, 1000, 60);
    await vi.waitFor(() => expect(last!.routing).toBe('changed'));
    session.stop();
  });
});

describe('at the end of the way', () => {
  const end = (to: Walk['to']) => {
    const said: string[] = [];
    const alerts = { play: (p: { id: string; text: string }) => said.push(p.text), cancel: () => undefined } as unknown as Alerts;
    const session = watchWalk({ ...walk, to, route: route([[121, 14], [121, 14.0005]], 56) }, alerts, () => undefined, () => undefined);
    for (let i = 0; i <= 7; i++) at(121, 14 + Math.min(i, 5) * 0.0001);
    session.stop();
    return said.at(-1);
  };

  it('says the walker arrived when the place is there', () => {
    expect(end(place(121.0002, 14.0005))).toBe('You’ve arrived.');
  });

  it('says how far the place still is when the way ends short of it, in both languages', () => {
    expect(end(place(121, 14.0023))).toBe('The path ends here. The place is still about 200 meters away.');
    setAppLocale('fil');
    expect(end(place(121, 14.0023))).toBe('Dito nagtatapos ang daan. Ang lugar ay mga 200 metro pa ang layo.');
    resetAppLocale();
  });
});
