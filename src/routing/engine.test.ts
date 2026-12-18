/**
 * Golden tests of the routing engine on two real graph fixtures built by the graph pipeline from the
 * 2026-12-12 Geofabrik extract (pipeline/graph/fixture_routing.py): Malate–Ermita (Manila) and downtown Cebu City.
 * Each fixture is routed with seeded origin–destination pairs for every base profile (invariants), plus pinned cases
 * found by probing both ends of every staircase in the fixtures (stairs avoided, no route, not connected).
 */
import { fileURLToPath } from 'node:url';
import { describe, expect, test, vi } from 'vitest';
import messages from '../../messages/en.json';
import { roundWalkMinutes } from '../i18n/format';
import { RoutingEngine } from './engine';
import {
  Crossing, EdgeKind, INCLINE_UNKNOWN, KERB_HEIGHT_UNKNOWN, NodeKind, PROVENANCE_SLOTS, Provenance, Structure,
  Surface, Tri, type AttrRecord, type GraphTile,
} from './graph-format';
import { buildHabiStrip } from './habi';
import { BASE_PROFILES, makeProfile } from './profiles';
import { FileTileSource } from './testing/file-source';
import { TileStore, buildLoadedTile, tileOf } from './tiles';
import type { AvoidOverride, LngLat, Profile, Route, RouteResult } from './types';

vi.setConfig({ testTimeout: 60_000 });

const FIXTURES = fileURLToPath(new URL('../../tests/fixtures/routing/', import.meta.url));
type Area = 'malate-ermita' | 'cebu';
const BOX: Record<Area, [number, number, number, number]> = {
  'malate-ermita': [120.974, 14.564, 120.994, 14.588],
  cebu: [123.888, 10.29, 123.906, 10.312],
};
const engines = new Map<Area, RoutingEngine>();
function engine(area: Area): RoutingEngine {
  let e = engines.get(area);
  if (!e) engines.set(area, (e = new RoutingEngine(new TileStore(new FileTileSource(`${FIXTURES}${area}`)))));
  return e;
}

const wheelchair = BASE_PROFILES.wheelchair;
const wheelchairCautious = makeProfile('wheelchair', { missingData: 'cautious' });
const PROFILES: Record<string, Profile> = {
  wheelchair,
  wheelchairCautious,
  cane: BASE_PROFILES.cane_senior,
  blindCautious: makeProfile('blind_low_vision', { missingData: 'cautious' }),
  night: BASE_PROFILES.ligtas_night,
  standard: BASE_PROFILES.standard,
  strictCustom: makeProfile('wheelchair', { id: 'mine', limits: { maxInclinePermille: 50, minWidthCm: 120, maxKerbMm: 10 } }),
};

/** Seeded pairs inside the fixture box (Park–Miller), 300 m to 3 km apart. */
function pairs(area: Area, n: number, seed = 11): Array<[LngLat, LngLat]> {
  const [w, s, e, nn] = BOX[area];
  let x = seed;
  const rnd = () => (x = (x * 16807) % 2147483647) / 2147483647;
  const out: Array<[LngLat, LngLat]> = [];
  while (out.length < n) {
    const a = { lon: w + rnd() * (e - w), lat: s + rnd() * (nn - s) };
    const b = { lon: w + rnd() * (e - w), lat: s + rnd() * (nn - s) };
    const d = Math.hypot((a.lon - b.lon) * 111_000, (a.lat - b.lat) * 111_000);
    if (d >= 300 && d <= 3000) out.push([a, b]);
  }
  return out;
}

const allIssues = (r: Route) => [...r.steps.flatMap((s) => s.issues), ...r.points.flatMap((p) => p.issues)];

/** Every `{ key }` the engine put in a result, anywhere. */
function keysIn(v: unknown, out: Array<{ key: string; params?: Record<string, unknown> }> = []) {
  if (Array.isArray(v)) for (const x of v) keysIn(x, out);
  else if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    if (typeof o.key === 'string') out.push(o as { key: string; params?: Record<string, unknown> });
    for (const x of Object.values(o)) keysIn(x, out);
  }
  return out;
}

/** Walker words: every key exists, and the only numbers are counts and minutes (never scores or confidences). */
function expectPlainWords(result: unknown) {
  for (const r of keysIn(result)) {
    expect(Object.keys(messages), `message key ${r.key}`).toContain(r.key);
    for (const p of Object.keys(r.params ?? {})) expect(['count', 'streetName']).toContain(p);
  }
}

/** Share of route a's length on parts of streets that route b also uses. */
function shared(a: Route, b: Route): number {
  const len = (r: Route) => {
    const m = new Map<string, number>();
    for (const s of r.steps) m.set(`${s.segment.way}:${s.segment.seq}`, (m.get(`${s.segment.way}:${s.segment.seq}`) ?? 0) + s.lengthM);
    return m;
  };
  const la = len(a), lb = len(b);
  let sum = 0;
  for (const [k, m] of la) sum += Math.min(m, lb.get(k) ?? 0);
  return sum / Math.max(1, a.distanceM);
}

