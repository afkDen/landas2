/** Where a new report starts, from the address `/report/new#lat&lng&kind&what` (all optional).
 * The part after the "#" stays in the browser, so opening or reloading the link never tells a server the place. */
import { isHazard, type Hazard } from './rules';

export interface DraftPlace {
  at?: { lon: number; lat: number };
  kind?: Hazard;
  /** What the walker was looking at, shown on the form only (never saved, never sent). */
  what?: string;
}

/** The part of the world the map covers (src/map/MapView.tsx maxBounds): anything else is a broken link. */
const inside = (lon: number, lat: number) => lon >= 108 && lon <= 136 && lat >= -2 && lat <= 27;

export function readDraftPlace(hash: string): DraftPlace {
  const q = new URLSearchParams(hash.replace(/^#/, ''));
  const num = (key: string) => {
    const raw = q.get(key)?.trim();
    return raw ? Number(raw) : NaN;
  };
  const lat = num('lat');
  const lon = num('lng');
  const kind = q.get('kind') ?? '';
  // One short line of plain text: control characters and long pastes are cut.
  const what = (q.get('what') ?? '').replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim().slice(0, 60).trim();
  return {
    ...(Number.isFinite(lat) && Number.isFinite(lon) && inside(lon, lat) ? { at: { lon, lat } } : {}),
    ...(isHazard(kind) ? { kind } : {}),
    ...(what ? { what } : {}),
  };
}
