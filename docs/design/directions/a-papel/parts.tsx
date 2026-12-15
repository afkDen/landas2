/**
 * Papel parts: icons, the lockup, the turtle, the map style and the map with its drawn routes.
 */
import { Marker, ScaleControl, type GeoJSONSource, type LayerSpecification, type Map as MLMap, type StyleSpecification } from 'maplibre-gl';
import { useState, type ReactNode } from 'react';
import { LabMap, appStyle, WHEELCHAIR_FIT, type StyleCtx } from '../../lab/LabMap';

export const isDark = () => document.documentElement.dataset.theme === 'dark';
export const isDesk = () => window.innerWidth >= 1024;
/** Motion plays for people (unless they asked for less), and for recordings (?motion). Screenshots get the end state. */
export const motionOn = () =>
  new URLSearchParams(location.search).has('motion') ||
  (!navigator.webdriver && !matchMedia('(prefers-reduced-motion: reduce)').matches);

/* ------------------------------------------------------------------ icons */
/* One hand: 24 grid, 1.75 stroke, round ends and joins, outline only; filled only for "selected" or "confirmed". */
const P: Record<string, ReactNode> = {
  search: <><circle cx="10.5" cy="10.5" r="6" /><path d="M15 15l5 5" /></>,
  menu: <><path d="M4 7h16M4 12h16M4 17h10" /></>,
  you: <><circle cx="12" cy="8.5" r="3.5" /><path d="M5 20c.4-3.7 3.3-6 7-6s6.6 2.3 7 6" /></>,
  wheelchair: <><circle cx="9.5" cy="4.6" r="1.7" /><path d="M9.5 8.5v5h5.5l2.6 5.5h2" /><path d="M6.4 11.7a4.8 4.8 0 1 0 7.7 5.6" /></>,
  partly: <><circle cx="12" cy="12" r="8" /><path d="M12 4a8 8 0 0 0 0 16z" fill="currentColor" stroke="none" /></>,
  fits: <><circle cx="12" cy="12" r="8" /><path d="M8.5 12.2l2.4 2.4 4.6-5" /></>,
  blocked: <><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M8 12h8" /></>,
  unknown: <><circle cx="12" cy="12" r="8" strokeDasharray="3 2.6" /><path d="M9.9 9.8a2.2 2.2 0 1 1 3 2c-.6.3-.9.8-.9 1.5v.3" /><circle cx="12" cy="16.4" r=".6" fill="currentColor" /></>,
  problem: <><path d="M12 4.5l8.5 14.5h-17z" /><path d="M12 10v3.5" /><circle cx="12" cy="16.2" r=".6" fill="currentColor" /></>,
  moon: <><path d="M19 14.5A7.5 7.5 0 1 1 9.5 5a6 6 0 0 0 9.5 9.5z" /></>,
  rain: <><path d="M4 12a8 8 0 0 1 16 0z" /><path d="M12 12v6.2a1.9 1.9 0 0 1-3.8 0" /><path d="M12 4V3" /></>,
  close: <><path d="M6.5 6.5l11 11M17.5 6.5l-11 11" /></>,
  down: <><path d="M7 10l5 5 5-5" /></>,
  right: <><path d="M10 7l5 5-5 5" /></>,
  back: <><path d="M19 12H5M11 6l-6 6 6 6" /></>,
  locate: <><circle cx="12" cy="12" r="6" /><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3" /><circle cx="12" cy="12" r="1.6" fill="currentColor" /></>,
  plus: <><path d="M12 5v14M5 12h14" /></>,
  minus: <><path d="M5 12h14" /></>,
  layers: <><path d="M12 4l8 4.5-8 4.5-8-4.5z" /><path d="M4 12.5l8 4.5 8-4.5" /><path d="M4 16.5l8 4.5 8-4.5" /></>,
  home: <><path d="M4 11l8-6.5 8 6.5" /><path d="M6.5 9.5v10h11v-10" /><path d="M10.5 19.5v-5h3v5" /></>,
  work: <><rect x="4" y="8" width="16" height="11" rx="2" /><path d="M9 8V6.5A1.5 1.5 0 0 1 10.5 5h3A1.5 1.5 0 0 1 15 6.5V8M4 13h16" /></>,
  train: <><rect x="6" y="3.5" width="12" height="13" rx="3" /><path d="M6 10.5h12" /><circle cx="9" cy="13.5" r=".7" fill="currentColor" /><circle cx="15" cy="13.5" r=".7" fill="currentColor" /><path d="M8.5 16.5l-2 4M15.5 16.5l2 4" /></>,
  bus: <><rect x="5" y="4" width="14" height="13" rx="2.5" /><path d="M5 11h14M8 17v2.5M16 17v2.5" /><circle cx="8.5" cy="14" r=".7" fill="currentColor" /><circle cx="15.5" cy="14" r=".7" fill="currentColor" /></>,
  park: <><circle cx="12" cy="9" r="5" /><path d="M12 14v6M9 20h6" /></>,
  street: <><path d="M8 3.5l-3 17M16 3.5l3 17M12 5v2.5M12 10.5v3M12 16.5v3" /></>,
  mall: <><path d="M5 9h14l-1 11H6z" /><path d="M9 9V7a3 3 0 0 1 6 0v2" /></>,
  phone: <><rect x="7" y="3" width="10" height="18" rx="2.5" /><path d="M11 18h2" /></>,
  download: <><path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19.5h14" /></>,
  share: <><circle cx="7" cy="8" r="2.5" /><circle cx="17" cy="8" r="2.5" /><path d="M3.5 19c.3-2.7 1.7-4.5 3.5-4.5s3.2 1.8 3.5 4.5M13.5 19c.3-2.7 1.7-4.5 3.5-4.5s3.2 1.8 3.5 4.5" /></>,
  save: <><path d="M7 4h10v16l-5-3.5L7 20z" /></>,
  clock: <><circle cx="12" cy="12" r="8" /><path d="M12 8v4.5l3 2" /></>,
  key: <><circle cx="8" cy="12" r="3.5" /><path d="M11.5 12H20M17 12v3M20 12v2.5" /></>,
  lock: <><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>,
  signout: <><path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M10 8l-4 4 4 4M6 12h9" /></>,
  file: <><path d="M6 3.5h8l4 4v13H6z" /><path d="M14 3.5v4h4M12 10.5v6M9.5 14l2.5 2.5 2.5-2.5" /></>,
  why: <><circle cx="12" cy="12" r="8" /><path d="M9.9 9.8a2.2 2.2 0 1 1 3 2c-.6.3-.9.8-.9 1.5v.3" /><circle cx="12" cy="16.4" r=".6" fill="currentColor" /></>,
  elevator: <><rect x="5" y="3.5" width="14" height="17" rx="2" /><path d="M9.5 9l2.5-2.5L14.5 9M9.5 15l2.5 2.5 2.5-2.5" /></>,
  shade: <><path d="M3.5 10L12 5l8.5 5" /><path d="M6 10v9M18 10v9" /></>,
  ramp: <><path d="M3.5 18.5h17L20.5 9z" /></>,
  people: <><circle cx="9" cy="8.5" r="3" /><path d="M3.5 19c.4-3.3 2.6-5.3 5.5-5.3s5.1 2 5.5 5.3" /><path d="M15.5 6.2a3 3 0 0 1 0 5.6M17.5 14c1.6.6 2.7 2.4 3 5" /></>,
};
export function Icon({ n, size, className = '', label }: { n: keyof typeof P | string; size?: 20; className?: string; label?: string }) {
  return (
    <svg className={`ic ${size === 20 ? 'ic--20' : ''} ${className}`} viewBox="0 0 24 24" aria-hidden={label ? undefined : true} role={label ? 'img' : undefined} aria-label={label}>
      {P[n]}
    </svg>
  );
}

