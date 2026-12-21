import type { Map as MapLibreMap } from 'maplibre-gl';
import { useEffect, useState } from 'react';
import type { StreetFeature } from './inspect';
import { INSPECT_ZOOM, streetFeatures } from './inspect-map';

/**
 * The street features of the loaded tiles, read again whenever the map settles. `undefined` while the map is still
 * drawing, null while it is too far out to tell one street from the next.
 */
export function useStreets(map: MapLibreMap | null): StreetFeature[] | null | undefined {
  const [found, setFound] = useState<StreetFeature[] | null | undefined>(undefined);
  useEffect(() => {
    if (!map) return;
    const read = () => setFound(map.getZoom() < INSPECT_ZOOM ? null : streetFeatures(map));
    if (map.loaded() && !map.isMoving()) read();
    map.on('idle', read);
    return () => {
      map.off('idle', read);
    };
  }, [map]);
  return found;
}
