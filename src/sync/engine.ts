/**
 * The backup of needs and saved places on this device (SPEC AC5, docs/DECISIONS.md "Profile and saved-place backup").
 *
 * Off until the person says yes on /account/backup, on this device; signing in never turns it on. While on, every
 * change to a saved profile or place is sent a moment later, and the backup is read again when the app opens, comes
 * back to the screen or gets signal back. Without signal nothing is lost: what has to be sent is always the difference
 * between this device and the last state it agreed with the server (kept in localStorage with the on switch), so the
 * queue survives reloads and is sent when the device is back online, like the report outbox (src/offline/outbox.ts).
 */
import { useSyncExternalStore } from 'react';
import { subscribeProfiles, getSavedProfiles } from '../app/active-profile';
import { ApiError, api } from '../account/api';
import { m } from '../i18n/paraglide/messages.js';
import { SAVED_PLACES_EVENT } from '../places/saved-places';
import { CLEAR_DEVICE_CHANNEL } from '../offline/db';
import { apply, collect, sameItems } from './local';
import { BACKUP_KEY, BACKUP_STOPPED_KEY } from './key';
import { canonical, diff, resolve, type Base, type Change, type ServerItem } from './merge';

export const CONSENT_VERSION = 'backup-1';
/** Requests stay under the API's 16 KB body limit. */
const MAX_REQUEST_CHARS = 12_000;
const MAX_ROUNDS = 3;
const DEBOUNCE_MS = 1500;
const REFRESH_MS = 5 * 60_000;

type Stored = { handle: string; base: Base };
export type Phase = 'off' | 'idle' | 'working' | 'waiting' | 'signin' | 'error';
export type Stopped = 'elsewhere' | 'other_account' | null;
export type Status = { phase: Phase; copies: number; restored: number; stopped: Stopped };

/** True while the engine itself writes to the stores, so its own writes do not start another run. */
let applying = false;
let status: Status = { phase: 'off', copies: 0, restored: 0, stopped: null };
const listeners = new Set<() => void>();
function set(next: Partial<Status>) {
  status = { ...status, ...next };
  listeners.forEach((l) => l());
}

function read(): Stored | null {
  try {
    const raw = JSON.parse(localStorage.getItem(BACKUP_KEY) ?? 'null') as Stored | null;
    return raw && typeof raw.handle === 'string' && raw.base && typeof raw.base === 'object' ? raw : null;
  } catch {
    return null;
  }
}
function write(s: Stored | null) {
  try {
    if (s) localStorage.setItem(BACKUP_KEY, JSON.stringify(s));
    else localStorage.removeItem(BACKUP_KEY);
  } catch {
    /* storage blocked: backup works for this visit only */
  }
}
function readStopped(): Stopped {
  try {
    const v = localStorage.getItem(BACKUP_STOPPED_KEY);
    return v === 'elsewhere' || v === 'other_account' ? v : null;
  } catch {
    return null;
  }
}

/** On for this device? (The account may have backup on for other devices.) */
export function isOn(): boolean {
  return read() !== null;
}

/** Splits the changes into requests that fit the API's body limit. */
export function chunk(changes: Change[]): Change[][] {
  const out: Change[][] = [];
  let current: Change[] = [];
  let size = 0;
  for (const c of changes) {
    const n = JSON.stringify(c).length + 1;
    if (current.length && (size + n > MAX_REQUEST_CHARS || current.length >= 60)) {
      out.push(current);
      current = [];
      size = 0;
    }
    current.push(c);
    size += n;
  }
  if (current.length || !out.length) out.push(current);
  return out;
}

/** Stops backup on this device only (the server said it is off, or the device is signed in to another account). */
function stopHere(why: Exclude<Stopped, null>) {
  write(null);
  try {
    localStorage.setItem(BACKUP_STOPPED_KEY, why);
  } catch {
    /* shown for this visit only */
  }
  set({ phase: 'off', stopped: why });
}

async function round(stored: Stored): Promise<{ more: boolean }> {
  const sent = collect();
  const changes = diff(sent, stored.base);
  let server: ServerItem[] = [];
  for (const part of chunk(changes)) {
    const res = await api<{ items: ServerItem[] }>('POST', '/api/me/sync', { handle: stored.handle, changes: part });
    server = res.items;
  }
  const now = collect();
  const r = resolve({
    sent,
    now,
    changes,
    server,
    activeProfile: getSavedProfiles().id,
    newId: () => 'custom:' + crypto.randomUUID(),
    copyName: (name) => m.settings_backup_copy_name({ name }),
  });
  // The person may have turned backup off while the request was out.
  if (!read()) return { more: false };
  write({ handle: stored.handle, base: r.base });
  if (!sameItems(r.local, now) || Object.keys(r.renamed).length) {
    applying = true;
    try {
      apply(r.local, r.renamed);
    } finally {
      applying = false;
    }
  }
  if (r.copies || r.restored) set({ copies: status.copies + r.copies, restored: status.restored + r.restored });
  return { more: diff(collect(), r.base).length > 0 };
}

