import type { GeoJSONSource, Map as MapLibreMap, Marker } from 'maplibre-gl';
import type { FeatureCollection } from 'geojson';
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { m } from '../i18n';
import { useMapLayers } from '../map/layers';
import { prefersReducedMotion } from '../map/motion';
import { askHere, useHere } from '../places/here';
import { TaskMap, ZoomButtons } from '../reports/MapTask';
import { Icon } from '../ui/Icon';
import type { BBox } from './split';

export type StreetState = 'todo' | 'done' | 'mine';
export type StreetLine = { key: string; line: Array<[number, number]>; state: StreetState };

const STATES = ['done', 'mine', 'todo'] as const;
const LAYERS = ['streets-hit', 'streets-now', 'streets-todo', 'streets-mine-gap', 'streets-mine', 'streets-done', 'streets-now-edge', 'streets-edge', 'streets-area'];
const SOURCES = ['streets', 'streets-now', 'streets-area'];
const none: FeatureCollection = { type: 'FeatureCollection', features: [] };

function around(points: ReadonlyArray<readonly [number, number]>): BBox {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/** Where to start and where to stop, each with its own shape and its own word. */
function endMark(kind: 'start' | 'end', up: boolean): HTMLElement {
  const el = document.createElement('div');
  el.className = 'cm-mark';
  el.dataset.kind = kind;
  if (up) el.dataset.up = '';
  const shape = document.createElement('span');
  const word = document.createElement('span');
  word.textContent = kind === 'start' ? m.civic_start() : m.civic_end();
  el.append(shape, word);
  return el;
}

/**
 * The streets of a mapathon on the real map. Each state has its own line, not only its own colour: a street still to
 * check is dashed, a checked one is solid, one you checked is a double line. The street being checked is drawn heavy
 * with a round start and a square end. The words beside the map say the same.
 */
export function StreetsMap({ lines, current, area, pickable, onPick, label }: {
  lines: readonly StreetLine[];
  /** The street being checked or picked. */
  current?: Array<[number, number]>;
  /** The mapathon's box: outlined, and framed while there are no streets yet. */
  area?: BBox;
  pickable?: boolean;
  onPick?: (key: string) => void;
  /** What the map shows, for screen readers. */
  label: string;
}) {
  const [map, setMap] = useState<MapLibreMap | null>(null);
  const [off, setOff] = useState(false);
  const turnOff = useCallback(() => setOff(true), []);
  const focusOnOne = !lines.length;
  const view = useMemo<BBox>(() => {
    const points = focusOnOne ? (current ?? []) : lines.flatMap((l) => l.line);
    return points.length ? around(points) : (area ?? [120.97, 14.58, 120.99, 14.6]);
  }, [lines, current, area, focusOnOne]);
  const [center] = useState(() => ({ lon: (view[0] + view[2]) / 2, lat: (view[1] + view[3]) / 2, zoom: 16 }));

  const streets = useMemo<FeatureCollection>(() => ({
    type: 'FeatureCollection',
    features: lines.map((l) => ({ type: 'Feature', properties: { key: l.key, state: l.state }, geometry: { type: 'LineString', coordinates: l.line } })),
  }), [lines]);
  const now = useMemo<FeatureCollection>(() => current?.length ? {
    type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: current } }],
  } : none, [current]);
  const box = useMemo<FeatureCollection>(() => {
    if (!area) return none;
    const [w, s, e, n] = area;
    return { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[w, s], [e, s], [e, n], [w, n], [w, s]] } }] };
  }, [area]);

  useMapLayers('streets', (mapNow, before) => {
    const old = mapNow.getSource('streets') as GeoJSONSource | undefined;
    if (old) {
      old.setData(streets);
      (mapNow.getSource('streets-now') as GeoJSONSource).setData(now);
      (mapNow.getSource('streets-area') as GeoJSONSource).setData(box);
      return;
    }
    const css = getComputedStyle(document.documentElement);
    const token = (name: string) => css.getPropertyValue(name).trim();
    const layout = { 'line-cap': 'round', 'line-join': 'round' } as const;
    const wide = (px: number) => ['interpolate', ['linear'], ['zoom'], 13, px * 0.45, 16, px * 0.8, 18, px * 1.35] as unknown as number;
    mapNow.addSource('streets', { type: 'geojson', data: streets });
    mapNow.addSource('streets-now', { type: 'geojson', data: now });
    mapNow.addSource('streets-area', { type: 'geojson', data: box });
    const line = (id: string, source: string, color: string, width: number, extra: object = {}, state?: StreetState) => mapNow.addLayer({
      id, type: 'line', source, layout, ...(state ? { filter: ['==', ['get', 'state'], state] } : {}),
      paint: { 'line-color': token(color), 'line-width': wide(width), ...extra },
    }, before);
    mapNow.addLayer({
      id: 'streets-area', type: 'line', source: 'streets-area',
      paint: { 'line-color': token('--ink'), 'line-width': 1.5, 'line-opacity': 0.55 },
    }, before);
    line('streets-edge', 'streets', '--card', 9);
    line('streets-now-edge', 'streets-now', '--card', 20);
    line('streets-done', 'streets', '--tayum', 5.5, {}, 'done');
    line('streets-mine', 'streets', '--tayum', 8, {}, 'mine');
    line('streets-mine-gap', 'streets', '--card', 3, {}, 'mine');
    mapNow.addLayer({
      id: 'streets-todo', type: 'line', source: 'streets', filter: ['==', ['get', 'state'], 'todo'],
      paint: { 'line-color': token('--luyang'), 'line-width': wide(5.5), 'line-dasharray': [1.6, 1] },
    }, before);
    line('streets-now', 'streets-now', '--tayum', 12);
    line('streets-hit', 'streets', '--ink', 30, { 'line-opacity': 0 });
  }, (mapNow) => {
    for (const id of LAYERS) if (mapNow.getLayer(id)) mapNow.removeLayer(id);
    for (const id of SOURCES) if (mapNow.getSource(id)) mapNow.removeSource(id);
  }, [streets, now, box]);

  // Everything in view, until the reader moves the map themselves. Picking a street from the list does not move it.
  const moved = useRef(false);
  const fit = useEffectEvent((mapNow: MapLibreMap) => {
    if (moved.current) return;
    const { clientWidth: w, clientHeight: h } = mapNow.getContainer();
    const pad = Math.min(focusOnOne ? 88 : 48, w / 5, h / 5);
    // On a phone the Back control covers the top: the word Start or End over a mark stays below it.
    const top = focusOnOne && w < 640 ? Math.max(pad, Math.min(100, h / 3)) : pad;
    mapNow.fitBounds([[view[0], view[1]], [view[2], view[3]]], { padding: { top, left: pad, right: pad, bottom: pad + 20 }, maxZoom: 18, duration: 0 });
  });
  useEffect(() => {
    if (!map) return;
    const again = () => fit(map);
    const touched = (e: { originalEvent?: unknown }) => {
      if (e.originalEvent) moved.current = true;
    };
    again();
    map.on('resize', again);
    map.on('dragstart', touched);
    map.on('zoomstart', touched);
    return () => {
      map.off('resize', again);
      map.off('dragstart', touched);
      map.off('zoomstart', touched);
    };
  }, [map, view]);

  const pick = useEffectEvent((key: string) => onPick?.(key));
  useEffect(() => {
    if (!map || !pickable) return;
    const tap = (e: { features?: Array<{ properties?: unknown }> }) => {
      const key = (e.features?.[0]?.properties as { key?: unknown } | undefined)?.key;
      if (typeof key === 'string') pick(key);
    };
    const over = () => (map.getCanvas().style.cursor = 'pointer');
    const out = () => (map.getCanvas().style.cursor = '');
    map.on('click', 'streets-hit', tap);
    map.on('mouseenter', 'streets-hit', over);
    map.on('mouseleave', 'streets-hit', out);
    return () => {
      map.off('click', 'streets-hit', tap);
      map.off('mouseenter', 'streets-hit', over);
      map.off('mouseleave', 'streets-hit', out);
    };
  }, [map, pickable]);

  useEffect(() => {
    const first = current?.[0];
    const last = current?.[current.length - 1];
    if (!map || !first || !last) return;
    let marks: Marker[] = [];
    let live = true;
    void import('maplibre-gl').then(({ Marker: Pin }) => {
      if (!live) return;
      marks = [new Pin({ element: endMark('end', last[1] > first[1]) }).setLngLat(last).addTo(map), new Pin({ element: endMark('start', last[1] <= first[1]) }).setLngLat(first).addTo(map)];
    });
    return () => {
      live = false;
      for (const mark of marks) mark.remove();
    };
  }, [map, current]);

  return (
    <div className="cm-streets" data-testid="streets" data-count={lines.length}>
      {off ? (
        <>
          <Plain lines={lines} current={current} view={view} label={label} />
          <p className="r2-mapchip cm-map-off">{m.civic_map_off()}</p>
        </>
      ) : (
        <>
          <TaskMap center={center} onMap={setMap} onOff={turnOff} fit={false} />
          <span className="cm-map-label" role="img" aria-label={label} />
          <div className="map-shell-fabs">
            <WhereIAm map={map} />
            <ZoomButtons map={() => map} />
          </div>
        </>
      )}
    </div>
  );
}

