/**
 * The cost model: what one part of a street (edge) or one point (vertex) means for a profile, in three states
 * (ARCHITECTURE §4.2, SPEC AC6). Pure functions of an attribute record; the engine evaluates each distinct record of
 * a tile once per profile and caches the result in typed arrays.
 *
 * Rules (each documented in docs/DECISIONS.md, routing):
 * - Only a *known* value can block a hard limit. An inferred value (provenance 1–3) is never known-ok and never
 *   known-bad: it is "unknown".
 * - Steps: only explicit steps (`highway=steps`, or `steps=yes`) are known-bad. Every other way carries the
 *   pipeline's inferred "no steps" (I1): state unknown, normally marked quiet (not costed or listed on its own, because OSM
 *   maps steps as their own ways), and never counted as a fit.
 * - In cautious mode an unknown on one of the profile's `safetyCritical` checks blocks; elsewhere unknowns cost.
 * - All factors are >= 1 and all additions >= 0, so straight-line distance stays an admissible A* heuristic.
 */
import {
  Access, Barrier, Crossing, EdgeKind, INCLINE_DOWN, INCLINE_UNKNOWN, INCLINE_UP, INCLINE_YES, KERB_HEIGHT_UNKNOWN,
  Kerb, Lit, NodeKind, Provenance, Sidewalk, Smoothness, Surface, Tri, Wheelchair, provenanceOf, type AttrRecord,
  Covered, Structure,
} from './graph-format';
import { isOpenAt } from '../modes/opening-hours';
import type { BarrierName, CheckId, GroundFacts, Issue, Profile } from './types';

export interface Assessment {
  blocked: boolean;
  /** Blocked only because of an unknown in cautious mode. */
  blockedByUnknown: boolean;
  /** Cost per metre (>= 1). */
  factor: number;
  /** Fixed extra cost, metres (>= 0). */
  add: number;
  issues: Issue[];
}

const EDGE_KIND_NAMES = Object.fromEntries(Object.entries(EdgeKind).map(([k, v]) => [v, k])) as Record<number, string>;
const NODE_KIND_NAMES = Object.fromEntries(Object.entries(NodeKind).map(([k, v]) => [v, k])) as Record<number, string>;
export const edgeKindName = (k: number): string => EDGE_KIND_NAMES[k] ?? 'path';
/** The kinds a walker would call by name; anything else stays a plain barrier. */
const BARRIER_NAMES: readonly BarrierName[] = ['gate', 'bollard', 'turnstile', 'stile', 'cycle_barrier'];
export const barrierName = (b: number) => BARRIER_NAMES.find((name) => Barrier[name] === b);
export const nodeKindName = (k: number): string => NODE_KIND_NAMES[k] ?? 'point';

/** Busy roads without a known sidewalk cost more per metre (scaled by prefs.roadWeight). */
const ROAD_FACTOR: Record<number, number> = {
  [EdgeKind.living_street]: 0, [EdgeKind.residential]: 0.05, [EdgeKind.service]: 0.1, [EdgeKind.track]: 0.15,
  [EdgeKind.unclassified]: 0.1, [EdgeKind.tertiary]: 0.2, [EdgeKind.secondary]: 0.35, [EdgeKind.primary]: 0.5,
  [EdgeKind.trunk]: 0.7, [EdgeKind.motorway]: 1.2, [EdgeKind.other]: 0.2, [EdgeKind.cycleway]: 0.1,
};
/** At night, quiet minor ways cost more than main roads (objective: road class only; never "neighbourhood"). */
const NIGHT_KIND_FACTOR: Record<number, number> = {
  [EdgeKind.path]: 0.25, [EdgeKind.track]: 0.35, [EdgeKind.service]: 0.2, [EdgeKind.footway]: 0.1,
  [EdgeKind.area_outline]: 0.1, [EdgeKind.living_street]: 0.05, [EdgeKind.residential]: 0.05,
};

/** Nominal curb heights (mm) when only the curb type is mapped (OSM kerb=* wiki); a mapped height always wins. */
const KERB_NOMINAL_MM: Record<number, number> = { [Kerb.flush]: 0, [Kerb.lowered]: 15, [Kerb.rolled]: 40, [Kerb.raised]: 150 };

/** Unknown costs: per metre for linear details, metres per point for point details; tripled when cautious. */
const UNKNOWN_PER_M: Partial<Record<CheckId, number>> = { incline: 0.04, width: 0.04, surface: 0.03, lit: 0.15 };
const UNKNOWN_PER_POINT: Partial<Record<CheckId, number>> = { kerb: 25, crossing: 0 /* uses prefs */ };

const isRoad = (kind: number) => kind >= EdgeKind.living_street && kind <= EdgeKind.other;

