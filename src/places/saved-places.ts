import { CLEAR_DEVICE_CHANNEL } from '../offline/db';
import type { SearchResult } from '../search/engine';

export const SAVED_PLACES_KEY = 'landas:plan:saved';
export const SHORTCUTS_KEY = 'landas:places:shortcuts.v1';
export const RECENT_TRIPS_KEY = 'landas:trips:recent.v1';
export const SAVED_PLACES_EVENT = 'landas-saved';

const MAX_RECENT_TRIPS = 6;

export type ShortcutKind = 'home' | 'work';

export interface Shortcuts {
  home?: SearchResult;
  work?: SearchResult;
}

export interface RecentTrip {
  from: SearchResult;
  to: SearchResult;
  at: number;
}

function parsePlace(raw: unknown): SearchResult | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const p = raw as Partial<SearchResult>;
  if (
    typeof p.id !== 'string' ||
    !p.id ||
    typeof p.name !== 'string' ||
    !p.name ||
    typeof p.area !== 'string' ||
    typeof p.lon !== 'number' ||
    !Number.isFinite(p.lon) ||
    typeof p.lat !== 'number' ||
    !Number.isFinite(p.lat)
  ) {
    return null;
  }
  return {
    id: p.id,
    name: p.name,
    area: p.area,
    kind: typeof p.kind === 'string' && p.kind ? p.kind : 'pin',
    lon: p.lon,
    lat: p.lat,
    fromDevice: p.fromDevice === true,
    approx: p.approx === true,
  };
}

function toStoredPlace(p: SearchResult): SearchResult {
  return {
    id: p.id,
    name: p.name,
    area: p.area,
    kind: p.kind,
    lon: p.lon,
    lat: p.lat,
    fromDevice: p.fromDevice === true,
    approx: p.approx === true,
  };
}

function safeGet(key: string): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function notifySaved(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(SAVED_PLACES_EVENT));
  }
}

function safeWrite(key: string, value: string | null): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    notifySaved();
    return true;
  } catch {
    return false;
  }
}

export function savedPlaces(): SearchResult[] {
  const raw = safeGet(SAVED_PLACES_KEY);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: SearchResult[] = [];
    for (const item of parsed) {
      const place = parsePlace(item);
      if (!place || seen.has(place.id)) continue;
      seen.add(place.id);
      out.push(place);
    }
    return out;
  } catch {
    return [];
  }
}

export function toggleSavedPlace(place: SearchResult): boolean {
  const current = savedPlaces();
  const has = current.some((v) => v.id === place.id);
  const next = has ? current.filter((v) => v.id !== place.id) : [toStoredPlace(place), ...current.filter((v) => v.id !== place.id)];
  return safeWrite(SAVED_PLACES_KEY, JSON.stringify(next));
}

/** Replaces the saved places and home/work in one go (the backup, src/sync). Tells listeners once. */
export function replaceSavedPlaces(places: SearchResult[], shortcuts: Shortcuts): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(SAVED_PLACES_KEY, JSON.stringify(places.map(toStoredPlace)));
    const next: Shortcuts = {};
    if (shortcuts.home) next.home = toStoredPlace(shortcuts.home);
    if (shortcuts.work) next.work = toStoredPlace(shortcuts.work);
    if (next.home || next.work) localStorage.setItem(SHORTCUTS_KEY, JSON.stringify(next));
    else localStorage.removeItem(SHORTCUTS_KEY);
  } catch {
    return false;
  }
  notifySaved();
  return true;
}

/** Checks one stored place shape (the backup reads places back from the server with it). */
export function toPlace(raw: unknown): SearchResult | null {
  return parsePlace(raw);
}

export function getShortcuts(): Shortcuts {
  const raw = safeGet(SHORTCUTS_KEY);
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const record = parsed as Record<string, unknown>;
    const home = parsePlace(record.home);
    const work = parsePlace(record.work);
    const out: Shortcuts = {};
    if (home) out.home = home;
    if (work) out.work = work;
    return out;
  } catch {
    return {};
  }
}

export function setShortcut(kind: ShortcutKind, place: SearchResult | null): boolean {
  const current = getShortcuts();
  const next: Shortcuts = { ...current };
  if (place) next[kind] = toStoredPlace(place);
  else delete next[kind];
  if (!next.home && !next.work) return safeWrite(SHORTCUTS_KEY, null);
  return safeWrite(SHORTCUTS_KEY, JSON.stringify(next));
}

export function getRecentTrips(): RecentTrip[] {
  const raw = safeGet(RECENT_TRIPS_KEY);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: RecentTrip[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const entry = item as { from?: unknown; to?: unknown; at?: unknown };
      const from = parsePlace(entry.from);
      const to = parsePlace(entry.to);
      if (!from || !to || typeof entry.at !== 'number' || !Number.isFinite(entry.at)) continue;
      const tripKey = `${from.id}|${to.id}`;
      if (seen.has(tripKey)) continue;
      seen.add(tripKey);
      out.push({ from, to, at: entry.at });
      if (out.length >= MAX_RECENT_TRIPS) break;
    }
    return out;
  } catch {
    return [];
  }
}

export function recordRecentTrip(from: SearchResult, to: SearchResult, at = Date.now()): boolean {
  const tripKey = `${from.id}|${to.id}`;
  const existing = getRecentTrips().filter((entry) => `${entry.from.id}|${entry.to.id}` !== tripKey);
  const next: RecentTrip[] = [{ from: toStoredPlace(from), to: toStoredPlace(to), at }, ...existing].slice(
    0,
    MAX_RECENT_TRIPS,
  );
  return safeWrite(RECENT_TRIPS_KEY, JSON.stringify(next));
}

export function subscribeSavedPlaces(onChange: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const onStorage = (event: StorageEvent) => {
    if (
      event.key === null ||
      event.key === SAVED_PLACES_KEY ||
      event.key === SHORTCUTS_KEY ||
      event.key === RECENT_TRIPS_KEY
    ) {
      onChange();
    }
  };
  window.addEventListener(SAVED_PLACES_EVENT, onChange);
  window.addEventListener('storage', onStorage);

  let channel: BroadcastChannel | null = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(CLEAR_DEVICE_CHANNEL);
      channel.onmessage = (event) => {
        if (event.data?.type === 'DEVICE_CLEARED') onChange();
      };
    }
  } catch {
    channel = null;
  }

  return () => {
    window.removeEventListener(SAVED_PLACES_EVENT, onChange);
    window.removeEventListener('storage', onStorage);
    channel?.close();
  };
}
