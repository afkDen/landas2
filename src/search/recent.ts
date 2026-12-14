/** The last few places picked from search, kept on this phone only (localStorage), newest first. */
import type { SearchResult } from './engine';

const KEY = 'landas:search:recent';
const MAX = 5;

export function readRecent(): SearchResult[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown;
    return Array.isArray(raw) ? (raw.filter((r) => r && typeof r.id === 'string' && typeof r.name === 'string') as SearchResult[]).slice(0, MAX) : [];
  } catch {
    return [];
  }
}

export function rememberRecent(place: SearchResult): void {
  try {
    const next = [{ ...place, fromDevice: false }, ...readRecent().filter((r) => r.id !== place.id)].slice(0, MAX);
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* storage full or blocked: recents are a convenience only */
  }
}
