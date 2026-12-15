/**
 * Habi, soft: shared parts (icons, the turtle, the wordmark, the habi strip, the status line, the map frame).
 */
import { Marker, type Map as MapLibreMap } from 'maplibre-gl';
import { useRef, type CSSProperties, type ReactNode } from 'react';
import spriteRaw from '../../../../src/ui/icons/sprite.svg?raw';
import { LabMap, WHEELCHAIR_FIT } from '../../lab/LabMap';
import { drawRoutes, habiStyle, isDark, type Route } from './map';

/* ---------- motion gate ---------- */
const q = new URLSearchParams(location.search);
/** Entrance motion plays for people; screenshots (automated browsers) get the settled frame unless ?play=1. */
export const PLAY = (q.get('play') === '1' || !navigator.webdriver) && !matchMedia('(prefers-reduced-motion: reduce)').matches;
if (PLAY) document.documentElement.classList.add('c-play');

/* ---------- icons: the app's own glyphs plus a few drawn here in the same hand (24 grid, 2 px, round) ---------- */
const EXTRA = `
<symbol id="x-menu" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4.5 7h15M4.5 12h15M4.5 17h9"/></symbol>
<symbol id="x-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9.5 6l6 6-6 6"/></symbol>
<symbol id="x-chev-down" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9.5l6 6 6-6"/></symbol>
<symbol id="x-plus" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5.5v13M5.5 12h13"/></symbol>
<symbol id="x-minus" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5.5 12h13"/></symbol>
<symbol id="x-phone" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6.5" y="2.8" width="11" height="18.4" rx="3"/><path d="M10.5 17.5h3"/></symbol>
<symbol id="x-key" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="12" r="4"/><path d="M12 12h8.5M17.5 12v3M20.5 12v2.2"/></symbol>
<symbol id="x-out" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 4.5H7a2.5 2.5 0 0 0-2.5 2.5v10A2.5 2.5 0 0 0 7 19.5h3"/><path d="M14.5 8l4 4-4 4M18.5 12H9.5"/></symbol>
<symbol id="x-clock" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/></symbol>
<symbol id="x-work" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="7.5" width="17" height="12" rx="3"/><path d="M9 7.5V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1.5M3.5 12.5h17"/></symbol>
<symbol id="x-people" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.2"/><path d="M3.5 19.5c.6-3.2 2.7-5 5.5-5s4.9 1.8 5.5 5"/><circle cx="16.8" cy="9" r="2.5"/><path d="M15.8 14.2c2.4.1 4 1.6 4.7 4.3"/></symbol>
<symbol id="x-park" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20.5v-6"/><path d="M12 3.5c3.3 0 6 2.8 6 6.2 0 2.7-2.2 4.8-6 4.8s-6-2.1-6-4.8c0-3.4 2.7-6.2 6-6.2Z"/></symbol>
<symbol id="x-street" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3.5L5 20.5M16 3.5l3 17M12 5v2.5M12 11v2.5M12 17v2.5"/></symbol>
<symbol id="x-museum" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 9L12 4l8.5 5M5.5 10v7.5M9.8 10v7.5M14.2 10v7.5M18.5 10v7.5M3.5 20h17"/></symbol>
<symbol id="x-weave" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 8.5h4M10 8.5h4M16.5 8.5h4M3.5 15.5h4M10 15.5h4M16.5 15.5h4M8.5 4v16M15.5 4v16"/></symbol>
`;
let spriteAdded = false;
function ensureSprite() {
  if (spriteAdded) return;
  spriteAdded = true;
  const holder = document.createElement('div');
  holder.innerHTML = spriteRaw.replace('</svg>', `${EXTRA}</svg>`);
  document.body.prepend(holder.firstElementChild!);
}

export function Icon({ id, size = 24, className }: { id: string; size?: number; className?: string }) {
  ensureSprite();
  return (
    <svg className={`c-ico ${className ?? ''}`} width={size} height={size} aria-hidden="true" focusable="false">
      <use href={`#${id}`} />
    </svg>
  );
}

/** An icon pressed into a small well in the sand: the tactile icon style of this direction. */
export function Well({ id, tone, size = 40 }: { id: string; tone?: 'fits' | 'blocked' | 'unknown' | 'luyang' | 'deep'; size?: number }) {
  return (
    <span className={`c-well ${tone ? `c-well--${tone}` : ''}`} style={{ width: size, height: size }}>
      <Icon id={id} size={Math.round(size * 0.55)} />
    </span>
  );
}

