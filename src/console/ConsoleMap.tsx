import { AttributionControl, Map as MapLibreMap, Marker, addProtocol, setWorkerUrl, type ExpressionSpecification, type GeoJSONSource } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { Geometry } from 'geojson';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { PMTiles, Protocol } from 'pmtiles';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useDisplay } from '../app/display';
import { m } from '../i18n';
import { archiveProtocol, flatArchives, resolveArchives, type MapArchives } from '../map/archives';
import { assetBaseUrl, dataBaseUrl } from '../map/data-url';
import { prefersReducedMotion } from '../map/motion';
import { readPalette } from '../map/palette';
import { buildStyle } from '../map/style';
import { ZoomButtons } from '../reports/MapTask';
import type { Cell } from './api';
import { MARK, type Group } from './marks';
import { tryAgain } from '../map/try-again';

let protocolAdded = false;
function ensureProtocol() {
  if (protocolAdded) return;
  setWorkerUrl(workerUrl);
  addProtocol('pmtiles', archiveProtocol({ Protocol, PMTiles }).tile);
  protocolAdded = true;
}

const SOURCE = 'console-cells';
const NO_CELLS: readonly Cell[] = [];
export type Pin = { id: string; lon: number; lat: number; group: Group };

function pinElement(group: Group, onPick: () => void): HTMLElement {
  const el = document.createElement('div');
  el.className = 'console-pin';
  // The list beside the map holds the same places as buttons and links; the pins are for pointers.
  el.setAttribute('aria-hidden', 'true');
  const mark = document.createElement('span');
  mark.className = 'console-mark';
  mark.dataset.groupMark = group;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', MARK[group]);
  svg.append(path);
  mark.append(svg);
  el.append(mark);
  el.addEventListener('click', (e) => {
    e.stopPropagation();
    onPick();
  });
  return el;
}

function features(cells: readonly Cell[]) {
  return {
    type: 'FeatureCollection' as const,
    features: cells.map((c) => {
      const [w, s, e, n] = c.bounds;
      return {
        type: 'Feature' as const,
        properties: { id: c.id, level: c.level },
        geometry: { type: 'Polygon' as const, coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] },
      };
    }),
  };
}

/**
 * The area's map, with one of two things on it: the grid squares that passed the privacy rule, shaded in one hue by how
 * many people met problems there (three fixed steps, light to dark), or a pin for each confirmed barrier. The list
 * beside it says the same in words. Plain basemap, no walker layers. Squares held back for privacy are never drawn.
 */
