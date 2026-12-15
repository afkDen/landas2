/**
 * A real MapLibre map over the app's own data (the dev server serves /data from the local pipeline output), for
 * prototype screens. Pass a style builder; it gets the archive URLs and the asset origin.
 *
 * Start from the app's current style with `appStyle(ctx, theme)`: it reads map colours from the CSS custom properties
 * on <html> (--map-land, --map-water, --map-park, --map-bldg, --map-road, --map-casing, --map-label, --ink, --ink-2,
 * --ink-3, --fits, --blocked, --unknown, --luyang, --lit, --sunk, --surface), so a direction can recolour the map from
 * its own CSS and then change layers (widths, dashes, labels, extra layers) on the returned style object.
 */
import { Map as MapLibreMap, addProtocol, setWorkerUrl, type StyleSpecification } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { Protocol } from 'pmtiles';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { type MapArchives, resolveArchives } from '../../../src/map/archives';
import { assetBaseUrl, dataBaseUrl } from '../../../src/map/data-url';
import { DEFAULT_FIT_STATE, type FitState } from '../../../src/map/fit';
import { readPalette, type MapTheme } from '../../../src/map/palette';
import { buildStyle, type MapModes } from '../../../src/map/style';

export type StyleCtx = { archives: MapArchives; assetBase: string };
export { DEFAULT_FIT_STATE, type FitState };

/** Fit state for the wheelchair profile (no stairs, gentle slopes, width), to show what a real profile sees. */
export const WHEELCHAIR_FIT: FitState = {
  fitStairs: false, fitMaxIncline: 83, fitInclineMatters: true, fitMinWidth: 90, fitSurfaceMatters: true,
  fitLitMatters: false, fitWheelchair: true,
};

/** The app's current style, coloured from the CSS custom properties on <html>. */
export function appStyle(ctx: StyleCtx, theme: MapTheme = 'light', opts: { modes?: MapModes; highContrast?: boolean; rest?: boolean; transit?: boolean } = {}): StyleSpecification {
  return buildStyle({
    palette: readPalette(theme),
    highContrast: opts.highContrast ?? false,
    archives: ctx.archives,
    assetBase: ctx.assetBase,
    layers: { fit: true, flood: true, rest: opts.rest ?? false, transit: opts.transit ?? false },
    modes: opts.modes,
    credits: { osm: '© OpenStreetMap contributors', flood: 'Flood areas: Project NOAH' },
  });
}

let protocolAdded = false;

export interface LabMapProps {
  style: (ctx: StyleCtx) => StyleSpecification;
  center: [number, number];
  zoom: number;
  fitState?: FitState;
  className?: string;
  style_?: CSSProperties;
  /** Called once the map has drawn (add markers, route lines, fly, etc.). */
  onReady?: (map: MapLibreMap) => void;
  interactive?: boolean;
}

/** Useful places (lon, lat). */
export const PLACES: Record<'cubao' | 'cubaoMrt' | 'makatiAyala' | 'ermita' | 'cebuColon', [number, number]> = {
  cubao: [121.0527, 14.6205],
  cubaoMrt: [121.0512, 14.6195],
  makatiAyala: [121.028, 14.549],
  ermita: [120.984, 14.5826],
  cebuColon: [123.8997, 10.2963],
};

export function LabMap({ style, center, zoom, fitState = DEFAULT_FIT_STATE, className, style_, onReady, interactive = true }: LabMapProps) {
  const el = useRef<HTMLDivElement>(null);
  const [archives, setArchives] = useState<MapArchives | null | undefined>(undefined);

  useEffect(() => {
    resolveArchives(dataBaseUrl()).then(setArchives, () => setArchives(null));
  }, []);

  useEffect(() => {
    if (!el.current || !archives) return;
    if (!protocolAdded) {
      setWorkerUrl(workerUrl);
      addProtocol('pmtiles', new Protocol().tile);
      protocolAdded = true;
    }
    const map = new MapLibreMap({
      container: el.current,
      style: style({ archives, assetBase: assetBaseUrl() }),
      center,
      zoom,
      globalState: { ...fitState },
      attributionControl: false,
      interactive,
      dragRotate: false,
      validateStyle: false,
      fadeDuration: 0,
    });
    map.once('idle', () => {
      el.current?.setAttribute('data-ready', 'true');
      onReady?.(map);
    });
    return () => map.remove();
    // Built once per mount: prototypes are static screens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [archives]);

  if (archives === null) return <div className={className} style={style_}>No local map data (run the pipeline).</div>;
  return <div ref={el} className={className} style={{ position: 'absolute', inset: 0, ...style_ }} />;
}