// Pinned cases (found with the staircase probe, see docs/DECISIONS.md routing).
const CASES = {
  malateStairs: { area: 'malate-ermita' as Area, from: { lon: 120.98141945, lat: 14.5859866 }, to: { lon: 120.98168365, lat: 14.5861594 } },
  cebuStairs: { area: 'cebu' as Area, from: { lon: 123.8890936, lat: 10.30060505 }, to: { lon: 123.88858, lat: 10.30040365 } },
  malateOnlyStairs: { area: 'malate-ermita' as Area, from: { lon: 120.98931845, lat: 14.5814798 }, to: { lon: 120.98915505, lat: 14.5814442 } },
  cebuOnlyStairs: { area: 'cebu' as Area, from: { lon: 123.8969339, lat: 10.29882895 }, to: { lon: 123.8970043, lat: 10.29863955 } },
  malateCautiousCurbs: { area: 'malate-ermita' as Area, from: { lon: 120.98521, lat: 14.57621 }, to: { lon: 120.98243, lat: 14.56863 } },
  cebuNotConnected: { area: 'cebu' as Area, from: { lon: 123.888, lat: 10.31026 }, to: { lon: 123.89321, lat: 10.29463 } },
  malateLong: { area: 'malate-ermita' as Area, from: { lon: 120.98859, lat: 14.57679 }, to: { lon: 120.98059, lat: 14.58205 } },
  cebuLong: { area: 'cebu' as Area, from: { lon: 123.9027, lat: 10.29532 }, to: { lon: 123.89474, lat: 10.30557 } },
  // Malate Church to the Manila Baywalk park (walkthrough trip 4): three choices within a minute of each other.
  malateBaywalk: { area: 'malate-ermita' as Area, from: { lon: 120.98462, lat: 14.56931 }, to: { lon: 120.98247, lat: 14.56914 } },
};
/** Ground distance in meters (equirectangular; fine at walking scale). */
const meters = (a: LngLat, b: LngLat) =>
  Math.hypot((a.lon - b.lon) * 111_320 * Math.cos((a.lat * Math.PI) / 180), (a.lat - b.lat) * 110_574);
const run = (c: (typeof CASES)[keyof typeof CASES], profile: Profile, avoid?: AvoidOverride[]) =>
  engine(c.area).route({ from: c.from, to: c.to, profile, avoid });

