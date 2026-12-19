/**
 * A* over the tiled graph. Nodes are global ids (`slot * NODE_STRIDE + local`, internal nodes only: a ghost is
 * resolved to the same OSM node in its home tile before it enters the search). Tiles load lazily when the frontier
 * reaches a ghost whose home tile is not in memory. Costs come from per-tile, per-profile tables (`tables.ts`).
 */
import { distE7 } from './geo';
import { ghostHome, NODE_STRIDE, type LoadedTile, type TileStore } from './tiles';
import { tablesFor, type CostTables } from './tables';
import type { AvoidOverride, Profile } from './types';

/** fit = the profile's full cost; short = length only (hard limits still apply); open = length only, blocked parts
 *  allowed at a large fixed cost (no-route analysis: the fewest barriers between start and destination); free = length
 *  only, nothing blocked (the plain shortest way, the baseline for "Avoids stairs"). */
export type CostMode = 'fit' | 'short' | 'open' | 'free';
export const OPEN_BLOCK_COST = 5000;

export const segKey = (way: number, seq: number): number => way * 65536 + seq;

export interface Seed {
  node: number;
  cost: number;
}

export interface Snap {
  tile: LoadedTile;
  edge: number;
  /** Metres from the edge's from-node to the projected point. */
  along: number;
  lengthM: number;
  x: number;
  y: number;
  dist: number;
}

export interface SearchContext {
  store: TileStore;
  /** Original destination pin in E7 units, before projection onto a path. */
  destination?: readonly [number, number];
  profile: Profile;
  avoid: AvoidOverride[];
  isCancelled?: () => boolean;
}

export interface PathEdge {
  slot: number;
  edge: number;
  /** true = walked from the edge's from-node to its to-node. */
  forward: boolean;
}

export interface SearchResult {
  /** Edges between the start node and the end node (start/end partial edges excluded). */
  edges: PathEdge[];
  startNode: number;
  endNode: number;
  cost: number;
  /** Reached through the snapped edge directly (start and end on the same edge). */
  sameEdge: boolean;
}

export interface Exploration {
  found: SearchResult | null;
  /** Settled node closest (straight line) to the destination, for "the closest you can get". */
  closestNode: number;
  closestDist: number;
  expanded: number;
}

class Heap {
  private f = new Float64Array(1024);
  private v = new Int32Array(1024);
  size = 0;
  push(f: number, v: number) {
    if (this.size === this.f.length) {
      const nf = new Float64Array(this.size * 2); nf.set(this.f); this.f = nf;
      const nv = new Int32Array(this.size * 2); nv.set(this.v); this.v = nv;
    }
    let i = this.size++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if ((this.f[p] as number) <= f) break;
      this.f[i] = this.f[p] as number; this.v[i] = this.v[p] as number; i = p;
    }
    this.f[i] = f; this.v[i] = v;
  }
  topF(): number {
    return this.f[0] as number;
  }
  pop(): number {
    const top = this.v[0] as number;
    const n = --this.size;
    const lf = this.f[n] as number, lv = this.v[n] as number;
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= n) break;
      if (c + 1 < n && (this.f[c + 1] as number) < (this.f[c] as number)) c++;
      if ((this.f[c] as number) >= lf) break;
      this.f[i] = this.f[c] as number; this.v[i] = this.v[c] as number; i = c;
    }
    this.f[i] = lf; this.v[i] = lv;
    return top;
  }
}

/** Growable per-node search state. */
class Space {
  readonly idx = new Map<number, number>();
  id = new Float64Array(4096);
  g = new Float64Array(4096);
  parent = new Int32Array(4096);
  parentEdge = new Float64Array(4096);
  closed = new Uint8Array(4096);
  n = 0;
  get(id: number): number {
    let i = this.idx.get(id);
    if (i !== undefined) return i;
    i = this.n++;
    if (i === this.id.length) this.grow();
    this.idx.set(id, i);
    this.id[i] = id; this.g[i] = Infinity; this.parent[i] = -1; this.parentEdge[i] = -1; this.closed[i] = 0;
    return i;
  }
  private grow() {
    const len = this.id.length * 2;
    const f = (a: Float64Array) => { const b = new Float64Array(len); b.set(a); return b; };
    this.id = f(this.id); this.g = f(this.g); this.parentEdge = f(this.parentEdge);
    const p = new Int32Array(len); p.set(this.parent); this.parent = p;
    const c = new Uint8Array(len); c.set(this.closed); this.closed = c;
  }
}

export class Cancelled extends Error {
  override name = 'AbortError';
}

