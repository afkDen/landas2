/**
 * Round 2 design lab ("Street level"): prototype screens in the real stack (React, the app's tokens and icons, MapLibre
 * over the local pipeline data, the app's own router worker). Served by the app's Vite dev server, never built:
 *   PORT=3101 npx vite --port 3101
 *   http://127.0.0.1:3101/docs/design/round2/lab/index.html?s=home&theme=light
 * Screens: home, plan, guide, station, help, street (add &sky=dusk|night, &depth=1, &tint=1 on street).
 * Sample content is marked SAMPLE in code; SCREENS.md lists the real source of every element.
 */
import '../../../../src/styles/fonts.css';
import '../../../../src/styles/tokens.css';
import '../../../../src/styles/base.css';
import './tokens-r2.css';
import './r2.css';
import { StrictMode, useEffect, useMemo, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import type { Map as MapLibreMap, MapGeoJSONFeature } from 'maplibre-gl';
import { Icon } from '../../../../src/ui/Icon';
import { Turtle } from '../../../../src/ui/Turtle';
import { LabMap, appStyle, WHEELCHAIR_FIT, DEFAULT_FIT_STATE, type StyleCtx } from '../../lab/LabMap';
import { streetStyle } from './street-style';
import { sunAt, type Sun } from './sun';
import { drawLamp, lampImageId } from '../../../../src/map/lamp';
import { m } from '../../../../src/i18n';
import { reasonText } from '../../../../src/routing/trip';
import type { Route } from '../../../../src/routing/types';
import stationsJson from '../../../../data/stations/stations.json';

const q = new URLSearchParams(location.search);
const theme = (q.get('theme') ?? 'light') as 'light' | 'dark' | 'night';
const screen = q.get('s') ?? '';
const skyParam = q.get('sky');
document.documentElement.dataset.theme = theme;
if (skyParam === 'dusk') document.documentElement.dataset.sky = 'dusk';
const mapTheme = theme === 'light' ? 'light' : theme;

// Real places: Manila City Hall → Quiapo Church (the persona walkthrough trip), Ermita street view, LRT-2 Recto.
const CITY_HALL: [number, number] = [120.98166, 14.58963];
const QUIAPO: [number, number] = [120.98364, 14.59865];
const ERMITA: [number, number] = [120.98445, 14.58230];
type StationLite = { id: string; name: string; line: string; city: string; lon: number; lat: number; stepFree?: string;
  entrances: { id: string; stepFree?: string; lon: number; lat: number }[]; facilities: { id: string; kind: string }[] };
const stations = ((stationsJson as unknown as { stations?: StationLite[] }).stations ?? (stationsJson as unknown as StationLite[]));
const RECTO = stations.find((s) => s.id === 'lrt2-recto')!;
const SUN_DUSK: Sun = { altitude: 2, azimuth: 250, phase: 'dusk' };

/* ---------------- real route from the app's router worker ---------------- */
function useRoutes(from: [number, number], to: [number, number]) {
  const [routes, setRoutes] = useState<Route[] | null>(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      const [{ createRouter }, { dataFolder }, { makeProfile }] = await Promise.all([
        import('../../../../src/routing/client'), import('../../../../src/places/data'), import('../../../../src/routing/profiles'),
      ]);
      const folder = await dataFolder();
      if (!folder) return;
      const router = createRouter({ dataBaseUrl: folder.replace(/\/+$/, '') });
      const res = await router.route({ from: { lon: from[0], lat: from[1] }, to: { lon: to[0], lat: to[1] }, profile: makeProfile('wheelchair') });
      if (alive) setRoutes(res.routes);
    })().catch((e) => console.error('route failed', e));
    return () => { alive = false; };
  }, [from, to]);
  return routes;
}
const words = (key: string, params?: Record<string, string | number>) => {
  try { return (m as unknown as Record<string, (p?: unknown) => string>)[key]!(params); } catch { return key; }
};
const minutes = (s: number) => Math.max(1, Math.round(s / 60));
const dist = (mm: number) => { const r = Math.round(mm / 10) * 10; return r >= 1000 ? `${(r / 1000).toFixed(1)} km` : `${r} m`; };

