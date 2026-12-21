/**
 * The order of a first visit. The screen and the live map come first; everything that can wait (walking minutes, the
 * coverage file, weather, reports, the offline copy of the app, screens fetched ahead) starts once the map has drawn,
 * so none of it competes with the map for a slow phone's processor or a thin line.
 *
 *   holdForMap();    // a map is on its way
 *   mapSettled();    // it has drawn, or cannot: waiting work starts, one piece per idle moment
 *   whenQuiet(fn);   // at once when no map is being waited for
 */
import { useEffect, useState } from 'react';

/** A map that takes longer than this no longer holds anything back. */
const LONGEST_MS = 8000;

let limit: ReturnType<typeof setTimeout> | null = null;
const waiting = new Set<() => void>();

/** Runs `fn` when the browser has a quiet moment. Returns a cancel. */
export function whenIdle(fn: () => void, timeout = 1000): () => void {
  if ('requestIdleCallback' in globalThis) {
    const id = requestIdleCallback(() => fn(), { timeout });
    return () => cancelIdleCallback(id);
  }
  const id = setTimeout(fn, 50);
  return () => clearTimeout(id);
}

function next() {
  const [fn] = waiting;
  if (limit || !fn) return;
  waiting.delete(fn);
  fn();
  if (waiting.size) whenIdle(next);
}

export function holdForMap(): void {
  limit ??= setTimeout(mapSettled, LONGEST_MS);
}

export function mapSettled(): void {
  if (!limit) return;
  clearTimeout(limit);
  limit = null;
  whenIdle(next);
}

/** `first`: ahead of the rest, for what the next tap needs. */
export function whenQuiet(fn: () => void, first = false): () => void {
  const run = () => fn();
  if (limit || waiting.size) {
    const others = first ? [...waiting] : [];
    for (const other of others) waiting.delete(other);
    waiting.add(run);
    for (const other of others) waiting.add(other);
  } else run();
  return () => void waiting.delete(run);
}

/** True once nothing more urgent is under way. Stays true. */
export function useQuiet(): boolean {
  const [quiet, setQuiet] = useState(() => !limit && !waiting.size);
  useEffect(() => (quiet ? undefined : whenQuiet(() => setQuiet(true))), [quiet]);
  return quiet;
}