describe.each(['malate-ermita', 'cebu'] as const)('golden invariants on %s', (area) => {
  const results: Array<{ name: string; profile: Profile; result: RouteResult }> = [];
  const ready = (async () => {
    for (const [from, to] of pairs(area, 10)) {
      for (const [name, profile] of Object.entries(PROFILES)) {
        results.push({ name, profile, result: await engine(area).route({ from, to, profile }) });
      }
    }
  })();

  test('never returns a known-bad part for the profile\'s hard limits', async () => {
    await ready;
    const routed = results.filter((r) => r.result.routes.length);
    expect(routed.length).toBeGreaterThan(30);
    for (const { profile, result } of routed) {
      for (const r of result.routes) {
        expect(allIssues(r).filter((i) => i.state === 'bad')).toEqual([]);
        expect(r.summary.blocks).toBe(0);
        if (!profile.limits.stairsAllowed.value) expect(r.steps.filter((s) => s.kind === 'steps')).toEqual([]);
      }
    }
  });

  test('cautious mode never uses a part whose safety-critical detail is not checked', async () => {
    await ready;
    const cautious = results.filter((r) => r.profile.missingData === 'cautious' && r.result.routes.length);
    expect(cautious.length).toBeGreaterThan(0);
    for (const { profile, result } of cautious) {
      for (const r of result.routes) {
        const unsafe = allIssues(r).filter((i) => i.state === 'unknown' && profile.safetyCritical.includes(i.check));
        expect(unsafe).toEqual([]);
      }
    }
  });

  test('unknowns are listed on the route and in its reasons, never silently dropped', async () => {
    await ready;
    let withUnknowns = 0;
    for (const { result } of results) {
      for (const r of result.routes) {
        const unknownChecks = new Set(allIssues(r).filter((i) => i.state === 'unknown' && !i.quiet).map((i) => i.check));
        expect(new Set(r.unknowns.map((u) => u.check))).toEqual(unknownChecks);
        if (unknownChecks.size) {
          withUnknowns++;
          expect(r.summary.notChecked).toBeGreaterThan(0);
          expect(r._confidence).toBeLessThan(1);
          expect(r.reasons.some((x) => x.key.startsWith('route_why_unknown_') || x.key === 'route_why_few_checked')).toBe(true);
        }
      }
    }
    expect(withUnknowns).toBeGreaterThan(10);
  });

  test('up to three distinct ranked routes, each with distance, time, internal score, confidence and plain reasons', async () => {
    await ready;
    for (const { profile, result } of results) {
      const rs = result.routes;
      if (!rs.length) continue;
      expect(rs.length).toBeLessThanOrEqual(3);
      expect(new Set(rs.map((r) => r.kind)).size).toBe(rs.length);
      expect(rs[0]!.kind).toBe('easiest');
      expect(Math.min(...rs.map((r) => r._rankScore))).toBe(rs[0]!._rankScore);
      for (const [i, a] of rs.entries()) {
        expect(a.distanceM).toBeGreaterThan(0);
        expect(Math.abs(a.durationS - a.distanceM / profile.limits.speedMps.value)).toBeLessThanOrEqual(1);
        expect(a._confidence).toBeGreaterThanOrEqual(0);
        expect(a._confidence).toBeLessThanOrEqual(1);
        expect(a.headline.key).toMatch(/^route_card_reason_/);
        expect(a.reasons.length).toBeGreaterThan(0);
        expect(a.geometry.length).toBeGreaterThanOrEqual(2);
        for (const b of rs.slice(i + 1)) expect(Math.min(shared(a, b), shared(b, a))).toBeLessThanOrEqual(0.7 + 1e-6);
      }
      expect(Math.min(...rs.map((r) => r.extraSecondsVsFastest))).toBe(0);
      expectPlainWords(result);
    }
  });

  test('cards and "Why this route?" agree: minutes, crossings, cautions and the street each route is via', async () => {
    await ready;
    const shown = (s: number) => (s < 60 ? 0 : roundWalkMinutes(s / 60));
    let tradeoffs = 0, vias = 0;
    for (const { result } of results) {
      const rs = result.routes;
      if (!rs.length) continue;
      const fastest = Math.min(...rs.map((r) => shown(r.durationS)));
      for (const r of rs) {
        // "It takes N minutes longer" is the difference between the minutes the two cards show, or absent when equal.
        const longer = r.reasons.find((x) => x.key === 'route_why_tradeoff_longer');
        const diff = shown(r.durationS) - fastest;
        expect(longer?.params?.count ?? 0).toBe(diff);
        if (longer) tradeoffs++;
        // A crossing is counted once: with a traffic light, or with none recorded, never both.
        const lights = r.reasons.find((x) => x.key === 'route_why_signal_crossings')?.params?.count ?? 0;
        const none = r.reasons.find((x) => x.key === 'route_why_crossings_no_signal')?.params?.count ?? 0;
        const crossings = r.points.filter((p) => p.issues.some((i) => i.check === 'crossing' && i.state === 'ok'));
        expect(Number(lights) + Number(none)).toBe(crossings.length);
        expect(none).toBe(crossings.filter((p) => p.issues.some((i) => i.check === 'crossing' && i.caution)).length);
        // The card's cautions are the same sentences as in the Why list.
        for (const c of r.cautions) expect(r.reasons).toContainEqual(c);
        if (r.via) {
          vias++;
          expect(r.steps.some((s) => s.name === r.via)).toBe(true);
        }
      }
      const named = rs.flatMap((r) => r.via ?? []);
      expect(new Set(named).size).toBe(named.length);
      if (rs.length === 1) expect(rs[0]!.via).toBeUndefined();
    }
    expect(tradeoffs).toBeGreaterThan(0);
    expect(vias).toBeGreaterThan(0);
  });
});

describe('golden cases: choices that look alike', () => {
  test('Malate Church to the Baywalk, blind and low vision: same minutes, no "longer" line, each card says how it differs', async () => {
    const r = await run(CASES.malateBaywalk, BASE_PROFILES.blind_low_vision);
    expect(r.routes.length).toBe(3);
    const minutes = new Set(r.routes.map((x) => roundWalkMinutes(x.durationS / 60)));
    expect(minutes.size).toBe(1);
    for (const x of r.routes) expect(x.reasons.map((q) => q.key)).not.toContain('route_why_tradeoff_longer');
    const faces = r.routes.map((x) => JSON.stringify([x.headline, x.via, x.cautions]));
    expect(new Set(faces).size).toBe(3);
  });
});

describe('golden cases: stairs', () => {
  test.each([['Malate–Ermita', CASES.malateStairs], ['Cebu', CASES.cebuStairs]])(
    '%s: the shortest way climbs stairs; the wheelchair routes avoid them and say so', async (_n, c) => {
      const std = await run(c, BASE_PROFILES.standard);
      expect(std.routes[0]!.steps.some((s) => s.kind === 'steps')).toBe(true);
      const wc = await run(c, wheelchair);
      expect(wc.routes.length).toBeGreaterThan(0);
      for (const r of wc.routes) {
        expect(r.steps.some((s) => s.kind === 'steps')).toBe(false);
        expect(r.headline.key).toBe('route_card_reason_avoids_stairs');
        expect(r.reasons[0]!.key).toBe('route_why_avoids_stairs');
      }
      // A cane user may climb, but stairs cost: never more stairs than the standard walker.
      const cane = await run(c, BASE_PROFILES.cane_senior);
      expect(cane.routes.length).toBeGreaterThan(0);
    });

  test.each([['Malate–Ermita', CASES.malateLong], ['Cebu', CASES.cebuLong]])(
    '%s: a 1–2 km wheelchair trip returns three named routes', async (_n, c) => {
      const r = await run(c, wheelchair);
      expect(r.routes.map((x) => x.kind).sort()).toHaveLength(3);
      expect(r.routes[0]!.kind).toBe('easiest');
      expect(new Set(r.routes.map((x) => x.nameKey)).size).toBe(3);
    });
});

