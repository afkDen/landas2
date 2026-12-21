import type { GeoJSONSource, Map as MapLibreMap, Marker } from 'maplibre-gl';
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { m } from '../i18n';
import { useMapLayers } from '../map/layers';
import { prefersReducedMotion } from '../map/motion';
import { useLowData } from '../offline/low-data';
import { TaskMap, ZoomButtons } from '../reports/MapTask';
import { Icon } from '../ui/Icon';
import { nearestOnLine } from './rules';

type At = { lon: number; lat: number };
type Mark = 'you' | 'start' | 'goal';

/** The three marks of a shared walk, drawn the same on the map and beside the words that explain them. */
export function WalkMark({ kind }: { kind: Mark }) {
  return <span className="hatid-mark" data-kind={kind} aria-hidden="true" />;
}

function markElement(kind: Mark, label: string): HTMLElement {
  const el = document.createElement('div');
  el.className = 'hatid-pin';
  el.dataset.kind = kind;
  const dot = document.createElement('span');
  dot.className = 'hatid-mark';
  dot.dataset.kind = kind;
  const text = document.createElement('span');
  text.className = 'hatid-pin-label';
  text.textContent = label;
  el.append(dot, text);
  return el;
}

const lineOf = (coordinates: Array<[number, number]>, done: boolean) => ({
  type: 'Feature' as const, properties: { done }, geometry: { type: 'LineString' as const, coordinates },
});

/**
 * A shared walk on the map: the way there, where it began, where it ends and (for the contact) where the walker is.
 * Each mark has its own shape and its own name on the map, so they are told apart without a key and without colour.
 */
export function WalkMap({ route, at, walker, to, label }: {
  route: Array<[number, number]>;
  at?: At | null;
  /** The walker's name, shown on their mark. */
  walker: string;
  to: string;
  /** What the picture shows, for screen readers. */
  label: string;
}) {
  const lowData = useLowData();
  const [off, setOff] = useState(false);
  const [map, setMap] = useState<MapLibreMap | null>(null);
  const you = useRef<Marker | null>(null);
  const start = route[0];
  const goal = route[route.length - 1];
  const [center] = useState(() => {
    const first = at ?? (start ? { lon: start[0], lat: start[1] } : { lon: 121, lat: 14.6 });
    return { lon: first.lon, lat: first.lat, zoom: 15 };
  });
  const turnOff = useCallback(() => setOff(true), []);

  // The part already walked is drawn quieter than the part still to go.
  const parts = useMemo(() => {
    if (!at || route.length < 2) return [lineOf(route, false)];
    const i = nearestOnLine(route, at);
    return [
      ...(i > 0 ? [lineOf(route.slice(0, i + 1), true)] : []),
      ...(i < route.length - 1 ? [lineOf(route.slice(i), false)] : []),
    ];
  }, [route, at]);

  useMapLayers('hatid', (mapNow, before) => {
    const data = { type: 'FeatureCollection' as const, features: parts };
    const source = mapNow.getSource('hatid-walk') as GeoJSONSource | undefined;
    if (source) {
      source.setData(data);
      return;
    }
    const css = getComputedStyle(document.documentElement);
    const token = (name: string) => css.getPropertyValue(name).trim();
    const layout = { 'line-cap': 'round', 'line-join': 'round' } as const;
    mapNow.addSource('hatid-walk', { type: 'geojson', data });
    mapNow.addLayer({
      id: 'hatid-edge', type: 'line', source: 'hatid-walk', layout,
      paint: { 'line-color': token('--route-casing'), 'line-width': ['case', ['get', 'done'], 8, 11] },
    }, before);
    mapNow.addLayer({
      id: 'hatid-line', type: 'line', source: 'hatid-walk', layout,
      paint: {
        'line-color': ['case', ['get', 'done'], token('--line-strong'), token('--route')],
        'line-width': ['case', ['get', 'done'], 4, 6],
      },
    }, before);
  }, (mapNow) => {
    for (const id of ['hatid-line', 'hatid-edge']) if (mapNow.getLayer(id)) mapNow.removeLayer(id);
    if (mapNow.getSource('hatid-walk')) mapNow.removeSource('hatid-walk');
  }, [parts]);

  const showWhole = (mapNow: MapLibreMap, animate: boolean) => {
    const points: Array<[number, number]> = at ? [...route, [at.lon, at.lat]] : route;
    if (points.length < 2) return;
    const xs = points.map((p) => p[0]);
    const ys = points.map((p) => p[1]);
    // Room for a name of two lines beside the map's buttons, and for larger ones at double text.
    const big = document.documentElement.dataset.text === 'double';
    mapNow.fitBounds([[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]], {
      padding: { top: 72, bottom: big ? 64 : 56, left: big ? 96 : 72, right: big ? 136 : 124 }, maxZoom: 17, duration: animate && !prefersReducedMotion() ? 500 : 0,
    });
  };

  // Marks that stay put, and the first view of the whole walk.
  const fitFirst = useEffectEvent((mapNow: MapLibreMap) => showWhole(mapNow, false));
  useEffect(() => {
    if (!map || !start || !goal) return;
    let marks: Marker[] = [];
    let live = true;
    void import('maplibre-gl').then(({ Marker: Pin }) => {
      if (!live) return;
      marks = [
        new Pin({ element: markElement('start', m.share_hatid_start()) }).setLngLat(start).addTo(map),
        new Pin({ element: markElement('goal', to) }).setLngLat(goal).addTo(map),
      ];
      fitFirst(map);
    });
    return () => {
      live = false;
      for (const mark of marks) mark.remove();
    };
  }, [map, start, goal, to]);

  // The walker's mark follows each update; the map moves only when the mark would leave the picture.
  const lon = at?.lon;
  const lat = at?.lat;
  useEffect(() => {
    if (!map || lon === undefined || lat === undefined) return;
    let live = true;
    void import('maplibre-gl').then(({ Marker: Pin }) => {
      if (!live) return;
      you.current ??= new Pin({ element: markElement('you', walker) }).setLngLat([lon, lat]).addTo(map);
      you.current.setLngLat([lon, lat]);
      const p = map.project([lon, lat]);
      const { clientWidth: w, clientHeight: h } = map.getContainer();
      if (p.x < 40 || p.y < 40 || p.x > w - 40 || p.y > h - 40) {
        map.easeTo({ center: [lon, lat], duration: prefersReducedMotion() ? 0 : 500 });
      }
    });
    return () => {
      live = false;
    };
  }, [map, lon, lat, walker]);
  useEffect(() => () => {
    you.current?.remove();
    you.current = null;
  }, [map]);

  const drawn = lowData || off;
  return (
    <>
      {drawn ? (
        <Sketch way={route} at={at ?? null} walker={walker} to={to} />
      ) : (
        <TaskMap center={center} onMap={setMap} onOff={turnOff} fit={false} />
      )}
      <div
        className="hatid-picture"
        role="img"
        aria-label={label}
        data-at={at ? `${at.lat.toFixed(5)},${at.lon.toFixed(5)}` : undefined}
      />
      {!drawn && (
        <div className="map-shell-fabs">
          {at && (
            <button
              type="button"
              className="r2-fab"
              aria-label={m.share_hatid_find({ name: walker })}
              onClick={() => map?.easeTo({
                center: [at.lon, at.lat], zoom: Math.max(map.getZoom(), 16.5), duration: prefersReducedMotion() ? 0 : 500,
              })}
            >
              <Icon name="locate" />
            </button>
          )}
          <button type="button" className="r2-fab" aria-label={m.share_hatid_whole()} onClick={() => map && showWhole(map, true)}>
            <Icon name="navigate" />
          </button>
          <ZoomButtons map={() => map} />
        </div>
      )}
    </>
  );
}

