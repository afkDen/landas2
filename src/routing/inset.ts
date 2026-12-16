import 'maplibre-gl/dist/maplibre-gl.css';
import { Map as LibreMap, LngLatBounds, addProtocol, setWorkerUrl } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { PMTiles, Protocol } from 'pmtiles';
import { m } from '../i18n';
import { type MapArchives, archiveProtocol } from '../map/archives';
import { assetBaseUrl } from '../map/data-url';
import { readPalette, type MapTheme } from '../map/palette';
import { buildStyle } from '../map/style';
import type { LngLat, Route } from './types';

setWorkerUrl(workerUrl);
addProtocol('pmtiles', archiveProtocol({ Protocol, PMTiles }).tile);

export function drawInset(
  container: HTMLDivElement,
  geometry: Route['geometry'],
  archives: MapArchives,
  theme: MapTheme,
  highContrast: boolean,
  inspect?: (at: LngLat) => void,
) {
  const palette = readPalette(theme);
  const style = buildStyle({
    palette,
    highContrast,
    archives,
    assetBase: assetBaseUrl(),
    layers: { fit: false, flood: false },
    credits: { osm: m.app_credit_osm(), flood: m.app_credit_flood() },
  });
  // Only the basemap is shown. Personal fit, flood and position layers belong on the full map.
  style.layers = style.layers.filter(
    (layer) => layer.type === 'background' || ('source' in layer && layer.source === 'basemap'),
  );
  style.sources = { basemap: style.sources.basemap! };
  const css = getComputedStyle(container);
  const line = css.getPropertyValue('--route').trim();
  const casing = css.getPropertyValue('--route-casing').trim();
  style.sources.walk = { type: 'geojson', data: { type: 'LineString', coordinates: geometry } };
  // Keep the street names visible beside the walk, above its casing.
  const labels = style.layers.filter((layer) => layer.type === 'symbol');
  style.layers = style.layers.filter((layer) => layer.type !== 'symbol');
  for (const [id, color, width] of [
    ['border', casing, highContrast ? 9 : 7],
    ['path', line, highContrast ? 5 : 4],
  ] as const) {
    style.layers.push({
      id,
      type: 'line',
      source: 'walk',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': color, 'line-width': width },
    });
  }
  // Leave room for short path names beside the line and clear of the endpoint circles.
  for (const label of labels) {
    if (label.id === 'label-path') {
      label.layout = { ...label.layout, 'text-size': 12, 'text-offset': [0, -1.4] };
    }
  }
  style.layers.push(...labels);
  for (const [id, point, color, stroke] of [
    ['from', geometry[0]!, casing, line],
    ['to', geometry.at(-1)!, line, casing],
  ] as const) {
    style.sources[id] = { type: 'geojson', data: { type: 'Point', coordinates: point } };
    style.layers.push({
      id,
      type: 'circle',
      source: id,
      paint: { 'circle-color': color, 'circle-radius': 8, 'circle-stroke-color': stroke, 'circle-stroke-width': 3 },
    });
  }

  const bounds = new LngLatBounds();
  for (const point of geometry) bounds.extend(point);
  const padding = 56;
  const map = new LibreMap({
    container,
    style,
    bounds,
    fitBoundsOptions: { padding, maxZoom: 18.75 },
    interactive: !!inspect,
    keyboard: false,
    scrollZoom: false,
    dragRotate: false,
    attributionControl: false,
    fadeDuration: 0,
    trackResize: false,
  });
  if (inspect) {
    map.getCanvas().setAttribute('tabindex', '-1');
    map.on('click', ({ lngLat }) => inspect({ lon: lngLat.lng, lat: lngLat.lat }));
  }
  const resize = new ResizeObserver(() => {
    map.resize();
    map.fitBounds(bounds, { padding, maxZoom: 18.75, animate: false });
  });
  resize.observe(container);
  map.on('idle', () => {
    const streets = map
      .queryRenderedFeatures()
      .some((feature) => feature.source === 'basemap' && feature.sourceLayer === 'roads');
    container.toggleAttribute('data-ready', streets);
  });
  map.on('webglcontextlost', () => container.removeAttribute('data-ready'));
  return () => {
    resize.disconnect();
    map.remove();
    container.removeAttribute('data-ready');
  };
}

export function pinMap(
  container: HTMLDivElement,
  center: LngLat,
  archives: MapArchives,
  theme: MapTheme,
  highContrast: boolean,
  change?: (point: LngLat) => void,
) {
  const style = buildStyle({
    palette: readPalette(theme),
    highContrast,
    archives,
    assetBase: assetBaseUrl(),
    layers: { fit: false, flood: false },
    credits: { osm: m.app_credit_osm(), flood: m.app_credit_flood() },
  });
  const map = new LibreMap({
    container,
    style,
    center: [center.lon, center.lat],
    zoom: change ? 15 : 18,
    interactive: !!change,
    attributionControl: false,
    dragRotate: false,
    pitchWithRotate: false,
    fadeDuration: 0,
  });
  map.getCanvas().setAttribute('aria-label', m.map_canvas_aria());
  if (change) {
    map.on('click', ({ lngLat }) => map.jumpTo({ center: lngLat }));
    map.on('moveend', () => {
      const c = map.getCenter();
      change({ lon: c.lng, lat: c.lat });
    });
  }
  map.on('idle', () => {
    const ready = map
      .queryRenderedFeatures()
      .some((feature) => feature.source === 'basemap' && feature.sourceLayer === 'roads');
    container.toggleAttribute('data-ready', ready);
    if (ready) {
      const c = map.getCenter();
      change?.({ lon: c.lng, lat: c.lat });
    }
  });
  return () => map.remove();
}
