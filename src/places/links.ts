import type { PlacePick } from './map-layers';

/** What a place page can be opened with (from search, the map or a link). */
export interface PlaceHint {
  id: string;
  name: string;
  kind: string;
  lon: number;
  lat: number;
  area?: string;
  /** Rest stops and transit stops: step-free from the map ("yes", "no", "unknown"). */
  stepFree?: string;
}

export function placePath(pick: PlacePick): string {
  return pick.type === 'station' ? `/station/${encodeURIComponent(pick.id)}` : `/place/${encodeURIComponent(pick.ref)}`;
}

export function pickState(pick: PlacePick): { place: PlaceHint } | undefined {
  if (pick.type === 'station') return undefined;
  return { place: { id: pick.ref, name: pick.name, kind: pick.kind, lon: pick.lon, lat: pick.lat, stepFree: pick.step } };
}
