/**
 * What a downloaded area holds, and its size before anything big is downloaded (SPEC AC13).
 *
 *   map      the byte ranges of the three national archives that draw the area (pmtiles-plan.ts)
 *   routing  graph/tiles.json and every graph tile that meets the area (with a small margin for streets that cross
 *            its edge)
 *   search   the national gazetteer and every search shard that meets the area (when search data is published)
 *   checks   coverage.json and coverage-areas.json (city outlines), so the map can still name the city and say how
 *            well its streets are checked
 *   places   places/stops.json, so rest stops and transit stops draw and open offline
 *
 * Only plain GET requests with a single Range header are made (the published host answers OPTIONS with 405, so no
 * custom headers). Graph tiles and search shards are fetched whole, never by range.
 */
import { archiveRangeReader } from '../map/archives';
import { outlinesUrl } from '../map/coverage';
import { decodeJson } from '../search/data';
import type { AreaKind } from './db';
import { planArchive, type BBox, AreaTooBigError, countTiles } from './pmtiles-plan';
import type { ByteRange } from './ranges';
import { resolveDataSource, rootPath, type DataSource } from './source';

export interface AreaChoice {
  id: string;
  name: string;
  kind: AreaKind;
  bbox: BBox;
}

export interface PlannedArchive {
  layer: 'basemap' | 'pedestrian' | 'flood';
  url: string;
  /** Relative to the data root. */
  path: string;
  blocks: ByteRange[];
  bytes: number;
}

export interface PlannedFile {
  /** Relative to the data root (the key on the phone). */
  path: string;
  url: string;
  bytes: number;
  /** Bytes already read while planning (small shared files), reused by the download. */
  body?: Uint8Array;
}

export interface AreaPlan {
  choice: AreaChoice;
  source: DataSource;
  archives: PlannedArchive[];
  files: PlannedFile[];
  bytes: number;
}

/** Biggest area a walker can download at once. Metro Manila, the largest named area, is about 50 MB. */
export const MAX_AREA_BYTES = 400 * 1024 * 1024;
/** A quick check before any read: more basemap tiles than this at z14 is far too big. */
const MAX_Z14_TILES = 6000;
/**
 * Graph tiles within this many degrees of the box are kept (about 2 km). The router's search reaches past the box
 * even for a walk inside it, and a walker who strays out still gets a new way back; measured in the e2e run, a
 * 500 m margin left a tile the router asked for off the phone.
 */
const GRAPH_MARGIN = 0.02;

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

export function tileBBox(z: number, x: number, y: number): BBox {
  const n = 2 ** z;
  const lat = (yy: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * yy) / n))) * 180) / Math.PI;
  return [(x / n) * 360 - 180, lat(y + 1), ((x + 1) / n) * 360 - 180, lat(y)];
}

export const intersects = (a: BBox, b: BBox) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
export const grow = (b: BBox, d: number): BBox => [b[0] - d, b[1] - d, b[2] + d, b[3] + d];

/** A Range read that fails loudly on anything but the bytes asked for. */
export function rangeReader(url: string, fetchFn: Fetch = (i, o) => fetch(i, o)) {
  // A split archive (src/map/archives.ts) is read from its parts, at the same offsets.
  const split = archiveRangeReader(url, fetchFn);
  if (split) return split;
  return async (start: number, length: number, signal?: AbortSignal): Promise<Uint8Array> => {
    let res = await fetchFn(url, { headers: { Range: `bytes=${start}-${start + length - 1}` }, signal });
    if (res.status === 416 && start === 0) {
      // The archive is smaller than the first read: ask again for exactly its size.
      const total = Number(/\/(\d+)$/.exec(res.headers.get('Content-Range') ?? '')?.[1] ?? 0);
      if (!total) throw new Error('range not satisfiable');
      res = await fetchFn(url, { headers: { Range: `bytes=0-${total - 1}` }, signal });
    }
    if (res.status !== 206 && res.status !== 200) throw new Error(`range read failed (${res.status})`);
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (res.status === 200 && bytes.byteLength > length) return bytes.subarray(start, start + length);
    return bytes;
  };
}

async function getWhole(url: string, fetchFn: Fetch, signal?: AbortSignal): Promise<Uint8Array | null> {
  const res = await fetchFn(url, { signal });
  if (!res.ok) return null;
  return new Uint8Array(await res.arrayBuffer());
}

export interface PlanAreaOptions {
  signal?: AbortSignal;
  source?: DataSource;
  fetchFn?: Fetch;
  maxBytes?: number;
}

