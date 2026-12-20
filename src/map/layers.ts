import type { Map as MapLibreMap } from 'maplibre-gl';
import { useEffect, useLayoutEffect, useRef } from 'react';

/**
 * Layers that screens add to the one map without editing MapView (SCREENS.md "Shared files"): the chosen route,
 * guidance marks, Hatid, the inspect pick. A screen calls `useMapLayers(id, add, remove)`; `add` runs once the map's
 * style is ready, again after every restyle (theme, contrast and time-of-day changes replace the style, which drops
 * layers it does not know), and `remove` runs when the screen unmounts. `add` must be safe to run twice: check
 * `map.getSource` / `map.getLayer` first. `before` is the first label layer, so data lines stay under the labels.
 */
export type AddLayers = (map: MapLibreMap, before: string | undefined) => void;
export type RemoveLayers = (map: MapLibreMap) => void;

interface Entry { add: AddLayers; remove?: RemoveLayers }

const entries = new Map<string, Entry>();
let current: MapLibreMap | null = null;

/** The id of the first symbol layer: insert data layers before it. */
export function firstLabelLayer(map: MapLibreMap): string | undefined {
  return map.getStyle()?.layers?.find((l) => l.type === 'symbol')?.id;
}

function whenReady(map: MapLibreMap, fn: () => void) {
  if (map.isStyleLoaded()) fn();
  else map.once('idle', fn);
}

function apply(map: MapLibreMap, entry: Entry) {
  whenReady(map, () => {
    if (current !== map) return;
    try {
      entry.add(map, firstLabelLayer(map));
    } catch (error) {
      // A layer that fails to add must not take the map down with it.
      console.error('map layer failed', error);
    }
  });
}

/** MapView: the map is ready (or gone). */
export function setLayerMap(map: MapLibreMap | null): void {
  current = map;
  if (map) for (const entry of entries.values()) apply(map, entry);
}

/** MapView: the style was replaced; put every registered layer back. */
export function reapplyLayers(map: MapLibreMap): void {
  if (map !== current) return;
  for (const entry of entries.values()) apply(map, entry);
}

export function registerLayers(id: string, add: AddLayers, remove?: RemoveLayers): () => void {
  const entry = { add, remove };
  entries.set(id, entry);
  if (current) apply(current, entry);
  return () => {
    if (entries.get(id) !== entry) return;
    entries.delete(id);
    if (current && remove && current.getStyle()) {
      try {
        remove(current);
      } catch {
        /* the style is already gone */
      }
    }
  };
}

/**
 * Add layers from a screen. Re-registers when `deps` change (new data: call `add` again, which should update its
 * source with `setData` when the source exists).
 */
export function useMapLayers(id: string, add: AddLayers, remove?: RemoveLayers, deps: readonly unknown[] = []): void {
  const latest = useRef({ add, remove });
  useLayoutEffect(() => {
    latest.current = { add, remove };
  });
  useEffect(
    () => registerLayers(id, (map, before) => latest.current.add(map, before), (map) => latest.current.remove?.(map)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [id, ...deps],
  );
}
