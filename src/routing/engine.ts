/**
 * The routing engine: route(), explainSegment(), explainPoint(), whyNot(). Pure TypeScript over a TileSource,
 * so the same code runs in the Web Worker (worker.ts) and in Node golden tests.
 *
 * Alternatives (docs/DECISIONS.md, routing): the *penalty method* (de la Barra et al. 1993; Bader et al. 2011) on the
 * profile's own cost, plus one length-only search, then a filter with two rules from Abraham et al. (2013):
 * limited sharing (a route may share at most SHARE_MAX of its length with any route already kept) and bounded
 * stretch (its profile cost at most STRETCH_MAX times the best). Names come from what each route is best at.
 */
import { roundWalkMinutes } from '../i18n/format';
import { crossingFacts } from './crossing-facts';
import { openForPassage } from './passage';
import { distE7, cutPolyline, projectOnPolyline, reversePolyline, toE7 } from './geo';
import { barrierName, edgeKindName, groundFacts, nodeKindName, type Assessment } from './cost';
import { astar, globalNode, nodeXY, segKey, Cancelled, type CostMode, type PathEdge, type SearchContext, type SearchResult, type Snap } from './search';
import { AVOIDED, BLOCKED_UNKNOWN, CLOSED, REPORTED, tablesFor } from './tables';
import { NODE_STRIDE, type LoadedTile, type TileStore } from './tiles';
import type {
  AvoidOverride, Blocker, CheckId, CheckedLevel, DetailLine, Issue, LngLat, MessageKey, NoRoute, PassabilitySummary,
  Profile, Reason, Route, RouteKind, RoutePoint, RouteRequest, RouteResult, RouteStep, SegmentExplanation, SegmentRef,
  UnknownItem, WhyNot,
} from './types';

export const SHARE_MAX = 0.7;
export const STRETCH_MAX = 1.5;
const PENALTY = 1.6;
const PENALTY_ROUNDS = 4;
const SNAP_MAX_M = 250;
/** A usable street this much further than the nearest street still counts as "where you are". */
const SNAP_SLACK_M = 30;
const MAX_TRIP_M = 25_000;

/** Order in which avoided barriers make a headline (most important first). */
const AVOID_ORDER: CheckId[] = ['flood', 'reported', 'steps', 'kerb', 'incline', 'width', 'barrier', 'wheelchair_tag', 'surface', 'access', 'crossing'];
/**
 * How much an unknown counts against "how well checked" a route is (internal _confidence). Curbs, crossings and
 * lighting decide whether a walk is possible or comfortable and count fully; slope, width and ground are recorded
 * almost nowhere (under 2 % of streets) and count half, so the badge still tells a mapped district from an unmapped one.
 */
const UNKNOWN_WEIGHT: Partial<Record<CheckId, number>> = { incline: 0.5, width: 0.5, surface: 0.5 };
const UNKNOWN_ORDER: CheckId[] = ['kerb', 'crossing', 'incline', 'width', 'surface', 'lit', 'barrier'];

interface Built {
  closedWays: number[];
  route: Omit<Route, 'kind' | 'nameKey' | 'headline' | 'reasons' | 'cautions' | 'via' | 'extraSecondsVsFastest' | '_rankScore'>;
  /** Profile cost without alternative penalties. */
  fitCost: number;
  segs: Map<number, number>;
  badChecks: Set<CheckId>;
}

export interface RouteOptions {
  isCancelled?: () => boolean;
}

export class RoutingEngine {
  constructor(readonly store: TileStore) {}

  /** Snap a point to the nearest edge the profile may use (or any edge when `any`). */
  async snap(p: LngLat, profile: Profile, avoid: AvoidOverride[], any = false): Promise<Snap | null> {
    return this.nearest(p, SNAP_MAX_M, (t) => {
      const { edgeBlocked } = tablesFor(t, profile, avoid);
      return (e) => any || !edgeBlocked[e];
    });
  }

  /** The name of the street closest to a point, for people who read a list of spots; null when none is named nearby. */
  async streetAt(p: LngLat, maxM = 60): Promise<string | null> {
    try {
      const hit = await this.nearest(p, maxM, (t) => (e) => (t.g.edgeName[e] as number) >= 0);
      return hit ? hit.tile.g.strings[hit.tile.g.edgeName[hit.edge] as number]! : null;
    } finally {
      this.store.unpinAll();
    }
  }

  private async nearest(p: LngLat, maxM: number, usable: (t: LoadedTile) => (edge: number) => boolean): Promise<Snap | null> {
    const key = await this.store.tileKeyAt(p.lon, p.lat);
    if (!key) return null;
    const t = await this.store.get(key);
    const may = usable(t);
    const px = toE7(p.lon), py = toE7(p.lat);
    const g = t.g;
    let best: Snap | null = null;
    // coarse prefilter: about maxM in e7 units, generous for long edges
    const box = (maxM / 0.0111) * 1.5;
    for (let e = 0; e < g.edgeFrom.length; e++) {
      if (!may(e)) continue;
      const f = g.edgeFrom[e] as number, to = g.edgeTo[e] as number;
      const lengthM = (g.edgeLengthDm[e] as number) / 10;
      const fx = g.nodeX[f] as number, fy = g.nodeY[f] as number;
      const span = (lengthM / 0.0111) + box;
      if (Math.abs(fx - px) > span || Math.abs(fy - py) > span) continue;
      const pts = edgePolyline(t, e);
      const pr = projectOnPolyline(px, py, pts);
      if (pr.dist > maxM) continue;
      if (!best || pr.dist < best.dist) {
        const along = pr.total > 0 ? (pr.along / pr.total) * lengthM : 0;
        best = { tile: t, edge: e, along, lengthM, x: pr.x, y: pr.y, dist: pr.dist };
      }
      void to;
    }
    return best;
  }

