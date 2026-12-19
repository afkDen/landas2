/**
 * Reported problems in the router (SPEC AC15): the report → closure / cost / warning mapping per profile, expiry, and
 * routes on the real Malate–Ermita graph fixture never using a street a confirmed report closes for the walker.
 */
import { fileURLToPath } from 'node:url';
import { describe, expect, test, vi } from 'vitest';
import { RoutingEngine } from '../routing/engine';
import { distE7, toE7 } from '../routing/geo';
import { BASE_PROFILES } from '../routing/profiles';
import { FileTileSource } from '../routing/testing/file-source';
import { TileStore } from '../routing/tiles';
import type { BaseProfileId, LngLat, Profile, Route } from '../routing/types';
import { HAZARDS, LIFESPAN_H, type Hazard } from '../reports/rules';
import { applyModes, resolveModes, routeConditions } from './modes';
import {
  AVOID_EXTRA_M, REPORT_RADIUS_M, effectFor, fromAnswer, mergeReports, reportAvoids, reportsAlong, stillLive,
  type KnownReport,
} from './reports';

vi.setConfig({ testTimeout: 60_000 });

const NOW = Date.parse('2026-12-14T12:00:00+08:00');
const HOUR = 3_600_000;
const night = (p: Profile): Profile => ({ ...p, prefs: { ...p.prefs, night: true } });

function report(hazard: Hazard, over: Partial<KnownReport> = {}): KnownReport {
  const lasting = hazard === 'broken_surface' || hazard === 'no_curb_ramp';
  return { id: `r-${hazard}`, hazard, lasting, confirmed: true, lon: 120.985, lat: 14.578, seenAt: NOW, ...over };
}

describe('what a report means for each profile', () => {
  const effect = (h: Hazard, id: BaseProfileId, confirmed = true) => effectFor(report(h, { confirmed }), BASE_PROFILES[id]);

  test('confirmed blocking reports close the way for the profiles they stop', () => {
    expect(effect('blocked_sidewalk', 'wheelchair')).toBe('closed');
    expect(effect('blocked_sidewalk', 'blind_low_vision')).toBe('closed');
    expect(effect('no_curb_ramp', 'wheelchair')).toBe('closed');
    expect(effect('broken_surface', 'wheelchair')).toBe('closed');
    expect(effect('construction', 'wheelchair')).toBe('closed');
    for (const id of Object.keys(BASE_PROFILES) as BaseProfileId[]) expect(effect('flooding', id)).toBe('closed');
  });

  test('the same reports only cost or warn for profiles they do not stop', () => {
    expect(effect('blocked_sidewalk', 'cane_senior')).toBe('avoid');
    expect(effect('blocked_sidewalk', 'standard')).toBe('warn');
    expect(effect('broken_surface', 'standard')).toBe('warn');
    expect(effect('no_curb_ramp', 'standard')).toBe('none');
  });

  test('a report nobody confirmed yet never closes a street: it steps down one level', () => {
    expect(effect('blocked_sidewalk', 'wheelchair', false)).toBe('avoid');
    expect(effect('flooding', 'standard', false)).toBe('avoid');
    expect(effect('blocked_sidewalk', 'cane_senior', false)).toBe('warn');
    expect(effect('no_curb_ramp', 'standard', false)).toBe('none');
    for (const h of HAZARDS) for (const id of Object.keys(BASE_PROFILES) as BaseProfileId[]) {
      expect(effect(h, id, false)).not.toBe('closed');
    }
  });

  test('a street light out matters only at night', () => {
    expect(effectFor(report('light_out'), BASE_PROFILES.ligtas_night)).toBe(BASE_PROFILES.ligtas_night.prefs.night ? 'avoid' : 'none');
    expect(effectFor(report('light_out'), BASE_PROFILES.standard)).toBe('none');
    expect(effectFor(report('light_out'), night(BASE_PROFILES.standard))).toBe('warn');
    expect(effectFor(report('light_out'), night(BASE_PROFILES.ligtas_night))).toBe('avoid');
  });

  test('a custom profile with a curb limit needs ramps whatever its base', () => {
    const p = BASE_PROFILES.cane_senior;
    const custom: Profile = { ...p, limits: { ...p.limits, maxKerbMm: { ...p.limits.maxKerbMm, value: 20 } } };
    expect(effectFor(report('no_curb_ramp'), custom)).toBe('closed');
  });

  test('closures and costs carry the kind, the place and the radius', () => {
    const avoid = reportAvoids([report('blocked_sidewalk'), report('blocked_sidewalk', { id: 'b', confirmed: false }), report('no_curb_ramp')], BASE_PROFILES.wheelchair);
    expect(avoid).toEqual([
      { type: 'closure', cause: 'report', hazard: 'blocked_sidewalk', x: toE7(120.985), y: toE7(14.578), radiusM: REPORT_RADIUS_M.blocked_sidewalk },
      { type: 'penalty', cause: 'report', hazard: 'blocked_sidewalk', x: toE7(120.985), y: toE7(14.578), radiusM: REPORT_RADIUS_M.blocked_sidewalk, extraM: AVOID_EXTRA_M },
      { type: 'closure', cause: 'report', hazard: 'no_curb_ramp', x: toE7(120.985), y: toE7(14.578), radiusM: REPORT_RADIUS_M.no_curb_ramp },
    ]);
    // Reports that only warn never reach the router.
    expect(reportAvoids([report('broken_surface')], BASE_PROFILES.standard)).toEqual([]);
  });

  test('the snapped public place stays inside every radius (0.0002° grid moves a pin at most ~16 m)', () => {
    const worst = distE7(0, 0, toE7(0.0001), toE7(0.0001));
    for (const h of HAZARDS) expect(REPORT_RADIUS_M[h]).toBeGreaterThan(worst);
  });
});