/* ------------------------------------------------------------------ lockup */
/** The approved turtle mark (mark-mono.svg geometry), in ink, beside the Fraunces wordmark. */
export function Mark({ className = 'lockup__mark' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 64 64" aria-hidden="true" fill="currentColor">
      <mask id="pp-mark-k" maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64">
        <rect width="64" height="64" fill="#fff" />
        <ellipse cx="32.9" cy="28.1" rx="27.5" ry="23.1" transform="rotate(153.5 32.9 28.1)" fill="#000" />
      </mask>
      <g mask="url(#pp-mark-k)">
        <ellipse cx="54.9" cy="8.9" rx="6.4" ry="6.4" />
        <ellipse cx="14.2" cy="9.9" rx="9.8" ry="5.8" transform="rotate(166.6 14.2 9.9)" />
        <ellipse cx="6.3" cy="32.3" rx="3.7" ry="4.3" transform="rotate(90.1 6.3 32.3)" />
        <ellipse cx="53.9" cy="47.6" rx="13.9" ry="8.1" transform="rotate(90.9 53.9 47.6)" />
        <ellipse cx="26.9" cy="53.7" rx="5.1" ry="4.6" transform="rotate(129.9 26.9 53.7)" />
      </g>
      <ellipse cx="32.9" cy="28.1" rx="26.1" ry="21.7" transform="rotate(153.5 32.9 28.1)" />
    </svg>
  );
}
export function Lockup({ tag = false }: { tag?: boolean }) {
  return (
    <span className="lockup" translate="no">
      <Pawikan size={36} pose="heading" />
      <span>
        <span className="lockup__word">Landas</span>
        {tag && <span className="lockup__tag">Find a way that fits you</span>}
      </span>
    </span>
  );
}

