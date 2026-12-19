/**
 * Turns this device's saved profiles and places into backup items and back (src/sync/merge.ts works on items).
 * Recent trips, the profile in use and every other setting stay on this device only.
 */
import { getSavedProfiles, replaceSavedProfiles } from '../app/active-profile';
import { getShortcuts, replaceSavedPlaces, savedPlaces, toPlace } from '../places/saved-places';
import { isSaved, type Saved } from '../profiles/saved';
import type { SearchResult } from '../search/engine';
import { canonical, keyOf, splitKey, type Body, type Local } from './merge';

function placeBody(p: SearchResult): Body {
  return { name: p.name, area: p.area, kind: p.kind, lon: p.lon, lat: p.lat, fromDevice: p.fromDevice, approx: p.approx };
}

/** Every item this device holds, in its own order (newest first). */
export function collect(): Local {
  const out: Local = new Map();
  for (const { id, ...body } of getSavedProfiles().saved) out.set(keyOf('profile', id), body);
  for (const p of savedPlaces()) out.set(keyOf('place', p.id), placeBody(p));
  const s = getShortcuts();
  for (const slot of ['home', 'work'] as const) {
    const p = s[slot];
    if (p) out.set(keyOf('shortcut', slot), { id: p.id, ...placeBody(p) });
  }
  return out;
}

/** Same items, same bodies? (Order is not part of the backup.) */
export function sameItems(a: Local, b: Local): boolean {
  if (a.size !== b.size) return false;
  for (const [k, v] of a) {
    const w = b.get(k);
    if (!w || canonical(v) !== canonical(w)) return false;
  }
  return true;
}

/** Keeps the device's order for items it already had; items new to this device go first. */
function ordered<T extends { id: string }>(items: T[], previous: string[]): T[] {
  const rank = new Map(previous.map((id, i) => [id, i]));
  return items
    .map((item, i) => ({ item, r: rank.has(item.id) ? rank.get(item.id)! + items.length : i }))
    .sort((x, y) => x.r - y.r)
    .map((x) => x.item);
}

/**
 * Writes the items back to the stores. `renamed` moves the profile in use to its copy when the change made on this
 * device became the copy, so the walker keeps routing with the limits they set here.
 */
export function apply(local: Local, renamed: Record<string, string> = {}): void {
  const profiles: Saved[] = [];
  const places: SearchResult[] = [];
  const shortcuts: { home?: SearchResult; work?: SearchResult } = {};
  for (const [key, body] of local) {
    const { kind, id } = splitKey(key);
    if (kind === 'profile') {
      const saved = { id, ...body };
      if (isSaved(saved)) profiles.push(saved);
    } else if (kind === 'place') {
      const p = toPlace({ id, ...body });
      if (p) places.push(p);
    } else if (id === 'home' || id === 'work') {
      const p = toPlace(body);
      if (p) shortcuts[id] = p;
    }
  }
  const { id: active, saved: before } = getSavedProfiles();
  const nextActive = renamed[active] ?? active;
  const stillThere = !nextActive.startsWith('custom:') || profiles.some((p) => p.id === nextActive);
  replaceSavedProfiles(
    ordered(profiles, before.map((p) => p.id)),
    stillThere ? nextActive : active,
  );
  replaceSavedPlaces(ordered(places, savedPlaces().map((p) => p.id)), shortcuts);
}