/** Plans the download of one area. Throws AreaTooBigError when it would pass `maxBytes`. */
export async function planArea(choice: AreaChoice, opts: PlanAreaOptions = {}): Promise<AreaPlan> {
  const fetchFn = opts.fetchFn ?? ((i: string, o?: RequestInit) => fetch(i, o));
  const maxBytes = opts.maxBytes ?? MAX_AREA_BYTES;
  const signal = opts.signal;
  if (countTiles(choice.bbox, 14, 14) > MAX_Z14_TILES) throw new AreaTooBigError();
  const source = opts.source ?? (await resolveDataSource(undefined, fetchFn));
  const rel = (url: string) => url.slice(source.root.length + 1);

  const layers = (['basemap', 'pedestrian', 'flood'] as const).map(async (layer): Promise<PlannedArchive | null> => {
    const url = source.archives[layer];
    try {
      const plan = await planArchive(rangeReader(url, fetchFn), choice.bbox, { signal, maxBytes });
      return { layer, url, path: rel(url), blocks: plan.blocks, bytes: plan.bytes };
    } catch (err) {
      if (err instanceof AreaTooBigError || (err as Error)?.name === 'AbortError') throw err;
      if (layer === 'basemap') throw err; // no basemap, no map: the download cannot go ahead
      return null; // the street detail and flood layers are optional (the flood layer covers some cities only)
    }
  });

  const files: PlannedFile[] = [];
  const folderUrl = (p: string) => `${source.folder}/${p}`;
  const add = (folderPath: string, bytes: number, body?: Uint8Array) =>
    files.push({ path: rootPath(source, folderPath), url: folderUrl(folderPath), bytes, body });

  // Routing: the graph index and the tiles that meet the area.
  const indexBody = await getWhole(folderUrl('graph/tiles.json'), fetchFn, signal);
  if (indexBody) {
    add('graph/tiles.json', indexBody.byteLength, indexBody);
    const idx = (await decodeJson<{ columns?: string[]; tiles?: number[][] }>(indexBody)) ?? {};
    const col = (name: string, fallback: number) => Math.max(0, idx.columns?.indexOf(name) ?? fallback);
    const [zi, xi, yi, bi] = [col('z', 0), col('x', 1), col('y', 2), col('bytes', 3)];
    const box = grow(choice.bbox, GRAPH_MARGIN);
    for (const t of idx.tiles ?? []) {
      const [z, x, y] = [t[zi]!, t[xi]!, t[yi]!];
      if (intersects(tileBBox(z, x, y), box)) add(`graph/${z}/${x}/${y}.bin`, t[bi] ?? 0);
    }
  }

  // Search: the gazetteer and the shards that meet the area.
  const gazBody = await getWhole(folderUrl('search/gazetteer.json.gz'), fetchFn, signal).catch(() => null);
  if (gazBody) {
    try {
      const gz = await decodeJson<{ shards?: [number, number, number, number, number, string][] }>(gazBody);
      add('search/gazetteer.json.gz', gazBody.byteLength, gazBody);
      for (const [z, x, y, bytes] of gz.shards ?? []) {
        if (intersects(tileBBox(z, x, y), choice.bbox)) add(`search/${z}-${x}-${y}.json.gz`, bytes);
      }
    } catch {
      /* not a gazetteer (an HTML fallback page): search stays online-only */
    }
  }

  // Checked levels for the map, and the city outlines that name the right city where boxes overlap.
  for (const url of [source.archives.coverage, outlinesUrl(source.archives.coverage)]) {
    const body = await getWhole(url, fetchFn, signal).catch(() => null);
    if (body && body[0] === 0x7b /* { */) files.push({ path: rel(url), url, bytes: body.byteLength, body });
  }

  // National rest stops and transit stops so place layers and detail screens keep working offline.
  const stopsBody = await getWhole(folderUrl('places/stops.json'), fetchFn, signal).catch(() => null);
  if (stopsBody) {
    try {
      const parsed = await decodeJson<unknown>(stopsBody);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        add('places/stops.json', stopsBody.byteLength, stopsBody);
      }
    } catch {
      /* not valid JSON (HTML fallback or truncated transfer): skip cleanly */
    }
  }

  const archives = (await Promise.all(layers)).filter((a): a is PlannedArchive => !!a && a.bytes > 0);
  const bytes = archives.reduce((s, a) => s + a.bytes, 0) + files.reduce((s, f) => s + f.bytes, 0);
  if (bytes > maxBytes) throw new AreaTooBigError();
  return { choice, source, archives, files, bytes };
}

export { AreaTooBigError };
