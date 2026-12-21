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

/** A link that opens this place on another phone: the address alone is only an id, so it carries the name and the spot. */
export function placeLink(place: PlaceHint, step?: string): string {
  const q = new URLSearchParams({ name: place.name, kind: place.kind, at: `${place.lat.toFixed(5)},${place.lon.toFixed(5)}` });
  if (place.area) q.set('area', place.area);
  if (step === 'yes' || step === 'no') q.set('step', step);
  return `/place/${encodeURIComponent(place.id)}?${q}`;
}

/** The place a shared link describes, or undefined when it does not name a spot in the Philippines. */
export function placeFromQuery(id: string, q: URLSearchParams): PlaceHint | undefined {
  const at = /^(-?\d{1,3}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)$/.exec(q.get('at') ?? '');
  const name = (q.get('name') ?? '').trim().slice(0, 120);
  if (!at || !name) return undefined;
  const lat = Number(at[1]);
  const lon = Number(at[2]);
  if (lat < 4 || lat > 22 || lon < 116 || lon > 127) return undefined;
  const step = q.get('step');
  return {
    id, name, kind: (q.get('kind') ?? 'place').slice(0, 40), lon, lat, area: (q.get('area') ?? '').slice(0, 120) || undefined,
    ...(step === 'yes' || step === 'no' ? { stepFree: step } : {}),
  };
}

export function placePath(pick: PlacePick): string {
  return pick.type === 'station' ? `/station/${encodeURIComponent(pick.id)}` : `/place/${encodeURIComponent(pick.ref)}`;
}

export function pickState(pick: PlacePick): { place: PlaceHint } | undefined {
  if (pick.type === 'station') return undefined;
  return { place: { id: pick.ref, name: pick.name, kind: pick.kind, lon: pick.lon, lat: pick.lat, stepFree: pick.step } };
}