function drawRoutes(map: MapLibreMap, routes: Route[], selected: number, opts: { fit?: boolean; padding?: object; done?: number; toLabel?: string } = {}) {
  const css = getComputedStyle(document.documentElement);
  const c = (n: string) => css.getPropertyValue(n).trim();
  const fc = (list: Route[]) => ({ type: 'FeatureCollection' as const, features: list.map((r) => ({ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: r.geometry } })) });
  map.addSource('r2-alt', { type: 'geojson', data: fc(routes.filter((_, i) => i !== selected)) });
  map.addSource('r2-sel', { type: 'geojson', data: fc([routes[selected]!]) });
  const dark = theme !== 'light';
  map.addLayer({ id: 'r2-alt-casing', type: 'line', source: 'r2-alt', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': c('--route-casing'), 'line-width': 8 } });
  // alternatives recede: thinner and see-through, so the chosen walk is the one line that reads at a glance
  map.addLayer({ id: 'r2-alt', type: 'line', source: 'r2-alt', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': c('--route-alt'), 'line-width': 4, 'line-opacity': dark ? 0.55 : 0.6 } });
  if (dark) map.addLayer({ id: 'r2-sel-glow', type: 'line', source: 'r2-sel', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': c('--route-glow'), 'line-width': 18, 'line-blur': 10, 'line-opacity': 0.55 } });
  map.addLayer({ id: 'r2-sel-casing', type: 'line', source: 'r2-sel', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': c('--route-casing'), 'line-width': 13 } });
  map.addLayer({ id: 'r2-sel-edge', type: 'line', source: 'r2-sel', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': c('--route-edge'), 'line-width': 9 } });
  map.addLayer({ id: 'r2-sel', type: 'line', source: 'r2-sel', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': c('--route'), 'line-width': 6 } });
  const g = routes[selected]!.geometry;
  map.addSource('r2-ends', { type: 'geojson', data: { type: 'FeatureCollection', features: [
    { type: 'Feature', properties: { k: 'from' }, geometry: { type: 'Point', coordinates: g[0]! } },
    { type: 'Feature', properties: { k: 'to' }, geometry: { type: 'Point', coordinates: g.at(-1)! } }] } });
  map.addLayer({ id: 'r2-ends', type: 'circle', source: 'r2-ends', paint: {
    'circle-radius': 8, 'circle-color': ['match', ['get', 'k'], 'from', c('--surface'), c('--ink')],
    'circle-stroke-color': ['match', ['get', 'k'], 'from', c('--tayum'), c('--surface')], 'circle-stroke-width': 4 } });
  if (opts.toLabel) map.addLayer({ id: 'r2-ends-label', type: 'symbol', source: 'r2-ends', filter: ['==', ['get', 'k'], 'to'],
    layout: { 'text-field': opts.toLabel, 'text-font': ['Atkinson Hyperlegible Next SemiBold'], 'text-size': 15, 'text-anchor': 'left', 'text-offset': [1.1, 0], 'text-allow-overlap': true },
    paint: { 'text-color': c('--ink'), 'text-halo-color': c('--surface'), 'text-halo-width': 2.5 } });
  if (opts.fit) {
    const xs = g.map((p) => p[0]); const ys = g.map((p) => p[1]);
    map.fitBounds([[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]], { padding: opts.padding ?? 60, duration: 0 });
  }
}

/* ---------------- shell ---------------- */
type Tab = 'map' | 'saved' | 'help' | 'you';
const TABS: { id: Tab; icon: string; label: string }[] = [
  { id: 'map', icon: 'place', label: 'Map' }, { id: 'saved', icon: 'save', label: 'Saved' },
  { id: 'help', icon: 'report', label: 'Help out' }, { id: 'you', icon: 'profile-standard', label: 'You' },
];
function Tabs({ active }: { active: Tab }) {
  return (
    <>
      {TABS.map((t) => (
        <a key={t.id} className="r2-tab" href="#" aria-current={t.id === active ? 'page' : undefined}>
          <span className="pill"><Icon name={t.icon} /></span>{t.label}
        </a>
      ))}
    </>
  );
}
function Shell({ tab, panel, panelFoot, map, sheet, sheetFoot, sheetHeight, noNav, overlay, noPanel }: {
  tab: Tab; panel?: ReactNode; panelFoot?: ReactNode; map?: ReactNode; sheet?: ReactNode; sheetFoot?: ReactNode;
  sheetHeight?: string; noNav?: boolean; overlay?: ReactNode; noPanel?: boolean;
}) {
  const wide = matchMedia('(min-width: 1024px)').matches;
  return (
    <div className={`r2${noPanel ? ' no-panel' : ''}`}>
      <nav className="r2-rail" aria-label="Main">
        <img className="mark" src="/icons/mark.svg" alt="Landas" />
        <Tabs active={tab} />
        <span className="spacer" />
      </nav>
      {!noPanel && (
        <aside className="r2-panel" aria-label="Panel">
          {wide && <div className="r2-panel-body">{panel}</div>}
          {wide && panelFoot && <div className="r2-panel-foot">{panelFoot}</div>}
        </aside>
      )}
      <div className="r2-mapcell">
        {map && <div className="r2-map">{map}</div>}
        {overlay}
        {!wide && sheet && (
          <section className={`r2-sheet${noNav ? ' no-nav' : ''}`} style={{ height: sheetHeight }} aria-label="Sheet">
            <div className="r2-grab" />
            <div className="r2-sheet-body">{sheet}</div>
            {sheetFoot && <div className="r2-sheet-foot">{sheetFoot}</div>}
          </section>
        )}
      </div>
      {!noNav && <nav className="r2-nav" aria-label="Main"><Tabs active={tab} /></nav>}
    </div>
  );
}
const wideNow = () => matchMedia('(min-width: 1024px)').matches;

/* ---------------- screens ---------------- */
const baseStreet = (ctx: StyleCtx, o: { sun?: Sun; depth?: boolean } = {}) => streetStyle(appStyle(ctx, mapTheme), o);
/** The app draws lamp marks from the live tokens when a style first asks for them (src/map/MapView.tsx); so does the lab. */
function lamps(map: MapLibreMap) {
  const id = lampImageId(mapTheme, false);
  const lamp = drawLamp(id);
  if (lamp && !map.hasImage(id)) map.addImage(id, lamp.data, { pixelRatio: lamp.pixelRatio });
  for (const l of map.getStyle().layers) if (/lamp/i.test(l.id)) { map.setLayoutProperty(l.id, 'visibility', 'none'); map.setLayoutProperty(l.id, 'visibility', 'visible'); }
}
function SunIcon() {
  return <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8" /></svg>;
}

function NeedsRow() {
  return (
    <div className="r2-needs">
      <Icon name="profile-wheelchair" />
      <div><b>Wheelchair</b><span>Routes with no steps and gentle slopes</span></div>
      <button className="r2-link">Change</button>
    </div>
  );
}

function Home() {
  const wide = wideNow();
  const body = (
    <>
      {wide && <h1 className="r2-title">Where to?</h1>}
      <button className="r2-search"><Icon name="search" />Search for a place{wide && <kbd>/</kbd>}</button>
      {wide ? <NeedsRow /> : <div className="r2-chips">
        {/* SAMPLE: saved places come from this device (src/search saved store) */}
        <button className="r2-chip"><Icon name="home" />Home</button>
        <button className="r2-chip"><Icon name="place" />Work</button>
        <button className="r2-chip"><Icon name="station" />Recto station</button>
        <button className="r2-chip"><Icon name="save" />Add a place</button>
      </div>}
      {wide && <div>
        <h2 className="r2-section-title">Saved</h2>
        <div className="r2-card"><ul className="r2-rows">
          {/* SAMPLE: saved places from this device; times from the router for the active profile */}
          <li className="r2-row"><span className="lead jade"><Icon name="home" /></span><div><b>Home</b><span className="s">Malate · step-free way known</span></div><span className="end"><span className="num">18</span>min</span></li>
          <li className="r2-row"><span className="lead jade"><Icon name="place" /></span><div><b>Work</b><span className="s">Manila City Hall</span></div><span className="end"><span className="num">7</span>min</span></li>
        </ul></div>
      </div>}
      {!wide && <NeedsRow />}
      <div>
        <h2 className="r2-section-title">Near you</h2>
        <div className="r2-card"><ul className="r2-rows">
          {/* SAMPLE values; real: nearest stations (data/stations) with lift status, reports near you (src/modes/reports) */}
          <li className="r2-row"><span className="lead"><Icon name="station" /></span><div><b>Carriedo</b><span className="s">LRT-1 · Step-free entrance</span></div><span className="end"><span className="num">6</span>min</span></li>
          <li className="r2-row"><span className="lead warn"><Icon name="elevator" /></span><div><b>Central Terminal</b><span className="s">LRT-1 · Elevator status not known</span></div><span className="end"><span className="num">9</span>min</span></li>
          <li className="r2-row"><span className="lead warn"><Icon name="hazard-blocked-sidewalk" /></span><div><b>Sidewalk blocked</b><span className="s">Padre Faura Street · reported today</span></div><span className="end"><span className="num">4</span>min</span></li>
        </ul></div>
      </div>
      <div className="r2-card"><div className="r2-row"><span className="lead"><Icon name="checked-partly" /></span><div><b>Ermita: some streets checked</b><span className="s">Routes tell you where we are not sure.</span></div><button className="r2-link">How we check</button></div></div>
    </>
  );
  return (
    <Shell tab="map" panel={body} sheet={body} sheetHeight="47%"
      map={<LabMap style={(ctx) => baseStreet(ctx)} center={[120.9835, 14.5875]} zoom={wide ? 15.6 : 15} fitState={{ ...WHEELCHAIR_FIT, r2Tint: true } as never}
        onReady={(map) => {
          // you are here: the app's location dot (src/map, 'me' source) drawn the same way
          const c = (n: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
          map.addSource('r2-me', { type: 'geojson', data: { type: 'Point', coordinates: [120.9835, 14.5875] } });
          map.addLayer({ id: 'r2-me-halo', type: 'circle', source: 'r2-me', paint: { 'circle-radius': 22, 'circle-color': c('--tayum'), 'circle-opacity': 0.15 } });
          map.addLayer({ id: 'r2-me', type: 'circle', source: 'r2-me', paint: { 'circle-radius': 8, 'circle-color': c('--tayum'), 'circle-stroke-color': c('--surface'), 'circle-stroke-width': 3 } });
        }} />}
      overlay={<>
        <div className="r2-fab-col" style={{ bottom: 'calc(47% + var(--nav-h) + 16px)' }}>
          <button className="r2-fab" aria-label="Layers and time of day"><Icon name="layers" /></button>
          <button className="r2-fab" aria-label="Show where I am"><Icon name="locate" /></button>
        </div>
      </>} />
  );
}

/** Consecutive steps on one street become one leg (name, kind of the first step, total length). */
function legs(r: Route) {
  const out: { name: string; kind: string; lengthM: number }[] = [];
  for (const st of r.steps) {
    const name = st.name ?? (st.kind === 'crossing' ? 'Cross the street' : '');
    if (!name) continue;
    const last = out.at(-1);
    if (last && last.name === name) last.lengthM += st.lengthM; else out.push({ name, kind: st.kind, lengthM: st.lengthM });
  }
  return out;
}
function RouteCards({ routes, sel }: { routes: Route[]; sel: number }) {
  return (
    <div style={{ display: 'grid', gap: 'var(--s3)' }}>
      {routes.map((r, i) => (
        <button key={i} className="r2-route" aria-pressed={i === sel}>
          <b>{words(r.nameKey)}</b>
          <span className="time">{minutes(r.durationS)} min<small>{dist(r.distanceM)}</small></span>
          <span className="why">{reasonText(r.headline)}{r.via ? ` · ${r.via}` : ''}</span>
          {i === sel && r.cautions[0] && <span className="caution"><Icon name="state-problem" />{reasonText(r.cautions[0])}</span>}
        </button>
      ))}
      <button className="r2-link" style={{ justifySelf: 'start' }}>Why this route?</button>
    </div>
  );
}

function Plan() {
  const routes = useRoutes(CITY_HALL, QUIAPO);
  const wide = wideNow();
  const sel = 0;
  const od = (
    <div className="r2-card"><div className="r2-od">
      <div className="dots"><i /><em /><i className="to" /></div>
      <div className="f"><small>From</small><b>Your location</b></div>
      <button className="r2-fab swap" style={{ boxShadow: 'none' }} aria-label="Swap start and end"><svg className="icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M8 19V5M4 9l4-4 4 4M16 5v14M12 15l4 4 4-4" /></svg></button>
      <div className="f"><small>To</small><b>Quiapo Church</b></div>
    </div></div>
  );
  const body = (
    <>
      {wide && <h1 className="r2-title">Walk to Quiapo Church</h1>}
      {od}
      <div className="r2-chips"><button className="r2-chip is-on"><Icon name="profile-wheelchair" />Wheelchair</button><button className="r2-chip"><Icon name="mode-night" />Leave now</button></div>
      {routes ? <RouteCards routes={routes} sel={sel} /> : <p className="r2-sub">Finding walks that fit you…</p>}
      {wide && routes && <section>
        <h2 className="r2-section-title">On the way</h2>
        {/* real: the chosen route's steps (src/routing, Route.steps) */}
        <div className="r2-card"><ul className="r2-rows">
          {legs(routes[sel]!).slice(0, 4).map((st, i) => <li key={i} className="r2-row"><span className="lead"><Icon name={st.kind === 'crossing' ? 'crossing' : 'straight'} /></span><div><b>{st.name}</b><span className="s">{dist(st.lengthM)}</span></div></li>)}
        </ul></div>
      </section>}
    </>
  );
  const foot = <><button className="r2-btn r2-btn-primary"><Icon name="navigate" />Start walking</button><button className="r2-btn r2-btn-secondary" aria-label="Share this walk"><Icon name="share" /></button></>;
  return (
    <Shell tab="map" noNav={!wide} panel={body} panelFoot={foot} sheet={body} sheetFoot={foot} sheetHeight="58%"
      map={routes ? <LabMap style={(ctx) => baseStreet(ctx)} center={CITY_HALL} zoom={15} fitState={{ ...WHEELCHAIR_FIT, r2Tint: false } as never}
        onReady={(map) => drawRoutes(map, routes, sel, { toLabel: 'Quiapo Church', fit: true, padding: wide ? { top: 80, bottom: 80, left: 80, right: 80 } : { top: 90, bottom: 520, left: 40, right: 40 } })} /> : null}
      overlay={<div className="r2-topbar"><button className="r2-back"><Icon name="back" />Back</button></div>} />
  );
}

function Guide() {
  const routes = useRoutes(CITY_HALL, QUIAPO);
  const wide = wideNow();
  const r = routes?.[0];
  const at = r ? Math.floor(r.geometry.length * 0.35) : 0;
  const here = r?.geometry[at];
  const ahead = r?.geometry[Math.min(at + 3, (r?.geometry.length ?? 1) - 1)];
  const bearing = here && ahead ? (Math.atan2(ahead[0] - here[0], ahead[1] - here[1]) * 180) / Math.PI : 0;
  const nextStep = r?.steps.find((s) => s.startIndex > at && s.name);
  const instr = (
    <div className="r2-instr" role="status">
      <svg className="icon turn" viewBox="0 0 24 24" aria-hidden="true"><use href={`${new URL('../../../../src/ui/icons/sprite.svg', import.meta.url).href}#i-turn-left`} /></svg>
      <span className="dist">40 m</span>
      <span className="what">Turn left onto {nextStep?.name ?? 'the next street'}</span>
    </div>
  );
  const foot = (
    <div className="r2-guide-foot" style={wide ? { position: 'static', boxShadow: 'none', borderRadius: 0, padding: 0 } : undefined}>
      <span className="eta">{r ? minutes(r.durationS * 0.65) : '–'} min<small>{r ? dist(r.distanceM * 0.65) : ''} · arrive 6:42 pm</small></span>
      <button className="r2-btn r2-btn-secondary">End</button>
      <span className="r2-progress"><i style={{ width: '35%' }} /></span>
    </div>
  );
  const mapEl = r && here ? <LabMap style={(ctx) => baseStreet(ctx)} center={here} zoom={17.4} onReady={(map) => {
    drawRoutes(map, [r], 0);
    map.setBearing(bearing);
    const css = getComputedStyle(document.documentElement);
    map.addSource('r2-me', { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: here } } } as never);
    map.addLayer({ id: 'r2-me-halo2', type: 'circle', source: 'r2-me', paint: { 'circle-radius': 22, 'circle-color': css.getPropertyValue('--tayum').trim(), 'circle-opacity': 0.18 } });
    map.addLayer({ id: 'r2-me-dot', type: 'circle', source: 'r2-me', paint: { 'circle-radius': 10, 'circle-color': css.getPropertyValue('--tayum').trim(), 'circle-stroke-color': css.getPropertyValue('--surface').trim(), 'circle-stroke-width': 4 } });
    map.setPadding(wide ? { top: 0, bottom: 0, left: 0, right: 0 } : { top: 220, bottom: 120, left: 0, right: 0 });
    map.jumpTo({ center: here });
  }} /> : null;
  if (wide) {
    return (
      <Shell tab="map" map={mapEl} panel={<>
        {instr}
        <div className="r2-card"><div className="r2-row"><span className="lead"><Icon name="crossing-signal" /></span><div><b>Then a crossing with traffic lights</b><span className="s">After the turn, in about 60 m</span></div></div></div>
        <div>
          <h2 className="r2-section-title">After that</h2>
          <div className="r2-card"><ul className="r2-rows">
            {/* real: the rest of the chosen route, street by street (Route.steps after the walker's position) */}
            {(r ? legs({ ...r, steps: r.steps.filter((s) => s.startIndex > at) }).slice(1, 5) : []).map((s, i) => (
              <li key={i} className="r2-row"><span className="lead"><Icon name={s.kind === 'crossing' ? 'crossing' : 'straight'} /></span><div><b>{s.name}</b><span className="s">{dist(s.lengthM)}</span></div></li>
            ))}
          </ul></div>
        </div>
        {foot}
      </>} panelFoot={<div className="r2-actions r2-actions-tiles" style={{ flex: 1 }}><button className="r2-btn r2-btn-tonal"><Icon name="voice" />Repeat</button><button className="r2-btn r2-btn-tonal"><Icon name="report" />Pin a problem</button><button className="r2-btn r2-btn-tonal"><Icon name="share" />Share</button></div>} />
    );
  }
  return (
    <div className="r2"><div className="r2-mapcell">
      <div className="r2-map">{mapEl}</div>
      <div className="r2-guide-top">{instr}<span className="r2-next"><Icon name="crossing-signal" />Then a crossing with traffic lights</span></div>
      <div className="r2-guide-rail" style={{ bottom: 150 }}>
        <button><Icon name="voice" />Repeat</button><button><Icon name="report" />Pin</button><button><Icon name="pocket" />Pocket</button>
      </div>
      {foot}
    </div></div>
  );
}

function Station() {
  const wide = wideNow();
  const stepFreeEntrances = RECTO.entrances.filter((e) => e.stepFree === 'yes').length;
  const elevators = RECTO.facilities.filter((f) => f.kind === 'elevator').length;
  const body = (
    <>
      <div className="r2-place-head">
        <span className="r2-sub" style={{ display: 'flex', gap: 8, alignItems: 'center' }}><span className="r2-badge">LRT-2</span>Station · {RECTO.city}</span>
        <h1>{RECTO.name}</h1>
      </div>
      <div className="r2-notice"><Icon name="state-unknown" /><div><b>We don't know if the elevators work today</b><p>If one is out, you may meet stairs. You can tell others if it works.</p></div></div>
      <div className="r2-actions r2-actions-tiles">
        <button className="r2-btn r2-btn-secondary"><Icon name="save" />Save</button>
        <button className="r2-btn r2-btn-secondary"><Icon name="share" />Share</button>
        <button className="r2-btn r2-btn-secondary" aria-label="Report a problem at this station"><Icon name="report" />Report</button>
      </div>
      <div>
        <h2 className="r2-section-title">Getting in</h2>
        <div className="r2-card"><ul className="r2-rows">
          <li className="r2-row"><span className="lead ok"><Icon name="state-ok" /></span><div><b>{stepFreeEntrances} step-free entrance</b><span className="s">Shown on the map</span></div></li>
          <li className="r2-row"><span className="lead"><Icon name="steps" /></span><div><b>{RECTO.entrances.length - stepFreeEntrances} entrances with steps</b><span className="s">Avoided for your needs</span></div></li>
        </ul></div>
      </div>
      <div>
        <h2 className="r2-section-title">Elevators and escalators</h2>
        <div className="r2-card"><ul className="r2-rows">
          {Array.from({ length: elevators }, (_, i) => (
            <li key={i} className="r2-row"><span className="lead warn"><Icon name="elevator" /></span><div><b>Elevator {i + 1}</b><span className="s">Not sure it's working</span></div><button className="r2-link">Is it working?</button></li>
          ))}
        </ul></div>
      </div>
    </>
  );
  const foot = <button className="r2-btn r2-btn-primary"><Icon name="navigate" />Directions</button>;
  return (
    <Shell tab="map" panel={body} panelFoot={foot} sheet={body} sheetFoot={foot} sheetHeight="62%"
      map={<LabMap style={(ctx) => baseStreet(ctx)} center={[RECTO.lon, RECTO.lat]} zoom={wide ? 17.6 : 16.8} fitState={{ ...WHEELCHAIR_FIT, r2Tint: true } as never} onReady={(map) => {
        if (!wide) { map.setPadding({ top: 0, bottom: 480, left: 0, right: 0 }); map.jumpTo({ center: [RECTO.lon, RECTO.lat] }); }
        const css = getComputedStyle(document.documentElement);
        map.addSource('ent', { type: 'geojson', data: { type: 'FeatureCollection', features: RECTO.entrances.map((e) => ({ type: 'Feature', properties: { ok: e.stepFree === 'yes' }, geometry: { type: 'Point', coordinates: [e.lon, e.lat] } })) } });
        map.addLayer({ id: 'ent', type: 'circle', source: 'ent', paint: { 'circle-radius': 9, 'circle-color': ['case', ['get', 'ok'], css.getPropertyValue('--tayum').trim(), css.getPropertyValue('--surface').trim()], 'circle-stroke-color': css.getPropertyValue('--ink').trim(), 'circle-stroke-width': 2.5 } });
        map.addLayer({ id: 'ent-label', type: 'symbol', source: 'ent', layout: { 'text-field': ['case', ['get', 'ok'], 'Step-free entrance', 'Steps'], 'text-font': ['Atkinson Hyperlegible Next SemiBold'], 'text-size': 13, 'text-offset': [0, 1.4], 'text-anchor': 'top' }, paint: { 'text-color': css.getPropertyValue('--ink').trim(), 'text-halo-color': css.getPropertyValue('--surface').trim(), 'text-halo-width': 2 } });
      }} />}
      overlay={<><div className="r2-topbar"><button className="r2-back"><Icon name="back" />Back</button></div>
        <div className="r2-fab-col" style={{ bottom: 'calc(62% + var(--nav-h) + 16px)' }}><button className="r2-fab" aria-label="Show where I am"><Icon name="locate" /></button></div></>} />
  );
}

function Help() {
  const wide = wideNow();
  return (
    <Shell tab="help" noPanel map={null} overlay={
      <div className="r2-page" style={{ position: 'absolute', inset: 0 }}><div className="r2-page-inner">
        <section className="r2-hero">
          <div>
            <h1>Streets get better when people check them.</h1>
            <p>Pin a problem you see, or answer a few questions about a street you know. Two people check each street.</p>
            <button className="r2-btn r2-btn-primary"><Icon name="report" />Pin a problem</button>
          </div>
          {wide && <Turtle state="explaining" size={160 as never} moving={false} />}
        </section>
        <div className="r2-grid r2-grid-2">
          <div className="r2-card" style={{ position: 'relative', height: wide ? 460 : 280 }}>
            <LabMap style={(ctx) => baseStreet(ctx)} center={[120.9835, 14.5852]} zoom={wide ? 15.2 : 14.6} interactive={false}
              onReady={(map) => {
                // SAMPLE pins, drawn by the app's own report layers (src/map/style.ts report-plate / report-glyph)
                const src = map.getSource('reports') as unknown as { setData?: (d: unknown) => void } | undefined;
                src?.setData?.({ type: 'FeatureCollection', features: [
                  { type: 'Feature', id: 1, properties: { hazard: 'blocked_sidewalk', confirmed: true }, geometry: { type: 'Point', coordinates: [120.9842, 14.5836] } },
                  { type: 'Feature', id: 2, properties: { hazard: 'no_curb_ramp', confirmed: false }, geometry: { type: 'Point', coordinates: [120.9858, 14.5868] } },
                  { type: 'Feature', id: 3, properties: { hazard: 'broken_surface', confirmed: false }, geometry: { type: 'Point', coordinates: [120.9812, 14.5878] } }] });
              }} />
            <span className="r2-mapchip" style={{ left: 12, top: 12 }}><Icon name="report-open" />Problems near you</span>
          </div>
          <div style={{ display: 'grid', gap: 'var(--s5)' }}>
            <div>
              <h2 className="r2-section-title">Near you</h2>
              <div className="r2-card"><ul className="r2-rows">
                {/* SAMPLE rows; real: open reports near the walker (src/modes/reports), each with "Still there?" */}
                <li className="r2-row"><span className="lead warn"><Icon name="hazard-blocked-sidewalk" /></span><div><b>Sidewalk blocked</b><span className="s">Padre Faura Street · today</span></div><button className="r2-link">Still there?</button></li>
                <li className="r2-row"><span className="lead warn"><Icon name="hazard-no-curb-ramp" /></span><div><b>No curb ramp</b><span className="s">Taft Avenue corner · 3 days ago</span></div><button className="r2-link">Still there?</button></li>
              </ul></div>
            </div>
            <div>
              <h2 className="r2-section-title">Mapathons</h2>
              <div className="r2-card"><div className="r2-empty">
                <Turtle state="empty" size={88 as never} moving={false} />
                <div><h3>No mapathons near you yet</h3><p className="r2-sub">A mapathon is a group walk to check the streets of one small area.</p><button className="r2-link" style={{ paddingLeft: 0 }}>Start one</button></div>
              </div></div>
            </div>
            <div className="r2-card"><ul className="r2-rows">
              <li className="r2-row"><span className="lead jade"><Icon name="report-confirmed" /></span><div><b>My reports</b><span className="s">1 waiting to send</span></div><svg className="icon chev" viewBox="0 0 24 24" aria-hidden="true"><use href={`${new URL('../../../../src/ui/icons/sprite.svg', import.meta.url).href}#i-back`} /></svg></li>
              <li className="r2-row"><span className="lead jade"><Icon name="layer-street-details" /></span><div><b>How we check the map</b><span className="s">What "checked" means</span></div><svg className="icon chev" viewBox="0 0 24 24" aria-hidden="true"><use href={`${new URL('../../../../src/ui/icons/sprite.svg', import.meta.url).href}#i-back`} /></svg></li>
            </ul></div>
          </div>
        </div>
      </div></div>
    } />
  );
}

/* Street level: the map at street zoom with a real feature picked and explained in plain words. */
const FACT_KINDS = ['primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'sidewalk', 'footway', 'crossing', 'pedestrian'];
function facts(p: Record<string, unknown>) {
  const out: { icon: string; text: string; unknown?: boolean }[] = [];
  const kind = String(p.kind ?? '');
  const L = p.sidewalk_left, R = p.sidewalk_right;
  if (kind === 'crossing') {
    out.push({ icon: p.crossing === 'traffic_signals' ? 'crossing-signal' : p.crossing === 'marked' ? 'crossing' : 'crossing-unmarked',
      text: p.crossing === 'traffic_signals' ? 'Crossing with traffic lights' : p.crossing === 'marked' ? 'Marked crossing, no lights recorded' : p.crossing === 'unmarked' ? 'Crossing without markings' : 'Crossing type not checked yet', unknown: !p.crossing });
  } else if (L !== undefined || R !== undefined) {
    const both = L === 'yes' && R === 'yes';
    out.push({ icon: 'state-ok', text: both ? 'Sidewalk on both sides' : L === 'yes' || R === 'yes' ? 'Sidewalk on one side' : L === 'separate' || R === 'separate' ? 'Sidewalks drawn as their own paths' : 'No sidewalk mapped' });
  } else if (['sidewalk', 'footway', 'pedestrian', 'path'].includes(kind)) {
    out.push({ icon: 'state-ok', text: kind === 'sidewalk' ? 'Sidewalk' : 'Path for people on foot' });
  } else out.push({ icon: 'state-unknown', text: 'Sidewalks not checked yet', unknown: true });
  const surf = p.surface;
  out.push(surf === 'paved' ? { icon: 'state-ok', text: p.smoothness === 'excellent' || p.smoothness === 'good' ? 'Smooth paving' : 'Paved' }
    : surf === 'paved_rough' ? { icon: 'hazard-broken-surface', text: 'Rough paving' }
    : surf === 'unpaved' ? { icon: 'hazard-broken-surface', text: 'Unpaved ground' }
    : { icon: 'state-unknown', text: 'Ground not checked yet', unknown: true });
  out.push(p.lit === 'yes' ? { icon: 'mode-night', text: 'Lit at night' } : p.lit === 'no' ? { icon: 'hazard-light-out', text: 'No street lights mapped' } : { icon: 'state-unknown', text: 'Street lights not checked yet', unknown: true });
  if (p.covered === 'yes') out.push({ icon: 'shelter', text: 'Covered from rain' });
  if (p.tactile === 'yes') out.push({ icon: 'tactile-paving', text: 'Tactile paving' });
  return out.slice(0, 5);
}
function Street() {
  const wide = wideNow();
  const sun = skyParam === 'dusk' ? SUN_DUSK : skyParam === 'night' || theme !== 'light' ? { ...sunAt(ERMITA[0], ERMITA[1], new Date('2026-12-20T13:30:00Z')), phase: 'night' as const } : sunAt(ERMITA[0], ERMITA[1], new Date('2026-12-20T02:30:00Z'));
  const depth = q.get('depth') === '1';
  const tint = q.get('tint') === '1';
  const [picked, setPicked] = useState<MapGeoJSONFeature | null>(null);
  const [near, setNear] = useState<{ icon: string; text: string; sub: string; key: string }[]>([]);
  const nearby = (map: MapLibreMap, at: [number, number]) => {
    const m = (c: number[]) => Math.round(Math.hypot((c[0] - at[0]) * 107_600, (c[1] - at[1]) * 110_600) / 5) * 5;
    const first = (f: MapGeoJSONFeature) => { const g = f.geometry as { type: string; coordinates: never }; return (g.type === 'Point' ? g.coordinates : g.type === 'LineString' ? (g.coordinates as number[][])[0] : (g.coordinates as number[][][])[0][0]) as number[]; };
    const seen = new Set<string>();
    const rows = map.queryRenderedFeatures(undefined, { layers: ['r2-zebra', 'r2-crossing-plain', 'r2-kerb-ramp', 'r2-kerb-high', 'r2-steps'] }).flatMap((f) => {
      const pr = f.properties as Record<string, unknown>; const d = m(first(f));
      const kind = pr.steps === 'yes' ? 'steps' : pr.kind === 'kerb' ? (pr.kerb === 'raised' ? 'high' : 'ramp') : String(pr.crossing ?? 'unknown');
      const key = `${kind}-${Math.round(d / 20)}`; if (seen.has(key) || d > 200) return []; seen.add(key);
      const text = kind === 'traffic_signals' ? 'Crossing with traffic lights' : kind === 'marked' ? 'Marked crossing' : kind === 'unmarked' ? 'Crossing without markings'
        : kind === 'ramp' ? 'Curb ramp at the corner' : kind === 'high' ? 'High curb at the corner' : kind === 'steps' ? 'Steps' : 'Crossing, not checked yet';
      const icon = kind === 'traffic_signals' ? 'crossing-signal' : kind === 'marked' ? 'crossing' : kind === 'ramp' ? 'curb-ramp' : kind === 'high' ? 'curb-high' : kind === 'steps' ? 'steps' : 'crossing-unmarked';
      return [{ icon, text, sub: d < 15 ? 'Right here' : `About ${d} m away`, key, d }];
    }).sort((a, b) => a.d - b.d).slice(0, 4);
    setNear(rows);
  };
  const pick = (map: MapLibreMap) => {
    const hits = map.queryRenderedFeatures(undefined, { layers: ['r2-walk', 'r2-side-l', 'r2-side-r', 'r2-road-ped', 'r2-zebra', 'r2-crossing-plain'] })
      .filter((f) => FACT_KINDS.includes(String(f.properties.kind)) && f.properties.name);
    const score = (f: MapGeoJSONFeature) => ['sidewalk_left', 'surface', 'lit', 'crossing', 'smoothness', 'covered'].filter((k) => f.properties[k] !== undefined).length;
    const best = hits.sort((a, b) => score(b) - score(a))[0];
    if (best) {
      map.setFilter('r2-pick', ['==', ['id'], best.id as number]);
      map.setFilter('r2-pick-halo', ['==', ['id'], best.id as number]);
      setPicked(best);
      nearby(map, [map.getCenter().lng, map.getCenter().lat]);
      document.querySelector('.r2-map .maplibregl-map')?.setAttribute('data-picked', String(best.id));
    }
  };
  const p = (picked?.properties ?? {}) as Record<string, unknown>;
  const name = String(p.name ?? 'This street');
  const card = (
    <div className="r2-inspect">
      <span className="r2-sub">{p.kind === 'crossing' ? 'Crossing' : 'Street'} · tap anything on the map to check it</span>
      <h2 style={{ fontSize: 'var(--fs-screen)' }}>{name}</h2>
      <div className="r2-card"><ul className="r2-facts" style={{ padding: '0 var(--s4)' }}>
        {facts(p).map((f, i) => <li key={i} className={f.unknown ? 'unk' : undefined}><Icon name={f.icon} />{f.text}</li>)}
      </ul></div>
      <div className="r2-actions r2-actions-2"><button className="r2-btn r2-btn-secondary">More info</button><button className="r2-btn r2-btn-secondary"><Icon name="report" />Report a problem</button></div>
      {near.length > 0 && <section className="r2-near">
        <h3 className="r2-section-title">Close by</h3>
        <ul className="r2-rows r2-card">{near.map((n) => <li key={n.key} className="r2-row"><span className="lead"><Icon name={n.icon} /></span><div><b>{n.text}</b><span className="s">{n.sub}</span></div></li>)}</ul>
      </section>}
      <div className="r2-card"><div className="r2-card-pad">
        <b>What the map shows</b>
        <div className="r2-legend">
          <span><i style={{ background: 'var(--map-walk)', boxShadow: 'inset 0 0 0 1.5px var(--map-walk-edge)' }} />Sidewalk or path</span>
          <span><i style={{ background: 'repeating-linear-gradient(90deg,var(--map-zebra) 0 3px,var(--map-zebra-ground) 3px 6px)' }} />Marked crossing</span>
          <span><Icon name="curb-ramp" />Curb ramp</span><span><Icon name="crossing-signal" />Traffic lights</span>
          {tint && <span><i style={{ background: 'var(--map-fit-walk)' }} />Checked, fits you</span>}
        </div>
      </div></div>
    </div>
  );
  return (
    <Shell tab="map" panel={card} sheet={card} sheetHeight="50%"
      map={<LabMap style={(ctx) => baseStreet(ctx, { sun, depth })} center={ERMITA} zoom={depth ? 17.6 : 17.7}
        fitState={{ ...(tint ? WHEELCHAIR_FIT : DEFAULT_FIT_STATE), r2Tint: tint } as never}
        onReady={(map) => {
          lamps(map);
          map.addLayer({ id: 'r2-road-ped', type: 'line', source: 'pedestrian', 'source-layer': 'ways', minzoom: 15, paint: { 'line-color': '#000', 'line-opacity': 0, 'line-width': 14 } }, 'r2-pick-halo');
          if (depth) { map.setPitch(55); map.setBearing(-25); }
          if (!wide) { map.setPadding({ top: 0, bottom: 420, left: 0, right: 0 }); map.jumpTo({ center: ERMITA }); }
          map.once('idle', () => pick(map));
        }} />}
      overlay={<>
        <span className="r2-mapchip" style={{ left: 16, top: 16 }}>{sun.phase === 'night' ? <Icon name="mode-night" /> : <SunIcon />}
          {sun.phase === 'night' ? 'Night: dots show street lights' : sun.phase === 'dusk' ? 'Sunset light' : 'Daylight'}</span>
        <div className="r2-fab-col" style={{ bottom: 'calc(50% + var(--nav-h) + 16px)' }}><button className="r2-fab" aria-label="Layers and time of day"><Icon name="layers" /></button><button className="r2-fab" aria-label="Show where I am"><Icon name="locate" /></button></div>
      </>} />
  );
}

const SCREENS: Record<string, { title: string; render: () => JSX.Element }> = {
  home: { title: 'Map home', render: () => <Home /> },
  plan: { title: 'Plan with route choice (real router)', render: () => <Plan /> },
  guide: { title: 'Guidance while walking', render: () => <Guide /> },
  station: { title: 'Station page (LRT-2 Recto, real data)', render: () => <Station /> },
  help: { title: 'Help out (community, secondary page)', render: () => <Help /> },
  street: { title: 'Street level map with inspect card', render: () => <Street /> },
};

function Index() {
  const list = useMemo(() => Object.entries(SCREENS), []);
  return (
    <main style={{ padding: 24, font: '16px/1.5 var(--font-sans)' }}>
      <h1>LANDAS round 2 lab</h1>
      <ul>{list.map(([k, s]) => <li key={k}><a href={`?s=${k}`}>{s.title}</a></li>)}</ul>
    </main>
  );
}
const View = SCREENS[screen]?.render ?? (() => <Index />);
createRoot(document.getElementById('root')!).render(<StrictMode><View /></StrictMode>);
