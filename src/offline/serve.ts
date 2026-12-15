/**
 * The service worker's side of downloaded areas: answers the map's Range reads and the workers' whole-file reads from
 * what is saved on the phone, before (or instead of) the network. Runs in the service worker; no DOM.
 *
 *   map archive, Range header   → the saved block that holds the range → 206 with exactly those bytes
 *   graph tile, search shard …  → OPFS landas-data/<path>, else the Cache API copy → 200
 *   latest.json, no signal      → the latest.json of the newest saved area (so the map asks for the saved version)
 */
import { AREAS_DIR, listAreas, newestSaved, type SavedArea } from './db';
import { parseRangeHeader, resolveRead, type StoredBlock } from './ranges';

const DATA_DIR = 'landas-data';
const DATA_CACHE = 'landas-data';

interface Index {
  blocks: Map<string, StoredBlock[]>;
  newest: SavedArea | null;
  any: boolean;
}

let index: Promise<Index> | null = null;

export function forgetIndex(): void {
  index = null;
}

function loadIndex(): Promise<Index> {
  index ??= listAreas().then((areas) => {
    const blocks = new Map<string, StoredBlock[]>();
    for (const area of areas) {
      for (const a of area.archives) {
        const list = blocks.get(a.path) ?? [];
        list.push(...a.blocks);
        blocks.set(a.path, list);
      }
    }
    for (const list of blocks.values()) list.sort((x, y) => x.start - y.start);
    return { blocks, newest: newestSaved(areas), any: areas.length > 0 };
  });
  return index;
}

async function opfsFile(dirName: string, path: string): Promise<File | null> {
  try {
    let dir = await (await navigator.storage.getDirectory()).getDirectoryHandle(dirName);
    const parts = path.split('/').filter(Boolean);
    for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p);
    return await (await dir.getFileHandle(parts.at(-1)!)).getFile();
  } catch {
    return null;
  }
}

const TYPES: Record<string, string> = { json: 'application/json', gz: 'application/gzip', bin: 'application/octet-stream' };

/** A 206 for a Range read of a saved archive, or null when no saved block holds it. */
export async function serveRange(path: string, rangeHeader: string | null): Promise<Response | null> {
  const range = parseRangeHeader(rangeHeader);
  if (!range) return null;
  const { blocks, any } = await loadIndex();
  if (!any) return null;
  const list = blocks.get(path);
  const hit = list ? resolveRead(list, range.start, range.length) : null;
  if (!hit) return null;
  const { block, length } = hit;
  const file = await opfsFile(AREAS_DIR, block.file);
  if (!file) return null;
  const from = range.start - block.start;
  const body = file.slice(from, from + length);
  return new Response(body, {
    status: 206,
    headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(length),
      // The archive's full size is not needed by the reader; '*' is allowed by RFC 9110 §14.4.
      'Content-Range': `bytes ${range.start}-${range.start + length - 1}/*`,
      'Accept-Ranges': 'bytes',
    },
  });
}

/** A 200 for a whole data file saved on the phone, or null. */
export async function serveFile(path: string, url: string): Promise<Response | null> {
  const { any } = await loadIndex();
  if (!any) return null;
  const file = await opfsFile(DATA_DIR, path);
  const type = TYPES[path.split('.').pop() ?? ''] ?? 'application/octet-stream';
  if (file) return new Response(file, { status: 200, headers: { 'Content-Type': type, 'Content-Length': String(file.size) } });
  try {
    const cached = await (await caches.open(DATA_CACHE)).match(url);
    return cached ?? null;
  } catch {
    return null;
  }
}

/** latest.json of the newest saved area, for when the network cannot answer. */
export async function savedLatest(): Promise<Response | null> {
  const { newest, any } = await loadIndex();
  // Areas saved from the flat local layout have no latest.json: answer as that server does, so the map reads the
  // flat archive names next (src/map/archives.ts), which are on the phone.
  if (!newest?.latest) return any ? new Response('', { status: 404 }) : null;
  return new Response(JSON.stringify(newest.latest), { status: 200, headers: { 'Content-Type': 'application/json' } });
}