/** Global id of a tile's local node, loading a ghost's home tile when needed; null if it cannot be stitched. */
export async function globalNode(store: TileStore, t: LoadedTile, local: number): Promise<number | null> {
  if (local < t.g.internalCount) return t.slot * NODE_STRIDE + local;
  const gi = local - t.g.internalCount;
  const cached = t.ghostGlobal[gi] as number;
  if (!Number.isNaN(cached)) return cached < 0 ? null : cached;
  const h = ghostHome(t, local);
  if (!h || !(await store.has(h.key))) {
    t.ghostGlobal[gi] = -1;
    return null;
  }
  const home = await store.get(h.key);
  const hl = home.osmToLocal.get(h.osm);
  const id = hl === undefined ? -1 : home.slot * NODE_STRIDE + hl;
  t.ghostGlobal[gi] = id;
  return id < 0 ? null : id;
}

export function nodeXY(store: TileStore, id: number): [number, number] {
  const t = store.bySlotId(Math.floor(id / NODE_STRIDE));
  const l = id % NODE_STRIDE;
  return [t.g.nodeX[l] as number, t.g.nodeY[l] as number];
}

/** Cost of walking `meters` of edge `e` (fraction of a whole edge when partial) in a mode; Infinity = not allowed. */
export function edgeCost(tb: CostTables, t: LoadedTile, e: number, meters: number, mode: CostMode, penalty: number): number {
  const blocked = tb.edgeBlocked[e] as number;
  if (mode === 'free') return meters;
  if (mode === 'open') return meters + (blocked ? OPEN_BLOCK_COST : 0);
  if (blocked) return Infinity;
  if (mode === 'short') return meters;
  const a = t.g.edgeAttr[e] as number;
  const full = (t.g.edgeLengthDm[e] as number) / 10;
  const frac = full > 0 ? meters / full : 1;
  return (meters * (tb.attrFactor[a] as number) + ((tb.attrAdd[a] as number) + (tb.edgeAdd[e] as number)) * frac) * penalty;
}

export function nodeCost(tb: CostTables, local: number, mode: CostMode): number {
  const blocked = tb.nodeBlocked[local] as number;
  if (mode === 'free') return 0;
  if (mode === 'open') return blocked ? OPEN_BLOCK_COST : 0;
  if (blocked) return Infinity;
  return mode === 'short' ? 0 : (tb.nodeAdd[local] as number);
}

const YIELD_EVERY = 20000;
/** A route may be up to 2.5 times the straight line, or 3 km more (whichever is larger), before the search gives up. */
export const ELLIPSE_FACTOR = 2.5;
export const ELLIPSE_MIN_EXTRA_M = 3000;
const MAX_EXPANSIONS = 3_000_000;

/**
 * A* from the start snap to the end snap. `penalties` multiplies the cost of segments (alternative routes).
 * Explores until the best path is proven, the frontier empties, or MAX_EXPANSIONS.
 */
