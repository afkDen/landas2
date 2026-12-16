/**
 * Low-data mode (SPEC AC13, docs/VOICE.md §8.3): text first, fewer pictures, nothing big downloaded on its own.
 * What it changes today: the home shows the still country picture until the walker asks for the live map, and the
 * page carries `data-low-data` on <html> so any screen can drop decorative pictures. Guidance reads `isLowData()` to
 * lead with large text. Default: on when the browser asks to save data (Save-Data / `navigator.connection.saveData`).
 */
import { useSyncExternalStore } from 'react';

const KEY = 'landas.lowdata.v1';
const listeners = new Set<() => void>();

function saveDataHint(): boolean {
  const c = (globalThis.navigator as Navigator & { connection?: { saveData?: boolean } } | undefined)?.connection;
  return c?.saveData === true;
}

function read(): boolean {
  try {
    const v = localStorage.getItem(KEY);
    if (v === '1') return true;
    if (v === '0') return false;
  } catch {
    /* storage blocked */
  }
  return saveDataHint();
}

let current = typeof window === 'undefined' ? false : read();

function mark() {
  if (typeof document !== 'undefined') document.documentElement.toggleAttribute('data-low-data', current);
}
mark();

export function isLowData(): boolean {
  return current;
}

export function setLowData(on: boolean): void {
  current = on;
  try {
    localStorage.setItem(KEY, on ? '1' : '0');
  } catch {
    /* applies for this visit */
  }
  mark();
  listeners.forEach((l) => l());
}

export function resetLowData(): void {
  current = saveDataHint();
  mark();
  listeners.forEach((l) => l());
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      current = read();
      mark();
      l();
    }
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(l);
    window.removeEventListener('storage', onStorage);
  };
}

export function useLowData(): boolean {
  return useSyncExternalStore(subscribe, isLowData, () => false);
}
