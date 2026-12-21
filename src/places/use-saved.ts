import { useSyncExternalStore } from 'react';
import { type Shortcuts, getShortcuts, savedPlaces, subscribeSavedPlaces } from './saved-places';
import type { SearchResult } from '../search/engine';

export interface Saved {
  places: SearchResult[];
  shortcuts: Shortcuts;
}

const read = (): Saved => ({ places: savedPlaces(), shortcuts: getShortcuts() });
let snapshot: Saved | null = null;

function subscribe(onChange: () => void) {
  snapshot = null;
  return subscribeSavedPlaces(() => {
    snapshot = null;
    onChange();
  });
}

/** Saved places and Home and Work, live: a change here, in another tab or from the backup shows at once. */
export const useSaved = () => useSyncExternalStore(subscribe, () => (snapshot ??= read()));