  async route(req: RouteRequest, opts: RouteOptions = {}): Promise<RouteResult> {
    let current = req;
    // One initial search and at most two detours. Never return an unchecked passage.
    for (let round = 0; round < 3; round++) {
      const result = await this.searchPassages(current, opts, round < 2);
      if ('routes' in result) return result;
      const prefs = current.profile.prefs;
      const previous = prefs.passage?.closedWays ?? [];
      const closedWays = [...new Set([...previous, ...result.closedWays])];
      if (closedWays.length <= previous.length) break;
      current = { ...req, profile: { ...req.profile, prefs: { ...prefs, passage: { closedWays } } } };
    }
    return { routes: [], error: 'passage_unverified' };
  }

  private async searchPassages(req: RouteRequest, opts: RouteOptions, allowPassageRetry: boolean): Promise<RouteResult | { closedWays: number[] }> {
    const avoid = req.avoid ?? [];
    const ctx: SearchContext = { store: this.store, profile: req.profile, avoid, isCancelled: opts.isCancelled };
    try {
      const fromE = [toE7(req.from.lon), toE7(req.from.lat)] as const;
      const toEE = [toE7(req.to.lon), toE7(req.to.lat)] as const;
      ctx.destination = toEE;
      if (distE7(fromE[0], fromE[1], toEE[0], toEE[1]) > MAX_TRIP_M) return { routes: [], error: 'too_far' };
      // Snap to the nearest street the profile may use, unless the point is clearly on a part that blocks it
      // (then the honest answer is "no route", not a silent detour to another street).
      const anyStart = await this.snap(req.from, req.profile, avoid, true);
      if (!anyStart) return { routes: [], error: 'no_data_at_start' };
      const anyEnd = await this.snap(req.to, req.profile, avoid, true);
      if (!anyEnd) return { routes: [], error: 'no_data_at_destination' };
      const usable = async (p: LngLat, any: Snap) => {
        const s = await this.snap(p, req.profile, avoid);
        return s && s.dist <= any.dist + SNAP_SLACK_M ? s : null;
      };
      const start = await usable(req.from, anyStart);
      const end = await usable(req.to, anyEnd);
      if (!start || !end) return { routes: [], unreachable: await this.noRoute(ctx, anyStart, anyEnd, start ? null : anyStart) };

      const best = await astar(ctx, start, end, 'fit');
      if (!best.found) return { routes: [], unreachable: await this.noRoute(ctx, start, end, null, best.closestNode) };

      const candidates: Built[] = [await this.build(ctx, start, end, best.found)];
      const shortest = await astar(ctx, start, end, 'short');
      if (shortest.found) candidates.push(await this.build(ctx, start, end, shortest.found));
      const penalties = new Map<number, number>();
      for (let round = 0; round < PENALTY_ROUNDS; round++) {
        for (const c of candidates) for (const k of c.segs.keys()) penalties.set(k, (penalties.get(k) ?? 1) * PENALTY);
        const alt = await astar(ctx, start, end, 'fit', penalties);
        if (!alt.found) break;
        candidates.push(await this.build(ctx, start, end, alt.found));
      }
      // Baseline for "Avoids stairs": the plain shortest way, ignoring every limit (what the walker would otherwise face).
      const baseline = await astar(ctx, start, end, 'free');
      const baselineBad = baseline.found ? (await this.build(ctx, start, end, baseline.found)).badChecks : new Set<CheckId>();
      const allClosed = [...new Set(candidates.flatMap((c) => c.closedWays))];
      if (req.profile.prefs.passage && allClosed.length > 0 && allowPassageRetry) {
        const knownClosed = new Set(req.profile.prefs.passage.closedWays);
        if (allClosed.some((w) => !knownClosed.has(w))) {
          return { closedWays: allClosed };
        }
      }
      const usableCandidates = candidates.filter((c) => !c.closedWays.length);
      if (usableCandidates.length > 0) {
        return { routes: this.choose(usableCandidates, req.profile, baselineBad) };
      }
      if (req.profile.prefs.passage) {
        return { closedWays: allClosed };
      }
      return { routes: this.choose(candidates, req.profile, baselineBad) };
    } finally {
      this.store.unpinAll();
    }
  }