/* ------------------------------------------------------------------ turtle */
const M = '/src/ui/mascot';
/** The rendered pawikan: the still first; the breathing strip on top only when motion is allowed. */
export function Pawikan({ size = 96, pose = 'rest', breathe = false }: { size?: number; pose?: 'rest' | 'heading'; breathe?: boolean }) {
  const t = isDark() ? 'dark' : 'light';
  const a = size <= 64 ? 64 : 128;
  const b = size <= 64 ? 128 : 256;
  const [live, setLive] = useState(false);
  return (
    <span className={`pw ${live ? 'pw--live' : ''}`} style={{ width: size, height: size }}>
      <picture>
        <source type="image/avif" srcSet={`${M}/pawikan-${pose}-${t}-${a}.avif 1x, ${M}/pawikan-${pose}-${t}-${b}.avif 2x`} />
        <img src={`${M}/pawikan-${pose}-${t}-${b}.webp`} width={size} height={size} alt="" />
      </picture>
      {breathe && motionOn() && (
        <span className="pw__loop" aria-hidden="true">
          <img className="pw__strip" src={`${M}/pawikan-breathe-${t}-sprite.webp`} alt="" onLoad={() => setLive(true)} onAnimationEnd={() => setLive(false)} />
        </span>
      )}
    </span>
  );
}

/* ------------------------------------------------------------------ places and routes (hand-placed along real streets) */
type LngLat = [number, number];
export const AT = {
  triangle: [121.0247, 14.5549] as LngLat,   // Ayala Triangle Gardens, south corner on Ayala Avenue
  mrt: [121.0281, 14.5491] as LngLat,         // MRT-3 Ayala, platform entrance on EDSA
  bus: [121.0279, 14.5503] as LngLat,         // Ayala (EDSA Carousel), One Ayala
  avenue: [121.0263, 14.5532] as LngLat,
  glorietta: [121.0253, 14.5512] as LngLat,
};
export const ROUTES: Record<'easiest' | 'shade' | 'fastest', LngLat[]> = {
  easiest: [AT.triangle, [121.02526, 14.55401], [121.02633, 14.55323], [121.02721, 14.55246], [121.02801, 14.55163], [121.02941, 14.55007], [121.02887, 14.54963], [121.02851, 14.54934], AT.mrt],
  shade: [AT.triangle, [121.02526, 14.55401], [121.0251, 14.5531], [121.0252, 14.5520], [121.0255, 14.5508], [121.0259, 14.5501], [121.0266, 14.5497], [121.02736, 14.54883], AT.mrt],
  fastest: [AT.triangle, [121.02526, 14.55401], [121.02633, 14.55323], [121.02731, 14.55233], [121.02671, 14.55175], [121.0268, 14.5506], [121.0276, 14.5497], AT.mrt],
};

/* ------------------------------------------------------------------ map style */
const zi = (...stops: number[]) => ['interpolate', ['linear'], ['zoom'], ...stops] as unknown as number;

