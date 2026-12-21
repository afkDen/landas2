import { useSyncExternalStore } from 'react';
import type { Kind } from './rules';

/**
 * The walker's live Hatid share on this phone: a small store every screen can read (the status line, the walk
 * screen, the share page). It stays tiny on purpose; the code that sends positions (share.ts) loads only while a
 * share is on. Kept in localStorage so a reload carries on sharing; removed when the share ends or expires.
 * No trip history: only the current share is ever stored, and never a position.
 */

const KEY = 'landas-hatid-share-v1';

export type ActiveShare = {
  v: 1;
  id: string;
  /** The link key (base64url). Needed to seal positions; also rebuilds the link to send again. */
  key: string;
  /** The write token (never in the link). */
  token: string;
  seq: number;
  name: string;
  to: string;
  deadlineAt: number;
  expiresAt: number;
  /** The walker got there, but the server has not heard yet: tried again until it has. */
  arrived?: true;
};

export type ShareStatus = {
  ask: Kind | null;
  tellAt: number | null;
  told: boolean;
  viewers: number;
  /** The phone could not reach the server for a while. */
  paused: boolean;
  located: 'finding' | 'ok' | 'denied';
  /** Check-in messages to this phone. */
  push: 'off' | 'on' | 'refused' | 'unavailable';
  /** Set once the share is over, until the walker leaves the page that shows it. */
  ended: 'arrived' | 'stopped' | null;
};

const idle: ShareStatus = { ask: null, tellAt: null, told: false, viewers: 0, paused: false, located: 'finding', push: 'off', ended: null };

function read(): ActiveShare | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as ActiveShare;
    if (s.v !== 1 || s.expiresAt <= Date.now()) {
      localStorage.removeItem(KEY);
      return null;
    }
    return s;
  } catch {
    return null;
  }
}

let snapshot: { share: ActiveShare | null; status: ShareStatus } = {
  share: typeof localStorage === 'undefined' ? null : read(),
  status: idle,
};
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function getShare(): ActiveShare | null {
  return snapshot.share;
}

export function setShare(share: ActiveShare | null): void {
  try {
    if (share) localStorage.setItem(KEY, JSON.stringify(share));
    else localStorage.removeItem(KEY);
  } catch {
    /* private mode: the share still works for this page */
  }
  snapshot = { share, status: share ? snapshot.status : snapshot.status };
  emit();
}

export function setStatus(patch: Partial<ShareStatus>): void {
  snapshot = { ...snapshot, status: { ...snapshot.status, ...patch } };
  emit();
}

export function resetStatus(): void {
  snapshot = { ...snapshot, status: idle };
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useHatid() {
  return useSyncExternalStore(subscribe, () => snapshot, () => snapshot);
}

// Another tab started or stopped a share.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === KEY || e.key === null) {
      snapshot = { ...snapshot, share: read() };
      emit();
    }
  });
}
