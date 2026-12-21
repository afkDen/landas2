import type { Map as MapLibreMap } from 'maplibre-gl';
import { Suspense, lazy, useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useActiveProfile } from '../app/active-profile';
import { useDisplay } from '../app/display';
import { m } from '../i18n';
import { type MapArchives, resolveArchives } from '../map/archives';
import { assetBaseUrl, dataBaseUrl } from '../map/data-url';
import { fitStateFor } from '../map/fit';
import { loadMapView } from '../map/load-view';
import { MapGuard } from '../map/MapGuard';
import type { MapPanZoomEvent, MapViewState } from '../map/MapView';
import { useSky } from '../map/sky';
import { Icon } from '../ui/Icon';
import { useWide } from '../ui/media';
import { Panel } from '../ui/Panel';
import { Sheet, type SheetRest } from '../ui/Sheet';
import './map-task.css';

const MapView = lazy(() => loadMapView().then((mod) => ({ default: mod.MapView })));
const QUIET = { fit: true, flood: false, stations: true, rest: false, transit: false };

export interface TaskMapProps {
  center: { lon: number; lat: number; zoom: number };
  /** A picture of the place, not a control. */
  still?: boolean;
  onMap?: (map: MapLibreMap | null) => void;
  onView?: (view: MapViewState) => void;
  onPanZoom?: (event: MapPanZoomEvent) => void;
  describedBy?: string;
  /** The map can't be drawn here (no map data, no drawing support). */
  onOff?: () => void;
  /** Street colours for the active profile; off where the map only shows a place or an area. */
  fit?: boolean;
}

/** The map behind a task: archives after first paint, the walker's theme and needs, and quiet default layers. */
export function TaskMap({ center, still, onMap, onView, onPanZoom, describedBy, onOff, fit = true }: TaskMapProps) {
  const display = useDisplay();
  const profile = useActiveProfile();
  const fitState = useMemo(() => fitStateFor(profile), [profile]);
  const layers = useMemo(() => ({ ...QUIET, fit }), [fit]);
  const sky = useSky(center);
  const [archives, setArchives] = useState<MapArchives | null>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    const t = window.setTimeout(() => {
      resolveArchives(dataBaseUrl(), undefined, c.signal).then(setArchives, () => c.signal.aborted || setArchives(null));
    }, 0);
    return () => {
      clearTimeout(t);
      c.abort();
    };
  }, []);
  const off = archives === null || failed;
  useEffect(() => {
    if (off) onOff?.();
  }, [off, onOff]);
  if (off || !archives) return null;
  return (
    <MapGuard onFail={() => setFailed(true)}>
      <Suspense fallback={null}>
        <MapView
          theme={display.resolved}
          highContrast={display.highContrast}
          fitState={fitState}
          layers={layers}
          archives={archives}
          assetBase={assetBaseUrl()}
          onView={onView ?? (() => undefined)}
          onLoadError={() => setFailed(true)}
          onMap={onMap}
          onPanZoom={onPanZoom}
          describedBy={describedBy}
          center={center}
          still={still}
          sun={sky.sun}
          dusk={display.dusk}
        />
      </Suspense>
    </MapGuard>
  );
}

/** The pin that marks the spot: drawn over the middle of the map, so the map moves under it. */
export function SpotPin({ icon = 'report', lifted }: { icon?: string; lifted?: boolean }) {
  return (
    <span className="mt-pin" data-lifted={lifted || undefined} aria-hidden="true">
      <span className="mt-pin-head">
        <Icon name={icon} weight="bold" />
      </span>
    </span>
  );
}

/**
 * A task over the map (DIRECTION.md §2): the place on the map, the task in the sheet (phone) or the panel (desktop).
 * On the phone the map ends where the sheet begins, so the middle of the map is always in sight.
 */
export function MapTask({ label, back, map, children, foot, rest, defaultRest = 'half', onRest, fabs, className = '' }: {
  label: string;
  back?: { to: string; label: string };
  map: ReactNode;
  children: ReactNode;
  foot?: ReactNode;
  rest?: SheetRest;
  defaultRest?: SheetRest;
  onRest?: (rest: SheetRest) => void;
  fabs?: ReactNode;
  className?: string;
}) {
  const wide = useWide();
  const mapId = useId();
  const link = back && (
    <Link className={wide ? 'r2-back' : 'r2-back r2-back-float'} to={back.to}>
      <Icon name="back" weight="bold" />
      {back.label}
    </Link>
  );
  return (
    <div className={`map-shell map-task ${className}`}>
      {wide && (
        <Panel label={label} foot={foot}>
          {link && <div>{link}</div>}
          {children}
        </Panel>
      )}
      <div className="map-shell-map" role="region" aria-labelledby={mapId}>
        <span id={mapId} className="sr">{m.map_canvas_aria()}</span>
        {map}
        {!wide && link && <div className="map-shell-chip">{link}</div>}
        {fabs && <div className="map-shell-fabs">{fabs}</div>}
      </div>
      {!wide && (
        <Sheet label={label} foot={foot} rest={rest} defaultRest={defaultRest} onRest={onRest}>
          {children}
        </Sheet>
      )}
    </div>
  );
}

const Glyph = ({ d }: { d: string }) => (
  <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
    <path d={d} />
  </svg>
);

/** Zoom in and out without a pinch. */
export function ZoomButtons({ map }: { map: () => MapLibreMap | null }) {
  return (
    <>
      <button type="button" className="r2-fab" aria-label={m.map_zoom_in_button()} onClick={() => map()?.zoomIn()}>
        <Glyph d="M12 5v14M5 12h14" />
      </button>
      <button type="button" className="r2-fab" aria-label={m.map_zoom_out_button()} onClick={() => map()?.zoomOut()}>
        <Glyph d="M5 12h14" />
      </button>
    </>
  );
}
