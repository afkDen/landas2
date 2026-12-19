/**
 * Local device data inspection and removal (settings, profiles, saved places, offline maps, outbox, and caches).
 * Never calls account or sign-out endpoints: online accounts stay untouched.
 */
import { resetAppLocale } from '../i18n';
import { resetModes } from '../modes/store';
import {
  announce,
  AREAS_CHANNEL,
  AREAS_DIR,
  CLEAR_DEVICE_CHANNEL,
  closeDb,
  DB_NAME,
  listAreas,
  OUTBOX_CHANNEL,
} from '../offline/db';
import { resetLowData } from '../offline/low-data';
import { listOutbox } from '../offline/outbox';
import { trip } from '../routing/trip';
import { getShare } from '../hatid/active';
import { HATID_DB } from '../hatid/follows';
import { CHECKS_DB } from '../community/queue-db';
import { resetActiveProfile } from './active-profile';
import { resetDisplay } from './display';

const DATA_DIR = 'landas-data';
const SW_RELEASE_TIMEOUT_MS = 300;
const PEER_RELEASE_YIELD_MS = 150;
const DEFAULT_IDB_TIMEOUT_MS = 1200;
const TAB_ID = globalThis.crypto?.randomUUID?.() ?? String(Math.random());

export type ClearFailure = 'settings' | 'offlineDatabase' | 'offlineFiles' | 'caches' | 'serviceWorker';

export type ClearDeviceResult = {
  ok: boolean;
  blocked: boolean;
  failed: ClearFailure[];
};

export interface LocalDataSummary {
  unsentReports: number;
  savedAreas: number;
  unreadable: boolean;
}

export async function inspectLocalData(): Promise<LocalDataSummary> {
  try {
    const [outbox, areas] = await Promise.all([listOutbox(), listAreas()]);
    return {
      unsentReports: outbox.length,
      savedAreas: areas.length,
      unreadable: false,
    };
  } catch {
    return {
      unsentReports: 0,
      savedAreas: 0,
      unreadable: true,
    };
  }
}

export function resetInMemoryState(): void {
  resetAppLocale();
  resetModes();
  resetDisplay();
  resetActiveProfile();
  resetLowData();
  trip.places = {};
  delete trip.walk;
  delete trip.departure;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('landas-saved'));
  }
}

async function releaseServiceWorkerStorage(): Promise<void> {
  if (typeof navigator === 'undefined' || !navigator.serviceWorker) return;
  let target = navigator.serviceWorker.controller;
  if (!target && navigator.serviceWorker.getRegistration) {
    try {
      const reg = await Promise.race([
        navigator.serviceWorker.getRegistration(),
        new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), SW_RELEASE_TIMEOUT_MS)),
      ]);
      target = reg?.active ?? null;
    } catch {
      target = null;
    }
  }
  if (!target || typeof MessageChannel === 'undefined') return;

  await new Promise<void>((resolve) => {
    let done = false;
    const mc = new MessageChannel();
    const timer = setTimeout(finish, SW_RELEASE_TIMEOUT_MS);
    function finish() {
      if (done) return;
      done = true;
      clearTimeout(timer);
      mc.port1.onmessage = null;
      try {
        mc.port1.close();
      } catch {
        /* ignore close errors */
      }
      resolve();
    }
    mc.port1.onmessage = () => finish();
    try {
      target.postMessage({ type: 'RELEASE_STORAGE' }, [mc.port2]);
    } catch {
      finish();
    }
  });
}

async function releaseStorageHandles(): Promise<void> {
  announce(CLEAR_DEVICE_CHANNEL, { type: 'RELEASE_STORAGE', source: TAB_ID });
  await Promise.all([
    releaseServiceWorkerStorage(),
    new Promise<void>((resolve) => setTimeout(resolve, PEER_RELEASE_YIELD_MS)),
    closeDb(),
  ]);
}

function clearWebStorage(): boolean {
  let ok = true;
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.clear();
    } catch {
      ok = false;
    }
  }
  if (typeof sessionStorage !== 'undefined') {
    try {
      sessionStorage.clear();
    } catch {
      ok = false;
    }
  }
  return ok;
}

async function deleteOfflineDatabase(timeoutMs: number): Promise<{ failed: boolean; blocked: boolean }> {
  if (typeof indexedDB === 'undefined') return { failed: false, blocked: false };
  return new Promise<{ failed: boolean; blocked: boolean }>((resolve) => {
    let settled = false;
    let blocked = false;
    let blockedTimer: ReturnType<typeof setTimeout> | undefined;
    const safetyTimer = setTimeout(() => finish(true), Math.max(timeoutMs * 3, 3000));

    function finish(failed: boolean) {
      if (settled) return;
      settled = true;
      if (blockedTimer !== undefined) clearTimeout(blockedTimer);
      clearTimeout(safetyTimer);
      resolve({ failed, blocked });
    }

    let req: IDBOpenDBRequest;
    try {
      req = indexedDB.deleteDatabase(DB_NAME);
    } catch {
      finish(true);
      return;
    }
    req.onsuccess = () => {
      blocked = false;
      finish(false);
    };
    req.onerror = () => finish(true);
    req.onblocked = () => {
      blocked = true;
      if (blockedTimer === undefined) {
        blockedTimer = setTimeout(() => finish(true), timeoutMs);
      }
    };
  });
}