const SKETCH = { W: 360, H: 260 };

function SketchPin({ kind, at: [x, y], text }: { kind: Mark; at: readonly [number, number]; text: string }) {
  return (
    <span className="hatid-pin" data-kind={kind} style={{ left: `${(x / SKETCH.W) * 100}%`, top: `${(y / SKETCH.H) * 100}%` }}>
      <WalkMark kind={kind} />
      <span className="hatid-pin-label">{text}</span>
    </span>
  );
}

/** The same walk as a plain drawing: on low data, and where the map cannot be drawn. */
function Sketch({ way, at, walker, to }: { way: Array<[number, number]>; at: At | null; walker: string; to: string }) {
  if (way.length < 2) return null;
  const { W, H } = SKETCH;
  const pad = 48;
  const k = Math.cos((way[0]![1] * Math.PI) / 180);
  const pts = at ? [...way, [at.lon, at.lat] as [number, number]] : way;
  const xs = pts.map(([x]) => x * k);
  const ys = pts.map(([, y]) => y);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const scale = Math.min((W - 2 * pad) / Math.max(maxX - minX, 1e-9), (H - 2 * pad) / Math.max(maxY - minY, 1e-9));
  const ox = (W - (maxX - minX) * scale) / 2;
  const oy = (H - (maxY - minY) * scale) / 2;
  const project = ([x, y]: [number, number]) => [ox + (x * k - minX) * scale, H - (oy + (y - minY) * scale)] as const;
  const d = way.map((p, i) => `${i ? 'L' : 'M'}${project(p)[0].toFixed(1)} ${project(p)[1].toFixed(1)}`).join(' ');
  return (
    <div className="hatid-sketch" aria-hidden="true">
      <div>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet">
          <path d={d} className="hatid-sketch-edge" />
          <path d={d} className="hatid-sketch-line" />
        </svg>
        <SketchPin kind="start" at={project(way[0]!)} text={m.share_hatid_start()} />
        <SketchPin kind="goal" at={project(way[way.length - 1]!)} text={to} />
        {at && <SketchPin kind="you" at={project([at.lon, at.lat])} text={walker} />}
      </div>
    </div>
  );
}