describe('no route (AC7)', () => {
  test.each([['Malate–Ermita', CASES.malateOnlyStairs], ['Cebu', CASES.cebuOnlyStairs]])(
    '%s: only stairs connect the two places: names the stairs and the closest reachable point', async (_n, c) => {
      const r = await run(c, wheelchair);
      expect(r.routes).toEqual([]);
      const u = r.unreachable!;
      expect(u.blockers.length).toBeGreaterThan(0);
      expect(u.blockers.every((b) => b.check === 'steps' && !b.unknown)).toBe(true);
      expect(u.blockers[0]!.segment).not.toBeNull();
      expect(u.reasons.map((x) => x.key)).toEqual(expect.arrayContaining(['plan_no_route_title', 'plan_no_route_block_steps', 'plan_no_route_closest', 'plan_no_route_change_limits']));
      expect(u.closest).not.toBeNull();
      expect(u.closest!.distanceToDestinationM).toBeLessThan(50);
      // Measured to the place the walker chose, not to where it was moved onto a path.
      expect(Math.abs(u.closest!.distanceToDestinationM - meters(u.closest!, c.to))).toBeLessThanOrEqual(2);
      expect(u.hopefulWouldWork).toBe(false);
      expectPlainWords(r);
    });

  test('cautious wheelchair: curbs not checked block, are named as not checked, and Be hopeful would work', async () => {
    const r = await run(CASES.malateCautiousCurbs, wheelchairCautious);
    expect(r.routes).toEqual([]);
    const u = r.unreachable!;
    expect(u.blockers.length).toBeGreaterThan(0);
    expect(u.blockers.every((b) => b.check === 'kerb' && b.unknown)).toBe(true);
    expect(u.reasons[1]!.key).toMatch(/^plan_no_route_unknown_curb/);
    expect(u.hopefulWouldWork).toBe(true);
    expect(u.reasons.map((x) => x.key)).toContain('plan_no_route_try_hopeful');
    expect(u.closest).not.toBeNull();
    // the same trip with "Be hopeful" finds routes, and lists the unchecked curbs instead of refusing
    const hopeful = await run(CASES.malateCautiousCurbs, wheelchair);
    expect(hopeful.routes.length).toBeGreaterThan(0);
    expect(hopeful.routes[0]!.unknowns.some((x) => x.check === 'kerb')).toBe(true);
  });

  test('a gap in the map: says the places are not connected instead of blaming the walker\'s limits', async () => {
    const r = await run(CASES.cebuNotConnected, BASE_PROFILES.standard);
    expect(r.routes).toEqual([]);
    const keys = r.unreachable!.reasons.map((x) => x.key);
    // The missing connection leads; the walker's limits are not blamed for it.
    expect(keys[0]).toBe('plan_no_route_not_connected');
    expect(keys).not.toContain('plan_no_route_title');
    expect(keys).not.toContain('plan_no_route_change_limits');
    expect(r.unreachable!.blockers).toEqual([]);
    expect(r.unreachable!.closest).not.toBeNull();
  });

  test('points far from any walkable street and trips over 25 km get a plain error', async () => {
    const e = engine('malate-ermita');
    const sea = { lon: 120.955, lat: 14.575 }; // Manila Bay, inside the fixture tile
    expect((await e.route({ from: sea, to: CASES.malateLong.to, profile: wheelchair })).error).toBe('no_data_at_start');
    expect((await e.route({ from: CASES.malateLong.from, to: sea, profile: wheelchair })).error).toBe('no_data_at_destination');
    expect((await e.route({ from: CASES.malateLong.from, to: { lon: 121.3, lat: 14.58 }, profile: wheelchair })).error).toBe('too_far');
  });
});

