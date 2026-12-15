/**
 * The modes in the router, on the real Malate–Ermita graph fixture (pipeline/graph/fixture_routing.py) plus single
 * attribute records: reported floods are excluded for every profile, rain favours covered ways, night favours lit
 * ways, closed pass-throughs are blocked.
 */
import { fileURLToPath } from 'node:url';
import { describe, expect, test, vi } from 'vitest';
import { assessEdge } from '../routing/cost';
import { RoutingEngine } from '../routing/engine';
import { distE7, toE7 } from '../routing/geo';
import { Covered, Crossing, EdgeKind, INCLINE_UNKNOWN, KERB_HEIGHT_UNKNOWN, Structure, Tri, type AttrRecord } from '../routing/graph-format';
import { BASE_PROFILES } from '../routing/profiles';
import { FileTileSource } from '../routing/testing/file-source';
import { TileStore } from '../routing/tiles';
import type { LngLat, Profile, Route } from '../routing/types';
import { FLOOD_RADIUS_M, floodClosures } from './modes';

vi.setConfig({ testTimeout: 60_000 });

const FIXTURE = fileURLToPath(new URL('../../tests/fixtures/routing/malate-ermita', import.meta.url));
const engine = new RoutingEngine(new TileStore(new FileTileSource(FIXTURE)));
// Robinsons Place Manila side of Pedro Gil to the Ermita church area: a 1 km walk with several ways through.
const FROM: LngLat = { lon: 120.98859, lat: 14.57679 };
const TO: LngLat = { lon: 120.98059, lat: 14.58205 };

function rec(over: Partial<AttrRecord> = {}): AttrRecord {
  return {
    kind: EdgeKind.footway, surface: 0, smoothness: 0, kerb: 0, incline: INCLINE_UNKNOWN, widthCm: 0,
    kerbHeightMm: KERB_HEIGHT_UNKNOWN, steps: Tri.no, stepCount: 0, rampWheelchair: 0, handrail: 0, crossing: Crossing.none,
    crossingIsland: 0, tactile: 0, lit: 0, covered: 0, structure: 0, sidewalkLeft: 0, sidewalkRight: 0, elevator: 0,
    wheelchair: 0, conveying: 0, access: 0, barrier: 0, audibleSignal: 0, openingHours: null, provenance: 0, ...over,
  };
}
const withPrefs = (p: Profile, prefs: Partial<Profile['prefs']>): Profile => ({ ...p, prefs: { ...p.prefs, ...prefs } });
/** Closest the route's line comes to a point, in metres. */
function closest(r: Route, at: LngLat): number {
  const x = toE7(at.lon), y = toE7(at.lat);
  return Math.min(...r.geometry.map(([lon, lat]) => distE7(toE7(lon), toE7(lat), x, y)));
}

describe('reported floods are excluded for every profile', () => {
  test.each(Object.keys(BASE_PROFILES) as Array<keyof typeof BASE_PROFILES>)('%s routes around a flood on its usual way', async (id) => {
    const profile = BASE_PROFILES[id];
    const before = await engine.route({ from: FROM, to: TO, profile });
    expect(before.routes.length).toBeGreaterThan(0);
    const usual = before.routes[0]!;
    // A flood reported in the middle of the usual way.
    const [lon, lat] = usual.geometry[Math.floor(usual.geometry.length / 2)]!;
    const flood = { lon, lat };
    const after = await engine.route({ from: FROM, to: TO, profile, avoid: floodClosures([flood]) });
    expect(after.routes.length).toBeGreaterThan(0);
    for (const r of after.routes) {
      expect(closest(r, flood)).toBeGreaterThan(FLOOD_RADIUS_M - 1);
      expect(r.steps.every((s) => s.issues.every((i) => i.check !== 'flood'))).toBe(true);
    }
  });

  test('the route card says it avoids the reported flooding when the shortest way is flooded', async () => {
    const profile = BASE_PROFILES.standard;
    const shortest = (await engine.route({ from: FROM, to: TO, profile })).routes.reduce((a, r) => (r.distanceM < a.distanceM ? r : a));
    const [lon, lat] = shortest.geometry[Math.floor(shortest.geometry.length / 2)]!;
    const after = await engine.route({ from: FROM, to: TO, profile, avoid: floodClosures([{ lon, lat }]) });
    expect(after.routes[0]!.headline.key).toBe('route_card_reason_avoids_flood');
    expect(after.routes[0]!.reasons.map((r) => r.key)).toContain('route_why_avoids_flood');
  });

  test('"Why not this way?" on the flooded street says flooding was reported there', async () => {
    const profile = BASE_PROFILES.standard;
    const usual = (await engine.route({ from: FROM, to: TO, profile })).routes[0]!;
    const mid = Math.floor(usual.geometry.length / 2);
    const [lon, lat] = usual.geometry[mid]!;
    const step = [...usual.steps].reverse().find((s) => s.startIndex <= mid)!;
    const why = await engine.whyNot({ ...step.segment, at: { lon, lat } }, profile, floodClosures([{ lon, lat }]));
    expect(why?.verdict).toBe('blocked');
    expect(why?.reasons.map((r) => r.key)).toContain('map_street_why_flood_bad');
  });

  test('a flood at the destination is an honest "no route", naming the flooding', async () => {
    const result = await engine.route({ from: FROM, to: TO, profile: BASE_PROFILES.standard, avoid: floodClosures([TO]) });
    expect(result.routes).toEqual([]);
    expect(result.unreachable?.reasons.map((r) => r.key).some((k) => k.startsWith('plan_no_route_block_flood'))).toBe(true);
  });
});

