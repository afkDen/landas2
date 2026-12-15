/**
 * Gabi map: the app style recoloured from gabi.css, then restyled as a night line diagram. The basemap recedes; the
 * walkable network carries the light. Fits you = a luminous blue line with a soft glow; blocked = coral bars; not
 * checked yet = a calm dashed line; lit streets (night only) = a warm sodium-lamp halo under the street.
 *
 * Routes are hand-placed along real Makati streets (Ayala Avenue, Makati Avenue, the Ayala Center walks). Prototype only.
 */
import type { ExpressionSpecification, GeoJSONSource, LayerSpecification, Map as MLMap, StyleSpecification } from 'maplibre-gl';
import { appStyle, WHEELCHAIR_FIT, type FitState, type StyleCtx } from '../../lab/LabMap';

export type GabiTheme = 'light' | 'dark';

export const theme = (): GabiTheme => (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');
export const motionOn = () => new URLSearchParams(location.search).get('motion') === '1';

/**
 * The prototype relaxes the slope and width checks: real Makati data has a slope or width for almost no street, so
 * with the full wheelchair limits every street is "not checked yet" (the audit's P0-4). With these two relaxed the map
 * shows all three states from the real surface, steps and access data.
 */
export const PROTO_FIT: FitState = { ...WHEELCHAIR_FIT, fitInclineMatters: false, fitMinWidth: -1 };

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

const z = (stops: Array<[number, number]>, k = 1, add = 0): ExpressionSpecification =>
  ['interpolate', ['exponential', 1.4], ['zoom'], ...stops.flatMap(([a, b]) => [a, b * k + add])] as ExpressionSpecification;
/** Street width curve (thin far out, confident close in). */
const W = (k = 1, add = 0) => z([[13, 1.2], [14, 1.8], [15, 2.4], [16, 3.2], [18, 6.5], [20, 11]], k, add);

export function gabiStyle(ctx: StyleCtx): StyleSpecification {
  const t = theme();
  const s = appStyle(ctx, t === 'dark' ? 'dark' : 'light', { transit: false, rest: false });
  const at = (id: string) => s.layers.findIndex((l) => l.id === id);
  const get = (id: string) => s.layers[at(id)] as LayerSpecification & { paint: Record<string, unknown>; layout?: Record<string, unknown> };
  const dark = t === 'dark';
  const fits = css('--fits');
  const unknown = css('--unknown');
  const blocked = css('--blocked');
  const lamp = css('--lamp-glow');

  // Quieten the flood hatch (audit P2-3): it stays as a whisper, it is explained in the status sheet.
  get('flood-hatch').paint['fill-opacity'] = dark ? 0.06 : 0.08;
  // Stop and station badges off on the home map (repeated badges, audit P2-3); stations come back as our own marks.
  for (const id of ['stops-plate', 'stops-icon', 'stations-plate', 'stations-icon', 'stations-badge']) {
    const l = get(id);
    if (l) l.layout = { ...(l.layout ?? {}), visibility: 'none' };
  }
  // Rail: the MRT drawn like a line on a diagram, a thin steady double rule, never dashes that read as "barred".
  const rail = get('rail');
  rail.paint = { 'line-color': css('--rail'), 'line-width': z([[11, 1], [16, 3]]) };

  // Not checked yet: one calm dashed line at every zoom (no hollow strip, no fuzz; reference board conclusion 4).
  const unk = get('ped-unknown-line');
  delete (unk as { maxzoom?: number }).maxzoom;
  unk.paint = { 'line-color': unknown, 'line-width': W(0.62), 'line-dasharray': ['literal', [2.2, 1.8]], 'line-opacity': dark ? 0.85 : 0.95 };
  unk.layout = { ...(unk.layout ?? {}), 'line-cap': 'butt' };
  for (const id of ['ped-unknown-casing', 'ped-unknown-core']) get(id).layout = { visibility: 'none' };

  // Blocked: coral bars across a thin core (kept from the app grammar), slightly stronger.
  get('ped-blocked-line').paint = { 'line-color': blocked, 'line-width': W(0.9), 'line-dasharray': ['literal', [0.6, 0.6]] };
  get('ped-blocked-core').paint['line-color'] = blocked;
  get('ped-blocked-bars').paint['line-color'] = blocked;

  // Fits you: the luminous line. A blurred halo under a crisp core (dark); a pale casing under a deep blue core (light).
  const fitsLayer = get('ped-fits');
  fitsLayer.paint = { 'line-color': fits, 'line-width': W(dark ? 0.78 : 0.9) };
  const glow: LayerSpecification = {
    ...(fitsLayer as object),
    id: 'gabi-fits-glow',
    paint: dark
      ? { 'line-color': fits, 'line-width': W(3.6), 'line-blur': W(3.2), 'line-opacity': 0.22 }
      : { 'line-color': css('--map-land-lift'), 'line-width': W(1, 3), 'line-opacity': 1 },
  } as LayerSpecification;
  s.layers.splice(at('ped-fits'), 0, glow);

  // Lit streets (audit P1-4): a warm sodium-lamp halo under every street mapped as lit, at night only.
  // Two parts: a faint warm wash, and a string of lamp beads that peeks out either side of the street's own line.
  const lit = get('ped-lit-glow');
  lit.layout = { visibility: dark ? 'visible' : 'none', 'line-cap': 'round' };
  lit.paint = { 'line-color': lamp, 'line-width': W(4.2), 'line-blur': W(3.6), 'line-opacity': 0.28 };
  const beads: LayerSpecification = {
    ...(lit as object), id: 'gabi-lit-beads',
    layout: { visibility: dark ? 'visible' : 'none', 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': css('--lamp'), 'line-width': W(1.9), 'line-dasharray': ['literal', [0, 5]], 'line-opacity': 0.85 },
  } as LayerSpecification;
  s.layers.splice(at('ped-lit-glow') + 1, 0, beads);

  // Labels: Atkinson stays; quieter colour so the lines come first, a tight halo.
  for (const id of ['label-road', 'label-poi', 'label-place', 'label-water']) {
    const l = get(id);
    l.paint = { 'text-color': css('--map-label'), 'text-halo-color': css('--map-land'), 'text-halo-width': 1.4 };
  }
  get('label-poi').minzoom = 16.5;
  // "You are here": a blue station dot with a ring.
  get('me').paint = {
    'circle-color': fits, 'circle-radius': 7, 'circle-stroke-color': css('--surface'), 'circle-stroke-width': 3,
  };
  return s;
}

/** LabMap marks the map ready at its first idle; hold that mark while async work (routing, camera) finishes. */
export async function holdReady(map: MLMap, work: () => Promise<void> | void) {
  const el = map.getContainer();
  el.removeAttribute('data-ready');
  (window as unknown as { __gabiMap?: MLMap }).__gabiMap = map;
  try { await work(); } catch (e) { console.error('gabi', e); }
  // Wait until every tile in view has drawn (the shared dev server can be slow), then a short settle.
  const t0 = performance.now();
  await new Promise<void>((r) => {
    const check = () => (map.loaded() && map.areTilesLoaded() && !map.isMoving()) || performance.now() - t0 > 28000 ? r() : setTimeout(check, 150);
    map.triggerRepaint(); setTimeout(check, 250);
  });
  await new Promise((r) => setTimeout(r, 400));
  el.setAttribute('data-ready', 'true');
  (window as unknown as { __gabiDone?: boolean }).__gabiDone = true;
}

export function showMe(map: MLMap, at: [number, number]) {
  (map.getSource('me') as GeoJSONSource).setData({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: at } });
}

// ---------------------------------------------------------------- routes

export type State = 'fits' | 'unknown' | 'blocked';
export interface Run { share: number; state: State; mark: boolean }

export const meters = (a: number[], b: number[]) => {
  const k = 111320; const dx = (b[0] - a[0]) * k * Math.cos((a[1] * Math.PI) / 180); const dy = (b[1] - a[1]) * k;
  return Math.hypot(dx, dy);
};
export const lengthOf = (c: Array<[number, number]>) => c.slice(1).reduce((s, x, i) => s + meters(c[i], x), 0);

// ---------------------------------------------------------------- drawing

export function addRouteLayers(map: MLMap, id: string, coords: Array<[number, number]>, selected: boolean) {
  const t = theme(); const dark = t === 'dark';
  const before = 'label-road';
  map.addSource(id, { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coords } }, lineMetrics: true });
  if (selected) {
    map.addLayer({ id: `${id}-glow`, type: 'line', source: id, layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': css('--route-glow'), 'line-width': z([[13, 14], [16, 26], [18, 40]]), 'line-blur': z([[13, 10], [16, 16], [18, 24]]), 'line-opacity': dark ? 0.55 : 0.28 } }, before);
    map.addLayer({ id: `${id}-casing`, type: 'line', source: id, layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': css('--route-casing'), 'line-width': z([[13, 7], [16, 11], [18, 17]]) } }, before);
    map.addLayer({ id: `${id}-core`, type: 'line', source: id, layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': css('--route'), 'line-width': z([[13, 4], [16, 6.5], [18, 10]]) } }, before);
  } else {
    map.addLayer({ id: `${id}-casing`, type: 'line', source: id, layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': css('--route-casing'), 'line-width': z([[13, 6], [16, 9], [18, 13]]), 'line-opacity': 0.9 } }, before);
    map.addLayer({ id: `${id}-core`, type: 'line', source: id, layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': css('--route-alt'), 'line-width': z([[13, 3], [16, 4.5], [18, 7]]) } }, before);
  }
}

/** The signature move: the chosen route draws itself from start to end as a glowing path, its head a small light. */
export function drawIn(map: MLMap, id: string, coords: Array<[number, number]>, ms = 1400, onHead?: (c: [number, number]) => void) {
  const lens = [0]; for (let i = 1; i < coords.length; i++) lens.push(lens[i - 1] + meters(coords[i - 1], coords[i]));
  const total = lens[lens.length - 1]; const src = map.getSource(id) as GeoJSONSource; const t0 = performance.now();
  const ease = (x: number) => 1 - Math.pow(1 - x, 3);
  return new Promise<void>((done) => {
    const step = (now: number) => {
      const p = ease(Math.min(1, (now - t0) / ms)); const want = p * total; const out: Array<[number, number]> = [coords[0]];
      for (let i = 1; i < coords.length; i++) {
        if (lens[i] <= want) { out.push(coords[i]); continue; }
        const f = (want - lens[i - 1]) / (lens[i] - lens[i - 1] || 1);
        out.push([coords[i - 1][0] + (coords[i][0] - coords[i - 1][0]) * f, coords[i - 1][1] + (coords[i][1] - coords[i - 1][1]) * f]);
        break;
      }
      src.setData({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: out.length > 1 ? out : [coords[0], coords[0]] } });
      onHead?.(out[out.length - 1]);
      if (p < 1) requestAnimationFrame(step); else done();
    };
    requestAnimationFrame(step);
  });
}

export function boundsOf(lines: Array<Array<[number, number]>>): [[number, number], [number, number]] {
  let w = Infinity; let s = Infinity; let e = -Infinity; let n = -Infinity;
  for (const l of lines) for (const [x, y] of l) { w = Math.min(w, x); s = Math.min(s, y); e = Math.max(e, x); n = Math.max(n, y); }
  return [[w, s], [e, n]];
}
