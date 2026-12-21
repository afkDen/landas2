/**
 * What the map does when something it needs does not arrive. One failed read says little on a weak signal, so tiles and
 * icons are asked for again after a pause. Only a street map without a single tile, after every try, counts as lost.
 */
import type { Map as MapLibreMap } from 'maplibre-gl';

const PAUSES = [1000, 2000, 4000];
const STREETS = 'basemap';

interface TileId {
  z: number;
  x: number;
  y: number;
}
interface MapNews {
  sourceId?: string;
  error?: Error & { url?: string };
  tile?: { tileID?: { canonical?: TileId } };
}
type Watched = Pick<MapLibreMap, 'on' | 'off' | 'refreshTiles' | 'setSprite' | 'getStyle' | 'getSource'>;

export function tryAgain(map: Watched, told: { onMissing: (source: string, missing: boolean) => void; onLost: () => void; onAgain?: (source: string) => void }): () => void {
  const failed = new Map<string, TileId[]>();
  let icons = false;
  let tries = 0;
  let streets = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const ask = () => {
    timer = null;
    const tiles = [...failed];
    failed.clear();
    for (const [source, ids] of tiles) {
      told.onAgain?.(source);
      if (ids.length) map.refreshTiles(source, ids);
      else void (map.getSource(source) as { load?: () => Promise<void> } | undefined)?.load?.()?.catch(() => undefined); // its header never came
    }
    if (icons) {
      icons = false;
      const { sprite } = map.getStyle();
      if (sprite) map.setSprite(sprite as string, { validate: false });
    }
  };
  const plan = () => {
    if (timer !== null) return;
    if (tries < PAUSES.length && globalThis.navigator?.onLine !== false) timer = setTimeout(ask, PAUSES[tries++]);
    else if (!streets && failed.has(STREETS)) told.onLost();
  };
  const onError = (event: unknown) => {
    const { sourceId, tile, error } = event as MapNews;
    const id = tile?.tileID?.canonical;
    if (sourceId && id) {
      failed.set(sourceId, [...(failed.get(sourceId) ?? []), id]);
      told.onMissing(sourceId, true);
    } else if (sourceId === STREETS) failed.set(sourceId, failed.get(sourceId) ?? []); // the street map's own header did not arrive
    else if (error?.url?.includes('/sprites/')) icons = true;
    else return; // a missing letter shape or a style detail: the map goes on without it
    plan();
  };
  const onData = (event: unknown) => {
    const { sourceId, tile } = event as MapNews;
    if (!sourceId || !tile) return;
    if (sourceId === STREETS) streets = true;
    if (!failed.has(sourceId)) told.onMissing(sourceId, false);
    tries = 0;
  };
  /** The signal is back. */
  const onOnline = () => {
    tries = 0;
    if (failed.size || icons) plan();
  };
  map.on('error', onError);
  map.on('data', onData);
  globalThis.addEventListener?.('online', onOnline);
  return () => {
    if (timer !== null) clearTimeout(timer);
    map.off('error', onError);
    map.off('data', onData);
    globalThis.removeEventListener?.('online', onOnline);
  };
}
