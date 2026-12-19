import { useSyncExternalStore } from 'react';
import { trip } from '../routing/trip';
import { BASE_PROFILES } from '../routing/profiles';
import type { Profile } from '../routing/types';
import { buildProfile, isBase, isSaved, type Saved } from '../profiles/saved';

// Keep the active choice and its limits in a single synchronous write. No route
// should start with Standard while a saved mobility profile is still loading.
const KEY = 'landas.profile.active.v1';
const listeners = new Set<() => void>();
function read(): { id: string; saved: Saved[] } {
  try {
    const raw = localStorage.getItem(KEY);
    if (isBase(raw)) return { id: raw, saved: [] };
    const data = JSON.parse(raw ?? 'null');
    if (Array.isArray(data?.saved)) return { id: data.id, saved: data.saved.filter(isSaved) };
  } catch {
    /* Storage unavailable. */
  }
  const query = new URLSearchParams(globalThis.location?.search).get('profile');
  return { id: isBase(query) ? query : 'standard', saved: [] };
}
let state = read();
function resolve(id: string) {
  const entry = state.saved.find((p) => p.id === id);
  return entry ? buildProfile(entry) : BASE_PROFILES[isBase(id) ? id : 'standard'];
}
let current = resolve(state.id);

export function getActiveProfile(): Profile {
  return current;
}
export function savedName(profile: Profile) {
  return state.saved.find((p) => p.id === profile.id)?.name;
}
export function setActiveProfile(id: string, saved = state.saved): boolean {
  state = { id, saved };
  current = resolve(id);
  delete trip.walk;
  let stored = true;
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    stored = false;
  }
  listeners.forEach((l) => l());
  return stored;
}
export function resetActiveProfile(): void {
  state = { id: 'standard', saved: [] };
  current = resolve('standard');
  delete trip.walk;
  listeners.forEach((l) => l());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export function useActiveProfile() {
  return useSyncExternalStore(subscribe, getActiveProfile, getActiveProfile);
}
const list = () => state.saved;

/** The saved profiles and the one in use, for the backup (src/sync). */
export function getSavedProfiles(): { id: string; saved: Saved[] } {
  return state;
}
/** Any change to the saved profiles or the one in use. */
export const subscribeProfiles = subscribe;
/**
 * Replaces the saved profiles with the backup's (src/sync). The walk on screen is only dropped when the limits of the
 * profile in use really changed, so a change on another phone never interrupts a walk that is not affected.
 */
export function replaceSavedProfiles(saved: Saved[], activeId = state.id): boolean {
  const before = JSON.stringify(current);
  state = { id: activeId, saved };
  current = resolve(activeId);
  if (JSON.stringify(current) !== before) delete trip.walk;
  let stored = true;
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    stored = false;
  }
  listeners.forEach((l) => l());
  return stored;
}
export function useSavedProfiles() {
  return useSyncExternalStore(subscribe, list, list);
}
