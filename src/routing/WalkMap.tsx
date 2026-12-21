import type { Map as MapLibreMap } from 'maplibre-gl';
import { Suspense, lazy, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useDisplay } from '../app/display';
import { useOnline } from '../app/offline/online';
import { loadMapView } from '../map/load-view';
import { MapGuard } from '../map/MapGuard';
import { resolveArchives, type MapArchives } from '../map/archives';
import { assetBaseUrl, dataBaseUrl } from '../map/data-url';
import { fitStateFor } from '../map/fit';
import { useSky } from '../map/sky';
import '../map/map.css';
import { applyModes } from '../modes/modes';
import { useModes } from '../modes/store';
import { useLowData } from '../offline/low-data';
import type { LngLat, Profile } from './types';

const MapView = lazy(() => loadMapView().then((mod) => ({ default: mod.MapView })));
const NOTHING = () => undefined;

/**
 * The live street map behind the plan and guidance screens: the same map as home, without places and with reported
 * problems, flooding and the time of day. `children` (a drawing of the walk) stands in while the map loads, in low-data
 * mode, and when no map can be had, so the walk is never an empty field.
 */
export function WalkMap({ center, zoom, profile, label, onMap, needed = false, onFail, children }: {
  center: LngLat;
  zoom: number;
  profile: Profile;
  /** What the map shows, for a screen reader that lands on it. */
  label: string;
  onMap: (map: MapLibreMap | null) => void;
  /** The walker asked for the map itself (to choose a spot), so low-data mode does not hold it back. */
  needed?: boolean;
  /** No map can be had: no files, or it would not draw. */
  onFail?: () => void;
  children?: ReactNode;
}) {
  const { resolved, highContrast, dusk } = useDisplay();
  const lowData = useLowData() && !needed;
  const online = useOnline();
  const modes = useModes();
  const [first] = useState({ ...center, zoom });
  const [archives, setArchives] = useState<MapArchives | null>(null);
  const [failed, setFailed] = useState(false);
  const [map, setMap] = useState<MapLibreMap | null>(null);
  const [drawn, setDrawn] = useState(false);
  const { sun } = useSky(first);
  const fitState = useMemo(() => fitStateFor(applyModes(profile, modes, new Date())), [profile, modes]);
  const mapModes = useMemo(
    () => ({ rain: modes.rain.on, floods: modes.floods.map((f): [number, number] => [f.lon, f.lat]), reports: modes.reports }),
    [modes],
  );

  const latest = useRef({ onMap, onFail });
  useEffect(() => {
    latest.current = { onMap, onFail };
  });

  useEffect(() => {
    if (lowData || archives) return;
    const ctrl = new AbortController();
    resolveArchives(dataBaseUrl(), undefined, ctrl.signal).then(
      (found) => {
        if (ctrl.signal.aborted) return;
        setArchives(found);
        if (!found) latest.current.onFail?.();
      },
      () => {
        if (!ctrl.signal.aborted) latest.current.onFail?.();
      },
    );
    return () => ctrl.abort();
    // Asked again when the signal comes back.
  }, [lowData, online, archives]);

  useEffect(() => {
    if (!map) return;
    map.once('idle', () => setDrawn(true));
    latest.current.onMap(map);
    return () => latest.current.onMap(null);
  }, [map]);
  useEffect(() => {
    map?.getCanvas().setAttribute('aria-label', label);
  }, [map, label]);

  const live = !lowData && !!archives && !failed;
  const fail = () => {
    setFailed(true);
    onFail?.();
  };
  return (
    <>
      {!(live && drawn) && children}
      {live && (
        <MapGuard onFail={fail}>
          <Suspense fallback={null}>
            <div className="walk-map-live" data-drawn={drawn}>
              <MapView
                theme={resolved}
                highContrast={highContrast}
                fitState={fitState}
                layers={{ fit: false, flood: modes.rain.on, rest: false, transit: false, stations: true }}
                archives={archives}
                assetBase={assetBaseUrl()}
                onView={NOTHING}
                onLoadError={fail}
                onMap={(next) => {
                  setMap(next);
                  if (!next) setDrawn(false);
                }}
                modes={mapModes}
                sun={sun}
                dusk={dusk}
                center={first}
              />
            </div>
          </Suspense>
        </MapGuard>
      )}
    </>
  );
}
