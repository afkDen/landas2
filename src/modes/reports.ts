/**
 * Problems people reported (SPEC AC15), as the map, the router and the guidance screen use them. Pure functions; the
 * browser store (store.ts) feeds them the GET /api/reports answers for the coarse cells the walker looks at.
 *
 * What a report does depends on its kind, on the walker's profile and on whether others confirmed it
 * (docs/DECISIONS.md "Reports in routes"):
 * - closed: the router never uses a street within the report's radius for this profile (like a reported flood);
 * - avoid:  the router goes around it when the detour is short (a cost, never a closure), and the plan warns;
 * - warn:   the plan and the guidance screen say it in plain words; routing is unchanged;
 * - none:   it does not concern this walker (a missing curb ramp for someone walking without a mobility aid).
 * A report nobody has confirmed yet steps down one level (closed to avoid, avoid to warn), so one new account cannot
 * close a street. No report never means "safe": the app only ever speaks about reports that exist.
 *
 * Expiry: the public answer carries no times (R7). A temporary report is live for at most one lifespan
 * (rules.ts LIFESPAN_H) after the moment the server last said it was live, so a report the walker can no longer
 * refresh (offline) drops off on its own, and a refresh drops anything the server no longer lists.
 */
import { distE7, M_PER_E7, projectOnPolyline, toE7 } from '../routing/geo';
import type { AvoidOverride, BaseProfileId, Profile } from '../routing/types';
import { isHazard, isPermanent, lifespanMs, type Hazard } from '../reports/rules';

/** One live report as GET /api/reports lists it (server/reports/routes.ts PublicReport). */
export interface PublicReport {
  id: string;
  hazard: string;
  lasting: boolean;
  confirmed: boolean;
  lon: number;
  lat: number;
}

/** A report this phone knows about, with the moment the server last listed it as live (epoch ms, never shown). */
export interface KnownReport {
  id: string;
  hazard: Hazard;
  lasting: boolean;
  confirmed: boolean;
  lon: number;
  lat: number;
  seenAt: number;
}

export type Effect = 'closed' | 'avoid' | 'warn' | 'none';

/** How far a report reaches along the streets, metres. The public place is snapped to a 0.0002° grid (≤ 16 m off). */
export const REPORT_RADIUS_M: Readonly<Record<Hazard, number>> = {
  flooding: 40,
  construction: 40,
  blocked_sidewalk: 25,
  light_out: 30,
  broken_surface: 20,
  no_curb_ramp: 20,
};
/** What "avoid" costs: a street near the problem counts as this many metres longer. */
export const AVOID_EXTRA_M = 250;
/** A report this close to the route's line is "on this way" for the plan and the guidance warnings. */
export const ON_ROUTE_SLACK_M = 10;
/** Reports older than this (the phone could not refresh them) are shown as "may be out of date". */
export const REPORTS_STALE_MS = 30 * 60_000;

/**
 * The effect of a confirmed report, by kind and base profile. Light out matters only at night (see effectFor).
 * Wheelchair covers strollers and walkers on wheels; Cane & Senior covers people who tire or trip easily; Blind & Low
 * Vision covers people who cannot see a hole or a detour into the road in time.
 */
const CONFIRMED: Readonly<Record<Hazard, Readonly<Record<BaseProfileId, Effect>>>> = {
  flooding: { wheelchair: 'closed', cane_senior: 'closed', blind_low_vision: 'closed', ligtas_night: 'closed', standard: 'closed' },
  blocked_sidewalk: { wheelchair: 'closed', cane_senior: 'avoid', blind_low_vision: 'closed', ligtas_night: 'avoid', standard: 'warn' },
  construction: { wheelchair: 'closed', cane_senior: 'avoid', blind_low_vision: 'closed', ligtas_night: 'avoid', standard: 'avoid' },
  broken_surface: { wheelchair: 'closed', cane_senior: 'avoid', blind_low_vision: 'avoid', ligtas_night: 'warn', standard: 'warn' },
  no_curb_ramp: { wheelchair: 'closed', cane_senior: 'avoid', blind_low_vision: 'warn', ligtas_night: 'none', standard: 'none' },
  light_out: { wheelchair: 'warn', cane_senior: 'warn', blind_low_vision: 'warn', ligtas_night: 'avoid', standard: 'warn' },
};

const STEP_DOWN: Readonly<Record<Effect, Effect>> = { closed: 'avoid', avoid: 'warn', warn: 'warn', none: 'none' };

/** What one report means for this walker right now. `night` is the profile's night preference under the modes. */
export function effectFor(r: Pick<KnownReport, 'hazard' | 'confirmed'>, profile: Profile): Effect {
  if (r.hazard === 'light_out' && !profile.prefs.night) return 'none';
  let effect = CONFIRMED[r.hazard][profile.base];
  // A custom profile with a curb limit needs ramps whatever its base.
  if (r.hazard === 'no_curb_ramp' && profile.limits.maxKerbMm.value !== null) effect = 'closed';
  return r.confirmed ? effect : STEP_DOWN[effect];
}