describe('rain favours covered ways', () => {
  test('a covered walkway is a known fit in rain; open ground and underpasses cost more', () => {
    const rain = withPrefs(BASE_PROFILES.standard, { rain: true });
    const covered = assessEdge(rec({ covered: Covered.yes }), rain);
    const open = assessEdge(rec({ covered: Covered.no }), rain);
    const underpass = assessEdge(rec({ structure: Structure.tunnel, covered: Covered.yes }), rain);
    expect(covered.issues.find((i) => i.check === 'covered')?.state).toBe('ok');
    expect(open.factor).toBeGreaterThan(covered.factor);
    expect(underpass.factor).toBeGreaterThan(open.factor);
    // Without rain mode nothing changes.
    expect(assessEdge(rec({ covered: Covered.no }), BASE_PROFILES.standard).factor).toBe(assessEdge(rec({ covered: Covered.yes }), BASE_PROFILES.standard).factor);
  });

  test('on the Malate–Ermita graph, rain mode walks at least as much under cover, and more on some trips', async () => {
    const rain = withPrefs(BASE_PROFILES.standard, { rain: true });
    const pairs: Array<[LngLat, LngLat]> = [
      [FROM, TO],
      [{ lon: 120.98243, lat: 14.56863 }, { lon: 120.98521, lat: 14.57621 }],
      [{ lon: 120.9838, lat: 14.5795 }, { lon: 120.9905, lat: 14.5712 }],
      [{ lon: 120.9792, lat: 14.5852 }, { lon: 120.9874, lat: 14.5755 }],
      [{ lon: 120.9772, lat: 14.5701 }, { lon: 120.9893, lat: 14.5839 }],
    ];
    let gained = 0;
    for (const [from, to] of pairs) {
      const dry = (await engine.route({ from, to, profile: BASE_PROFILES.standard })).routes[0];
      const wet = (await engine.route({ from, to, profile: rain })).routes[0];
      if (!dry || !wet) continue;
      const dryCovered = await coveredMetres(dry, rain);
      const wetCovered = await coveredMetres(wet, rain);
      expect(wetCovered + 1).toBeGreaterThanOrEqual(dryCovered);
      if (wetCovered > dryCovered + 5) gained++;
    }
    expect(gained).toBeGreaterThan(0);
  });
});

/** Metres of a route on covered ways, asking the engine about each street part with a rain-mode profile. */
async function coveredMetres(r: Route, rain: Profile): Promise<number> {
  let m = 0;
  for (const s of r.steps) {
    const [lon, lat] = r.geometry[s.startIndex]!;
    const ex = await engine.explainSegment({ ...s.segment, at: { lon, lat } }, rain);
    if (ex?.details.some((d) => d.check === 'covered' && d.state === 'ok')) m += s.lengthM;
  }
  return m;
}

describe('night favours lit ways and open pass-throughs', () => {
  test('an unlit street costs more than a lit one at night', () => {
    const night = withPrefs(BASE_PROFILES.standard, { night: true });
    expect(assessEdge(rec({ lit: 1 }), night).factor).toBeGreaterThan(assessEdge(rec({ lit: 2 }), night).factor);
  });

  test('a pass-through is blocked while closed and a known fit while open, for every profile', () => {
    const hours = rec({ kind: EdgeKind.corridor, openingHours: 'Mo-Su 05:00-23:00' });
    for (const p of Object.values(BASE_PROFILES)) {
      const at2am = assessEdge(hours, withPrefs(p, { hoursAt: { day: 0, minute: 2 * 60 } }));
      expect(at2am.blocked).toBe(true);
      expect(at2am.issues.find((i) => i.check === 'hours')?.state).toBe('bad');
      const at8pm = assessEdge(hours, withPrefs(p, { hoursAt: { day: 0, minute: 20 * 60 } }));
      expect(at8pm.blocked).toBe(false);
      expect(at8pm.issues.find((i) => i.check === 'hours')?.state).toBe('ok');
    }
  });

  test('hours we cannot read never block', () => {
    const odd = rec({ openingHours: 'Jul-Feb closed; Mar-Jun Mo-Su' });
    const a = assessEdge(odd, withPrefs(BASE_PROFILES.standard, { hoursAt: { day: 0, minute: 120 } }));
    expect(a.blocked).toBe(false);
    expect(a.issues.find((i) => i.check === 'hours')).toMatchObject({ state: 'unknown', quiet: true });
  });
});
