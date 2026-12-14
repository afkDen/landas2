/**
 * Graph tiles for the router: the tile index (`graph/tiles.json`), tile lookup for a point (z12, then deeper
 * children), loading through a pluggable source (HTTP in the worker, files in Node tests), gzip handling, per-tile
 * adjacency, ghost stitching by OSM id, and an in-memory LRU. Format: docs/graph-format.md (T018).
 */
import { decodeGraphTile, EdgeKind, GRAPH_BASE_ZOOM, isGzip, type GraphTile } from './graph-format';

export interface TileIndex {
  baseZoom: number;
  maxZoom: number;
  /** "YYYY-MM-DD" */
  extractDate: string;
  /** "z/x/y" of every published tile. */
  tiles: Set<string>;
}

export function parseTileIndex(json: unknown): TileIndex {
  const j = json as { format?: string; base_zoom?: number; max_zoom?: number; extract_date?: string; tiles?: number[][] };
  if (j?.format !== 'landas-graph' || !Array.isArray(j.tiles)) throw new Error('not a LANDAS graph tile index');
  return {
    baseZoom: j.base_zoom ?? GRAPH_BASE_ZOOM,
    maxZoom: j.max_zoom ?? GRAPH_BASE_ZOOM,
    extractDate: j.extract_date ?? '',
    tiles: new Set(j.tiles.map((t) => `${t[0]}/${t[1]}/${t[2]}`)),
  };
}

const MAX_LAT = 85.05112878;

/** Web Mercator tile of a point; same formula as pipeline/graph/tiles.py. */
export function tileOf(lon: number, lat: number, z: number): [number, number] {
  const n = 2 ** z;
  const la = Math.max(-MAX_LAT, Math.min(MAX_LAT, lat));
  const tx = Math.floor(((lon + 180) / 360) * n);
  const r = (la * Math.PI) / 180;
  const ty = Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n);
  return [Math.min(Math.max(tx, 0), n - 1), Math.min(Math.max(ty, 0), n - 1)];
}

/** The one listed tile that holds a point (z12, else the deepest child that is listed), or null: no walkable data. */
export function findTile(index: TileIndex, lon: number, lat: number): string | null {
  for (let z = index.baseZoom; z <= index.maxZoom; z++) {
    const [x, y] = tileOf(lon, lat, z);
    const key = `${z}/${x}/${y}`;
    if (index.tiles.has(key)) return key;
  }
  return null;
}

/** Where tile bytes come from. Implementations must return the file body as stored (gzip or plain). */
export interface TileSource {
  index(): Promise<unknown>;
  tile(z: number, x: number, y: number, signal?: AbortSignal): Promise<Uint8Array>;
}

/** Reads `{base}/graph/tiles.json` and `{base}/graph/{z}/{x}/{y}.bin` over HTTP (GitHub Pages, ARCHITECTURE ADR-2). */
export class HttpTileSource implements TileSource {
  private readonly base: string;
  constructor(base: string) {
    this.base = base.replace(/\/+$/, '');
  }
  async index(): Promise<unknown> {
    const r = await fetch(`${this.base}/graph/tiles.json`);
    if (!r.ok) throw new Error(`tile index: HTTP ${r.status}`);
    return r.json();
  }
  async tile(z: number, x: number, y: number, signal?: AbortSignal): Promise<Uint8Array> {
    const r = await fetch(`${this.base}/graph/${z}/${x}/${y}.bin`, { signal });
    if (!r.ok) throw new Error(`graph tile ${z}/${x}/${y}: HTTP ${r.status}`);
    return new Uint8Array(await r.arrayBuffer());
  }
}

