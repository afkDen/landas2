/** Where the map starts. Kept free of screen code: the very first paint reads it too (src/app/opening.ts). */
import { parseMapHash } from './motion';

/** Where the map was last looking, kept on this device only and rounded to about 100 m. */
export const LAST_VIEW = 'landas.map.view.v1';
/** A first visit starts on a Manila street corner with a station, close enough to see sidewalks and crossings. */
export const START = { lon: 120.98452, lat: 14.58262, zoom: 16.5 };

export type StartView = typeof START;

/** The address's spot, else the last view on this device, else the start. */
export function startView(): StartView {
  const named = parseMapHash(window.location.hash);
  if (named) return { lon: named.center[0], lat: named.center[1], zoom: named.zoom };
  return lastView() ?? START;
}

export function lastView(): StartView | null {
  try {
    const v = JSON.parse(localStorage.getItem(LAST_VIEW) ?? 'null') as Partial<StartView> | null;
    if ([v?.lon, v?.lat, v?.zoom].every((n) => typeof n === 'number' && Number.isFinite(n))) return v as StartView;
  } catch {
    /* storage blocked or damaged: start from the default place */
  }
  return null;
}