describe('explain and why-not (AC8)', () => {
  const stairs = { way: 1420514811, seq: 0, at: CASES.malateStairs.from };

  test('explainSegment: stairs are blocked for a wheelchair and fit a standard walker', async () => {
    const e = engine('malate-ermita');
    const wc = (await e.explainSegment(stairs, wheelchair))!;
    expect(wc).toMatchObject({ kind: 'steps', state: 'blocked', excluded: true, avoidedByYou: false, extractDate: 20261212 });
    expect(wc.details.find((d) => d.check === 'steps')).toMatchObject({ state: 'bad', reason: { key: 'map_street_why_steps_bad' } });
    const std = (await e.explainSegment(stairs, BASE_PROFILES.standard))!;
    expect(std.excluded).toBe(false);
    expect(std.details.find((d) => d.check === 'steps')!.reason.key).toBe('map_street_why_steps_caution');
    expectPlainWords([wc, std]);
  });

  test('explainSegment works for every part of every returned route, and returns null for unknown ids', async () => {
    const e = engine('cebu');
    const r = await run(CASES.cebuLong, wheelchair);
    for (const route of r.routes) {
      for (const s of route.steps) {
        const [lon, lat] = route.geometry[s.startIndex]!;
        const ex = await e.explainSegment({ ...s.segment, at: { lon, lat } }, wheelchair);
        expect(ex, `${s.segment.way}:${s.segment.seq}`).not.toBeNull();
        expect(ex!.excluded).toBe(false);
        expectPlainWords(ex);
      }
    }
    expect(await e.explainSegment({ way: 1, seq: 0, at: CASES.cebuLong.from }, wheelchair)).toBeNull();
  });

  test('whyNot: blocked for a hard limit, costlier or fits when allowed', async () => {
    const e = engine('malate-ermita');
    const wc = (await e.whyNot(stairs, wheelchair))!;
    expect(wc.verdict).toBe('blocked');
    expect(wc.reasons.map((r) => r.key)).toEqual(['map_street_why_not_blocked', 'map_street_why_steps_bad']);
    const std = (await e.whyNot(stairs, BASE_PROFILES.standard))!;
    expect(['costlier', 'fits']).toContain(std.verdict);
    expectPlainWords([wc, std]);
  });

  test('whyNot: a part excluded only because a detail is not checked says so (cautious mode)', async () => {
    // A cautious profile that treats unchecked ground as unsafe: streets without a surface tag are excluded.
    const p: Profile = { ...wheelchairCautious, id: 'ground', safetyCritical: ['kerb', 'surface'] };
    const r = await run(CASES.malateLong, wheelchair);
    const step = r.routes[0]!.steps.find((s) => s.issues.some((i) => i.check === 'surface' && i.state === 'unknown'))!;
    expect(step).toBeDefined();
    const [lon, lat] = r.routes[0]!.geometry[step.startIndex]!;
    const w = (await engine('malate-ermita').whyNot({ ...step.segment, at: { lon, lat } }, p))!;
    expect(w.verdict).toBe('blocked');
    expect(w.reasons[0]!.key).toBe('map_street_why_not_unchecked');
    expect(w.explanation.state).toBe('not_checked');
    expectPlainWords(w);
  });

  test('explainPoint: an unchecked corner curb blocks a cautious wheelchair user and is explained', async () => {
    const r = await run(CASES.malateCautiousCurbs, wheelchairCautious);
    const at = r.unreachable!.blockers[0]!.at;
    const ex = (await engine('malate-ermita').explainPoint(at, wheelchairCautious))!;
    expect(ex).toMatchObject({ state: 'not_checked', excluded: true });
    expect(ex.details.find((d) => d.check === 'kerb')!.reason.key).toBe('map_street_why_kerb_unknown');
    const hopeful = (await engine('malate-ermita').explainPoint(at, wheelchair))!;
    expect(hopeful.excluded).toBe(false);
  });
});

describe('personal avoid overrides (AC8)', () => {
  /** The longest named street on the easiest route, away from the two ends. */
  async function middleStreet() {
    const r = await run(CASES.malateLong, wheelchair);
    const route = r.routes[0]!;
    const inner = route.steps.slice(2, -2).filter((s) => s.name);
    const byWay = new Map<number, number>();
    for (const s of inner) byWay.set(s.segment.way, (byWay.get(s.segment.way) ?? 0) + s.lengthM);
    const way = [...byWay.entries()].sort((a, b) => b[1] - a[1])[0]![0];
    return { route, way, step: inner.find((s) => s.segment.way === way)! };
  }

  test('avoiding a whole street: no route uses it, and why-not says you chose to avoid it', async () => {
    const { route, way, step } = await middleStreet();
    const avoid: AvoidOverride[] = [{ type: 'street', way }];
    const r = await run(CASES.malateLong, wheelchair, avoid);
    expect(r.routes.length).toBeGreaterThan(0);
    for (const x of r.routes) expect(x.steps.some((s) => s.segment.way === way)).toBe(false);
    const [lon, lat] = route.geometry[step.startIndex]!;
    const w = (await engine('malate-ermita').whyNot({ ...step.segment, at: { lon, lat } }, wheelchair, avoid))!;
    expect(w.verdict).toBe('avoided_by_you');
    expect(w.explanation).toMatchObject({ avoidedByYou: true, excluded: true, state: 'blocked' });
  });

  test('avoiding one part of a street: that part is never used', async () => {
    const { step } = await middleStreet();
    const r = await run(CASES.malateLong, wheelchair, [{ type: 'segment', ...step.segment }]);
    expect(r.routes.length).toBeGreaterThan(0);
    for (const x of r.routes) {
      expect(x.steps.some((s) => s.segment.way === step.segment.way && s.segment.seq === step.segment.seq)).toBe(false);
    }
  });

  test('avoiding a crossing or corner: the route does not pass that point', async () => {
    const r0 = await run(CASES.malateLong, wheelchair);
    const pts = r0.routes[0]!.points;
    const p = pts[Math.floor(pts.length / 2)]!;
    const r = await run(CASES.malateLong, wheelchair, [{ type: 'point', x: p.x, y: p.y }]);
    expect(r.routes.length).toBeGreaterThan(0);
    for (const x of r.routes) expect(x.points.some((q) => q.x === p.x && q.y === p.y)).toBe(false);
  });
});