async function run(): Promise<void> {
  const stored = read();
  if (!stored) {
    set({ phase: 'off' });
    return;
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    set({ phase: diff(collect(), stored.base).length ? 'waiting' : 'idle' });
    return;
  }
  set({ phase: 'working' });
  try {
    for (let i = 0; i < MAX_ROUNDS; i++) {
      const current = read();
      if (!current) return set({ phase: 'off' });
      if (!(await round(current)).more) break;
    }
    set({ phase: read() ? 'idle' : 'off' });
  } catch (err) {
    if (err instanceof ApiError) {
      if (err.code === 'backup_off') return stopHere('elsewhere');
      if (err.code === 'other_account') return stopHere('other_account');
      if (err.status === 401 || err.status === 403) return set({ phase: 'signin' });
      if (err.status === 0) return set({ phase: 'waiting' });
    }
    set({ phase: 'error' });
  }
}

// One run at a time; a request made during a run starts one more run after it (like the report outbox).
let tail: Promise<void> = Promise.resolve();
let queued = false;
export function syncNow(): Promise<void> {
  if (queued) return tail;
  queued = true;
  tail = tail.then(() => {
    queued = false;
    return run();
  });
  return tail;
}

let timer = 0;
function soon() {
  if (applying || !isOn()) return;
  clearTimeout(timer);
  timer = window.setTimeout(() => void syncNow(), DEBOUNCE_MS);
}

let started = false;
/** Starts watching for changes and signal. Safe to call more than once. */
export function start(): void {
  if (started || typeof window === 'undefined') return;
  started = true;
  status = { ...status, stopped: readStopped(), phase: isOn() ? 'idle' : 'off' };
  let lastProfiles = canonical(getSavedProfiles().saved);
  subscribeProfiles(() => {
    const next = canonical(getSavedProfiles().saved);
    if (next !== lastProfiles) {
      lastProfiles = next;
      soon();
    }
  });
  window.addEventListener(SAVED_PLACES_EVENT, soon);
  window.addEventListener('storage', (e) => {
    if (e.key === BACKUP_KEY || e.key === null) set({ phase: isOn() ? status.phase : 'off', stopped: readStopped() });
  });
  window.addEventListener('online', () => void syncNow());
  window.addEventListener('offline', () => isOn() && set({ phase: 'waiting' }));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void syncNow();
  });
  window.setInterval(() => {
    if (document.visibilityState === 'visible') void syncNow();
  }, REFRESH_MS);
  try {
    const channel = new BroadcastChannel(CLEAR_DEVICE_CHANNEL);
    channel.onmessage = (e) => {
      if (e.data?.type === 'DEVICE_CLEARED') set({ phase: 'off', copies: 0, restored: 0, stopped: null });
    };
  } catch {
    /* no BroadcastChannel: the next run reads the cleared storage */
  }
  void syncNow();
}

/**
 * Turns backup on for this device after the person said yes. Records the consent with the server first; only then
 * is anything sent. The first run merges this device's items with what other devices already backed up.
 */
export async function turnOn(handle: string): Promise<void> {
  await api('POST', '/api/me/sync/consent', { version: CONSENT_VERSION, handle });
  write({ handle, base: {} });
  try {
    localStorage.removeItem(BACKUP_STOPPED_KEY);
  } catch {
    /* fine */
  }
  set({ stopped: null, copies: 0, restored: 0 });
  start();
  await syncNow();
}

/** Turns backup off for the account: the server deletes its copy. This device keeps everything. */
export async function turnOff(): Promise<{ deleted: number }> {
  const res = await api<{ deleted: number }>('DELETE', '/api/me/sync', {});
  write(null);
  set({ phase: 'off', copies: 0, restored: 0, stopped: null });
  return res;
}

/** Forgets the "turned off elsewhere" note once the person has seen it. */
export function dismissStopped(): void {
  try {
    localStorage.removeItem(BACKUP_STOPPED_KEY);
  } catch {
    /* fine */
  }
  set({ stopped: null });
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}
const snapshot = () => status;
export function useBackupStatus(): Status {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