/* ---------- the turtle (existing matte renders and CSS sprite loops; never on the map) ---------- */
const files = import.meta.glob('../../../../src/ui/mascot/*.{avif,webp,png}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const file = (name: string) => files[`../../../../src/ui/mascot/${name}`];
const theme = () => (isDark() ? 'dark' : 'light');

export function Turtle({ pose = 'rest', size = 120, loop }: { pose?: 'rest' | 'heading'; size?: number; loop?: 'breathe' | 'blink' }) {
  const px = size <= 64 ? 64 : size <= 128 ? 128 : 256;
  const px2 = Math.min(px * 2, pose === 'rest' ? 256 : 512);
  const t = theme();
  const still = (
    <picture>
      <source type="image/avif" srcSet={`${file(`pawikan-${pose}-${t}-${px}.avif`)} 1x, ${file(`pawikan-${pose}-${t}-${px2}.avif`)} 2x`} />
      <img src={file(`pawikan-${pose}-${t}-${px}.webp`)} width={size} height={size} alt="" decoding="async" />
    </picture>
  );
  if (!loop || !PLAY) return <span className="c-turtle" style={{ width: size, height: size }}>{still}</span>;
  const frames = loop === 'breathe' ? 12 : 4;
  return (
    <span className="c-turtle" style={{ width: size, height: size }}>
      <span className="c-turtle__loop" style={{ ['--frames' as string]: frames, ['--size' as string]: `${size}px` }}>
        <img src={file(`pawikan-${loop}-${t}-sprite.avif`)} width={size * frames} height={size} alt="" className={`c-loop c-loop--${loop}`} />
      </span>
    </span>
  );
}

/* ---------- the habi strip: one cell per 50 m of a walk, woven / bare / report ---------- */
export function HabiStrip({ cells, label, size = 'm' }: { cells: string; label?: string; size?: 's' | 'm' }) {
  return (
    <span className={`c-habi c-habi--${size}`} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      {[...cells].map((c, i) => (
        <i key={i} className={c === 'w' ? 'is-woven' : c === 'r' ? 'is-report' : 'is-bare'} />
      ))}
    </span>
  );
}

/* ---------- logo: the heading turtle, the wordmark in Figtree, a five-cell habi strip under it ---------- */
export function Wordmark({ size = 'm', tagline = false }: { size?: 's' | 'm' | 'l'; tagline?: boolean }) {
  const mark = size === 'l' ? 56 : size === 'm' ? 40 : 30;
  return (
    <span className={`c-logo c-logo--${size}`}>
      <Turtle pose="heading" size={mark} />
      <span className="c-logo__type">
        <span className="c-logo__word">landas</span>
        <HabiStrip cells="wwbww" size="s" />
        {tagline && <span className="c-logo__tag">Find a way that fits you</span>}
      </span>
    </span>
  );
}

/** "Partly checked": the habi strip again, as the icon for how well an area is checked (3 of 5 woven). */
export function CheckedGlyph({ level = 'partly' }: { level?: 'well' | 'partly' | 'few' }) {
  const cells = level === 'well' ? 'wwwww' : level === 'partly' ? 'wwbwb' : 'wbbbb';
  return <HabiStrip cells={cells} size="s" />;
}

/* ---------- status line: the profile first, then the area, then modes; one row ---------- */
export function StatusLine({ night = false, active, meaning = false, stack = false, nightChip = true }: { night?: boolean; active?: 'checked'; meaning?: boolean; stack?: boolean; nightChip?: boolean }) {
  return (
    <div className={`c-status ${stack ? 'c-status--stack' : ''}`} role="group" aria-label="Your map right now">
      <div className="c-status__row">
        <button className="c-chip c-chip--profile" aria-label="Your needs: wheelchair, no steps and gentle slopes. Change">
          <Icon id="i-profile-wheelchair" size={22} />
          <span className="c-chip__words"><b>Wheelchair</b><span className="c-chip__more">{stack ? 'No steps, gentle slopes' : ' · no steps, gentle slopes'}</span></span>
          {!stack && <Icon id="x-chev-down" size={18} className="c-chip__chev" />}
        </button>
        <button className={`c-chip ${active === 'checked' ? 'is-on' : ''}`} aria-label="Makati, partly checked. What this means">
          <CheckedGlyph />
          {stack ? <span className="c-chip__words"><b>Makati</b><span className="c-chip__more">Partly checked</span></span> : <span>Makati · Partly checked</span>}
        </button>
        {night && nightChip && (
          <button className="c-chip c-chip--night" aria-label="Ligtas night walking is on. What this means">
            <Icon id="i-mode-night" size={20} />
            {stack ? <span className="c-chip__words"><b>Ligtas</b><span className="c-chip__more">On</span></span> : <span>Ligtas on</span>}
          </button>
        )}
      </div>
      {meaning && (
        <p className="c-status__meaning">
          {night ? 'Ligtas is on: after dark, routes prefer streets with lights.' : 'Some streets here are not checked yet. Routes say so.'}
        </p>
      )}
    </div>
  );
}

/* ---------- map frame ---------- */
export type Pin = { at: [number, number]; icon: string; label: string; kind?: 'start' | 'end' | 'result' | 'me' };

export function HabiMap({ center, zoom, routes = [], pins = [] }: {
  center: [number, number]; zoom: number; routes?: Route[]; pins?: Pin[];
}) {
  const gate = useRef<HTMLDivElement>(null);
  const onReady = (map: MapLibreMap) => {
    if (routes.length) {
      drawRoutes(map, routes);
      if (PLAY) revealRoute(map, routes.find((r) => r.selected)?.id);
    }
    for (const p of pins) {
      const el = document.createElement('div');
      el.className = `c-pin c-pin--${p.kind ?? 'result'}`;
      el.setAttribute('aria-hidden', 'true');
      el.innerHTML = p.kind === 'me'
        ? '<span class="c-pin__head"></span>'
        : `<span class="c-pin__head"><svg width="18" height="18"><use href="#${p.icon}"/></svg></span><span class="c-pin__label">${p.label}</span>`;
      new Marker({ element: el, anchor: p.kind === 'me' ? 'center' : 'bottom' }).setLngLat(p.at).addTo(map);
    }
    // The one orienting move: the camera settles onto the place (no overshoot). Static for screenshots.
    if (PLAY) map.easeTo({ center, zoom, duration: 1400, easing: (t) => 1 - Math.pow(1 - t, 3) });
    // Hold screenshots until the added routes and every tile have drawn (the gate below counts as a map).
    const t0 = performance.now();
    const poll = setInterval(() => {
      const drawn = map.querySourceFeatures('basemap', { sourceLayer: 'earth' }).length > 0
        && map.querySourceFeatures('pedestrian', { sourceLayer: 'ways' }).length > 0;
      if ((drawn && map.areTilesLoaded() && map.loaded()) || performance.now() - t0 > 25000) {
        clearInterval(poll);
        setTimeout(() => gate.current?.setAttribute('data-ready', 'true'), 400);
      }
    }, 250);
  };
  return (
    <div className="c-map" aria-label="Map. Use arrow keys to move, plus and minus to zoom." tabIndex={0}>
      <div ref={gate} className="maplibregl-map c-gate" hidden />
      <LabMap style={habiStyle} center={center} zoom={PLAY ? zoom - 0.7 : zoom} fitState={WHEELCHAIR_FIT} onReady={onReady} />
    </div>
  );
}

/** The chosen route draws in once, from start to end, so the eye follows the walk (skipped under reduced motion). */
function revealRoute(map: MapLibreMap, id?: string) {
  if (!id) return;
  const color = getComputedStyle(document.documentElement).getPropertyValue('--route').trim();
  const layers = [`route-${id}`, `route-${id}-casing`, `route-${id}-shadow`];
  const t0 = performance.now() + 250;
  const dur = 1100;
  const step = (now: number) => {
    const k = Math.min(1, Math.max(0, (now - t0) / dur));
    const e = 1 - Math.pow(1 - k, 3);
    for (const l of layers) {
      if (!map.getLayer(l)) continue;
      const c = l.endsWith('casing') ? getComputedStyle(document.documentElement).getPropertyValue('--route-casing').trim() : l.endsWith('shadow') ? 'rgba(40,52,46,.3)' : color;
      map.setPaintProperty(l, 'line-gradient', ['step', ['line-progress'], c, Math.max(0.0001, e), 'rgba(0,0,0,0)']);
    }
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/* ---------- map controls (zoom and locate may be icon-only: universally known; layers carries a word) ---------- */
export function MapControls({ zoom = false }: { zoom?: boolean }) {
  return (
    <div className="c-mapctl">
      <button className="c-mapbtn c-mapbtn--word"><Icon id="i-layers" size={22} /><span>Layers</span></button>
      <button className="c-mapbtn" aria-label="Show where I am"><Icon id="i-locate" size={24} /></button>
      {zoom && (
        <span className="c-mapzoom">
          <button className="c-mapbtn" aria-label="Zoom in"><Icon id="x-plus" size={22} /></button>
          <button className="c-mapbtn" aria-label="Zoom out"><Icon id="x-minus" size={22} /></button>
        </span>
      )}
      <a className="c-credit" href="#credits">© OpenStreetMap</a>
    </div>
  );
}

/** Desktop shell: the sand panel on the left, the map laid in as a soft tile on the right. Phone: map full-bleed. */
export function Shell({ panel, map, phoneTop, phoneSheet, sheetClass = '', footer }: {
  panel: ReactNode; map: ReactNode; phoneTop?: ReactNode; phoneSheet: ReactNode; sheetClass?: string; footer?: ReactNode;
}) {
  const wide = useWide();
  return (
    <div className="c-app">
      {wide ? (
        <>
          <aside className="c-panel" aria-label="Plan">
            <div className="c-panel__body">{panel}</div>
            {footer ?? <YouRow />}
          </aside>
          <main className="c-stage">{map}</main>
        </>
      ) : (
        <main className="c-phone">
          {map}
          {phoneTop}
          <section className={`c-sheet ${sheetClass}`} aria-label="Sheet">
            <span className="c-sheet__grab" aria-hidden="true" />
            {phoneSheet}
          </section>
        </main>
      )}
    </div>
  );
}

export function YouRow() {
  return (
    <button className="c-you-row">
      <Well id="x-menu" size={40} />
      <span className="c-you-row__text"><b>You</b><span>Your needs, downloads, settings and account</span></span>
      <Icon id="x-chev" size={20} />
    </button>
  );
}

export function useWide() {
  return innerWidth >= 1024;
}

/** Stagger index for tiles that settle into place. */
export function settle(i: number) {
  return { ['--i' as string]: i } as CSSProperties;
}