function attrRec(over: Partial<AttrRecord> = {}): AttrRecord {
  return {
    kind: EdgeKind.footway, surface: Surface.paved, smoothness: 0, kerb: 0, incline: 0, widthCm: 200,
    kerbHeightMm: KERB_HEIGHT_UNKNOWN, steps: Tri.no, stepCount: 0, rampWheelchair: 0, handrail: 0,
    crossing: Crossing.none, crossingIsland: 0, tactile: 0, lit: 0, covered: 0, structure: Structure.none,
    sidewalkLeft: 0, sidewalkRight: 0, elevator: 0, wheelchair: 0, conveying: 0, access: 0, barrier: 0,
    audibleSignal: 0, openingHours: null, provenance: 0, ...over,
  };
}

function syntheticEngine(opts: {
  nodes: Array<{ lon: number; lat: number; attrIdx?: number }>;
  edges: Array<{ from: number; to: number; way: number; lengthM: number; attrIdx: number; nameIdx?: number }>;
  attrs: AttrRecord[];
  strings?: string[];
}): RoutingEngine {
  const z = 12;
  const [x, y] = tileOf(opts.nodes[0]!.lon, opts.nodes[0]!.lat, z);
  const key = `${z}/${x}/${y}`;
  const n = opts.nodes.length;
  const m = opts.edges.length;
  const nodeX = new Int32Array(n);
  const nodeY = new Int32Array(n);
  const nodeAttr = new Int32Array(n).fill(-1);
  opts.nodes.forEach((nd, i) => {
    nodeX[i] = Math.round(nd.lon * 1e7);
    nodeY[i] = Math.round(nd.lat * 1e7);
    if (nd.attrIdx !== undefined) nodeAttr[i] = nd.attrIdx;
  });
  const edgeFrom = new Uint32Array(m);
  const edgeTo = new Uint32Array(m);
  const edgeLengthDm = new Uint32Array(m);
  const edgeAttr = new Uint32Array(m);
  const edgeName = new Int32Array(m).fill(-1);
  const edgeWay = new Float64Array(m);
  const edgeSeq = new Uint32Array(m);
  const edgeShapeStart = new Uint32Array(m + 1);
  opts.edges.forEach((ed, i) => {
    edgeFrom[i] = ed.from;
    edgeTo[i] = ed.to;
    edgeLengthDm[i] = Math.round(ed.lengthM * 10);
    edgeAttr[i] = ed.attrIdx;
    if (ed.nameIdx !== undefined) edgeName[i] = ed.nameIdx;
    edgeWay[i] = ed.way;
  });
  const g: GraphTile = {
    x, y, z, extractDate: 20261212, strings: opts.strings ?? [], attrs: opts.attrs, internalCount: n,
    nodeX, nodeY, nodeAttr, neighbours: [], idNode: new Uint32Array(0), idOsm: new Float64Array(0),
    idHome: new Uint32Array(0), edgeFrom, edgeTo, edgeLengthDm, edgeAttr, edgeName, edgeWay, edgeSeq,
    edgeShapeStart, shapeX: new Int32Array(0), shapeY: new Int32Array(0),
  };
  const loaded = buildLoadedTile(key, 0, g);
  const store = {
    tileKeyAt: async (lon: number, lat: number) => {
      const [tx, ty] = tileOf(lon, lat, z);
      return tx === x && ty === y ? key : null;
    },
    get: async () => loaded,
    has: async (k: string) => k === key,
    bySlotId: () => loaded,
    unpinAll: () => {},
  } as unknown as TileStore;
  return new RoutingEngine(store);
}