export async function astar(
  ctx: SearchContext, start: Snap, end: Snap, mode: CostMode, penalties?: Map<number, number>,
): Promise<Exploration> {
  const { store, profile, avoid } = ctx;
  const tables = (t: LoadedTile) => tablesFor(t, profile, avoid);
  const pen = (t: LoadedTile, e: number) =>
    penalties?.get(segKey(t.g.edgeWay[e] as number, t.g.edgeSeq[e] as number)) ?? 1;
  const tx = end.x, ty = end.y;
  const [pinX, pinY] = ctx.destination ?? [tx, ty];
  const h = (x: number, y: number) => distE7(x, y, tx, ty) * 0.99;
  // Search ellipse: never wander further than a generous detour (keeps unreachable searches bounded).
  const direct = distE7(start.x, start.y, tx, ty);
  const ellipse = Math.max(direct * ELLIPSE_FACTOR, direct + ELLIPSE_MIN_EXTRA_M);
  const inEllipse = (x: number, y: number) => distE7(start.x, start.y, x, y) + distE7(x, y, tx, ty) <= ellipse;

  const space = new Space();
  const heap = new Heap();
  let best = Infinity;
  let bestEnd = -1;
  let sameEdge = false;

  // Start and end on the same edge: the direct walk is a candidate.
  if (start.tile === end.tile && start.edge === end.edge) {
    const c = edgeCost(tables(start.tile), start.tile, start.edge, Math.abs(end.along - start.along), mode, 1);
    if (c < best) {
      best = c;
      sameEdge = true;
    }
  }

  // Seeds: both ends of the start edge, targets: both ends of the end edge.
  const st = start.tile, sg = st.g;
  const stb = tables(st);
  const targets = new Map<number, number>();
  const et = end.tile, eg = et.g;
  const etb = tables(et);
  for (const [local, meters] of [[eg.edgeFrom[end.edge] as number, end.along], [eg.edgeTo[end.edge] as number, end.lengthM - end.along]] as const) {
    const id = await globalNode(store, et, local);
    if (id === null) continue;
    // A target node the profile may not pass (a curb too high, an avoided corner) is never a way onto the last edge.
    const tslot = Math.floor(id / NODE_STRIDE);
    if (nodeCost(tables(store.bySlotId(tslot)), id - tslot * NODE_STRIDE, mode) === Infinity) continue;
    const c = edgeCost(etb, et, end.edge, meters, mode, 1);
    if (c < Infinity) targets.set(id, Math.min(targets.get(id) ?? Infinity, c));
  }
  for (const [local, meters] of [[sg.edgeFrom[start.edge] as number, start.along], [sg.edgeTo[start.edge] as number, start.lengthM - start.along]] as const) {
    const id = await globalNode(store, st, local);
    if (id === null) continue;
    const slot0 = Math.floor(id / NODE_STRIDE);
    const c = edgeCost(stb, st, start.edge, meters, mode, 1)
      + nodeCost(tables(store.bySlotId(slot0)), id - slot0 * NODE_STRIDE, mode);
    if (c === Infinity) continue;
    const i = space.get(id);
    if (c < (space.g[i] as number)) {
      space.g[i] = c;
      const [x, y] = nodeXY(store, id);
      heap.push(c + h(x, y), i);
    }
  }

  let closestNode = -1;
  let closestDist = Infinity;
  let expanded = 0;
  while (heap.size > 0) {
    if (heap.topF() >= best) break;
    const i = heap.pop();
    if (space.closed[i]) continue;
    space.closed[i] = 1;
    const id = space.id[i] as number;
    const g0 = space.g[i] as number;
    const tgt = targets.get(id);
    if (tgt !== undefined && g0 + tgt < best) {
      best = g0 + tgt;
      bestEnd = i;
      sameEdge = false;
    }
    const slot = Math.floor(id / NODE_STRIDE);
    const local = id - slot * NODE_STRIDE;
    const t = store.bySlotId(slot);
    const tg = t.g;
    const x = tg.nodeX[local] as number, y = tg.nodeY[local] as number;
    const d = distE7(x, y, pinX, pinY);
    if (d < closestDist) {
      closestDist = d;
      closestNode = id;
    }
    if (++expanded % YIELD_EVERY === 0) {
      if (ctx.isCancelled) {
        await new Promise((r) => setTimeout(r, 0));
        if (ctx.isCancelled()) throw new Cancelled('route cancelled');
      }
      if (expanded >= MAX_EXPANSIONS) break;
    }
    const tb = tables(t);
    if (mode !== 'open' && mode !== 'free' && tb.nodeBlocked[local]) continue;
    for (let k = t.adjStart[local] as number, kEnd = t.adjStart[local + 1] as number; k < kEnd; k++) {
      const e = t.adjEdge[k] as number;
      const from = tg.edgeFrom[e] as number;
      const other = from === local ? (tg.edgeTo[e] as number) : from;
      if (other === local) continue;
      const ec = edgeCost(tb, t, e, (tg.edgeLengthDm[e] as number) / 10, mode, mode === 'fit' ? pen(t, e) : 1);
      if (ec === Infinity) continue;
      let nid: number;
      let ntb: CostTables;
      let nlocal: number;
      if (other < tg.internalCount) {
        nid = slot * NODE_STRIDE + other;
        ntb = tb;
        nlocal = other;
      } else {
        const r = await globalNode(store, t, other);
        if (r === null) continue;
        nid = r;
        const nslot = Math.floor(r / NODE_STRIDE);
        nlocal = r - nslot * NODE_STRIDE;
        ntb = tables(store.bySlotId(nslot));
      }
      const nc = nodeCost(ntb, nlocal, mode);
      if (nc === Infinity) continue;
      const g1 = g0 + ec + nc;
      const j = space.get(nid);
      if (g1 < (space.g[j] as number) && !space.closed[j]) {
        space.g[j] = g1;
        space.parent[j] = i;
        space.parentEdge[j] = slot * NODE_STRIDE + e;
        const [nx, ny] = nodeXY(store, nid);
        if (!inEllipse(nx, ny)) continue;
        heap.push(g1 + h(nx, ny), j);
      }
    }
  }

  let found: SearchResult | null = null;
  if (sameEdge && best < Infinity) {
    found = { edges: [], startNode: -1, endNode: -1, cost: best, sameEdge: true };
  } else if (bestEnd >= 0) {
    const edges: PathEdge[] = [];
    let i = bestEnd;
    while ((space.parent[i] as number) >= 0) {
      const pe = space.parentEdge[i] as number;
      const slot = Math.floor(pe / NODE_STRIDE);
      const e = pe - slot * NODE_STRIDE;
      const t = store.bySlotId(slot);
      const prevId = space.id[space.parent[i] as number] as number;
      const prevLocal = prevId - Math.floor(prevId / NODE_STRIDE) * NODE_STRIDE;
      // forward if the walk left the edge's from-node (the parent is the from-node in the parent's tile)
      const forward = Math.floor(prevId / NODE_STRIDE) === slot && (t.g.edgeFrom[e] as number) === prevLocal;
      edges.push({ slot, edge: e, forward });
      i = space.parent[i] as number;
    }
    edges.reverse();
    found = { edges, startNode: space.id[i] as number, endNode: space.id[bestEnd] as number, cost: best, sameEdge: false };
  }
  return { found, closestNode, closestDist, expanded };
}

export type { CostTables };
