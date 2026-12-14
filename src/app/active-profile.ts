/**
 * The active mobility profile the map draws fit for. Read-only here: the profile screens (T024) choose it with
 * `setActiveProfile`. Default "standard"; a `?profile=wheelchair` address parameter overrides it for one visit.
 * Limits come from src/routing/profiles.ts (never duplicated here).
 */
import { useSyncExternalStore } from 'react';
import { BASE_PROFILES } from '../routing/profiles';
import type { BaseProfileId, Profile } from '../routing/types';

const KEY = 'landas.profile.active.v1';
const listeners = new Set<() => void>();
const isBase = (v: unknown): v is BaseProfileId => typeof v === 'string' && v in BASE_PROFILES;

function initial(): BaseProfileId {
  if (typeof window === 'undefined') return 'standard';
  const q = new URLSearchParams(window.location.search).get('profile');
  if (isBase(q)) return q;
  try {
    const v = localStorage.getItem(KEY);
    if (isBase(v)) return v;
  } catch {
    /* storage blocked */
  }
  return 'standard';
}

let current: BaseProfileId = initial();

export function getActiveProfile(): Profile {
  return BASE_PROFILES[current];
}

export function setActiveProfile(id: BaseProfileId): void {
  current = id;
  try {
    localStorage.setItem(KEY, id);
  } catch {
    /* storage blocked: applies for this visit */
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useActiveProfile(): Profile {
  return useSyncExternalStore(subscribe, getActiveProfile, getActiveProfile);
}