  /** Pick up to three distinct routes, name and rank them, and write their reasons. */
  private choose(cands: Built[], profile: Profile, baselineBad: Set<CheckId>): Route[] {
    const bestFit = Math.min(...cands.map((c) => c.fitCost));
    const minLen = Math.min(...cands.map((c) => c.route.distanceM));
    const ok = cands.filter((c) => c.fitCost <= bestFit * STRETCH_MAX + 1e-9);
    const kept: Built[] = [];
    const distinct = (c: Built) => kept.every((k) => sharedShare(c, k) <= SHARE_MAX);
    const easiest = [...ok].sort((a, b) => a.fitCost - b.fitCost)[0]!;
    kept.push(easiest);
    const fastest = [...ok].sort((a, b) => a.route.distanceM - b.route.distanceM)[0]!;
    if (fastest !== easiest && distinct(fastest)) kept.push(fastest);
    for (const c of [...ok].sort((a, b) => a.fitCost - b.fitCost)) {
      if (kept.length >= 3) break;
      if (!kept.includes(c) && distinct(c)) kept.push(c);
    }
    const shortestKept = Math.min(...kept.map((k) => k.route.durationS));
    const vias = viaStreets(kept);
    const fastestKept = kept.reduce((a, b) => (b.route.distanceM < a.route.distanceM ? b : a));
    // Names are unique: the first other route is Balanced; a third that is neither shortest nor easiest is "Another way".
    let balancedUsed = false;
    const kinds = new Map<Built, RouteKind>();
    for (const c of kept) {
      if (c === kept[0]) kinds.set(c, 'easiest');
      else if (c === fastestKept) kinds.set(c, 'fastest');
      else {
        kinds.set(c, balancedUsed ? 'other' : 'balanced');
        balancedUsed = true;
      }
    }
    const kindOf = (c: Built): RouteKind => kinds.get(c)!;
    const order: Record<RouteKind, number> = { easiest: 0, balanced: 1, other: 2, fastest: 3 };
    return kept
      .map((c) => {
        const kind = kindOf(c);
        const extra = Math.max(0, Math.round(c.route.durationS - shortestKept));
        const rank = c.fitCost / Math.max(1, minLen);
        // Compare the minutes the cards show, so "longer by" never disagrees with them. Raw seconds stay for guidance.
        const minutes = cardMinutes(c.route.durationS) - cardMinutes(shortestKept);
        const words = reasonsFor(c, profile, baselineBad, kind, minutes);
        const via = vias.get(c);
        return {
          ...c.route, kind, nameKey: `route_card_name_${kind}` as MessageKey, headline: words.headline,
          reasons: words.reasons, cautions: words.cautions, ...(via && { via }), extraSecondsVsFastest: extra, _rankScore: rank,
        } satisfies Route;
      })
      .sort((a, b) => order[a.kind] - order[b.kind]);
  }