/** Papel cartography: the app's style, set in paper and ink, with the walking network as the only colour. */
export function papelStyle(ctx: StyleCtx): StyleSpecification {
  const s = appStyle(ctx, isDark() ? 'dark' : 'light');
  const css = getComputedStyle(document.documentElement);
  const v = (k: string) => css.getPropertyValue(k).trim();
  const byId = (id: string) => s.layers.find((l) => l.id === id) as (LayerSpecification & { paint?: Record<string, unknown>; layout?: Record<string, unknown>; minzoom?: number; maxzoom?: number; filter?: unknown }) | undefined;
  const drop = (...ids: string[]) => { s.layers = s.layers.filter((l) => !ids.includes(l.id)); };

  // The flood estimate hatch only returns in rain mode (it was the busiest thing on the map).
  const flood = byId('flood-hatch');
  if (flood) flood.layout = { ...flood.layout, visibility: 'none' };

  // Buildings: a printed tint, a shade darker at the edge.
  const b = byId('buildings');
  if (b) b.paint = { 'fill-color': v('--map-bldg'), 'fill-outline-color': v('--map-casing') };

  // Streets: thin ink-grey edges, paper fill; hierarchy by width only.
  const scaleW = (id: string, k: number) => {
    const l = byId(id);
    const w = l?.paint?.['line-width'] as unknown[] | undefined;
    if (l && Array.isArray(w)) l.paint!['line-width'] = w.map((x, i) => (i > 2 && i % 2 === 0 && typeof x === 'number' ? x * k : x));
  };
  scaleW('road-minor', 0.85); scaleW('road-major', 0.9);
  // Minor streets lose their edge line: the sidewalks beside them already draw the street, so one street is never four lines.
  const mc = byId('road-minor-casing');
  if (mc) mc.paint = { ...mc.paint, 'line-color': v('--map-road') };
  scaleW('road-major-casing', 0.9);

  // Not checked yet: one calm dashed graphite stroke at every zoom (never hollow, never blurred).
  const un = byId('ped-unknown-line');
  if (un) {
    delete un.maxzoom;
    un.layout = { ...un.layout, 'line-cap': 'butt' };
    un.paint = { 'line-color': v('--unknown'), 'line-width': zi(14, 1, 16, 1.4, 18, 2.4, 20, 4), 'line-dasharray': ['literal', [2.4, 2.4]] } as never;
  }
  drop('ped-unknown-casing', 'ped-unknown-core');

  // Fits you: the indigo, a little wider, cut out of the paper by a land-coloured casing.
  const fits = byId('ped-fits');
  if (fits) {
    fits.paint = { 'line-color': v('--tayum'), 'line-width': zi(14, 2.2, 16, 3.4, 18, 6.5, 20, 10.5) } as never;
    const i = s.layers.indexOf(fits);
    s.layers.splice(i, 0, { ...fits, id: 'ped-fits-casing', paint: { 'line-color': v('--map-land'), 'line-width': zi(14, 4, 16, 6, 18, 10, 20, 15) } } as LayerSpecification);
  }

  // Labels: ink-2 on a land halo; districts in spaced capitals like an atlas plate.
  const place = byId('label-place');
  if (place) place.layout = { ...place.layout, 'text-transform': 'uppercase', 'text-letter-spacing': 0.14, 'text-size': zi(10, 12, 16, 13) };
  const poi = byId('label-poi');
  if (poi) poi.minzoom = 17;
  const road = byId('label-road');
  if (road) road.layout = { ...road.layout, 'text-letter-spacing': 0.02 };
  return s;
}

/* ------------------------------------------------------------------ the map */
const len = (a: LngLat, b: LngLat) => Math.hypot((a[0] - b[0]) * 107.7, (a[1] - b[1]) * 110.6);
function sliceLine(c: LngLat[], t: number): LngLat[] {
  const seg = c.slice(1).map((p, i) => len(c[i], p));
  const total = seg.reduce((x, y) => x + y, 0);
  let left = total * t;
  const out: LngLat[] = [c[0]];
  for (let i = 0; i < seg.length; i++) {
    if (left >= seg[i]) { out.push(c[i + 1]); left -= seg[i]; continue; }
    const f = left / seg[i];
    out.push([c[i][0] + (c[i + 1][0] - c[i][0]) * f, c[i][1] + (c[i + 1][1] - c[i][1]) * f]);
    break;
  }
  return out.length > 1 ? out : [c[0], c[0]];
}
const line = (c: LngLat[], props: Record<string, unknown> = {}) => ({ type: 'Feature' as const, properties: props, geometry: { type: 'LineString' as const, coordinates: c } });
const el = (html: string, cls = '') => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; return d; };

