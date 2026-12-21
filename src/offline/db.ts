/**
 * On-phone records for offline use (IndexedDB through `idb`), shared by the app and the service worker:
 *   areas   one row per downloaded area: its box, size, data version and where its archive blocks are stored
 *   outbox  reports made without signal, waiting to be sent
 * The bytes themselves live in the Origin Private File System (see download.ts).
 */
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { BBox } from './pmtiles-plan';
import type { StoredBlock } from './ranges';

export type AreaKind = 'region' | 'city' | 'barangay' | 'box';

export interface SavedArchive {
  layer: 'basemap' | 'pedestrian' | 'flood';
  /** Archive path relative to the data root (as the map requests it). */
  path: string;
  blocks: StoredBlock[];
}

export interface SavedArea {
  id: string;
  name: string;
  kind: AreaKind;
  bbox: BBox;
  bytes: number;
  dataVersion: number | null;
  /** The latest.json the area was downloaded from (null for the flat local layout). */
  latest: unknown;
  /** The folder prefix relative to the data root ('' locally). */
  prefix: string;
  archives: SavedArchive[];
  /** Whole files saved under landas-data/, paths relative to the data root. */
  files: string[];
  savedAt: number;
}

export interface QueuedReport {
  id: string;
  kind: 'quick_pin';
  /** Empty for a pin dropped while walking: the walker picks the problem after arrival. */
  hazard: string;
  lon: number;
  lat: number;
  createdAt: number;
  tries: number;
  publisher?: string;
  /**
   * The walker pressed Send without signal. The next connection sends it from the account signed in then; when nobody
   * is, it goes back to a draft ('signin'), so a later sign-in never sends it by itself.
   */
  sendLater?: 'waiting' | 'signin';
  /** Dropped during directions (finished after arrival). */
  fromWalk?: boolean;
  /** The checked photo, already re-encoded and covered on this phone. Never the original. */
  photo?: Blob;
  /** The report itself was stored by the server; only the photo is still waiting. */
  reportStored?: boolean;
}

interface OfflineDB extends DBSchema {
  areas: { key: string; value: SavedArea };
  outbox: { key: string; value: QueuedReport; indexes: { createdAt: number } };
}

export const DB_NAME = 'landas-offline';
/** OPFS folder for archive blocks: landas-areas/<area id>/<layer>-<n>.bin */
export const AREAS_DIR = 'landas-areas';

/** Tells every open page and the service worker to release storage handles or react after device wipe. */
export const CLEAR_DEVICE_CHANNEL = 'landas-clear-device';

let dbp: Promise<IDBPDatabase<OfflineDB>> | null = null;

export function db(): Promise<IDBPDatabase<OfflineDB>> {
  if (!dbp) {
    const opening = openDB<OfflineDB>(DB_NAME, 1, {
      upgrade(d) {
        d.createObjectStore('areas', { keyPath: 'id' });
        d.createObjectStore('outbox', { keyPath: 'id' }).createIndex('createdAt', 'createdAt');
      },
      blocking(_currentVersion, _blockedVersion, event) {
        (event.target as IDBDatabase | null)?.close();
        if (dbp === opening) dbp = null;
      },
      terminated() {
        if (dbp === opening) dbp = null;
      },
    });
    dbp = opening;
    opening.catch(() => {
      if (dbp === opening) dbp = null;
    });
  }
  return dbp;
}

export async function closeDb(): Promise<void> {
  const pending = dbp;
  if (!pending) return;
  try {
    const database = await pending;
    database.close();
  } catch {
    /* ignore failed open */
  } finally {
    if (dbp === pending) dbp = null;
  }
}

export async function listAreas(): Promise<SavedArea[]> {
  try {
    return (await (await db()).getAll('areas')).sort((a, b) => b.savedAt - a.savedAt);
  } catch {
    return [];
  }
}

export async function putArea(area: SavedArea): Promise<void> {
  await (await db()).put('areas', area);
}

export async function deleteAreaRecord(id: string): Promise<void> {
  await (await db()).delete('areas', id);
}

/** The newest data version saved on this phone, with its latest.json (for answering latest.json offline). */
export function newestSaved(areas: SavedArea[]): SavedArea | null {
  return areas.filter((a) => a.latest).sort((a, b) => (b.dataVersion ?? 0) - (a.dataVersion ?? 0))[0] ?? null;
}

/** Tells every open page and the service worker that saved areas changed. */
export const AREAS_CHANNEL = 'landas-offline-areas';
export const OUTBOX_CHANNEL = 'landas-offline-outbox';

export function announce(channel: string, data: unknown = { at: Date.now() }): void {
  try {
    const bc = new BroadcastChannel(channel);
    bc.postMessage(data);
    bc.close();
  } catch {
    /* no BroadcastChannel: pages refresh on their next visit */
  }
}

try {
  if (typeof BroadcastChannel !== 'undefined') {
    const clearChannel = new BroadcastChannel(CLEAR_DEVICE_CHANNEL);
    clearChannel.onmessage = (event) => {
      if (event.data?.type === 'RELEASE_STORAGE') void closeDb();
    };
  }
} catch {
  /* no BroadcastChannel */
}