  /** Turn a search result into a Route (geometry, steps, points, issues, summary, unknowns, confidence). */
  private async build(ctx: SearchContext, start: Snap, end: Snap, r: SearchResult): Promise<Built> {
    const { store, profile, avoid } = ctx;
    const closedWays: number[] = [];
    const coords: number[] = [];
    const steps: RouteStep[] = [];
    const points: RoutePoint[] = [];
    const segs = new Map<number, number>();
    const badChecks = new Set<CheckId>();
    let fitCost = 0;
    let distance = 0;
    const append = (flat: number[]) => {
      let i = 0;
      const n = coords.length;
      if (n >= 2 && flat.length >= 2 && coords[n - 2] === flat[0] && coords[n - 1] === flat[1]) i = 2;
      for (; i < flat.length; i++) coords.push(flat[i] as number);
    };
    const addStep = (t: LoadedTile, e: number, flat: number[], meters: number) => {
      const tb = tablesFor(t, profile, avoid);
      const g = t.g;
      const as = tb.attrAssess[g.edgeAttr[e] as number]!;
      const startIndex = Math.max(0, coords.length / 2 - (coords.length ? 1 : 0));
      append(flat);
      const issues = relevant(as.issues);
      if (tb.edgeBlocked[e] === AVOIDED) issues.push({ check: 'avoided', state: 'bad' });
      if (tb.edgeBlocked[e] === CLOSED) issues.push({ check: 'flood', state: 'bad' });
      if (tb.edgeBlocked[e] === REPORTED) issues.push({ check: 'reported', state: 'bad' });
      for (const i of issues) if (i.state === 'bad') badChecks.add(i.check);
      const way = g.edgeWay[e] as number, seq = g.edgeSeq[e] as number;
      const hours = g.attrs[g.edgeAttr[e]!] ?.openingHours;
      const speed = profile.limits.speedMps.value;
      if (profile.prefs.passage?.closedWays.includes(way)) issues.push({ check: 'hours', state: 'bad' });
      else if (hours && profile.prefs.passage && profile.prefs.hoursAt &&
        !openForPassage(hours, profile.prefs.hoursAt, distance / speed, (distance + meters) / speed)) closedWays.push(way);
      const name = (g.edgeName[e] as number) >= 0 ? g.strings[g.edgeName[e] as number]! : null;
      const attr = g.attrs[g.edgeAttr[e]!]!;
      const kind = edgeKindName(attr.kind);
      const crossing = kind === 'crossing' ? crossingFacts(attr) : undefined;
      steps.push({ segment: { way, seq }, name, kind, lengthM: meters, startIndex, issues, ground: groundFacts(attr), ...(crossing && { crossing }) });
      const k = segKey(way, seq);
      segs.set(k, (segs.get(k) ?? 0) + meters);
      distance += meters;
      const full = (g.edgeLengthDm[e] as number) / 10;
      fitCost += meters * as.factor + (as.add + (tb.edgeAdd[e] as number)) * (full > 0 ? meters / full : 1);
    };
    const addPoint = (id: number) => {
      const slot = Math.floor(id / NODE_STRIDE);
      const t = store.bySlotId(slot);
      const local = id - slot * NODE_STRIDE;
      const tb = tablesFor(t, profile, avoid);
      const as = tb.nodeAssess(local);
      const avoided = tb.nodeBlocked[local] === AVOIDED;
      if (!as && !avoided) return;
      const issues = as ? relevant(as.issues) : [];
      if (avoided) issues.push({ check: 'avoided', state: 'bad' });
      if (!issues.length) return;
      for (const i of issues) if (i.state === 'bad') badChecks.add(i.check);
      if (as) fitCost += as.add;
      const rec = t.g.nodeAttr[local] as number;
      const kind = rec >= 0 ? nodeKindName(t.g.attrs[rec]!.kind) : 'corner';
      const crossing = kind === 'crossing' ? crossingFacts(t.g.attrs[rec]!) : undefined;
      const barrier = kind === 'barrier' ? barrierName(t.g.attrs[rec]!.barrier) : undefined;
      points.push({
        index: coords.length / 2 - 1, x: t.g.nodeX[local] as number, y: t.g.nodeY[local] as number,
        kind, issues, ...(crossing && { crossing }), ...(barrier && { barrier }),
      });
    };

    if (r.sameEdge) {
      const pts = edgePolyline(start.tile, start.edge);
      const a = Math.min(start.along, end.along), b = Math.max(start.along, end.along);
      let flat = cutPolyline(pts, toPoly(pts, start, a), toPoly(pts, start, b));
      if (start.along > end.along) flat = reversePolyline(flat);
      addStep(start.tile, start.edge, flat, b - a);
    } else {
      // first partial edge: from the snapped start to the search's start node
      const sid = r.startNode;
      const sFromLocal = start.tile.g.edgeFrom[start.edge] as number;
      const startAtFrom = (await globalNode(store, start.tile, sFromLocal)) === sid;
      {
        const pts = edgePolyline(start.tile, start.edge);
        const meters = startAtFrom ? start.along : start.lengthM - start.along;
        let flat = startAtFrom
          ? reversePolyline(cutPolyline(pts, 0, toPoly(pts, start, start.along)))
          : cutPolyline(pts, toPoly(pts, start, start.along), Infinity);
        if (meters <= 0.05) flat = [start.x, start.y];
        addStep(start.tile, start.edge, flat, meters);
      }
      addPoint(sid);
      for (const pe of r.edges) {
        const t = store.bySlotId(pe.slot);
        let flat = edgePolyline(t, pe.edge);
        if (!pe.forward) flat = reversePolyline(flat);
        addStep(t, pe.edge, flat, (t.g.edgeLengthDm[pe.edge] as number) / 10);
        const nextLocal = pe.forward ? (t.g.edgeTo[pe.edge] as number) : (t.g.edgeFrom[pe.edge] as number);
        const nid = await globalNode(store, t, nextLocal);
        if (nid !== null && nid !== r.endNode) addPoint(nid);
      }
      if (r.edges.length) addPoint(r.endNode);
      {
        const eFromLocal = end.tile.g.edgeFrom[end.edge] as number;
        const endAtFrom = (await globalNode(store, end.tile, eFromLocal)) === r.endNode;
        const pts = edgePolyline(end.tile, end.edge);
        const meters = endAtFrom ? end.along : end.lengthM - end.along;
        const flat = endAtFrom
          ? cutPolyline(pts, 0, toPoly(pts, end, end.along))
          : reversePolyline(cutPolyline(pts, toPoly(pts, end, end.along), Infinity));
        if (meters > 0.05) addStep(end.tile, end.edge, flat, meters);
      }
    }
    // drop zero-length steps (snapped exactly onto a node)
    const cleanSteps = steps.filter((s, i) => s.lengthM > 0.05 || steps.length === 1 || i === 0);
    const geometry: Array<[number, number]> = [];
    for (let i = 0; i + 1 < coords.length; i += 2) geometry.push([(coords[i] as number) / 1e7, (coords[i + 1] as number) / 1e7]);
    const { summary, unknowns, confidence } = summarise(cleanSteps, points, distance);
    const level: CheckedLevel = confidence >= 0.8 ? 'well' : confidence >= 0.4 ? 'partly' : 'not';
    return {
      route: {
        distanceM: Math.round(distance), durationS: Math.round(distance / profile.limits.speedMps.value), geometry,
        steps: cleanSteps, points, summary, unknowns, checkedLevel: level, _confidence: confidence,
      },
      closedWays, fitCost, segs, badChecks,
    };
  }

