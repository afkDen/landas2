/** The person's own places that fit the typed words. They come before everything the map data finds. */
import type { SearchResult } from './engine';
import { tokenize } from './normalize';

const MOST = 3;

export interface OwnPlace {
  place: SearchResult;
  /** What the person calls it: Home or Work. */
  label?: string;
}

/** Every typed word starts a word of the place's own name or its label. */
export function savedMatches(query: string, own: readonly OwnPlace[]): SearchResult[] {
  const typed = tokenize(query);
  if (!typed.length) return [];
  const seen = new Set<string>();
  return own.filter(({ place, label = '' }) => {
    const words = tokenize(`${label} ${place.name}`);
    return typed.every((t) => words.some((w) => w.startsWith(t))) && !seen.has(place.id) && seen.add(place.id);
  }).map(({ place }) => place).slice(0, MOST);
}

const near = (a: SearchResult, b: SearchResult) => Math.abs(a.lat - b.lat) < 0.0005 && Math.abs(a.lon - b.lon) < 0.0005;

/** Saved places first, without listing the same place twice. */
export const withSaved = (saved: readonly SearchResult[], found: readonly SearchResult[]): SearchResult[] => [
  ...saved,
  ...found.filter((f) => !saved.some((s) => s.id === f.id || (tokenize(s.name).join() === tokenize(f.name).join() && near(s, f)))),
];