/**
 * Streets known to fit, hand-placed for the prototype: the real wheelchair data has no checked streets near Ayala yet,
 * so these sidewalks show what "known to fit" looks like once people have checked them.
 */
const CHECKED: LngLat[][] = [
  [[121.02149, 14.55647], [121.02291, 14.55559], [121.02526, 14.55401], [121.02633, 14.55323], [121.02721, 14.55246], [121.02801, 14.55163], [121.02941, 14.55007]],
  [[121.02129, 14.5568], [121.02304, 14.55731], [121.02573, 14.55813]],
  [[121.02274, 14.55135], [121.0244, 14.55457], [121.02573, 14.5572]],
  [[121.02961, 14.55037], [121.02837, 14.54959], [121.02735, 14.54878]],
];

export type MapPlan = {
  center: LngLat; zoom: number;
  bounds?: [LngLat, LngLat];
  padding?: { top: number; bottom: number; left: number; right: number };
  routes?: { selected: keyof typeof ROUTES; ink?: boolean };
  here?: LngLat;
  markers?: Array<{ at: LngLat; html: string; cls?: string; anchor?: 'center' | 'bottom' | 'left' | 'right' | 'top' | 'bottom-left' | 'top-left' }>;
  scale?: boolean;
};

export function PapelMap({ plan }: { plan: MapPlan }) {
  const ready = (map: MLMap) => {
    const box = map.getContainer();
    box.setAttribute('data-ready', 'false');
    const css = getComputedStyle(document.documentElement);
    const v = (k: string) => css.getPropertyValue(k).trim();

    if (plan.bounds) map.fitBounds(plan.bounds, { padding: plan.padding ?? 40, duration: 0 });
    if (plan.scale) map.addControl(new ScaleControl({ maxWidth: 96, unit: 'metric' }), 'bottom-left');
    if (plan.here) new Marker({ element: el('', 'here') }).setLngLat(plan.here).addTo(map);

    {
      const before = map.getStyle().layers.find((l) => l.id.startsWith('label-'))?.id;
      map.addSource('pp-checked', { type: 'geojson', data: { type: 'FeatureCollection', features: CHECKED.map((c) => line(c)) } });
      for (const side of [1, -1]) {
        const off = zi(14, 2 * side, 16, 5.5 * side, 18, 17 * side, 20, 60 * side);
        map.addLayer({ id: `pp-checked-case-${side}`, type: 'line', source: 'pp-checked', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': v('--map-land'), 'line-width': zi(14, 4, 16, 6, 18, 10), 'line-offset': off } }, before);
        map.addLayer({ id: `pp-checked-${side}`, type: 'line', source: 'pp-checked', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': v('--tayum'), 'line-width': zi(14, 2.2, 16, 3.4, 18, 6.5), 'line-offset': off } }, before);
      }
    }
    if (plan.routes) {
      const sel = plan.routes.selected;
      const alts = (Object.keys(ROUTES) as Array<keyof typeof ROUTES>).filter((k) => k !== sel);
      map.addSource('pp-alts', { type: 'geojson', data: { type: 'FeatureCollection', features: alts.map((k) => line(ROUTES[k])) } });
      map.addSource('pp-sel', { type: 'geojson', data: line(plan.routes.ink && motionOn() ? [ROUTES[sel][0], ROUTES[sel][0]] : ROUTES[sel]) });
      const lj = { 'line-join': 'round', 'line-cap': 'round' } as const;
      const before = map.getStyle().layers.find((l) => l.id.startsWith('label-'))?.id;
      map.addLayer({ id: 'pp-alt-case', type: 'line', source: 'pp-alts', layout: lj, paint: { 'line-color': v('--leaf'), 'line-width': zi(14, 5, 16, 8, 18, 12) } }, before);
      map.addLayer({ id: 'pp-alt', type: 'line', source: 'pp-alts', layout: lj, paint: { 'line-color': v('--ink-2'), 'line-width': zi(14, 2, 16, 3.5, 18, 6) } }, before);
      map.addLayer({ id: 'pp-sel-case', type: 'line', source: 'pp-sel', layout: lj, paint: { 'line-color': v('--leaf'), 'line-width': zi(14, 9, 16, 14, 18, 20) } }, before);
      map.addLayer({ id: 'pp-sel-ink', type: 'line', source: 'pp-sel', layout: lj, paint: { 'line-color': v('--ink'), 'line-width': zi(14, 6.5, 16, 10, 18, 15) } }, before);
      map.addLayer({ id: 'pp-sel', type: 'line', source: 'pp-sel', layout: lj, paint: { 'line-color': v('--tayum'), 'line-width': zi(14, 4, 16, 6.5, 18, 10) } }, before);
      new Marker({ element: el('', 'startmark') }).setLngLat(ROUTES[sel][0]).addTo(map);
      new Marker({ element: el('', 'endmark') }).setLngLat(AT.mrt).addTo(map);

      if (plan.routes.ink && motionOn()) {
        // The signature move: the chosen route is inked from start to end, once.
        const src = map.getSource('pp-sel') as GeoJSONSource;
        const t0 = performance.now() + 250;
        const dur = 900;
        const ease = (x: number) => 1 - Math.pow(1 - x, 3);
        const step = (now: number) => {
          const t = Math.min(1, Math.max(0, (now - t0) / dur));
          src.setData(line(sliceLine(ROUTES[sel], ease(t))));
          if (t < 1) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }
    }
    for (const m of plan.markers ?? []) new Marker({ element: el(m.html, m.cls), anchor: m.anchor ?? 'center' }).setLngLat(m.at).addTo(map);

    map.triggerRepaint();
    map.once('idle', () => box.setAttribute('data-ready', 'true'));
  };
  return <LabMap style={papelStyle} center={plan.center} zoom={plan.zoom} fitState={WHEELCHAIR_FIT} onReady={ready} />;
}

/* ------------------------------------------------------------------ shared chrome */
export function StatusLine({ open = false }: { open?: boolean }) {
  return (
    <div className="status" role="group" aria-label="Your walk right now">
      <button className="status__item" aria-expanded={open} aria-label="Your needs: Wheelchair. Routes with no steps and gentle slopes. Change">
        <Icon n="wheelchair" /> Wheelchair
      </button>
      <button className="status__item" aria-expanded={open} aria-label="Makati is partly checked. What this means">
        <Icon n="partly" /> Makati <span className="muted">· Partly checked</span>
      </button>
    </div>
  );
}

export function MapControls({ bottom }: { bottom: number | string }) {
  return (
    <div className="mapctl" style={{ bottom }}>
      <button className="mapbtn" aria-label="Layers: choose what the map shows"><Icon n="layers" /> Layers</button>
      <div className="zoom only-desk">
        <button className="mapbtn" aria-label="Zoom in"><Icon n="plus" /></button>
        <button className="mapbtn" aria-label="Zoom out"><Icon n="minus" /></button>
      </div>
      <button className="mapbtn" aria-label="Show where I am"><Icon n="locate" /></button>
    </div>
  );
}

export function YouButton() {
  return (
    <button className="you" aria-label="You: your needs, downloads, settings and account">
      <Icon n="menu" /> You
    </button>
  );
}

/** A small drawing of one map line, for the key. */
export function KeyLine({ kind }: { kind: 'fits' | 'blocked' | 'unknown' | 'problem' }) {
  if (kind === 'problem') return <svg viewBox="0 0 56 20" aria-hidden="true"><path d="M4 10h48" stroke="var(--unknown)" strokeWidth="2.5" strokeDasharray="5 3.5" /><path d="M28 2.5l7 12.5H21z" fill="var(--leaf)" stroke="var(--luyang)" strokeWidth="2" strokeLinejoin="round" /></svg>;
  if (kind === 'fits') return <svg viewBox="0 0 56 20" aria-hidden="true"><path d="M4 10h48" stroke="var(--tayum)" strokeWidth="5" strokeLinecap="round" /></svg>;
  if (kind === 'blocked') return <svg viewBox="0 0 56 20" aria-hidden="true"><path d="M4 10h48" stroke="var(--blocked)" strokeWidth="2" /><path d="M8 10h44" stroke="var(--blocked)" strokeWidth="9" strokeDasharray="2.5 5.5" /></svg>;
  return <svg viewBox="0 0 56 20" aria-hidden="true"><path d="M4 10h48" stroke="var(--unknown)" strokeWidth="2.5" strokeDasharray="5 3.5" /></svg>;
}