  /** AC7: no route fits. Names the barriers on the least-blocked way and the closest reachable point. */
  private async noRoute(ctx: SearchContext, start: Snap, end: Snap, startBlocked: Snap | null, closestNode = -1): Promise<NoRoute> {
    let closest: NoRoute['closest'] = null;
    if (closestNode < 0 && !startBlocked) closestNode = (await astar(ctx, start, end, 'short')).closestNode;
    if (closestNode >= 0) {
      const [x, y] = nodeXY(this.store, closestNode);
      const [pinX, pinY] = ctx.destination ?? [end.x, end.y];
      closest = { lon: x / 1e7, lat: y / 1e7, distanceToDestinationM: Math.round(distE7(x, y, pinX, pinY)) };
      // Only name a street that touches this point. This says nothing about an entrance.
      const tile = this.store.bySlotId(Math.floor(closestNode / NODE_STRIDE));
      const local = closestNode % NODE_STRIDE;
      for (let j = tile.adjStart[local]!; j < tile.adjStart[local + 1]!; j++) {
        const name = tile.g.strings[tile.g.edgeName[tile.adjEdge[j]!]!];
        if (name) {
          closest.street = name;
          break;
        }
      }
    }
    const open = await astar(ctx, start, end, 'open');
    const blockers: Blocker[] = [];
    if (open.found) {
      const built = await this.build(ctx, start, end, open.found);
      const seen = new Set<string>();
      for (const s of built.route.steps) {
        for (const i of s.issues) {
          if ((i.check === 'hours' && i.state === 'unknown' && ctx.profile.prefs.passage) || i.state === 'bad' || (i.state === 'unknown' && i.blocksWhenCautious && ctx.profile.missingData === 'cautious')) {
            const k = `${i.check}|${s.name ?? s.segment.way}`;
            if (seen.has(k)) continue;
            seen.add(k);
            const [lon, lat] = built.route.geometry[s.startIndex] ?? [0, 0];
            blockers.push({ check: i.check, unknown: i.state === 'unknown', reason: blockerReason(i, s.name), at: { lon, lat }, segment: s.segment });
          }
        }
      }
      for (const p of built.route.points) {
        for (const i of p.issues) {
          if ((i.check === 'hours' && i.state === 'unknown' && ctx.profile.prefs.passage) || i.state === 'bad' || (i.state === 'unknown' && i.blocksWhenCautious && ctx.profile.missingData === 'cautious')) {
            const step = [...built.route.steps].reverse().find((s) => s.startIndex <= p.index);
            const k = `${i.check}|${p.x},${p.y}`;
            if (seen.has(k)) continue;
            seen.add(k);
            blockers.push({ check: i.check, unknown: i.state === 'unknown', reason: blockerReason(i, step?.name ?? null), at: { lon: p.x / 1e7, lat: p.y / 1e7 }, segment: null });
          }
        }
      }
    }
    let hopefulWouldWork = false;
    if (ctx.profile.missingData === 'cautious') {
      const hopeful = { ...ctx, profile: { ...ctx.profile, missingData: 'optimistic' as const } };
      const s2 = await this.snap({ lon: start.x / 1e7, lat: start.y / 1e7 }, hopeful.profile, ctx.avoid);
      const e2 = await this.snap({ lon: end.x / 1e7, lat: end.y / 1e7 }, hopeful.profile, ctx.avoid);
      if (s2 && e2) hopefulWouldWork = !!(await astar(hopeful, s2, e2, 'short')).found;
    }
    const reasons: Reason[] = [];
    // No way at all, even through barriers: the map has no connected walking way here (a gap in the data, a river,
    // a closed compound). Say so instead of blaming the walker's limits.
    reasons.push({ key: open.found ? 'plan_no_route_title' : 'plan_no_route_not_connected' });
    reasons.push(...blockers.slice(0, 5).map((b) => b.reason));
    if (closest) reasons.push({ key: 'plan_no_route_closest' });
    if (hopefulWouldWork) reasons.push({ key: 'plan_no_route_try_hopeful' });
    if (open.found) reasons.push({ key: 'plan_no_route_change_limits' });
    return { reasons, blockers, closest, hopefulWouldWork };
  }

  /** AC8: what one part of a street means for the profile. `at` locates the tile (any point near the segment). */
  async explainSegment(ref: SegmentRef & { at: LngLat }, profile: Profile, avoid: AvoidOverride[] = []): Promise<SegmentExplanation | null> {
    try {
      const key = await this.store.tileKeyAt(ref.at.lon, ref.at.lat);
      if (!key) return null;
      const t = await this.store.get(key);
      const g = t.g;
      let e = -1;
      for (let i = 0; i < g.edgeWay.length; i++) if (g.edgeWay[i] === ref.way && g.edgeSeq[i] === ref.seq) { e = i; break; }
      if (e < 0) return null;
      const tb = tablesFor(t, profile, avoid);
      const as = tb.attrAssess[g.edgeAttr[e] as number]!;
      const avoided = tb.edgeBlocked[e] === AVOIDED;
      return explanation({ way: ref.way, seq: ref.seq }, (g.edgeName[e] as number) >= 0 ? g.strings[g.edgeName[e] as number]! : null,
        edgeKindName(g.attrs[g.edgeAttr[e] as number]?.kind ?? 0), (g.edgeLengthDm[e] as number) / 10, as, avoided,
        tb.edgeBlocked[e] === BLOCKED_UNKNOWN, profile, g.extractDate, tb.edgeBlocked[e] === CLOSED, tb.edgeBlocked[e] === REPORTED);
    } finally {
      this.store.unpinAll();
    }
  }

  /** AC8 for a point (crossing, curb, gate): the nearest vertex with something to check within 25 m. */
  async explainPoint(at: LngLat, profile: Profile, avoid: AvoidOverride[] = []): Promise<(SegmentExplanation & { x: number; y: number }) | null> {
    try {
      const key = await this.store.tileKeyAt(at.lon, at.lat);
      if (!key) return null;
      const t = await this.store.get(key);
      const g = t.g;
      const tb = tablesFor(t, profile, avoid);
      const px = toE7(at.lon), py = toE7(at.lat);
      let best = -1, bestD = 25;
      for (let i = 0; i < g.internalCount; i++) {
        if (!tb.nodeAssess(i)) continue;
        const d = distE7(px, py, g.nodeX[i] as number, g.nodeY[i] as number);
        if (d < bestD) { bestD = d; best = i; }
      }
      if (best < 0) return null;
      const as = tb.nodeAssess(best)!;
      const rec = g.nodeAttr[best] as number;
      const x = g.nodeX[best] as number, y = g.nodeY[best] as number;
      const ex = explanation({ way: 0, seq: 0 }, null, rec >= 0 ? nodeKindName(g.attrs[rec]!.kind) : 'corner', 0, as,
        tb.nodeBlocked[best] === AVOIDED, tb.nodeBlocked[best] === BLOCKED_UNKNOWN, profile, g.extractDate);
      return { ...ex, x, y };
    } finally {
      this.store.unpinAll();
    }
  }

