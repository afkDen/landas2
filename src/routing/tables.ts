/**
 * Per-tile cost tables for one (profile, avoid list): each distinct attribute record is assessed once
 * (`assessEdge`), each node once per (record, corner) pair (`assessNode`), then looked up in typed arrays by the
 * search. Cached on the tile object (dropped with the tile by the LRU).
 */
import { assessEdge, assessNode, type Assessment } from './cost';
import { M_PER_E7, projectOnPolyline } from './geo';
import { profileKey } from './profiles';
import { TOUCH_PEDESTRIAN, TOUCH_ROAD, type LoadedTile } from './tiles';
import type { AvoidOverride, Profile } from './types';

/** edgeBlocked / nodeBlocked values */
export const OPEN = 0;
export const BLOCKED = 1;
export const BLOCKED_UNKNOWN = 2;
export const AVOIDED = 3;
/** Closed for everyone by a mode (an active reported flood). */
export const CLOSED = 4;
/** Closed for this profile by a problem people reported (src/modes/reports.ts). */
export const REPORTED = 5;

export interface CostTables {
  attrAssess: Assessment[];
  attrFactor: Float64Array;
  attrAdd: Float64Array;
  edgeBlocked: Uint8Array;
  nodeBlocked: Uint8Array;
  nodeAdd: Float64Array;
  /** Extra metres for a whole edge near a reported problem the profile should go around (0 = none). */
  edgeAdd: Float64Array;
  /** Assessment of a node (internal nodes; null for plain vertices with nothing to check). */
  nodeAssess(local: number): Assessment | null;
}

const cache = new WeakMap<LoadedTile, Map<string, CostTables>>();

export function avoidKey(avoid: AvoidOverride[]): string {
  return avoid.map((a) => (a.type === 'street' ? `s${a.way}` : a.type === 'segment' ? `g${a.way}:${a.seq}`
    : a.type === 'closure' ? `c${a.cause[0]}${a.x},${a.y},${a.radiusM}`
      : a.type === 'penalty' ? `r${a.x},${a.y},${a.radiusM},${a.extraM}` : `p${a.x},${a.y}`)).sort().join(',');
}

export function isCorner(t: LoadedTile, local: number): boolean {
  const m = t.kindMask[local] as number;
  return (m & TOUCH_PEDESTRIAN) !== 0 && (m & TOUCH_ROAD) !== 0;
}

export function tablesFor(t: LoadedTile, p: Profile, avoid: AvoidOverride[]): CostTables {
  const key = `${profileKey(p)}#${avoidKey(avoid)}`;
  let perTile = cache.get(t);
  if (!perTile) cache.set(t, (perTile = new Map()));
  const have = perTile.get(key);
  if (have) return have;
  const built = build(t, p, avoid);
  perTile.set(key, built);
  return built;
}

function build(t: LoadedTile, p: Profile, avoid: AvoidOverride[]): CostTables {
  const g = t.g;
  const nA = g.attrs.length;
  const attrAssess = g.attrs.map((a) => assessEdge(a, p));
  const attrFactor = new Float64Array(nA);
  const attrAdd = new Float64Array(nA);
  for (let i = 0; i < nA; i++) {
    attrFactor[i] = attrAssess[i]!.factor;
    attrAdd[i] = attrAssess[i]!.add;
  }
  const streets = new Set<number>();
  const segments = new Set<string>();
  const points = new Set<string>();
  const closures: Area[] = [];
  const reported: Area[] = [];
  const penalties: Array<Area & { extraM: number }> = [];
  for (const a of avoid) {
    if (a.type === 'street') streets.add(a.way);
    else if (a.type === 'segment') segments.add(`${a.way}:${a.seq}`);
    else if (a.type === 'closure') (a.cause === 'flood' ? closures : reported).push(a);
    else if (a.type === 'penalty') penalties.push(a);
    else points.add(`${a.x},${a.y}`);
  }
  const m = g.edgeFrom.length;
  const edgeBlocked = new Uint8Array(m);
  const edgeAdd = new Float64Array(m);
  for (let e = 0; e < m; e++) {
    const as = attrAssess[g.edgeAttr[e] as number]!;
    if (as.blocked) edgeBlocked[e] = as.blockedByUnknown ? BLOCKED_UNKNOWN : BLOCKED;
    const way = g.edgeWay[e] as number;
    if (p.prefs.passage?.closedWays.includes(way)) edgeBlocked[e] = BLOCKED;
    if (streets.has(way) || (segments.size && segments.has(`${way}:${g.edgeSeq[e]}`))) edgeBlocked[e] = AVOIDED;
    if (reported.length && nearClosure(t, e, reported)) edgeBlocked[e] = REPORTED;
    if (closures.length && nearClosure(t, e, closures)) edgeBlocked[e] = CLOSED;
    // Several reports near one street add up (each is a separate problem on the way).
    for (const pen of penalties) if (nearClosure(t, e, [pen])) edgeAdd[e] = (edgeAdd[e] as number) + pen.extraM;
  }
  const n = g.nodeX.length;
  const nodeBlocked = new Uint8Array(n);
  const nodeAdd = new Float64Array(n);
  const memo = new Map<number, Assessment>();
  const nodeAssess = (local: number): Assessment | null => {
    const rec = g.nodeAttr[local] as number;
    const corner = isCorner(t, local);
    if (rec < 0 && !corner) return null;
    const k = (rec + 1) * 2 + (corner ? 1 : 0);
    let as = memo.get(k);
    if (!as) memo.set(k, (as = assessNode(rec >= 0 ? g.attrs[rec]! : null, corner, p)));
    return as;
  };
  for (let i = 0; i < g.internalCount; i++) {
    const as = nodeAssess(i);
    if (as) {
      nodeAdd[i] = as.add;
      if (as.blocked) nodeBlocked[i] = as.blockedByUnknown ? BLOCKED_UNKNOWN : BLOCKED;
    }
    if (points.size && points.has(`${g.nodeX[i]},${g.nodeY[i]}`)) nodeBlocked[i] = AVOIDED;
  }
  return { attrAssess, attrFactor, attrAdd, edgeBlocked, nodeBlocked, nodeAdd, edgeAdd, nodeAssess };
}

type Area = { x: number; y: number; radiusM: number };

/** Is any part of edge e within a closure's radius? A cheap box test first, then the distance to the polyline. */
function nearClosure(t: LoadedTile, e: number, closures: Area[]): boolean {
  const g = t.g;
  const f = g.edgeFrom[e] as number, to = g.edgeTo[e] as number;
  const pts = [g.nodeX[f] as number, g.nodeY[f] as number];
  for (let k = g.edgeShapeStart[e] as number; k < (g.edgeShapeStart[e + 1] as number); k++) pts.push(g.shapeX[k] as number, g.shapeY[k] as number);
  pts.push(g.nodeX[to] as number, g.nodeY[to] as number);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < pts.length; i += 2) {
    const x = pts[i] as number, y = pts[i + 1] as number;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  for (const c of closures) {
    // Longitude degrees are shorter than latitude degrees away from the equator; at Philippine latitudes the
    // factor is above 0.95, so dividing by M_PER_E7 alone keeps the box generous.
    const r = c.radiusM / M_PER_E7 / 0.9;
    if (c.x < minX - r || c.x > maxX + r || c.y < minY - r || c.y > maxY + r) continue;
    if (projectOnPolyline(c.x, c.y, pts).dist <= c.radiusM) return true;
  }
  return false;
}
