/**
 * The one way search reads its data files, and the seam the offline-area download (T028) writes through.
 *
 *   readDataFile('search/gazetteer.json.gz', { baseUrl })  ->  { bytes, from: 'device' | 'network' }
 *
 * Order: files saved on this device first (Origin Private File System, then the Cache API), then the network.
 * Files are stored under their path relative to the data root (VITE_DATA_BASE_URL), so a pack download only has to
 * call `storeDataFile(path, bytes)` for every file its manifest lists:
 *   OPFS   <root>/landas-data/search/gazetteer.json.gz
 *   Cache  cache "landas-data", request URL `${baseUrl}/search/gazetteer.json.gz`
 * Works in a worker and on the main thread. Nothing here depends on the backend.
 */
export const OPFS_DIR = 'landas-data';
export const CACHE_NAME = 'landas-data';

export type DataSource = 'device' | 'network';
export interface DataFile {
  bytes: Uint8Array;
  from: DataSource;
}
export interface ReadOptions {
  baseUrl: string;
  /** false: never touch the network (device copies only). */
  network?: boolean;
  signal?: AbortSignal;
  /** After a network read, keep a copy in the Cache API (used for the small national gazetteer). */
  keep?: boolean;
}

export class DataUnavailableError extends Error {
  constructor(
    readonly path: string,
    readonly offline: boolean,
  ) {
    super(`Data file not available: ${path}`);
    this.name = 'DataUnavailableError';
  }
}

export function dataUrl(baseUrl: string, path: string): string {
  return `${baseUrl.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;
}

function segments(path: string): string[] {
  const parts = path.split('/').filter(Boolean);
  if (!parts.length || parts.some((p) => p === '..' || p === '.')) throw new Error(`Bad data path: ${path}`);
  return parts;
}

type DirHandle = FileSystemDirectoryHandle;

async function opfsRoot(): Promise<DirHandle | null> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.getDirectory) return null;
    const root = await navigator.storage.getDirectory();
    return await root.getDirectoryHandle(OPFS_DIR, { create: true });
  } catch {
    return null;
  }
}

async function opfsDir(parts: string[], create: boolean): Promise<DirHandle | null> {
  let dir = await opfsRoot();
  try {
    for (const p of parts) {
      if (!dir) return null;
      dir = await dir.getDirectoryHandle(p, { create });
    }
    return dir;
  } catch {
    return null;
  }
}

async function readOpfs(path: string): Promise<Uint8Array | null> {
  const parts = segments(path);
  const dir = await opfsDir(parts.slice(0, -1), false);
  if (!dir) return null;
  try {
    const handle = await dir.getFileHandle(parts.at(-1)!);
    return new Uint8Array(await (await handle.getFile()).arrayBuffer());
  } catch {
    return null;
  }
}

async function readCache(url: string): Promise<Uint8Array | null> {
  try {
    if (typeof caches === 'undefined') return null;
    const cache = await caches.open(CACHE_NAME);
    const res = await cache.match(url);
    return res ? new Uint8Array(await res.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

/** Reads a data file: device copies first, then the network. Throws DataUnavailableError when neither has it. */
export async function readDataFile(path: string, opts: ReadOptions): Promise<DataFile> {
  const url = dataUrl(opts.baseUrl, path);
  const local = (await readOpfs(path)) ?? (await readCache(url));
  if (local) return { bytes: local, from: 'device' };
  if (opts.network === false) throw new DataUnavailableError(path, true);
  let res: Response;
  try {
    res = await fetch(url, { signal: opts.signal });
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err;
    throw new DataUnavailableError(path, true);
  }
  if (!res.ok) throw new DataUnavailableError(path, false);
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (opts.keep) await putCache(url, bytes);
  return { bytes, from: 'network' };
}

async function putCache(url: string, bytes: Uint8Array): Promise<boolean> {
  try {
    if (typeof caches === 'undefined') return false;
    const cache = await caches.open(CACHE_NAME);
    await cache.put(url, new Response(bytes as BodyInit, { headers: { 'Content-Type': 'application/octet-stream' } }));
    return true;
  } catch {
    return false;
  }
}

/**
 * Saves a data file on this device (OPFS when it can write, else the Cache API). For the offline-area download.
 * Returns where it went, or null when the device has no room or no storage.
 */
export async function storeDataFile(path: string, bytes: Uint8Array, baseUrl: string): Promise<'opfs' | 'cache' | null> {
  const parts = segments(path);
  const dir = await opfsDir(parts.slice(0, -1), true);
  if (dir) {
    try {
      const handle = await dir.getFileHandle(parts.at(-1)!, { create: true });
      if ('createWritable' in handle) {
        const w = await handle.createWritable();
        await w.write(bytes as FileSystemWriteChunkType);
        await w.close();
        return 'opfs';
      }
    } catch {
      /* fall through to the Cache API */
    }
  }
  return (await putCache(dataUrl(baseUrl, path), bytes)) ? 'cache' : null;
}

/** Removes a stored data file from both places (for removing a downloaded area). */
export async function removeDataFile(path: string, baseUrl: string): Promise<void> {
  const parts = segments(path);
  const dir = await opfsDir(parts.slice(0, -1), false);
  try {
    await dir?.removeEntry(parts.at(-1)!);
  } catch {
    /* not there */
  }
  try {
    if (typeof caches !== 'undefined') await (await caches.open(CACHE_NAME)).delete(dataUrl(baseUrl, path));
  } catch {
    /* not there */
  }
}

/** Gzip bodies are decoded here (GitHub Pages does not add Content-Encoding to .gz files); plain bytes pass through. */
export async function decodeJson<T>(bytes: Uint8Array): Promise<T> {
  let raw = bytes;
  if (bytes.length > 2 && bytes[0] === 0x1f && bytes[1] === 0x8b) {
    const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'));
    raw = new Uint8Array(await new Response(stream).arrayBuffer());
  }
  return JSON.parse(new TextDecoder().decode(raw)) as T;
}