async function clearOpfs(): Promise<boolean> {
  const getDirectory = globalThis.navigator?.storage?.getDirectory;
  if (typeof getDirectory !== 'function') return true;

  let root: FileSystemDirectoryHandle;
  try {
    root = await navigator.storage.getDirectory();
  } catch {
    return false;
  }

  let ok = true;
  for (const dir of [AREAS_DIR, DATA_DIR]) {
    try {
      await root.removeEntry(dir, { recursive: true });
    } catch (err) {
      if ((err as DOMException | undefined)?.name !== 'NotFoundError') {
        ok = false;
      }
    }
  }
  return ok;
}

async function clearCaches(): Promise<boolean> {
  if (!('caches' in globalThis) || !globalThis.caches) return true;
  try {
    const keys = await globalThis.caches.keys();
    const results = await Promise.all(
      keys.map(async (key) => {
        try {
          return await globalThis.caches.delete(key);
        } catch {
          return false;
        }
      }),
    );
    return results.every(Boolean);
  } catch {
    return false;
  }
}

async function unregisterServiceWorkers(): Promise<boolean> {
  const sw = globalThis.navigator?.serviceWorker;
  if (!sw?.getRegistrations) return true;
  try {
    const regs = await sw.getRegistrations();
    const results = await Promise.all(
      regs.map(async (reg) => {
        try {
          return await reg.unregister();
        } catch {
          return false;
        }
      }),
    );
    return results.every(Boolean);
  } catch {
    return false;
  }
}

/**
 * A Hatid share on this phone ends before its key and token are wiped, so nobody is left following a walk the
 * phone can no longer show or stop (THREAT_MODEL H5). Best effort: without signal it ends at its expiry.
 */
async function endHatidShare(): Promise<void> {
  if (!getShare()) return;
  try {
    const { stopShare } = await import('../hatid/share');
    await stopShare('stopped');
  } catch {
    /* no signal: the share still ends at its expiry */
  }
}

function deleteHatidDatabase(name: string = HATID_DB): Promise<void> {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.deleteDatabase(name);
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function clearDeviceData(opts?: { idbTimeoutMs?: number }): Promise<ClearDeviceResult> {
  const failed: ClearFailure[] = [];

  await endHatidShare();

  await releaseStorageHandles();

  if (!clearWebStorage()) failed.push('settings');
  resetInMemoryState();

  // Unregister before clearing databases, files, or caches so an installing/active SW cannot recreate entries.
  if (!(await unregisterServiceWorkers())) failed.push('serviceWorker');

  const idb = await deleteOfflineDatabase(opts?.idbTimeoutMs ?? DEFAULT_IDB_TIMEOUT_MS);
  if (typeof indexedDB !== 'undefined') await deleteHatidDatabase();
  // Street checks kept for sending later (src/community/queue-db.ts).
  if (typeof indexedDB !== 'undefined') await deleteHatidDatabase(CHECKS_DB);
  if (idb.failed) failed.push('offlineDatabase');

  if (!(await clearOpfs())) failed.push('offlineFiles');
  if (!(await clearCaches())) failed.push('caches');

  const ok = failed.length === 0 && !idb.blocked;
  if (ok) {
    announce(CLEAR_DEVICE_CHANNEL, { type: 'DEVICE_CLEARED', source: TAB_ID });
    announce(AREAS_CHANNEL, { type: 'DEVICE_CLEARED' });
    announce(OUTBOX_CHANNEL, { type: 'DEVICE_CLEARED' });
  } else if (!idb.failed) {
    announce(AREAS_CHANNEL, { type: 'DEVICE_CLEARED' });
    announce(OUTBOX_CHANNEL, { type: 'DEVICE_CLEARED' });
  }

  return {
    ok,
    blocked: idb.blocked,
    failed,
  };
}

export function listenDeviceClear(onCleared?: () => void): () => void {
  if (typeof BroadcastChannel === 'undefined') return () => {};
  let channel: BroadcastChannel | null = null;
  try {
    channel = new BroadcastChannel(CLEAR_DEVICE_CHANNEL);
    channel.onmessage = (event) => {
      if (event.data?.source === TAB_ID) return;
      if (event.data?.type === 'RELEASE_STORAGE') {
        void closeDb();
      } else if (event.data?.type === 'DEVICE_CLEARED') {
        resetInMemoryState();
        onCleared?.();
      }
    };
  } catch {
    return () => {};
  }
  return () => channel?.close();
}