  /** AC8 "Why not this way?" for a segment the walker tapped. */
  async whyNot(ref: SegmentRef & { at: LngLat }, profile: Profile, avoid: AvoidOverride[] = []): Promise<WhyNot | null> {
    const ex = await this.explainSegment(ref, profile, avoid);
    if (!ex) return null;
    if (ex.avoidedByYou) return { verdict: 'avoided_by_you', reasons: [{ key: 'map_street_why_avoided_bad' }], explanation: ex };
    if (ex.excluded) {
      const why = ex.details.filter((d) => d.state === 'bad');
      const unknownBlocks = why.length ? [] : ex.details.filter((d) => d.state === 'unknown' && profile.safetyCritical.includes(d.check));
      return { verdict: 'blocked', reasons: [{ key: unknownBlocks.length ? 'map_street_why_not_unchecked' : 'map_street_why_not_blocked' }, ...why.map((d) => d.reason), ...unknownBlocks.map((d) => d.reason)], explanation: ex };
    }
    const costs = ex.details.filter((d) => d.state === 'unknown' || d.check === 'road' || (d.state === 'ok' && d.reason.key.endsWith('_caution')));
    if (costs.length) return { verdict: 'costlier', reasons: [{ key: 'map_street_why_not_costlier' }, ...costs.map((d) => d.reason)], explanation: ex };
    return { verdict: 'fits', reasons: [{ key: 'map_street_why_not_fits' }], explanation: ex };
  }
}

// ---------------------------------------------------------------------------------------------------------------

/** Flat e7 polyline of an edge from its from-node to its to-node, shape points included. */
export function edgePolyline(t: LoadedTile, e: number): number[] {
  const g = t.g;
  const f = g.edgeFrom[e] as number, to = g.edgeTo[e] as number;
  const out = [g.nodeX[f] as number, g.nodeY[f] as number];
  for (let k = g.edgeShapeStart[e] as number; k < (g.edgeShapeStart[e + 1] as number); k++) out.push(g.shapeX[k] as number, g.shapeY[k] as number);
  out.push(g.nodeX[to] as number, g.nodeY[to] as number);
  return out;
}

/** Convert metres along an edge (pipeline length) to metres along its local polyline. */
function toPoly(pts: number[], s: Snap, meters: number): number {
  if (!Number.isFinite(meters)) return meters;
  const total = projectOnPolyline(pts[pts.length - 2] as number, pts[pts.length - 1] as number, pts).total;
  return s.lengthM > 0 ? (meters / s.lengthM) * total : 0;
}

function relevant(issues: Issue[]): Issue[] {
  return issues.map((i) => ({ ...i }));
}

function sharedShare(a: Built, b: Built): number {
  let shared = 0;
  for (const [k, m] of a.segs) if (b.segs.has(k)) shared += Math.min(m, b.segs.get(k)!);
  return a.route.distanceM > 0 ? shared / a.route.distanceM : 1;
}

/** Counts for the route card icons and the unknowns list (runs of the same street merge into one place). */
function summarise(steps: RouteStep[], points: RoutePoint[], distance: number): { summary: PassabilitySummary; unknowns: UnknownItem[]; confidence: number } {
  const summary: PassabilitySummary = { fits: 0, blocks: 0, notChecked: 0, cautions: 0 };
  const classOf = (issues: Issue[]): keyof PassabilitySummary | null => {
    if (issues.some((i) => i.state === 'bad')) return 'blocks';
    if (issues.some((i) => i.state === 'unknown' && !i.quiet)) return 'notChecked';
    if (issues.some((i) => i.caution)) return 'cautions';
    if (issues.some((i) => i.state === 'ok')) return 'fits';
    return null;
  };
  let prev: string | null = null;
  for (const s of steps) {
    const c = classOf(s.issues);
    const run = `${c}|${s.name ?? s.segment.way}`;
    if (c && run !== prev) summary[c]++;
    prev = run;
  }
  for (const p of points) {
    const c = classOf(p.issues);
    if (c) summary[c]++;
  }
  const byCheck = new Map<CheckId, UnknownItem & { last: string }>();
  let unknownLen = 0;
  for (const s of steps) {
    let w = 0;
    for (const i of s.issues) {
      if (i.state !== 'unknown' || i.quiet) continue;
      w = Math.max(w, UNKNOWN_WEIGHT[i.check] ?? 1);
      const item = byCheck.get(i.check) ?? { check: i.check, places: 0, lengthM: 0, names: [], last: '' };
      const run = s.name ?? String(s.segment.way);
      if (run !== item.last) item.places++;
      item.last = run;
      item.lengthM += s.lengthM;
      if (s.name && !item.names.includes(s.name) && item.names.length < 3) item.names.push(s.name);
      byCheck.set(i.check, item);
    }
    unknownLen += w * s.lengthM;
  }
  let unknownPoints = 0;
  for (const p of points) {
    let any = false;
    for (const i of p.issues) {
      if (i.state !== 'unknown' || i.quiet) continue;
      any = true;
      const item = byCheck.get(i.check) ?? { check: i.check, places: 0, lengthM: 0, names: [], last: '' };
      item.places++;
      const step = [...steps].reverse().find((s) => s.startIndex <= p.index);
      if (step?.name && !item.names.includes(step.name) && item.names.length < 3) item.names.push(step.name);
      byCheck.set(i.check, item);
    }
    if (any) unknownPoints++;
  }
  const POINT_WEIGHT_M = 20;
  const denom = distance + POINT_WEIGHT_M * points.length;
  const confidence = denom > 0 ? Math.max(0, 1 - (unknownLen + POINT_WEIGHT_M * unknownPoints) / denom) : 1;
  const unknowns = [...byCheck.values()]
    .map((u): UnknownItem => ({ check: u.check, places: u.places, lengthM: Math.round(u.lengthM), names: u.names }))
    .sort((a, b) => UNKNOWN_ORDER.indexOf(a.check) - UNKNOWN_ORDER.indexOf(b.check));
  return { summary, unknowns, confidence };
}