describe('expiry and the server answer', () => {
  test('a temporary report leaves one lifespan after the server last listed it; a lasting one stays', () => {
    for (const h of ['blocked_sidewalk', 'flooding', 'construction', 'light_out'] as const) {
      const r = report(h);
      expect(stillLive(r, NOW + LIFESPAN_H[h] * HOUR - 1)).toBe(true);
      expect(stillLive(r, NOW + LIFESPAN_H[h] * HOUR)).toBe(false);
    }
    expect(stillLive(report('no_curb_ramp'), NOW + 400 * 24 * HOUR)).toBe(true);
  });

  test('merging drops expired reports and keeps the freshest copy of a report two cells list', () => {
    const old = report('flooding', { id: 'x', seenAt: NOW - 4 * HOUR });
    const a = report('blocked_sidewalk', { id: 'y', seenAt: NOW - HOUR, confirmed: false });
    const b = report('blocked_sidewalk', { id: 'y', seenAt: NOW, confirmed: true });
    expect(mergeReports([[old, a], [b]], NOW)).toEqual([b]);
  });

  test('the answer is checked: unknown kinds and broken entries are dropped', () => {
    const list = fromAnswer([
      { id: '1', hazard: 'construction', lasting: false, confirmed: true, lon: 121, lat: 14.5 },
      { id: '2', hazard: 'sinkhole', lasting: false, confirmed: true, lon: 121, lat: 14.5 },
      { id: '3', hazard: 'flooding', lon: 'x', lat: 14.5 },
      null,
    ], NOW);
    expect(list).toEqual([{ id: '1', hazard: 'construction', lasting: false, confirmed: true, lon: 121, lat: 14.5, seenAt: NOW }]);
    expect(fromAnswer({ not: 'a list' }, NOW)).toEqual([]);
  });

  test('route conditions take the reports from the modes, with the night preference applied', () => {
    const modes = { ...resolveModes({ now: new Date(NOW), place: { lat: 14.58, lon: 120.98 }, weather: null, manual: { night: { on: true, until: NOW + HOUR }, rain: null } }), reports: [report('light_out')] };
    const c = routeConditions(BASE_PROFILES.standard, modes, new Date(NOW));
    expect(applyModes(BASE_PROFILES.standard, modes, new Date(NOW)).prefs.night).toBe(true);
    // Standard at night: warned only, so nothing for the router.
    expect(c.avoid).toEqual([]);
    const l = routeConditions(BASE_PROFILES.ligtas_night, modes, new Date(NOW));
    expect(l.avoid.map((a) => a.type)).toEqual(['penalty']);
  });
});

// ---- on the real graph ----
const FIXTURE = fileURLToPath(new URL('../../tests/fixtures/routing/malate-ermita', import.meta.url));
const engine = new RoutingEngine(new TileStore(new FileTileSource(FIXTURE)));
const FROM: LngLat = { lon: 120.98859, lat: 14.57679 };
const TO: LngLat = { lon: 120.98059, lat: 14.58205 };