class Builder {
  blocked = false;
  blockedByUnknown = false;
  factor = 1;
  add = 0;
  issues: Issue[] = [];
  constructor(private readonly p: Profile) {}

  bad(check: CheckId) {
    this.blocked = true;
    this.issues.push({ check, state: 'bad' });
  }
  ok(check: CheckId, inferred = false) {
    if (inferred) this.issues.push({ check, state: 'unknown', inferred: true });
    else this.issues.push({ check, state: 'ok' });
  }
  caution(check: CheckId) {
    this.issues.push({ check, state: 'ok', caution: true });
  }
  unknown(check: CheckId, opts: { lengthCost?: number; pointCost?: number; inferred?: boolean; quiet?: boolean } = {}) {
    const critical = this.p.safetyCritical.includes(check);
    const cautious = this.p.missingData === 'cautious';
    const issue: Issue = { check, state: 'unknown' };
    if (opts.inferred) issue.inferred = true;
    if (opts.quiet) issue.quiet = true;
    if (critical) issue.blocksWhenCautious = true;
    this.issues.push(issue);
    if (critical && cautious) {
      this.blocked = true;
      this.blockedByUnknown = true;
    }
    const k = cautious ? 3 : 1;
    this.factor += (opts.lengthCost ?? 0) * k;
    this.add += (opts.pointCost ?? 0) * k;
  }
  done(): Assessment {
    return { blocked: this.blocked, blockedByUnknown: this.blockedByUnknown && !this.issues.some((i) => i.state === 'bad'),
      factor: this.factor, add: this.add, issues: this.issues };
  }
}

function inclineCheck(b: Builder, a: AttrRecord, p: Profile) {
  const max = p.limits.maxInclinePermille.value;
  const gentle = p.prefs.gentleInclinePermille;
  if (max === null && gentle === null) return;
  const v = a.incline;
  const inferred = provenanceOf(a.provenance, 'incline') !== 0;
  if (v === INCLINE_UNKNOWN || v === INCLINE_UP || v === INCLINE_DOWN || v === INCLINE_YES || inferred) {
    b.unknown('incline', { lengthCost: UNKNOWN_PER_M.incline, inferred });
    return;
  }
  const abs = Math.abs(v);
  if (max !== null && abs > max) return b.bad('incline');
  if (gentle !== null && abs > gentle) {
    b.factor += Math.min(2, (abs - gentle) / 20);
    return b.caution('incline');
  }
  b.ok('incline');
}

function widthCheck(b: Builder, a: AttrRecord, p: Profile, atBarrier = false) {
  const min = p.limits.minWidthCm.value;
  if (min === null) return;
  const inferred = provenanceOf(a.provenance, 'width') !== 0;
  if (a.widthCm === 0 || inferred) {
    return b.unknown('width', atBarrier ? { pointCost: 25, inferred } : { lengthCost: UNKNOWN_PER_M.width, inferred });
  }
  if (a.widthCm < min) return b.bad('width');
  b.ok('width');
}

/** Curb check for a record that describes a curb (kerb node, crossing, barrier=kerb). */
function kerbCheck(b: Builder, a: AttrRecord | null, p: Profile) {
  const max = p.limits.maxKerbMm.value;
  if (max === null && !p.prefs.caresAboutKerbs) return;
  const inferred = a ? provenanceOf(a.provenance, 'kerb') !== 0 : false;
  let mm: number | null = null;
  if (a && !inferred) {
    if (a.kerbHeightMm !== KERB_HEIGHT_UNKNOWN) mm = a.kerbHeightMm;
    else if (a.kerb !== 0) mm = KERB_NOMINAL_MM[a.kerb] ?? null;
  }
  if (mm === null) return b.unknown('kerb', { pointCost: UNKNOWN_PER_POINT.kerb, inferred });
  if (max !== null && mm > max) return b.bad('kerb');
  b.ok('kerb');
}

function stepsCheck(b: Builder, a: AttrRecord, p: Profile) {
  const explicit = a.kind === EdgeKind.steps || (a.steps === Tri.yes && provenanceOf(a.provenance, 'steps') === 0);
  if (explicit) {
    if (!p.limits.stairsAllowed.value) return b.bad('steps');
    b.add += p.prefs.stepsPenaltyM + (a.stepCount > 0 ? a.stepCount * p.prefs.stepsPenaltyM * 0.05 : 0);
    if (a.handrail === Tri.no && p.prefs.stepsPenaltyM >= 25) b.add += p.prefs.stepsPenaltyM;
    return b.caution('steps');
  }
  if (a.steps === Tri.no && provenanceOf(a.provenance, 'steps') === 0) return b.ok('steps');
  // An explicit personal restriction makes even a quiet I1 inference relevant.
  b.unknown('steps', { inferred: a.steps !== 0, quiet: !p.safetyCritical.includes('steps') });
}