function countIssues(c: Built, check: CheckId, pred: (i: Issue) => boolean): number {
  let n = 0;
  for (const p of c.route.points) if (p.issues.some((i) => i.check === check && pred(i))) n++;
  return n;
}

const UNKNOWN_KEY: Partial<Record<CheckId, string>> = { incline: 'slope', width: 'width', surface: 'surface', lit: 'lit' };

/** Headline and "Why this route?" list (DESIGN §11.3 rule; docs/VOICE.md §5.2 order). */
/** Whole minutes as a route card shows them ("Less than 1 min" counts as 0). */
function cardMinutes(seconds: number): number {
  return seconds < 60 ? 0 : roundWalkMinutes(seconds / 60);
}

/** Least length (m) a street must add over every other choice before it names a route ("Via San Andres Street"). */
const VIA_MIN_M = 25;

/**
 * For each kept route, the named street it uses most beyond the other choices, so cards that look alike in time and
 * distance still say how they differ. Each street names at most one route; routes with no clear difference get none.
 */
function viaStreets(kept: Built[]): Map<Built, string> {
  const out = new Map<Built, string>();
  if (kept.length < 2) return out;
  const lengths = kept.map((c) => {
    const m = new Map<string, number>();
    for (const s of c.route.steps) if (s.name && s.kind !== 'crossing') m.set(s.name, (m.get(s.name) ?? 0) + s.lengthM);
    return m;
  });
  kept.forEach((c, i) => {
    let best: string | null = null;
    let margin = VIA_MIN_M;
    for (const [name, own] of lengths[i]!) {
      const others = Math.max(0, ...lengths.filter((_, j) => j !== i).map((m) => m.get(name) ?? 0));
      if (own - others >= margin) {
        margin = own - others;
        best = name;
      }
    }
    if (best) out.set(c, best);
  });
  return out;
}

function reasonsFor(c: Built, p: Profile, baselineBad: Set<CheckId>, kind: RouteKind, minutes: number): { headline: Reason; reasons: Reason[]; cautions: Reason[] } {
  const reasons: Reason[] = [];
  const avoided = AVOID_ORDER.filter((k) => baselineBad.has(k) && !c.badChecks.has(k));
  const avoidKey: Partial<Record<CheckId, string>> = {
    steps: 'stairs', kerb: 'high_curbs', incline: 'steep', width: 'narrow', barrier: 'barriers', wheelchair_tag: 'barriers',
    surface: 'rough', access: 'barriers', crossing: 'barriers', flood: 'flood', hours: 'closed_venue', reported: 'reported',
  };
  // 1. the decision
  for (const k of avoided) {
    const key = `route_why_avoids_${avoidKey[k]}` as MessageKey;
    if (!reasons.some((r) => r.key === key)) reasons.push({ key });
  }
  if (!p.limits.stairsAllowed.value && !avoided.includes('steps')) reasons.push({ key: 'route_why_no_steps_recorded' });
  // 2. what we know
  // A crossing with no traffic light recorded is "ok, with caution": count it once, never as a traffic light too.
  const signals = countIssues(c, 'crossing', (i) => i.state === 'ok' && !i.caution);
  const cautionCrossings = countIssues(c, 'crossing', (i) => i.state === 'ok' && !!i.caution);
  const curbsOk = countIssues(c, 'kerb', (i) => i.state === 'ok');
  const steps = c.route.steps.filter((s) => s.issues.some((i) => i.check === 'steps' && i.caution)).length;
  if (curbsOk > 0) reasons.push({ key: 'route_why_curbs_fit', params: { count: curbsOk } });
  if (signals > 0) reasons.push({ key: 'route_why_signal_crossings', params: { count: signals } });
  // The card face repeats these two cautions word for word, so the card and "Why this route?" always agree.
  const cautions: Reason[] = [];
  if (cautionCrossings > 0) cautions.push({ key: 'route_why_crossings_no_signal', params: { count: cautionCrossings } });
  if (steps > 0) cautions.push({ key: 'route_why_has_steps', params: { count: steps } });
  reasons.push(...cautions);
  const len = Math.max(1, c.route.distanceM);
  const litOk = c.route.steps.filter((s) => s.issues.some((i) => i.check === 'lit' && i.state === 'ok')).reduce((a, s) => a + s.lengthM, 0);
  const unlit = c.route.steps.filter((s) => s.issues.some((i) => i.check === 'lit' && i.caution)).reduce((a, s) => a + s.lengthM, 0);
  if (p.prefs.night && litOk / len >= 0.5) reasons.push({ key: 'route_why_lit_mostly' });
  if (p.prefs.night && unlit > 0) reasons.push({ key: 'route_why_unlit_parts' });
  const covered = c.route.steps.filter((s) => s.issues.some((i) => i.check === 'covered' && i.state === 'ok')).reduce((a, s) => a + s.lengthM, 0);
  if (p.prefs.rain && covered / len >= 0.5) reasons.push({ key: 'route_why_covered_mostly' });
  else if (p.prefs.rain && covered > 0) reasons.push({ key: 'route_why_covered_some' });
  // 3. what we don't know
  for (const u of c.route.unknowns) {
    if (u.check === 'kerb' || u.check === 'crossing' || u.check === 'barrier') {
      reasons.push({ key: `route_why_unknown_${u.check === 'kerb' ? 'curb' : u.check}` as MessageKey, params: { count: u.places } });
    } else if (UNKNOWN_KEY[u.check]) {
      reasons.push({ key: `route_why_unknown_${UNKNOWN_KEY[u.check]}_${u.lengthM / len > 0.5 ? 'most' : 'some'}` as MessageKey });
    }
  }
  // 4. the trade-off
  if (minutes >= 1) reasons.push({ key: 'route_why_tradeoff_longer', params: { count: minutes } });
  // 5. how well checked
  if (c.route.checkedLevel === 'not') reasons.push({ key: 'route_why_few_checked' });
  // Nothing to warn about and nothing avoided: still answer "Why?" in one plain line.
  if (!reasons.length) reasons.push({ key: 'route_why_fits' });

  // Headline: most important barrier avoided; else the biggest unknown; else the main trade-off.
  let headline: Reason;
  const firstAvoided = avoided[0];
  if (firstAvoided) headline = { key: `route_card_reason_avoids_${avoidKey[firstAvoided]}` as MessageKey };
  else if (p.prefs.rain && covered / len >= 0.5) headline = { key: 'route_card_reason_covered_mostly' };
  else if (p.prefs.night && litOk / len >= 0.5) headline = { key: 'route_card_reason_lit_mostly' };
  else if (c.route.checkedLevel === 'not') headline = { key: 'route_card_reason_few_checked' };
  else if (c.route.unknowns.length && c.route.checkedLevel === 'partly') {
    headline = { key: kind === 'fastest' ? 'route_card_reason_shorter_unchecked' : 'route_card_reason_parts_unchecked' };
  } else if (kind === 'fastest') headline = { key: 'route_card_reason_shortest' };
  else if (cautionCrossings === 0 && signals > 0) headline = { key: 'route_card_reason_signal_crossings' };
  else headline = { key: 'route_card_reason_fits' };
  return { headline, reasons, cautions };
}

