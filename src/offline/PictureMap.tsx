import type { GeoJSONSource, Map as MapLibreMap, Marker } from 'maplibre-gl';
import type { Feature, FeatureCollection, Polygon, MultiPolygon } from 'geojson';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useMapLayers } from '../map/layers';
import { prefersReducedMotion } from '../map/motion';
import { TaskMap } from '../reports/MapTask';
import type { BBox } from './pmtiles-plan';
import './picture-map.css';

export interface PicturePlace {
  id: string;
  name: string;
  lon: number;
  lat: number;
  /** `home`, `work` or a plain pin. */
  kind?: 'home' | 'work';
}

/** `area`: covered by a download. `partly` and `not`: how well a city is checked. `chosen`: the one being read about. */
export type Shape = Feature<Polygon | MultiPolygon, { tone: 'area' | 'partly' | 'not' | 'chosen'; name?: string }>;

/** Side of the square kept clear around a pin, in map pixels. */
const ROOM = 26;
const HOME = 'M4 11.5 12 5l8 6.5M6.5 10v9h11v-9';
const WORK = 'M4.5 8.5h15v10h-15zM9 8.5V6h6v2.5M4.5 13h15';

function pin(kind: PicturePlace['kind']): HTMLElement {
  const el = document.createElement('span');
  el.className = 'pic-pin';
  if (!kind) return el;
  el.dataset.kind = kind;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', kind === 'home' ? HOME : WORK);
  svg.append(path);
  el.append(svg);
  return el;
}

const none: FeatureCollection = { type: 'FeatureCollection', features: [] };

/**
 * One real map as a picture: the places a page lists, or the areas it is about. The names on it are drawn by the map,
 * so they never cover each other. The list beside it says the same in words, so the picture is described, not read out.
 */
export function PictureMap({ places, shapes, view, label, caption }: {
  places?: readonly PicturePlace[];
  shapes?: readonly Shape[];
  /** What the picture frames: west, south, east, north. */
  view: BBox;
  label: string;
  caption?: ReactNode;
}) {
  const [map, setMap] = useState<MapLibreMap | null>(null);
  const [off, setOff] = useState(false);
  const turnOff = useCallback(() => setOff(true), []);
  const framed = useRef(false);
  const [w, s, e, n] = view;
  const [center] = useState(() => ({ lon: (w + e) / 2, lat: (s + n) / 2, zoom: 10 }));

  const names = useMemo<FeatureCollection>(() => places?.length ? {
    type: 'FeatureCollection',
    features: places.map((p) => ({ type: 'Feature', properties: { name: p.name }, geometry: { type: 'Point', coordinates: [p.lon, p.lat] } })),
  } : none, [places]);
  const areas = useMemo<FeatureCollection>(() => shapes?.length ? { type: 'FeatureCollection', features: [...shapes] } : none, [shapes]);

  useMapLayers('picture', (now, before) => {
    const old = now.getSource('pic-areas') as GeoJSONSource | undefined;
    if (old) {
      old.setData(areas);
      (now.getSource('pic-names') as GeoJSONSource).setData(names);
      return;
    }
    const css = getComputedStyle(document.documentElement);
    const token = (name: string) => css.getPropertyValue(name).trim();
    const tone = (area: string, partly: string, not: string, chosen: string) =>
      ['match', ['get', 'tone'], 'area', area, 'partly', partly, 'chosen', chosen, not] as unknown as string;
    const size = (area: number, partly: number, not: number, chosen: number) =>
      ['match', ['get', 'tone'], 'area', area, 'partly', partly, 'chosen', chosen, not] as unknown as number;
    now.addSource('pic-areas', { type: 'geojson', data: areas });
    now.addSource('pic-names', { type: 'geojson', data: names });
    now.addLayer({
      id: 'pic-fill', type: 'fill', source: 'pic-areas',
      paint: { 'fill-color': tone(token('--tayum'), token('--jade'), token('--ink-2'), token('--tayum')), 'fill-opacity': size(0.16, 0.42, 0, 0.3) },
    }, before);
    now.addLayer({
      id: 'pic-line', type: 'line', source: 'pic-areas', layout: { 'line-join': 'round' },
      paint: { 'line-color': tone(token('--tayum'), token('--jade'), token('--line-strong'), token('--ink')), 'line-width': size(3, 2, 0.6, 4) },
    }, before);
    // Room for the pins, claimed first (the top layer is placed first), so no name is written under a pin.
    if (!now.hasImage('pic-room')) now.addImage('pic-room', { width: ROOM, height: ROOM, data: new Uint8Array(ROOM * ROOM * 4) });
    now.addLayer({
      id: 'pic-text', type: 'symbol', source: 'pic-names',
      layout: {
        'text-field': ['get', 'name'], 'text-font': ['Atkinson Hyperlegible Next SemiBold'], 'text-size': 15, 'text-max-width': 9,
        'text-variable-anchor': ['top', 'bottom', 'left', 'right'], 'text-radial-offset': 1.35, 'text-justify': 'auto',
      },
      paint: { 'text-color': token('--ink'), 'text-halo-color': token('--card'), 'text-halo-width': 2 },
    });
    now.addLayer({
      id: 'pic-room', type: 'symbol', source: 'pic-names',
      layout: { 'icon-image': 'pic-room', 'icon-allow-overlap': true, 'icon-padding': 0 },
    });
  }, (now) => {
    for (const id of ['pic-room', 'pic-text', 'pic-line', 'pic-fill']) if (now.getLayer(id)) now.removeLayer(id);
    for (const id of ['pic-names', 'pic-areas']) if (now.getSource(id)) now.removeSource(id);
  }, [areas, names]);

  useEffect(() => {
    if (!map) return;
    map.fitBounds([[w, s], [e, n]], {
      padding: 44, maxZoom: 16, duration: framed.current && !prefersReducedMotion() ? 500 : 0,
    });
    framed.current = true;
  }, [map, w, s, e, n]);

  useEffect(() => {
    if (!map || !places?.length) return;
    let marks: Marker[] = [];
    let live = true;
    void import('maplibre-gl').then(({ Marker: Pin }) => {
      if (!live) return;
      marks = places.map((p) => new Pin({ element: pin(p.kind) }).setLngLat([p.lon, p.lat]).addTo(map));
    });
    return () => {
      live = false;
      for (const mark of marks) mark.remove();
    };
  }, [map, places]);

  if (off) return null;
  return (
    <figure className="r2-card r2-mapcard pic">
      <div className="r2-mapcard-map">
        <TaskMap center={center} still onMap={setMap} onOff={turnOff} fit={false} />
        <span className="pic-label" role="img" aria-label={label} />
      </div>
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}

/** The box around some places, wide enough to show the streets around a single one. */
export function frame(boxes: ReadonlyArray<readonly [number, number, number, number]>, least = 0.004): BBox {
  const w = Math.min(...boxes.map((b) => b[0]));
  const s = Math.min(...boxes.map((b) => b[1]));
  const e = Math.max(...boxes.map((b) => b[2]));
  const n = Math.max(...boxes.map((b) => b[3]));
  const x = Math.max(0, least - (e - w) / 2);
  const y = Math.max(0, least - (n - s) / 2);
  return [w - x, s - y, e + x, n + y];
}

export function boxShape([w, s, e, n]: BBox): Shape {
  return {
    type: 'Feature', properties: { tone: 'area' },
    geometry: { type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] },
  };
}
