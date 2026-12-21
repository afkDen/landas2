/**
 * Where the walker is, shared by the screens that need it (map home, saved places, places). The position stays in
 * memory only: it is never written to storage or sent. A screen may read it without asking (`useHere`); the browser's
 * own question appears only when the walker presses a button (`askHere`), or never when they already said yes before.
 */
import { useSyncExternalStore } from 'react';

export interface Point {
  lon: number;
  lat: number;
}

export type Here =
  | { state: 'unknown'; at: null }
  | { state: 'finding'; at: Point | null }
  | { state: 'known'; at: Point }
  /** Location is off, refused or could not be read. */
  | { state: 'off'; at: null };

let here: Here = { state: 'unknown', at: null };
let looked = false;
const listeners = new Set<() => void>();

function set(next: Here) {
  here = next;
  listeners.forEach((l) => l());
}

export const getHere = (): Here => here;

/** Finds the walker now (the browser may ask first). Resolves null when it cannot. */
export function askHere(): Promise<Point | null> {
  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
    set({ state: 'off', at: null });
    return Promise.resolve(null);
  }
  set({ state: 'finding', at: here.at });
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const at = { lon: coords.longitude, lat: coords.latitude };
        set({ state: 'known', at });
        resolve(at);
      },
      () => {
        set({ state: 'off', at: null });
        resolve(null);
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
    );
  });
}

/** Once per visit: uses the location only if the walker already allowed it; never makes the browser ask. */
function lookIfAllowed() {
  if (looked || typeof navigator === 'undefined') return;
  looked = true;
  navigator.permissions?.query({ name: 'geolocation' }).then(
    (p) => {
      if (here.state !== 'unknown') return;
      if (p.state === 'granted') void askHere();
      else if (p.state === 'denied') set({ state: 'off', at: null });
    },
    () => undefined,
  );
}

function subscribe(l: () => void) {
  listeners.add(l);
  lookIfAllowed();
  return () => listeners.delete(l);
}

export function useHere(): Here {
  return useSyncExternalStore(subscribe, getHere, getHere);
}