const BLOCK_KEY: Record<CheckId, string> = {
  steps: 'steps', incline: 'steep', width: 'narrow', kerb: 'curb', surface: 'rough', crossing: 'crossing', barrier: 'barrier',
  access: 'closed', lit: 'closed', road: 'closed', wheelchair_tag: 'not_wheelchair', avoided: 'avoided',
  covered: 'closed', hours: 'venue_closed', flood: 'flood', reported: 'reported',
};

/** Checks with their own "not checked" no-route sentence; any other cautious-mode unknown uses the general one. */
const UNKNOWN_BLOCK_KEY: Partial<Record<CheckId, string>> = { kerb: 'curb', crossing: 'crossing' };

function blockerReason(i: Issue, name: string | null): Reason {
  if (i.check === 'hours' && i.state === 'unknown') return { key: 'planner_missing' };
  const base = i.state === 'unknown'
    ? `plan_no_route_unknown_${UNKNOWN_BLOCK_KEY[i.check] ?? 'other'}`
    : `plan_no_route_block_${BLOCK_KEY[i.check]}`;
  return name ? { key: `${base}_named` as MessageKey, params: { streetName: name } } : { key: base as MessageKey };
}

const DETAIL_SUFFIX: Record<string, string> = { ok: 'ok', bad: 'bad', unknown: 'unknown' };

function explanation(
  segment: SegmentRef, name: string | null, kind: string, lengthM: number, as: Assessment, avoided: boolean,
  blockedUnknown: boolean, profile: Profile, extractDate: number, closed = false, reported = false,
): SegmentExplanation {
  const details: DetailLine[] = [];
  for (const i of as.issues) {
    if (i.check === 'avoided') continue;
    const suffix = i.caution ? 'caution' : DETAIL_SUFFIX[i.state];
    details.push({ check: i.check, state: i.state, reason: { key: `map_street_why_${i.check}_${suffix}` as MessageKey } });
  }
  if (avoided) details.unshift({ check: 'avoided', state: 'bad', reason: { key: 'map_street_why_avoided_bad' } });
  if (reported) details.unshift({ check: 'reported', state: 'bad', reason: { key: 'map_street_why_reported_bad' } });
  if (closed) details.unshift({ check: 'flood', state: 'bad', reason: { key: 'map_street_why_flood_bad' } });
  const knownBad = avoided || closed || reported || (as.blocked && !blockedUnknown);
  const state: SegmentExplanation['state'] = knownBad ? 'blocked'
    : as.issues.some((i) => i.state === 'unknown' && !i.quiet) ? 'not_checked' : 'fits';
  void profile;
  return { segment, name, kind, lengthM, state, avoidedByYou: avoided, excluded: avoided || closed || reported || as.blocked, details, extractDate };
}

export { Cancelled };
export type { CostMode, PathEdge };