/** Still live at `now`: lasting conditions until the server stops listing them, temporary ones for one lifespan. */
export function stillLive(r: Pick<KnownReport, 'hazard' | 'lasting' | 'seenAt'>, now: number): boolean {
  if (r.lasting || isPermanent(r.hazard)) return true;
  return now < r.seenAt + lifespanMs(r.hazard);
}

/** The server's list, checked and stamped with when it was received. Unknown kinds are dropped (newer server). */
export function fromAnswer(list: unknown, seenAt: number): KnownReport[] {
  if (!Array.isArray(list)) return [];
  const out: KnownReport[] = [];
  for (const r of list as Partial<PublicReport>[]) {
    if (!r || typeof r.id !== 'string' || !isHazard(r.hazard)) continue;
    if (!Number.isFinite(r.lon) || !Number.isFinite(r.lat)) continue;
    out.push({
      id: r.id, hazard: r.hazard, lasting: r.lasting === true, confirmed: r.confirmed === true,
      lon: r.lon as number, lat: r.lat as number, seenAt,
    });
  }
  return out;
}

/** One report per id (the same report can come from two neighbouring cells), the most recently seen kept. */
export function mergeReports(lists: readonly (readonly KnownReport[])[], now: number): KnownReport[] {
  const byId = new Map<string, KnownReport>();
  for (const list of lists) {
    for (const r of list) {
      if (!stillLive(r, now)) continue;
      const have = byId.get(r.id);
      if (!have || have.seenAt < r.seenAt) byId.set(r.id, r);
    }
  }
  return [...byId.values()].sort((a, b) => a.id.localeCompare(b.id));
}

/**
 * The router's view of the reports for this profile: closures and costs. Floods closed here duplicate the
 * /api/weather flood list on purpose (the two lists snap differently); the router treats duplicates as one.
 */
export function reportAvoids(reports: readonly KnownReport[], profile: Profile): AvoidOverride[] {
  const out: AvoidOverride[] = [];
  for (const r of reports) {
    const effect = effectFor(r, profile);
    const at = { x: toE7(r.lon), y: toE7(r.lat), radiusM: REPORT_RADIUS_M[r.hazard] };
    if (effect === 'closed') out.push({ type: 'closure', cause: 'report', hazard: r.hazard, ...at });
    else if (effect === 'avoid') out.push({ type: 'penalty', cause: 'report', hazard: r.hazard, ...at, extraM: AVOID_EXTRA_M });
  }
  return out;
}

export interface ReportOnRoute {
  report: KnownReport;
  effect: Effect;
  /** Metres from the start of the route to the closest point to the report. */
  atM: number;
  /** Index of the route geometry vertex just before that point. */
  index: number;
}

/**
 * The reports that concern this walker on a route's line, in walking order: the plan's and guidance's warnings.
 * Closed reports are included too (a route that has to start or end inside one still gets an honest warning).
 */
export function reportsAlong(geometry: ReadonlyArray<readonly [number, number]>, reports: readonly KnownReport[], profile: Profile): ReportOnRoute[] {
  if (geometry.length === 0) return [];
  const flat: number[] = [];
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [lon, lat] of geometry) {
    const x = toE7(lon), y = toE7(lat);
    flat.push(x, y);
    minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  if (flat.length === 2) flat.push(flat[0] as number, flat[1] as number);
  const out: ReportOnRoute[] = [];
  for (const report of reports) {
    const effect = effectFor(report, profile);
    if (effect === 'none') continue;
    const reach = REPORT_RADIUS_M[report.hazard] + ON_ROUTE_SLACK_M;
    const x = toE7(report.lon), y = toE7(report.lat);
    const box = reach / M_PER_E7 / 0.9;
    if (x < minX - box || x > maxX + box || y < minY - box || y > maxY + box) continue;
    const p = projectOnPolyline(x, y, flat);
    if (p.dist > reach) continue;
    out.push({ report, effect, atM: p.along, index: vertexBefore(flat, p.along) });
  }
  return out.sort((a, b) => a.atM - b.atM);
}

function vertexBefore(flat: number[], along: number): number {
  let acc = 0;
  for (let i = 0; i + 3 < flat.length; i += 2) {
    const seg = distE7(flat[i] as number, flat[i + 1] as number, flat[i + 2] as number, flat[i + 3] as number);
    if (acc + seg >= along) return i / 2;
    acc += seg;
  }
  return Math.max(0, flat.length / 2 - 1);
}

/** The reports a walker sees on the map: everything live, whatever the profile (the summary says who it affects). */
export function visibleReports(reports: readonly KnownReport[], now: number): KnownReport[] {
  return reports.filter((r) => stillLive(r, now));
}
