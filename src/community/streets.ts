/**
 * The streets of a mapathon area, read from the same published graph tiles the router uses, then split into
 * tasks (src/community/split.ts). Runs on the main thread: an area is at most about 2 km across, so it touches one
 * to four tiles of at most 300 KB each.
 */
import { dataFolder } from '../places/data';
import { decodeGraphTile } from '../routing/graph-format';
import { gunzip, parseTileIndex, tileOf, type TileIndex } from '../routing/tiles';
import { edgesOfTile, splitArea, type BBox, type StreetEdge, type StreetTask } from './split';

/** Every listed tile that may hold part of the box: z12 tiles, or their listed children where a tile was split. */
export function tilesFor(index: TileIndex, [w, s, e, n]: BBox): string[] {
  const out = new Set<string>();
  const covers = (z: number, x: number, y: number) => {
    const [x0, y0] = tileOf(w, n, z);
    const [x1, y1] = tileOf(e, s, z);
    return x >= x0 && x <= x1 && y >= y0 && y <= y1;
  };
  const visit = (z: number, x: number, y: number) => {
    if (!covers(z, x, y)) return;
    const key = `${z}/${x}/${y}`;
    if (index.tiles.has(key)) return void out.add(key);
    if (z >= index.maxZoom) return;
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) visit(z + 1, x * 2 + dx, y * 2 + dy);
  };
  const z = index.baseZoom;
  const [x0, y0] = tileOf(w, n, z);
  const [x1, y1] = tileOf(e, s, z);
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) visit(z, x, y);
  return [...out];
}

const cache = new Map<string, Promise<StreetTask[]>>();

/**
 * The tasks for an area. Throws AreaTooBigError (split.ts) or a network error. Every caller shares one load, so none of
 * them can cancel it: a page that has moved on just ignores the answer.
 */
export function streetsIn(bbox: BBox): Promise<StreetTask[]> {
  const id = bbox.join(',');
  let hit = cache.get(id);
  if (!hit) {
    hit = load(bbox);
    cache.set(id, hit);
    hit.catch(() => cache.delete(id));
  }
  return hit;
}

async function load(bbox: BBox): Promise<StreetTask[]> {
  const folder = await dataFolder();
  if (!folder) throw new Error('no map data');
  const base = folder.replace(/\/+$/, '');
  const res = await fetch(`${base}/graph/tiles.json`);
  if (!res.ok) throw new Error(`graph index ${res.status}`);
  const index = parseTileIndex(await res.json());
  const keys = tilesFor(index, bbox);
  const tiles = await Promise.all(
    keys.map(async (key) => {
      const r = await fetch(`${base}/graph/${key}.bin`);
      if (!r.ok) throw new Error(`graph tile ${r.status}`);
      return decodeGraphTile(await gunzip(new Uint8Array(await r.arrayBuffer())));
    }),
  );
  const edges: StreetEdge[] = tiles.flatMap(edgesOfTile);
  return splitArea(bbox, edges);
}

/** The task for a key, or null when the map no longer has that stretch. */
export async function streetFor(bbox: BBox, key: string): Promise<StreetTask | null> {
  return (await streetsIn(bbox)).find((t) => t.key === key) ?? null;
}
