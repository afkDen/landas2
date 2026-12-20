import { useSyncExternalStore } from 'react';

/** Desktop layout (rail + panel + map) starts here; below it the phone layout (bar + sheet). Matches shell.css. */
export const WIDE_QUERY = '(min-width: 1024px)';

/** Whether a media query matches, re-rendering when it changes. */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

export const useWide = () => useMedia(WIDE_QUERY);
