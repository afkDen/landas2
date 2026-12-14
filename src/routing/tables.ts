/**
 * Per-tile cost tables for one (profile, avoid list): each distinct attribute record is assessed once
 * (`assessEdge`), each node once per (record, corner) pair (`assessNode`), then looked up in typed arrays by the
 * search. Cached on the tile object (dropped with the tile by the LRU).
 */
import { assessEdge, assessNode, type Assessment } from './cost';
import { profileKey } from './profiles';
import { TOUCH_PEDESTRIAN, TOUCH_ROAD, type LoadedTile } from './tiles';
import type { AvoidOverride, Profile } from './types';

/** edgeBlocked / nodeBlocked values */
export const OPEN = 0;
export const BLOCKED = 1;
export const BLOCKED_UNKNOWN = 2;
export const AVOIDED = 3;

export interface CostTables {
  attrAssess: Assessment[];
  attrFactor: Float64Array;
  attrAdd: Float64Array;
  edgeBlocked: Uint8Array;
  nodeBlocked: Uint8Array;
  nodeAdd: Float64Array;
  /** Assessment of a node (internal nodes; null for plain vertices with nothing to check). */
  nodeAssess(local: number): Assessment | null;
}

const cache = new WeakMap<LoadedTile, Map<string, CostTables>>();

export function avoidKey(avoid: AvoidOverride[]): string {
  return avoid.map((a) => (a.type === 'street' ? `s${a.way}` : a.type === 'segment' ? `g${a.way}:${a.seq}` : `p${a.x},${a.y}`)).sort().join(',');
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
  for (const a of avoid) {
    if (a.type === 'street') streets.add(a.way);
    else if (a.type === 'segment') segments.add(`${a.way}:${a.seq}`);
    else points.add(`${a.x},${a.y}`);
  }
  const m = g.edgeFrom.length;
  const edgeBlocked = new Uint8Array(m);
  for (let e = 0; e < m; e++) {
    const as = attrAssess[g.edgeAttr[e] as number]!;
    if (as.blocked) edgeBlocked[e] = as.blockedByUnknown ? BLOCKED_UNKNOWN : BLOCKED;
    const way = g.edgeWay[e] as number;
    if (streets.has(way) || (segments.size && segments.has(`${way}:${g.edgeSeq[e]}`))) edgeBlocked[e] = AVOIDED;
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
  return { attrAssess, attrFactor, attrAdd, edgeBlocked, nodeBlocked, nodeAdd, nodeAssess };
}