export async function gunzip(bytes: Uint8Array): Promise<Uint8Array> {
  if (!isGzip(bytes)) return bytes;
  const stream = new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Bits of `kindMask`: which kinds of edge meet at a node (for corner detection). */
export const TOUCH_PEDESTRIAN = 1; // footway, sidewalk, path, pedestrian street, platform, corridor
export const TOUCH_ROAD = 2; // a road or a crossing way: stepping onto it from a sidewalk usually means a curb

const PEDESTRIAN_KINDS = new Set<number>([
  EdgeKind.footway, EdgeKind.sidewalk, EdgeKind.path, EdgeKind.pedestrian, EdgeKind.platform, EdgeKind.corridor,
]);

export function isRoadKind(kind: number): boolean {
  return kind === EdgeKind.crossing || (kind >= EdgeKind.living_street && kind <= EdgeKind.other && kind !== EdgeKind.cycleway);
}

/** A decoded tile plus the router's indexes. Node ids are global: `slot * NODE_STRIDE + local`. */
export interface LoadedTile {
  key: string;
  slot: number;
  g: GraphTile;
  /** CSR adjacency over all nodes: adjacent edges of node i are adjEdge[adjStart[i] .. adjStart[i+1]). */
  adjStart: Uint32Array;
  adjEdge: Uint32Array;
  /** Per node: TOUCH_* bits. */
  kindMask: Uint8Array;
  /** OSM id -> local index, for internal nodes on border-crossing edges (home = 0 entries). */
  osmToLocal: Map<number, number>;
  /** Per ghost (local - internalCount): index into g.idNode/idOsm/idHome, or -1. */
  ghostEntry: Int32Array;
  /** Per ghost: resolved global node id in its home tile, NaN until resolved. */
  ghostGlobal: Float64Array;
}

export const NODE_STRIDE = 2 ** 22;

export function buildLoadedTile(key: string, slot: number, g: GraphTile): LoadedTile {
  const n = g.nodeX.length;
  const m = g.edgeFrom.length;
  const deg = new Uint32Array(n + 1);
  for (let e = 0; e < m; e++) {
    deg[(g.edgeFrom[e] as number) + 1]!++;
    deg[(g.edgeTo[e] as number) + 1]!++;
  }
  for (let i = 0; i < n; i++) deg[i + 1]! += deg[i] as number;
  const adjStart = deg;
  const fill = adjStart.slice(0, n);
  const adjEdge = new Uint32Array(2 * m);
  const kindMask = new Uint8Array(n);
  for (let e = 0; e < m; e++) {
    const f = g.edgeFrom[e] as number;
    const t = g.edgeTo[e] as number;
    adjEdge[fill[f]!++] = e;
    adjEdge[fill[t]!++] = e;
    const kind = g.attrs[g.edgeAttr[e] as number]?.kind ?? 0;
    const bit = PEDESTRIAN_KINDS.has(kind) ? TOUCH_PEDESTRIAN : isRoadKind(kind) ? TOUCH_ROAD : 0;
    kindMask[f]! |= bit;
    kindMask[t]! |= bit;
  }
  const osmToLocal = new Map<number, number>();
  const ghostEntry = new Int32Array(n - g.internalCount).fill(-1);
  for (let i = 0; i < g.idNode.length; i++) {
    const local = g.idNode[i] as number;
    if (g.idHome[i] === 0) osmToLocal.set(g.idOsm[i] as number, local);
    if (local >= g.internalCount) ghostEntry[local - g.internalCount] = i;
  }
  return {
    key, slot, g, adjStart, adjEdge, kindMask, osmToLocal, ghostEntry,
    ghostGlobal: new Float64Array(n - g.internalCount).fill(Number.NaN),
  };
}

/**
 * Loads tiles on demand and keeps at most `capacity` of them (least recently used dropped first). Tiles in use by a
 * running search are pinned until `unpinAll()`. Slots are never reused, so global node ids stay unique.
 */
export class TileStore {
  private indexP: Promise<TileIndex> | null = null;
  private readonly loaded = new Map<string, LoadedTile>();
  private readonly loading = new Map<string, Promise<LoadedTile>>();
  private readonly bySlot = new Map<number, LoadedTile>();
  private readonly pinned = new Set<string>();
  private nextSlot = 0;
  /** Measured for the record (DECISIONS): decode + index time. */
  stats = { fetched: 0, decodeMs: 0 };

  constructor(
    private readonly source: TileSource,
    private readonly capacity = 48,
  ) {}

  index(): Promise<TileIndex> {
    this.indexP ??= this.source.index().then(parseTileIndex);
    return this.indexP;
  }

  async tileKeyAt(lon: number, lat: number): Promise<string | null> {
    return findTile(await this.index(), lon, lat);
  }

  /** Synchronous access for the search loop; undefined if not loaded yet. */
  peek(key: string): LoadedTile | undefined {
    const t = this.loaded.get(key);
    if (t) this.pinned.add(key);
    return t;
  }

  bySlotId(slot: number): LoadedTile {
    const t = this.bySlot.get(slot);
    if (!t) throw new Error(`tile slot ${slot} is not loaded`);
    return t;
  }

  async get(key: string, signal?: AbortSignal): Promise<LoadedTile> {
    const have = this.loaded.get(key);
    if (have) {
      this.loaded.delete(key);
      this.loaded.set(key, have);
      this.pinned.add(key);
      return have;
    }
    let p = this.loading.get(key);
    if (!p) {
      p = this.load(key, signal).finally(() => this.loading.delete(key));
      this.loading.set(key, p);
    }
    const t = await p;
    this.pinned.add(key);
    return t;
  }

  /** True when the index lists the tile (never fetch tiles that are not listed). */
  async has(key: string): Promise<boolean> {
    return (await this.index()).tiles.has(key);
  }

  unpinAll(): void {
    this.pinned.clear();
    this.evict();
  }

  get size(): number {
    return this.loaded.size;
  }

  private async load(key: string, signal?: AbortSignal): Promise<LoadedTile> {
    const [z, x, y] = key.split('/').map(Number) as [number, number, number];
    const raw = await this.source.tile(z, x, y, signal);
    const t0 = performance.now();
    const body = await gunzip(raw);
    const g = decodeGraphTile(body);
    const slot = this.nextSlot++;
    const t = buildLoadedTile(key, slot, g);
    this.stats.fetched++;
    this.stats.decodeMs += performance.now() - t0;
    this.loaded.set(key, t);
    this.bySlot.set(slot, t);
    this.evict();
    return t;
  }

  private evict(): void {
    for (const [k, t] of this.loaded) {
      if (this.loaded.size <= this.capacity) break;
      if (this.pinned.has(k)) continue;
      this.loaded.delete(k);
      this.bySlot.delete(t.slot);
    }
  }
}

/** Home tile key of a ghost node, or null if the tile has no entry for it. */
export function ghostHome(t: LoadedTile, local: number): { key: string; osm: number } | null {
  const e = t.ghostEntry[local - t.g.internalCount];
  if (e === undefined || e < 0) return null;
  const home = t.g.idHome[e] as number;
  if (home === 0) return null;
  const nb = t.g.neighbours[home - 1];
  if (!nb) return null;
  return { key: `${nb[0]}/${nb[1]}/${nb[2]}`, osm: t.g.idOsm[e] as number };
}