export function ConsoleMap({
  cells = NO_CELLS,
  pins,
  label = m.console_map_aria(),
  box,
  outline,
  selected,
  onSelect,
  onOff,
  describedBy,
}: {
  cells?: readonly Cell[];
  pins?: readonly Pin[];
  label?: string;
  box: [number, number, number, number] | null;
  outline: Geometry | null;
  selected: string | null;
  onSelect: (id: string) => void;
  /** This device cannot draw the map. */
  onOff?: () => void;
  describedBy?: string;
}) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const [live, setLive] = useState<MapLibreMap | null>(null);
  const [off, setOff] = useState(false);
  const display = useDisplay();
  const [archives, setArchives] = useState<MapArchives | null>(null);
  const latest = useRef({ cells, onSelect, onOff, selected, outline });
  const styled = useRef('');
  useEffect(() => {
    latest.current = { cells, onSelect, onOff, selected, outline };
  });

  useEffect(() => {
    const ctrl = new AbortController();
    const base = dataBaseUrl();
    resolveArchives(base, undefined, ctrl.signal).then(
      (found) => !ctrl.signal.aborted && setArchives(found ?? flatArchives(base)),
      () => !ctrl.signal.aborted && setArchives(flatArchives(base)),
    );
    return () => ctrl.abort();
  }, []);

  const styleFor = (theme: typeof display.resolved, highContrast: boolean, a: MapArchives) =>
    buildStyle({
      palette: readPalette(theme),
      highContrast,
      archives: a,
      assetBase: assetBaseUrl(),
      layers: { fit: false, flood: false },
      credits: {
        osm: `<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">${m.app_credit_osm()}</a>`,
        flood: `<a href="/about/data">${m.app_credit_flood()}</a>`,
      },
    });

  const addCells = (target: MapLibreMap) => {
    const css = getComputedStyle(document.documentElement);
    const hue = css.getPropertyValue('--tayum').trim() || '#1f7a8c';
    const ink = css.getPropertyValue('--ink').trim() || '#111';
    const area = latest.current.outline;
    if (area && !target.getSource('console-area')) {
      target.addSource('console-area', { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: area } });
      target.addLayer({ id: 'console-area-line', type: 'line', source: 'console-area', paint: { 'line-color': ink, 'line-width': 2, 'line-opacity': 0.8 } });
    }
    if (!target.getSource(SOURCE)) target.addSource(SOURCE, { type: 'geojson', data: features(latest.current.cells) });
    if (!target.getLayer('console-cells-fill')) {
      target.addLayer({
        id: 'console-cells-fill',
        type: 'fill',
        source: SOURCE,
        paint: {
          'fill-color': hue,
          'fill-opacity': ['match', ['get', 'level'], 3, 0.8, 2, 0.5, 0.22],
        },
      });
      target.addLayer({
        id: 'console-cells-edge',
        type: 'line',
        source: SOURCE,
        paint: {
          'line-color': ['case', ['==', ['get', 'id'], latest.current.selected ?? ''], ink, hue],
          'line-width': ['case', ['==', ['get', 'id'], latest.current.selected ?? ''], 3, 1],
        },
      });
    }
  };

  useEffect(() => {
    if (!el.current || !archives) return;
    ensureProtocol();
    let target: MapLibreMap;
    try {
      target = new MapLibreMap({
        container: el.current,
        style: styleFor(display.resolved, display.highContrast, archives),
        bounds: box ?? [[116.9, 4.5], [126.7, 21.2]],
        fitBoundsOptions: { padding: 24 },
        minZoom: 4,
        maxZoom: 18,
        attributionControl: false,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
        fadeDuration: prefersReducedMotion() ? 0 : 300,
        validateStyle: false,
        cooperativeGestures: true,
        locale: {
          'CooperativeGesturesHandler.WindowsHelpText': m.console_map_scroll(),
          'CooperativeGesturesHandler.MacHelpText': m.console_map_scroll(),
          'CooperativeGesturesHandler.MobileHelpText': m.console_map_fingers(),
        },
      });
    } catch {
      // This device cannot draw the map; the list beside it has every place.
      queueMicrotask(() => {
        setOff(true);
        latest.current.onOff?.();
      });
      return;
    }
    target.touchZoomRotate.disableRotation();
    target.keyboard.disableRotation();
    target.addControl(new AttributionControl({ compact: false }), 'bottom-right');
    const canvas = target.getCanvas();
    canvas.setAttribute('aria-label', label);
    canvas.setAttribute('role', 'application');
    if (describedBy) canvas.setAttribute('aria-describedby', describedBy);
    target.on('style.load', () => addCells(target));
    target.on('click', 'console-cells-fill', (e) => {
      const id = (e.features?.[0]?.properties as { id?: unknown } | undefined)?.id;
      if (typeof id === 'string') latest.current.onSelect(id);
    });
    target.on('mouseenter', 'console-cells-fill', () => (canvas.style.cursor = 'pointer'));
    target.on('mouseleave', 'console-cells-fill', () => (canvas.style.cursor = ''));
    const node = el.current;
    target.on('idle', () => (node.dataset.idle = 'true'));
    target.on('dataloading', () => (node.dataset.idle = 'false'));
    // The panel can change width after the map starts (fonts, the lazy chunk, a rotated phone): keep the canvas filled.
    const resize = new ResizeObserver(() => target.resize());
    resize.observe(node);
    // A tile or icon that did not arrive is asked for again; the cells and the list beside the map never wait for it.
    const stopTrying = tryAgain(target, { onMissing: () => undefined, onLost: () => undefined });
    map.current = target;
    setLive(target);
    styled.current = `${display.resolved}|${display.highContrast}`;
    return () => {
      stopTrying();
      resize.disconnect();
      target.remove();
      map.current = null;
      setLive(null);
    };
    // The map is made once per area; theme and data changes are applied below without rebuilding it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [archives, box?.join(',')]);

  useEffect(() => {
    const target = map.current;
    const key = `${display.resolved}|${display.highContrast}`;
    if (!target || !archives || styled.current === key) return;
    styled.current = key;
    target.setStyle(styleFor(display.resolved, display.highContrast, archives), {
      transformStyle: (_prev, next) => next,
    });
    target.once('style.load', () => addCells(target));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [display.resolved, display.highContrast]);

  useEffect(() => {
    const target = map.current;
    const source = target?.getSource(SOURCE) as GeoJSONSource | undefined;
    source?.setData(features(cells));
    if (target?.getLayer('console-cells-edge')) {
      const css = getComputedStyle(document.documentElement);
      const isSel: ExpressionSpecification = ['==', ['get', 'id'], selected ?? ''];
      target.setPaintProperty('console-cells-edge', 'line-color', ['case', isSel, css.getPropertyValue('--ink').trim(), css.getPropertyValue('--tayum').trim()]);
      target.setPaintProperty('console-cells-edge', 'line-width', ['case', isSel, 3, 1]);
    }
    if (target && selected) {
      const c = cells.find((x) => x.id === selected);
      if (c) target.fitBounds([[c.bounds[0], c.bounds[1]], [c.bounds[2], c.bounds[3]]], { padding: 80, maxZoom: 16, duration: prefersReducedMotion() ? 0 : 400 });
    }
  }, [cells, selected]);

  const pick = useEffectEvent((id: string) => onSelect(id));
  const chosen = useEffectEvent(() => selected);
  const marks = useRef(new Map<string, Marker>());
  useEffect(() => {
    if (!live || !pins) return;
    const kept = marks.current;
    for (const p of pins) {
      const el = pinElement(p.group, () => pick(p.id));
      el.toggleAttribute('data-on', chosen() === p.id);
      kept.set(p.id, new Marker({ element: el }).setLngLat([p.lon, p.lat]).addTo(live));
    }
    return () => {
      for (const mark of kept.values()) mark.remove();
      kept.clear();
    };
  }, [live, pins]);
  useEffect(() => {
    for (const [id, mark] of marks.current) mark.getElement().toggleAttribute('data-on', id === selected);
    const p = selected ? marks.current.get(selected) : undefined;
    if (live && p) live.easeTo({ center: p.getLngLat(), zoom: Math.max(live.getZoom(), 16), duration: prefersReducedMotion() ? 0 : 400 });
  }, [live, selected]);

  if (off) return <p className="console-map console-map-off">{m.console_map_off()}</p>;
  return (
    <div className="console-map-box">
      <div ref={el} className="console-map" data-testid="console-map" data-cells={cells.length} data-pins={pins?.length} />
      <div className="console-zoom"><ZoomButtons map={() => map.current} /></div>
    </div>
  );
}