function closest(r: Route, at: LngLat): number {
  const x = toE7(at.lon), y = toE7(at.lat);
  return Math.min(...r.geometry.map(([lon, lat]) => distE7(toE7(lon), toE7(lat), x, y)));
}
const middle = (r: Route): LngLat => {
  const [lon, lat] = r.geometry[Math.floor(r.geometry.length / 2)]!;
  return { lon, lat };
};

describe('routes and reports on the real graph', () => {
  test.each(['wheelchair', 'blind_low_vision'] as const)('%s never walks through a confirmed blocked sidewalk', async (id) => {
    const profile = BASE_PROFILES[id];
    const usual = (await engine.route({ from: FROM, to: TO, profile })).routes[0]!;
    const at = middle(usual);
    const blocked = report('blocked_sidewalk', at);
    const after = await engine.route({ from: FROM, to: TO, profile, avoid: reportAvoids([blocked], profile) });
    expect(after.routes.length).toBeGreaterThan(0);
    for (const r of after.routes) {
      expect(closest(r, at)).toBeGreaterThan(REPORT_RADIUS_M.blocked_sidewalk - 1);
      expect(r.steps.every((s) => s.issues.every((i) => i.check !== 'reported'))).toBe(true);
      // It is a closure, so the warnings list sees nothing on the way.
      expect(reportsAlong(r.geometry, [blocked], profile)).toEqual([]);
    }
  });

  test('the same report on a standard walker\'s way only warns, in walking order', async () => {
    const profile = BASE_PROFILES.standard;
    const usual = (await engine.route({ from: FROM, to: TO, profile })).routes[0]!;
    const at = middle(usual);
    const blocked = report('blocked_sidewalk', at);
    const startish = report('broken_surface', { id: 'early', ...{ lon: usual.geometry[1]![0], lat: usual.geometry[1]![1] } });
    expect(reportAvoids([blocked], profile)).toEqual([]);
    const along = reportsAlong(usual.geometry, [blocked, startish], profile);
    expect(along.map((a) => a.report.id)).toEqual(['early', blocked.id]);
    expect(along.every((a) => a.effect === 'warn')).toBe(true);
    expect(along[1]!.atM).toBeGreaterThan(along[0]!.atM);
  });

  test('an unconfirmed report is a cost, not a wall: the route goes around it only when it can', async () => {
    const profile = BASE_PROFILES.wheelchair;
    const usual = (await engine.route({ from: FROM, to: TO, profile })).routes[0]!;
    const at = middle(usual);
    const r = report('blocked_sidewalk', { ...at, confirmed: false });
    const avoid = reportAvoids([r], profile);
    expect(avoid[0]?.type).toBe('penalty');
    const after = await engine.route({ from: FROM, to: TO, profile, avoid });
    expect(after.routes.length).toBeGreaterThan(0);
    // The best route avoids it here (a detour exists); the street itself is still allowed.
    expect(closest(after.routes[0]!, at)).toBeGreaterThan(REPORT_RADIUS_M.blocked_sidewalk - 1);
    const step = [...usual.steps].reverse().find((s) => s.startIndex <= Math.floor(usual.geometry.length / 2))!;
    const why = await engine.whyNot({ ...step.segment, at }, profile, avoid);
    expect(why?.verdict).not.toBe('blocked');
  });

  test('a confirmed report at the destination is an honest "no route" that names it', async () => {
    const profile = BASE_PROFILES.wheelchair;
    const result = await engine.route({ from: FROM, to: TO, profile, avoid: reportAvoids([report('construction', TO)], profile) });
    expect(result.routes).toEqual([]);
    expect(result.unreachable?.reasons.map((r) => r.key).join()).toMatch(/plan_no_route_block_reported/);
  });

  test('"Why not this way?" on the closed street names the report', async () => {
    const profile = BASE_PROFILES.wheelchair;
    const usual = (await engine.route({ from: FROM, to: TO, profile })).routes[0]!;
    const mid = Math.floor(usual.geometry.length / 2);
    const at = middle(usual);
    const step = [...usual.steps].reverse().find((s) => s.startIndex <= mid)!;
    const why = await engine.whyNot({ ...step.segment, at }, profile, reportAvoids([report('no_curb_ramp', at)], profile));
    expect(why?.verdict).toBe('blocked');
    expect(why?.reasons.map((r) => r.key)).toContain('map_street_why_reported_bad');
  });
});
