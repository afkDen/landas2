import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useDisplay } from '../app/display';
import { m } from '../i18n';
import { useMapLayers } from '../map/layers';
import { prefersReducedMotion } from '../map/motion';
import { normaliseColor } from '../map/palette';
import { alongLine, headingAlong, pointAlong } from '../routing/legs';
import { clearWalk, drawWalk, moveWalk, type Drawing } from '../routing/route-layers';
import type { Profile, Route } from '../routing/types';
import { WalkMap } from '../routing/WalkMap';
import { Icon } from '../ui/Icon';

const ZOOM = 17.4;
type Point = [number, number];

function dot(at: Point, sure: boolean) {
  return { type: 'Feature', properties: { sure }, geometry: { type: 'Point', coordinates: at } } as const;
}

function drawDot(map: MapLibreMap, at: Point, sure: boolean) {
  const source = map.getSource('walk-me') as GeoJSONSource | undefined;
  if (source) source.setData(dot(at, sure));
  else map.addSource('walk-me', { type: 'geojson', data: dot(at, sure) });
  if (map.getLayer('walk-me')) return;
  const css = getComputedStyle(document.documentElement);
  const c = (token: string) => normaliseColor(css.getPropertyValue(token));
  const known = ['case', ['get', 'sure'], c('--tayum'), c('--ink-2')] as unknown as string;
  // While the position is unclear the ring is wide and the dot loses its colour: "somewhere around here".
  map.addLayer({
    id: 'walk-me-ring', type: 'circle', source: 'walk-me',
    paint: { 'circle-radius': ['case', ['get', 'sure'], 24, 46], 'circle-color': known, 'circle-opacity': 0.2 },
  });
  map.addLayer({
    id: 'walk-me', type: 'circle', source: 'walk-me',
    paint: { 'circle-radius': 10.5, 'circle-color': known, 'circle-stroke-color': c('--surface'), 'circle-stroke-width': 4 },
  });
}

function clearDot(map: MapLibreMap) {
  for (const id of ['walk-me', 'walk-me-ring']) if (map.getLayer(id)) map.removeLayer(id);
  if (map.getSource('walk-me')) map.removeSource('walk-me');
}

/**
 * The streets around the walker, turned so the way ahead points up. The map follows until the walker moves it, then a
 * button brings it back. `cover` is how much of the map the banner and the foot hide, so the dot sits in what is left.
 */
export function GuideMap({ route, name, profile, progressM, at, sure, cover }: {
  route: Route;
  name: string;
  profile: Profile;
  progressM: number;
  /** Where the walker is when not on the way. */
  at?: Point;
  sure: boolean;
  cover: { top: number; bottom: number };
}) {
  const { highContrast, resolved } = useDisplay();
  const [map, setMap] = useState<MapLibreMap | null>(null);
  const [following, follow] = useState(true);
  const along = useMemo(() => alongLine(route.geometry), [route]);
  const [lon, lat] = at ?? pointAlong(route.geometry, along, progressM);
  const heading = headingAlong(route.geometry, along, progressM) ?? 0;
  const drawing = useMemo<Drawing>(() => ({
    lines: [route.geometry], selected: 0, name,
    walked: [...route.geometry.filter((_, i) => along[i]! < progressM), pointAlong(route.geometry, along, progressM)],
  }), [route, along, progressM, name]);

  useMapLayers('walk', (on, before) => drawWalk(on, before, drawing, highContrast), clearWalk, [highContrast, resolved]);
  useMapLayers('walk-me', (on) => drawDot(on, [lon, lat], sure), clearDot, [highContrast, resolved]);
  useEffect(() => {
    if (map) moveWalk(map, drawing);
  }, [map, drawing]);
  useEffect(() => {
    (map?.getSource('walk-me') as GeoJSONSource | undefined)?.setData(dot([lon, lat], sure));
  }, [map, lon, lat, sure]);

  useEffect(() => {
    if (!map) return;
    const onMove = (e: { originalEvent?: unknown }) => {
      if (e.originalEvent) follow(false);
    };
    map.on('movestart', onMove);
    return () => void map.off('movestart', onMove);
  }, [map]);

  const placed = useRef(false);
  useEffect(() => {
    if (!map) placed.current = false;
    if (!map || !following) return;
    const camera = (animate: boolean) => {
      const free = Math.max(0, map.getContainer().clientHeight - cover.top - cover.bottom);
      const to = {
        center: [lon, lat] as Point, zoom: ZOOM, bearing: heading,
        // The dot sits below the middle: what is ahead matters more than what is behind.
        padding: { top: cover.top + free * 0.36, bottom: cover.bottom, left: 0, right: 0 },
      };
      if (animate) map.easeTo({ ...to, duration: 900, easing: (t) => t });
      else map.jumpTo(to);
    };
    camera(placed.current && !prefersReducedMotion());
    placed.current = true;
    const onResize = () => camera(false);
    map.on('resize', onResize);
    return () => void map.off('resize', onResize);
  }, [map, following, lon, lat, heading, cover.top, cover.bottom]);

  return (
    <>
      <WalkMap
        center={{ lon, lat }}
        zoom={ZOOM}
        profile={profile}
        label={m.walk_map_aria({ place: name })}
        onMap={setMap}
      >
        <AheadSketch line={route.geometry} me={[lon, lat]} heading={heading} />
      </WalkMap>
      {map && !following && (
        <button type="button" className="r2-mapchip guide-follow" onClick={() => follow(true)}>
          <Icon name="locate" />
          {m.walk_follow()}
        </button>
      )}
    </>
  );
}

/** The way ahead as a drawing, for low-data mode and phones that cannot show the map. One unit is one metre. */
function AheadSketch({ line, me, heading }: { line: Point[]; me: Point; heading: number }) {
  const k = 111_320 * Math.cos((me[1] * Math.PI) / 180);
  const points = line.map(([x, y]) => `${((x - me[0]) * k).toFixed(1)},${((me[1] - y) * 110_574).toFixed(1)}`).join(' ');
  const end = points.slice(points.lastIndexOf(' ') + 1).split(',');
  return (
    <svg className="guide-sketch" viewBox="-100 -150 200 220" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <g transform={`rotate(${-heading})`}>
        <polyline className="plc-sketch-casing" points={points} />
        <polyline className="plc-sketch-line" points={points} />
        <circle className="plc-sketch-end" cx={end[0]} cy={end[1]} r="6" />
      </g>
      <circle className="guide-sketch-ring" r="13" />
      <circle className="guide-sketch-me" r="6" />
    </svg>
  );
}