/** Finds the reader and marks the spot on this map. The position stays in this tab's memory. */
function WhereIAm({ map }: { map: MapLibreMap | null }) {
  const here = useHere();
  const [asked, setAsked] = useState(false);
  const lon = here.at?.lon;
  const lat = here.at?.lat;
  useEffect(() => {
    if (!map || lon === undefined || lat === undefined) return;
    let mark: Marker | null = null;
    let live = true;
    void import('maplibre-gl').then(({ Marker: Pin }) => {
      if (!live) return;
      const el = document.createElement('span');
      el.className = 'cm-here';
      mark = new Pin({ element: el }).setLngLat([lon, lat]).addTo(map);
    });
    return () => {
      live = false;
      mark?.remove();
    };
  }, [map, lon, lat]);
  async function find() {
    setAsked(true);
    const at = await askHere();
    if (at) map?.easeTo({ center: [at.lon, at.lat], zoom: Math.max(map.getZoom(), 16.5), duration: prefersReducedMotion() ? 0 : 500 });
  }
  return (
    <>
      <button type="button" className="r2-fab" aria-label={m.map_locate_button()} disabled={here.state === 'finding'} onClick={() => void find()}>
        <Icon name="locate" />
      </button>
      <p role="status" className={asked && here.state === 'off' ? 'cm-here-off' : 'sr'}>
        {asked && here.state === 'off' ? m.place_route_location_error() : ''}
      </p>
    </>
  );
}

