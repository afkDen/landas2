import type { Map as MapLibreMap, MapMouseEvent } from 'maplibre-gl';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useDisplay } from '../app/display';
import { m } from '../i18n';
import { useMapLayers } from '../map/layers';
import { prefersReducedMotion } from '../map/motion';
import '../places/places.css';
import { RouteSketch } from '../places/WalkHere';
import { WalkMap } from './WalkMap';
import { boundsOf, clearWalk, drawWalk, moveWalk, type Drawing } from './route-layers';
import type { LngLat, Profile } from './types';
import type { Plan } from './use-plan';

/** Choosing a place on the map. */
export interface Spot {
  /** Where to look first. */
  from?: LngLat;
  change: (at: LngLat) => void;
  fail: () => void;
}

/** The whole walk framed in the part of the map the sheet leaves free, with the places at both ends. */
export function PlanMap({ plan, profile, focus, inspect, spot }: {
  plan: Plan;
  profile: Profile;
  focus: LngLat | null;
  /** A street was tapped; only while there are ways to compare it with. */
  inspect: (at: LngLat) => void;
  /** Set while the walker chooses a place on the map: what is under the pin in the middle is the choice. */
  spot?: Spot;
}) {
  const { from, to, end, routes, index, select, result } = plan;
  const { highContrast, resolved } = useDisplay();
  const [map, setMap] = useState<MapLibreMap | null>(null);
  const lines = useMemo(() => routes.map((r) => r.geometry), [routes]);
  const closest = result?.unreachable?.closest ?? null;
  const target = end ?? to;
  const picking = !!spot;
  const drawing = useMemo<Drawing>(
    () => (picking ? { lines: [], selected: 0, ends: {} } : {
      lines,
      selected: index,
      name: to?.name,
      focus: focus ?? closest,
      ends: { from, to: target },
      // The name points inwards, so it never runs off the map's edge.
      nameSide: from && target && target.lon > from.lon ? 'left' : 'right',
    }),
    [picking, lines, index, to?.name, focus, closest, from, target],
  );

  useMapLayers('walk', (at, before) => drawWalk(at, before, drawing, highContrast), clearWalk, [
    highContrast, resolved, drawing.nameSide,
  ]);
  useEffect(() => {
    if (map) moveWalk(map, drawing);
  }, [map, drawing]);

  // Frame everything again when the ways change or the map's size does, until the walker moves the map.
  const frame = useMemo(() => {
    if (lines.length) return boundsOf(lines);
    const ends = [from, target, closest].flatMap((p) => (p ? [[p.lon, p.lat] as [number, number]] : []));
    const only = ends[0];
    return boundsOf([ends]) ?? (only ? ([only, only] as [[number, number], [number, number]]) : null);
  }, [lines, from, target, closest]);
  useEffect(() => {
    if (!map || !frame || picking) return;
    let moved = false;
    const fit = (animate: boolean) => {
      const { clientWidth: w, clientHeight: h } = map.getContainer();
      const phone = w < 640;
      const side = Math.min(phone ? 44 : 96, w * 0.14);
      // The Back control covers the top left corner on a phone; the sheet's rounded edge and the credit cover the bottom.
      const credit = map.getContainer().querySelector<HTMLElement>('.maplibregl-ctrl-attrib')?.offsetHeight ?? 0;
      // Below that Back, with room for the place's name over its mark.
      const under = map.getContainer().closest('.plan')?.querySelector('.walk-back')?.getBoundingClientRect().bottom;
      const back = under === undefined ? 48 : under - map.getContainer().getBoundingClientRect().top;
      map.fitBounds(frame, {
        padding: { top: Math.min(phone ? back + 32 : 88, h * 0.4), bottom: Math.min(phone ? 32 + credit : 88, h * 0.36), left: side, right: side },
        maxZoom: 17.5,
        duration: animate && !prefersReducedMotion() ? 600 : 0,
      });
    };
    fit(map.loaded());
    const onResize = () => {
      if (!moved) fit(false);
    };
    const onMove = (e: { originalEvent?: unknown }) => {
      if (e.originalEvent) moved = true;
    };
    map.on('resize', onResize);
    map.on('movestart', onMove);
    return () => {
      map.off('resize', onResize);
      map.off('movestart', onMove);
    };
  }, [map, frame, picking]);

  const latest = useRef({ select, inspect, spot });
  useEffect(() => {
    latest.current = { select, inspect, spot };
  });
  useEffect(() => {
    if (!map || !picking) return;
    const tell = () => {
      const { lng, lat } = map.getCenter();
      latest.current.spot?.change({ lon: lng, lat });
    };
    const onClick = (e: MapMouseEvent) => map.easeTo({ center: e.lngLat, duration: prefersReducedMotion() ? 0 : 200 });
    const first = latest.current.spot?.from;
    map.jumpTo({ ...(first && { center: [first.lon, first.lat] as [number, number] }), zoom: 16.5, bearing: 0 });
    tell();
    map.on('moveend', tell);
    map.on('click', onClick);
    return () => {
      map.off('moveend', tell);
      map.off('click', onClick);
    };
  }, [map, picking]);
  const any = lines.length > 0;
  useEffect(() => {
    if (!map || !any || picking) return;
    const other = (e: MapMouseEvent) =>
      map.getLayer('walk-alt-touch') ? map.queryRenderedFeatures(e.point, { layers: ['walk-alt-touch'] })[0] : undefined;
    const onClick = (e: MapMouseEvent) => {
      const hit = other(e);
      if (hit) latest.current.select(Number(hit.properties?.index));
      else latest.current.inspect({ lon: e.lngLat.lng, lat: e.lngLat.lat });
    };
    const onHover = (e: MapMouseEvent) => {
      map.getCanvas().style.cursor = other(e) ? 'pointer' : '';
    };
    map.on('click', onClick);
    map.on('mousemove', onHover);
    return () => {
      map.off('click', onClick);
      map.off('mousemove', onHover);
    };
  }, [map, any, picking]);

  const label = from && to ? m.atlas_trip_sketch({ start: from.name, end: to.name }) : m.planner_map_route_aria();
  const start = from ?? to ?? { lon: 120.9842, lat: 14.5995 };
  const chosen = routes[index];
  return (
    <>
      <WalkMap
        center={start}
        zoom={15}
        profile={profile}
        label={picking ? m.map_canvas_aria() : label}
        onMap={setMap}
        needed={picking}
        onFail={spot?.fail}
      >
        {chosen && !picking && <RouteSketch geometry={chosen.geometry} label={label} />}
      </WalkMap>
      {picking && <span className="walk-pin" aria-hidden="true" />}
    </>
  );
}
