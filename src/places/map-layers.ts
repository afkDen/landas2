/**
 * Rest stops, transit stops and the LRT/MRT stations on the map home (SPEC AC22, DESIGN.md §6 map sprite: a
 * plate whose colour and shape tell the kind apart (map-style.ts); stations carry a step-free badge). The layers are declared in style.ts with
 * empty sources; this module fills them when a layer is on and the view is close enough, and keeps them filled
 * across theme changes (a diffed setStyle would otherwise reset the data to the style's empty value).
 */
import type { GeoJSONSource, Map as MapLibreMap, MapLayerMouseEvent } from 'maplibre-gl';
import { loadStations, loadStops, stationsGeoJSON, stopsGeoJSON } from './data';
import type { StationsData } from './stations-types';

export const STOPS_SOURCE = 'places-stops';
export const STATIONS_SOURCE = 'places-stations';
/** Layers a walker can tap. */
export const STOP_TAP_LAYERS = ['stops-icon'];
export const STATION_TAP_LAYERS = ['stations-icon'];
/** Stops appear from this zoom (DESIGN §6: stops z16, stations z14; loaded a little earlier so they are ready). */
export const STOPS_LOAD_ZOOM = 15;

export type PlacePick =
  | { type: 'station'; id: string }
  | { type: 'stop'; ref: string; kind: string; name: string; lon: number; lat: number; step: string };

type Layers = { rest?: boolean; transit?: boolean; stations?: boolean };

export function attachPlaceLayers(map: MapLibreMap, layers: () => Layers, onPick: (p: PlacePick) => void) {
  let stations: ReturnType<typeof stationsGeoJSON> | null = null;
  let stationsData: StationsData | null = null;
  let stops: ReturnType<typeof stopsGeoJSON> | null = null;
  let loadingStops = false;
  let gone = false;

  const set = (id: string, data: unknown) => {
    const src = map.getSource(id) as GeoJSONSource | undefined;
    if (src && data) src.setData(data as Parameters<GeoJSONSource['setData']>[0]);
  };
  const apply = () => {
    if (gone) return;
    // Mid style change: try again once the map has settled, so loaded data is never dropped.
    if (!map.isStyleLoaded()) return void map.once('idle', apply);
    if (stations) set(STATIONS_SOURCE, stations);
    if (stops) set(STOPS_SOURCE, stops);
    // How many places are on the map, for tests and evidence scripts to wait on (like data-idle).
    const box = map.getContainer().dataset;
    box.placesStations = String(stations?.features.length ?? 0);
    box.placesStops = String(stops?.features.length ?? 0);
  };

  const want = () => {
    const l = layers();
    if (gone || !(l.rest || l.transit || l.stations)) return;
    if (!stationsData) {
      void loadStations().then((d) => {
        stationsData = d;
        stations = stationsGeoJSON(d);
        apply();
      });
    }
    if ((l.rest || l.transit) && !stops && !loadingStops && map.getZoom() >= STOPS_LOAD_ZOOM) {
      loadingStops = true;
      void Promise.all([loadStops(), loadStations()]).then(([idx, d]) => {
        loadingStops = false;
        if (!idx) return;
        stops = stopsGeoJSON(idx, d);
        apply();
      });
    }
  };

  const onStop = (e: MapLayerMouseEvent) => {
    const f = e.features?.[0];
    if (!f) return;
    const p = f.properties as { ref: string; kind: string; name: string; step: string };
    const [lon, lat] = (f.geometry as { coordinates: number[] }).coordinates as [number, number];
    onPick({ type: 'stop', ref: p.ref, kind: p.kind, name: p.name ?? '', lon, lat, step: p.step });
  };
  const onStation = (e: MapLayerMouseEvent) => {
    const id = (e.features?.[0]?.properties as { id?: string } | undefined)?.id;
    if (id) onPick({ type: 'station', id });
  };
  const pointer = () => (map.getCanvas().style.cursor = 'pointer');
  const plain = () => (map.getCanvas().style.cursor = '');

  map.on('moveend', want);
  map.on('style.load', apply);
  for (const id of STOP_TAP_LAYERS) {
    map.on('click', id, onStop);
    map.on('mouseenter', id, pointer);
    map.on('mouseleave', id, plain);
  }
  for (const id of STATION_TAP_LAYERS) {
    map.on('click', id, onStation);
    map.on('mouseenter', id, pointer);
    map.on('mouseleave', id, plain);
  }
  if (map.loaded()) want();
  else map.once('load', want);

  return {
    /** Call after a diffed setStyle and after the layer switches change. */
    refresh() {
      want();
      if (map.isStyleLoaded()) apply();
      else map.once('style.load', apply);
    },
    detach() {
      gone = true;
      map.off('moveend', want);
      map.off('style.load', apply);
      for (const id of STOP_TAP_LAYERS) {
        map.off('click', id, onStop);
        map.off('mouseenter', id, pointer);
        map.off('mouseleave', id, plain);
      }
      for (const id of STATION_TAP_LAYERS) {
        map.off('click', id, onStation);
        map.off('mouseenter', id, pointer);
        map.off('mouseleave', id, plain);
      }
    },
  };
}