function surfaceCheck(b: Builder, a: AttrRecord, p: Profile) {
  if (a.smoothness >= Smoothness.impassable) return b.bad('surface');
  const w = p.prefs.roughSurface;
  if (!p.limits.stairsAllowed.value && a.smoothness >= Smoothness.horrible) return b.bad('surface');
  if (w < 0.25) return;
  const inferred = provenanceOf(a.provenance, 'surface') !== 0;
  if (a.surface === 0 || inferred) return b.unknown('surface', { lengthCost: UNKNOWN_PER_M.surface, inferred });
  if (a.surface === Surface.unpaved || a.surface === Surface.paved_rough || a.smoothness >= Smoothness.bad) {
    b.factor += w;
    return b.caution('surface');
  }
  b.ok('surface');
}

function litCheck(b: Builder, a: AttrRecord, p: Profile) {
  if (!p.prefs.night) return;
  if (a.covered === 2 || a.structure === 4) return b.ok('lit'); // indoors and covered passages
  const inferred = provenanceOf(a.provenance, 'lit') !== 0;
  if (a.lit === 0 || inferred) return b.unknown('lit', { lengthCost: UNKNOWN_PER_M.lit, inferred });
  if (a.lit === Lit.no) {
    b.factor += 0.8;
    return b.caution('lit');
  }
  if (a.lit === Lit.limited) b.factor += 0.15;
  b.ok('lit');
}

/** Rain mode: uncovered ground costs more per metre, so covered walkways and indoor pass-throughs win when close. */
const RAIN_OPEN = 0.5;
const RAIN_PARTIAL = 0.25;
/** Underpasses are where water collects first (a road-structure fact, not a forecast). */
const RAIN_UNDERPASS = 0.8;

function rainCheck(b: Builder, a: AttrRecord, p: Profile) {
  if (!p.prefs.rain) return;
  if (a.structure === Structure.tunnel) {
    b.factor += RAIN_UNDERPASS;
    return;
  }
  if (a.covered === Covered.yes || a.structure === Structure.indoor) return b.ok('covered');
  b.factor += a.covered === Covered.partial ? RAIN_PARTIAL : RAIN_OPEN;
}

/** Opening hours of a pass-through (a mall or station passage): closed at the walk's time blocks it for everyone. */
function hoursCheck(b: Builder, a: AttrRecord, p: Profile) {
  const at = p.prefs.hoursAt;
  if (!at) return;
  const prov = provenanceOf(a.provenance, 'openingHours');
  const hoursTrusted = prov === Provenance.explicit || prov === Provenance.inferredHigh;
  if (p.prefs.passage && (a.kind === EdgeKind.corridor || a.structure === Structure.indoor || a.openingHours !== null)
    && (!hoursTrusted || isOpenAt(a.openingHours, at) === null)) {
    b.unknown('hours');
    b.blocked = true;
    b.blockedByUnknown = true;
    return;
  }
  if (a.openingHours === null) return;
  const open = !hoursTrusted ? null : isOpenAt(a.openingHours, at);
  if (open === true) return b.ok('hours');
  if (open === false) return b.bad('hours');
  b.unknown('hours', { lengthCost: p.prefs.night ? 0.1 : 0, quiet: true });
}

function roadCost(b: Builder, a: AttrRecord, p: Profile) {
  if (!isRoad(a.kind)) return;
  const base = ROAD_FACTOR[a.kind] ?? 0;
  const sides = [a.sidewalkLeft, a.sidewalkRight];
  const sidewalkKnown = sides.some((s) => s === Sidewalk.yes || s === Sidewalk.some_side);
  const separate = sides.some((s) => s === Sidewalk.separate);
  let f = base;
  if (sidewalkKnown) f *= 0.4; // walking on a road's own sidewalk
  else if (separate) f = base + 0.2; // the sidewalk is mapped as its own way: prefer it
  b.factor += f * p.prefs.roadWeight;
  if (f >= 0.3 && !sidewalkKnown) b.caution('road');
}

function crossingCost(b: Builder, a: AttrRecord, p: Profile) {
  const { crossing: type, audibleSignal: audible } = a;
  const c = p.prefs.crossingPenaltyM;
  if (provenanceOf(a.provenance, 'crossing') !== 0) {
    return b.unknown('crossing', { pointCost: c.unknown, inferred: true });
  }
  if (type === Crossing.prohibited) return b.bad('crossing');
  if (type === Crossing.traffic_signals) {
    b.add += c.signals + (audible === Tri.no ? c.signals : 0);
    return b.ok('crossing');
  }
  if (type === Crossing.marked) {
    b.add += c.marked;
    return b.caution('crossing');
  }
  if (type === Crossing.unmarked) {
    b.add += c.unmarked;
    return b.caution('crossing');
  }
  b.unknown('crossing', { pointCost: c.unknown });
}

