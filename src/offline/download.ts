/**
 * Downloads a planned area into the Origin Private File System and records it (SPEC AC12, AC13).
 *
 *   OPFS landas-areas/<area>-<time>/<layer>-<n>.bin   archive blocks (the service worker answers map reads from them)
 *   OPFS landas-data/<path>                            whole files: graph tiles, search shards, shared indexes
 *   IndexedDB landas-offline.areas                     the record, written last, so a stopped download leaves nothing
 *
 * Removing an area deletes its blocks and every whole file no other saved area still lists.
 */
import { dataBaseUrl } from '../map/data-url';
import { removeDataFile, storeDataFile } from '../search/data';
import { announce, AREAS_CHANNEL, AREAS_DIR, deleteAreaRecord, listAreas, putArea, type SavedArchive, type SavedArea } from './db';
import type { AreaPlan } from './plan';
import { rangeReader } from './plan';
import type { StoredBlock } from './ranges';

export class NoSpaceError extends Error {
  constructor() {
    super('Not enough space on this phone');
    this.name = 'NoSpaceError';
  }
}

export class NoStorageError extends Error {
  constructor() {
    super('This browser cannot save files for offline use');
    this.name = 'NoStorageError';
  }
}

export interface Progress {
  done: number;
  total: number;
}

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

async function areasRoot(create: boolean): Promise<FileSystemDirectoryHandle | null> {
  try {
    if (!navigator.storage?.getDirectory) return null;
    return await (await navigator.storage.getDirectory()).getDirectoryHandle(AREAS_DIR, { create });
  } catch {
    return null;
  }
}

async function writeFile(dir: FileSystemDirectoryHandle, name: string, bytes: Uint8Array): Promise<void> {
  const handle = await dir.getFileHandle(name, { create: true });
  if (!('createWritable' in handle)) throw new NoStorageError();
  const w = await handle.createWritable();
  try {
    await w.write(bytes as FileSystemWriteChunkType);
    await w.close();
  } catch (err) {
    await w.abort().catch(() => undefined);
    throw err;
  }
}

function isQuota(err: unknown): boolean {
  return (err as Error)?.name === 'QuotaExceededError';
}

/** Room left for this site, or null when the browser does not say. */
export async function spaceLeft(): Promise<number | null> {
  try {
    const e = await navigator.storage?.estimate?.();
    return e?.quota != null && e.usage != null ? e.quota - e.usage : null;
  } catch {
    return null;
  }
}

async function exists(path: string): Promise<boolean> {
  try {
    let dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('landas-data');
    const parts = path.split('/');
    for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p);
    await dir.getFileHandle(parts.at(-1)!);
    return true;
  } catch {
    return false;
  }
}

/** Runs `jobs` with at most `n` at a time. */
async function pool<T>(items: T[], n: number, job: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < items.length) await job(items[next++]!);
  };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, worker));
}

export interface DownloadOptions {
  signal?: AbortSignal;
  onProgress?: (p: Progress) => void;
  fetchFn?: Fetch;
}

export async function downloadArea(plan: AreaPlan, opts: DownloadOptions = {}): Promise<SavedArea> {
  const { signal, onProgress } = opts;
  const fetchFn = opts.fetchFn ?? ((i: string, o?: RequestInit) => fetch(i, o));
  const room = await spaceLeft();
  if (room !== null && room < plan.bytes * 1.1) throw new NoSpaceError();
  const root = await areasRoot(true);
  if (!root) throw new NoStorageError();
  // Ask once that saved areas are kept when the phone runs low on space (installed apps usually get this).
  void navigator.storage?.persist?.().catch(() => false);

  const savedAt = Date.now();
  const dirName = `${plan.choice.id}-${savedAt}`;
  const dir = await root.getDirectoryHandle(dirName, { create: true });
  const progress = { done: 0, total: plan.bytes };
  const tick = (n: number) => {
    progress.done = Math.min(progress.total, progress.done + n);
    onProgress?.({ ...progress });
  };
  onProgress?.({ ...progress });

  const others = await listAreas();
  const sharedBefore = new Set(others.flatMap((a) => a.files));
  const written: string[] = [];
  try {
    const archives: SavedArchive[] = [];
    const jobs: { archive: SavedArchive; url: string; start: number; length: number; n: number }[] = [];
    for (const a of plan.archives) {
      const saved: SavedArchive = { layer: a.layer, path: a.path, blocks: [] };
      archives.push(saved);
      a.blocks.forEach((b, n) => jobs.push({ archive: saved, url: a.url, start: b.start, length: b.length, n }));
    }
    await pool(jobs, 3, async (j) => {
      signal?.throwIfAborted();
      const bytes = await rangeReader(j.url, fetchFn)(j.start, j.length, signal);
      if (bytes.byteLength !== j.length) throw new Error('short read');
      const file = `${j.archive.layer}-${j.n}.bin`;
      await writeFile(dir, file, bytes);
      j.archive.blocks.push({ start: j.start, length: j.length, file: `${dirName}/${file}` } satisfies StoredBlock);
      tick(j.length);
    });
    for (const a of archives) a.blocks.sort((x, y) => x.start - y.start);

    await pool(plan.files, 4, async (f) => {
      signal?.throwIfAborted();
      if (sharedBefore.has(f.path) && (await exists(f.path))) {
        tick(f.bytes);
        return;
      }
      let body = f.body;
      if (!body) {
        const res = await fetchFn(f.url, { signal });
        if (!res.ok) throw new Error(`file read failed (${res.status})`);
        body = new Uint8Array(await res.arrayBuffer());
      }
      const where = await storeDataFile(f.path, body, plan.source.root);
      if (!where) throw new NoSpaceError();
      if (!sharedBefore.has(f.path)) written.push(f.path);
      tick(f.bytes);
    });

    const area: SavedArea = {
      id: plan.choice.id,
      name: plan.choice.name,
      kind: plan.choice.kind,
      bbox: plan.choice.bbox,
      bytes: plan.bytes,
      dataVersion: plan.source.dataVersion,
      latest: plan.source.latest,
      prefix: plan.source.prefix,
      archives,
      files: plan.files.map((f) => f.path),
      savedAt,
    };
    const previous = others.find((a) => a.id === area.id);
    await putArea(area);
    if (previous) await removeStored(previous, [area, ...others.filter((a) => a.id !== area.id)]);
    announce(AREAS_CHANNEL);
    return area;
  } catch (err) {
    await root.removeEntry(dirName, { recursive: true }).catch(() => undefined);
    for (const p of written) await removeDataFile(p, plan.source.root);
    if (isQuota(err)) throw new NoSpaceError();
    throw err;
  }
}

/** Deletes an area's blocks and the whole files that no area in `keep` lists. */
async function removeStored(area: SavedArea, keep: SavedArea[]): Promise<void> {
  const root = await areasRoot(false);
  const dirs = new Set(area.archives.flatMap((a) => a.blocks.map((b) => b.file.split('/')[0]!)));
  for (const d of dirs) await root?.removeEntry(d, { recursive: true }).catch(() => undefined);
  const still = new Set(keep.flatMap((a) => a.files));
  for (const p of area.files) if (!still.has(p)) await removeDataFile(p, dataBaseUrl());
}

/** Removes a downloaded area from this phone. */
export async function removeArea(id: string): Promise<void> {
  const areas = await listAreas();
  const area = areas.find((a) => a.id === id);
  if (!area) return;
  await deleteAreaRecord(id);
  await removeStored(area, areas.filter((a) => a.id !== id));
  announce(AREAS_CHANNEL);
}