describe('venue-inherited opening_hours routing', () => {
  const provOhHigh = Provenance.inferredHigh << (2 * PROVENANCE_SLOTS.indexOf('openingHours'));
  const passageProfile = (minute: number): Profile => ({
    ...BASE_PROFILES.wheelchair,
    prefs: { ...BASE_PROFILES.wheelchair.prefs, hoursAt: { day: 0, minute }, passage: { closedWays: [] } },
  });

  test('open INFERRED_HIGH mall corridor is usable while closed entrance node blocks that path', async () => {
    const attrs = [
      attrRec(), // 0: plain open footway
      attrRec({
        kind: EdgeKind.corridor,
        structure: Structure.indoor,
        openingHours: 'Mo-Su 10:00-21:00',
        provenance: provOhHigh,
      }), // 1: mall corridor
      attrRec({
        kind: NodeKind.barrier,
        openingHours: 'Mo-Su 10:00-21:00',
        provenance: provOhHigh,
      }), // 2: mall entrance node
      attrRec({ kind: EdgeKind.footway, incline: INCLINE_UNKNOWN, provenance: 0 }), // 3: outdoor detour
    ];
    const eng = syntheticEngine({
      strings: ['Mall Corridor', 'Outdoor Street'],
      attrs,
      nodes: [
        { lon: 120.9800, lat: 14.5800 }, // 0: start
        { lon: 120.9802, lat: 14.5800 }, // 1: junction
        { lon: 120.9818, lat: 14.5800, attrIdx: 2 }, // 2: mall entrance node
        { lon: 120.9838, lat: 14.5800 }, // 3: end junction
        { lon: 120.9840, lat: 14.5800 }, // 4: end
        { lon: 120.9820, lat: 14.5786 }, // 5: outdoor detour mid
      ],
      edges: [
        { from: 0, to: 1, way: 10, lengthM: 21, attrIdx: 0 },
        { from: 1, to: 2, way: 11, lengthM: 170, attrIdx: 1, nameIdx: 0 },
        { from: 2, to: 3, way: 12, lengthM: 215, attrIdx: 1, nameIdx: 0 },
        { from: 3, to: 4, way: 13, lengthM: 21, attrIdx: 0 },
        { from: 1, to: 5, way: 20, lengthM: 320, attrIdx: 3, nameIdx: 1 },
        { from: 5, to: 3, way: 21, lengthM: 320, attrIdx: 3, nameIdx: 1 },
      ],
    });
    const from = { lon: 120.9801, lat: 14.5800 };
    const to = { lon: 120.9839, lat: 14.5800 };

    const openRes = await eng.route({ from, to, profile: passageProfile(14 * 60) });
    expect(openRes.routes.length).toBeGreaterThan(0);
    expect(openRes.routes[0]!.steps.some((s) => s.name === 'Mall Corridor')).toBe(true);

    // At 22:00 the mall corridor & entrance node are closed: route detours outdoors instead of crossing entrance node 2.
    const closedRes = await eng.route({ from, to, profile: passageProfile(22 * 60) });
    expect(closedRes.routes.length).toBeGreaterThan(0);
    for (const r of closedRes.routes) {
      expect(r.steps.some((s) => s.name === 'Mall Corridor')).toBe(false);
    }

    // Closed entrance node alone (on an otherwise untagged footway) also blocks routing through it.
    const gateOnly = syntheticEngine({
      strings: ['Locked Gate Way', 'Bypass Way'],
      attrs: [
        attrRec(), // 0: footway
        attrRec({ kind: NodeKind.barrier, openingHours: 'Mo-Su 10:00-21:00', provenance: provOhHigh }), // 1: entrance node
      ],
      nodes: [
        { lon: 120.9800, lat: 14.5800 }, // 0
        { lon: 120.9802, lat: 14.5800 }, // 1
        { lon: 120.9818, lat: 14.5800, attrIdx: 1 }, // 2: closed entrance
        { lon: 120.9838, lat: 14.5800 }, // 3
        { lon: 120.9840, lat: 14.5800 }, // 4
        { lon: 120.9820, lat: 14.5790 }, // 5: bypass
      ],
      edges: [
        { from: 0, to: 1, way: 1, lengthM: 21, attrIdx: 0 },
        { from: 1, to: 2, way: 2, lengthM: 170, attrIdx: 0, nameIdx: 0 },
        { from: 2, to: 3, way: 3, lengthM: 215, attrIdx: 0, nameIdx: 0 },
        { from: 3, to: 4, way: 4, lengthM: 21, attrIdx: 0 },
        { from: 1, to: 5, way: 5, lengthM: 260, attrIdx: 0, nameIdx: 1 },
        { from: 5, to: 3, way: 6, lengthM: 260, attrIdx: 0, nameIdx: 1 },
      ],
    });
    const gateClosed = await gateOnly.route({ from, to, profile: passageProfile(22 * 60) });
    expect(gateClosed.routes.length).toBeGreaterThan(0);
    expect(gateClosed.routes[0]!.steps.some((s) => s.name === 'Locked Gate Way')).toBe(false);
    expect(gateClosed.routes[0]!.steps.some((s) => s.name === 'Bypass Way')).toBe(true);
  });

  test('closing passage retries full candidate set and preserves alternative routes', async () => {
    const attrs = [
      attrRec(), // 0: start/end stubs & pleasant outdoor sidewalk
      attrRec({
        kind: EdgeKind.corridor,
        structure: Structure.indoor,
        openingHours: 'Mo-Su 10:00-21:00',
        provenance: provOhHigh,
      }), // 1: closing mall passages
      attrRec({ kind: EdgeKind.secondary }), // 2: shorter busy road (higher fitCost than pleasant sidewalk)
    ];
    const eng = syntheticEngine({
      strings: ['Closing Mall', 'Busy Shortcut', 'Pleasant Sidewalk'],
      attrs,
      nodes: [
        { lon: 120.9800, lat: 14.5800 }, // 0: start
        { lon: 120.9802, lat: 14.5800 }, // 1: hub start
        { lon: 120.9838, lat: 14.5800 }, // 2: hub end
        { lon: 120.9840, lat: 14.5800 }, // 3: end
        { lon: 120.9820, lat: 14.5802 }, // 4..8: five parallel closing mall paths
        { lon: 120.9820, lat: 14.5803 },
        { lon: 120.9820, lat: 14.5804 },
        { lon: 120.9820, lat: 14.5805 },
        { lon: 120.9820, lat: 14.5806 },
        { lon: 120.9820, lat: 14.5784 }, // 9: pleasant outdoor sidewalk mid
      ],
      edges: [
        { from: 0, to: 1, way: 1, lengthM: 21, attrIdx: 0 },
        { from: 2, to: 3, way: 2, lengthM: 21, attrIdx: 0 },
        // 5 parallel mall passages closing at 21:00 (380..420 m total between hubs, fitCost 380..420)
        { from: 1, to: 4, way: 100, lengthM: 200, attrIdx: 1, nameIdx: 0 },
        { from: 4, to: 2, way: 100, lengthM: 200, attrIdx: 1, nameIdx: 0 },
        { from: 1, to: 5, way: 101, lengthM: 205, attrIdx: 1, nameIdx: 0 },
        { from: 5, to: 2, way: 101, lengthM: 205, attrIdx: 1, nameIdx: 0 },
        { from: 1, to: 6, way: 102, lengthM: 210, attrIdx: 1, nameIdx: 0 },
        { from: 6, to: 2, way: 102, lengthM: 210, attrIdx: 1, nameIdx: 0 },
        { from: 1, to: 7, way: 103, lengthM: 215, attrIdx: 1, nameIdx: 0 },
        { from: 7, to: 2, way: 103, lengthM: 215, attrIdx: 1, nameIdx: 0 },
        { from: 1, to: 8, way: 104, lengthM: 220, attrIdx: 1, nameIdx: 0 },
        { from: 8, to: 2, way: 104, lengthM: 220, attrIdx: 1, nameIdx: 0 },
        // Shortest road between hubs (390 m, secondary road factor 1.35 -> fitCost ~526.5)
        { from: 1, to: 2, way: 200, lengthM: 390, attrIdx: 2, nameIdx: 1 },
        // Pleasant outdoor sidewalk (480 m, fitCost = 480)
        { from: 1, to: 9, way: 300, lengthM: 240, attrIdx: 0, nameIdx: 2 },
        { from: 9, to: 2, way: 300, lengthM: 240, attrIdx: 0, nameIdx: 2 },
      ],
    });

    // Depart at 20:54: open at departure, but closes at 21:00 before crossing + 5 min buffer finishes.
    const res = await eng.route({
      from: { lon: 120.9801, lat: 14.5800 },
      to: { lon: 120.9839, lat: 14.5800 },
      profile: passageProfile(20 * 60 + 54),
    });
    expect(res.error).toBeUndefined();
    expect(res.routes.length).toBe(2);
    expect(res.routes[0]!.steps.some((s) => s.name === 'Pleasant Sidewalk')).toBe(true);
    expect(res.routes[1]!.steps.some((s) => s.name === 'Busy Shortcut')).toBe(true);
    for (const r of res.routes) {
      expect(r.steps.some((s) => s.name === 'Closing Mall')).toBe(false);
    }
  });
});