/** A slope steeper than 5 % (50 per mille) reads as "steep" on the habi strip, as it does for the gentle-slope profiles. */
export const GROUND_STEEP_PERMILLE = 50;

/**
 * Slope and ground as mapped, independent of the profile (the habi strip shows them on every profile). Only explicit
 * values count, the same rule as the checks above: an inferred or vague value stays "unknown".
 */
export function groundFacts(a: AttrRecord): GroundFacts {
  const v = a.incline;
  const inclineKnown = provenanceOf(a.provenance, 'incline') === 0
    && v !== INCLINE_UNKNOWN && v !== INCLINE_UP && v !== INCLINE_DOWN && v !== INCLINE_YES;
  const incline = !inclineKnown ? 'unknown' : Math.abs(v) > GROUND_STEEP_PERMILLE ? 'steep' : 'flat';
  let surface: GroundFacts['surface'] = 'unknown';
  if (a.smoothness >= Smoothness.bad) surface = 'rough';
  else if (a.surface !== 0 && provenanceOf(a.provenance, 'surface') === 0) {
    surface = a.surface === Surface.unpaved || a.surface === Surface.paved_rough ? 'rough' : 'smooth';
  }
  return { incline, surface };
}

/** Assess one edge attribute record (length-independent). */
export function assessEdge(a: AttrRecord, p: Profile): Assessment {
  const b = new Builder(p);
  stepsCheck(b, a, p);
  if (a.kind === EdgeKind.steps && !p.limits.stairsAllowed.value) return b.done();
  if (a.conveying >= 2 && !p.limits.stairsAllowed.value) b.bad('steps'); // escalators
  inclineCheck(b, a, p);
  widthCheck(b, a, p);
  surfaceCheck(b, a, p);
  litCheck(b, a, p);
  rainCheck(b, a, p);
  hoursCheck(b, a, p);
  roadCost(b, a, p);
  if (a.kind === EdgeKind.crossing) crossingCost(b, a, p);
  if (a.kerb !== 0 || a.kerbHeightMm !== KERB_HEIGHT_UNKNOWN) kerbCheck(b, a, p);
  if (a.wheelchair === Wheelchair.no && p.base === 'wheelchair') b.bad('wheelchair_tag');
  if (a.access === Access.restricted) b.factor += 0.2;
  if (a.access === Access.no) b.bad('access');
  if (p.prefs.night) b.factor += NIGHT_KIND_FACTOR[a.kind] ?? 0;
  return b.done();
}

/**
 * Assess a vertex the route passes. `rec` is the node's record (null for a plain vertex); `corner` is true when a
 * sidewalk or footway meets a road or crossing there, which usually means a curb (a LANDAS heuristic: the curb is
 * unknown unless a kerb or crossing record says otherwise).
 */
export function assessNode(rec: AttrRecord | null, corner: boolean, p: Profile): Assessment {
  const b = new Builder(p);
  if (rec) {
    if (rec.access === Access.no) b.bad('access');
    if (rec.openingHours !== null) hoursCheck(b, rec, p);
    const barrier = rec.barrier;
    if (barrier >= Barrier.gate && barrier !== Barrier.kerb) {
      const wheels = p.base === 'wheelchair';
      if (barrier === Barrier.stile && (wheels || p.base === 'cane_senior')) b.bad('barrier');
      else if (barrier === Barrier.turnstile && wheels) b.bad('barrier');
      else if (barrier === Barrier.cycle_barrier && wheels) b.unknown('barrier', { pointCost: 40 });
      else b.add += 5;
      widthCheck(b, rec, p, true);
    }
    const isKerb = rec.kind === NodeKind.kerb || barrier === Barrier.kerb || rec.kerb !== 0
      || rec.kerbHeightMm !== KERB_HEIGHT_UNKNOWN;
    const isCrossing = rec.kind === NodeKind.crossing || (rec.crossing !== 0 && rec.crossing !== Crossing.none);
    if (isCrossing) crossingCost(b, rec, p);
    if (isKerb || (isCrossing && corner)) kerbCheck(b, isKerb ? rec : null, p);
    else if (corner) kerbCheck(b, null, p);
    if (rec.wheelchair === Wheelchair.no && p.base === 'wheelchair' && rec.kind !== NodeKind.crossing) {
      b.bad('wheelchair_tag');
    }
  } else if (corner) {
    kerbCheck(b, null, p);
  }
  return b.done();
}