/** Only the streets, where the map cannot be drawn: a street kept on the phone can still be checked without signal. */
function Plain({ lines, current, view: [w, s, e, n], label }: { lines: readonly StreetLine[]; current?: Array<[number, number]>; view: BBox; label: string }) {
  const k = Math.cos((((s + n) / 2) * Math.PI) / 180);
  const size = 1000 / Math.max((e - w) * k, n - s, 1e-6);
  const at = ([lon, lat]: [number, number]) => [(lon - w) * k * size, (n - lat) * size] as const;
  const d = (line: Array<[number, number]>) => line.map((p, i) => `${i ? 'L' : 'M'}${at(p)[0].toFixed(1)} ${at(p)[1].toFixed(1)}`).join('');
  const width = (e - w) * k * size;
  const height = (n - s) * size;
  const start = current?.[0] && at(current[0]);
  const end = current?.length ? at(current[current.length - 1]!) : undefined;
  return (
    <svg className="cm-plain" viewBox={`-120 -120 ${width + 240} ${height + 240}`} role="img" aria-label={label}>
      {STATES.flatMap((state) => lines.filter((l) => l.state === state).map((l) => (
        <g key={l.key}>
          <path data-state={state} d={d(l.line)} />
          {state === 'mine' && <path data-state="gap" d={d(l.line)} />}
        </g>
      )))}
      {current && <path data-state="now" d={d(current)} />}
      {start && <circle cx={start[0]} cy={start[1]} r="30" />}
      {end && <rect x={end[0] - 26} y={end[1] - 26} width="52" height="52" rx="8" />}
    </svg>
  );
}

/** What each line on the map means. */
export function StreetsKey({ mine }: { mine: boolean }) {
  const rows: Array<[StreetState, string]> = [['todo', m.community_mapathon_key_todo()], ['done', m.community_mapathon_key_done()]];
  if (mine) rows.push(['mine', m.community_mapathon_key_yours()]);
  return (
    <ul className="cm-key">
      {rows.map(([state, text]) => (
        <li key={state}>
          <i data-state={state} aria-hidden="true" />
          {text}
        </li>
      ))}
    </ul>
  );
}