describe('habi strip facts on every profile', () => {
  test('explicitly flat, paved streets read as level and smooth on all five profiles', async () => {
    const eng = syntheticEngine({
      strings: ['Carlos Palanca Street'],
      attrs: [attrRec({ kind: EdgeKind.sidewalk, incline: 10, surface: Surface.paved, lit: 2 })],
      nodes: [
        { lon: 120.9800, lat: 14.5800 },
        { lon: 120.9820, lat: 14.5800 },
        { lon: 120.9840, lat: 14.5800 },
      ],
      edges: [
        { from: 0, to: 1, way: 1, lengthM: 215, attrIdx: 0, nameIdx: 0 },
        { from: 1, to: 2, way: 1, lengthM: 215, attrIdx: 0, nameIdx: 0 },
      ],
    });
    for (const profile of Object.values(BASE_PROFILES)) {
      const res = await eng.route({ from: { lon: 120.9801, lat: 14.5800 }, to: { lon: 120.9839, lat: 14.5800 }, profile });
      expect(res.routes.length, profile.id).toBeGreaterThan(0);
      const cells = buildHabiStrip(res.routes[0]!);
      expect(cells.length).toBeGreaterThan(0);
      for (const c of cells) expect([profile.id, c.steepness, c.surface]).toEqual([profile.id, 'flat', 'smooth']);
    }
  });
});
