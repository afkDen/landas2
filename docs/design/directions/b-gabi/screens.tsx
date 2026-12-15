/**
 * Gabi (night line): the five prototype screens. No theme param = the night look (home ground); ?theme=light = the
 * daylight pairing. Add &motion=1 on the route screen to play the signature move (the route drawing itself).
 */
import '@fontsource-variable/bricolage-grotesque/wght.css';
import './gabi.css';
import { Marker, type GeoJSONSource, type Map as MLMap } from 'maplibre-gl';
import { useState } from 'react';
import { LabMap } from '../../lab/LabMap';
import {
  PROTO_FIT, addRouteLayers, boundsOf, drawIn, gabiStyle, holdReady, lengthOf, meters, motionOn, showMe, theme, type Run,
} from './map';
import { I, LegendSample, Lockup, StatusLine, Strip, Turtle } from './ui';

if (!document.documentElement.dataset.theme) document.documentElement.dataset.theme = 'dark';

const isDesk = () => window.innerWidth >= 1024;
const ME: [number, number] = [121.0247, 14.5541];
const TRIANGLE: [number, number] = [121.02392, 14.55565];
const MRT_AYALA: [number, number] = [121.0279, 14.5492];
const mins = (to: [number, number]) => Math.max(1, Math.round((meters(ME, to) * 1.3) / 1.1 / 60));
const dist = (to: [number, number]) => { const m = Math.round((meters(ME, to) * 1.3) / 10) * 10; return m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${m} m`; };

function marker(map: MLMap, at: [number, number], html: string, anchor: 'center' | 'bottom' | 'left' | 'right' | 'top' = 'center', offset: [number, number] = [0, 0]) {
  const el = document.createElement('div'); el.innerHTML = html;
  return new Marker({ element: el.firstElementChild as HTMLElement, anchor, offset }).setLngLat(at).addTo(map);
}

function Frame({ children, center, zoom, onReady, mapLeft }: { children: React.ReactNode; center: [number, number]; zoom: number; onReady?: (m: MLMap) => void; mapLeft?: number }) {
  return (
    <div className={`g-app${isDesk() ? ' g-desk' : ''}`}>
      <LabMap style={gabiStyle} center={center} zoom={zoom} fitState={PROTO_FIT} onReady={onReady} style_={{ left: mapLeft ?? (isDesk() ? 480 : 0) }} />
      {children}
    </div>
  );
}

const Osm = ({ style }: { style: React.CSSProperties }) => <a className="g-osm" href="#credits" style={style}>© OpenStreetMap</a>;

function DeskCtrls() {
  return (
    <>
      <div className="g-ctrls" style={{ bottom: 56 }}>
        <button className="g-ctrl" type="button"><I n="layers" />Map</button>
        <button className="g-ctrl icon" type="button" aria-label="Zoom in"><span style={{ fontSize: 26, fontWeight: 500 }}>+</span></button>
        <button className="g-ctrl icon" type="button" aria-label="Zoom out"><span style={{ fontSize: 26, fontWeight: 500 }}>−</span></button>
        <button className="g-ctrl icon" type="button" aria-label="Show where I am"><I n="locate" /></button>
      </div>
      <button className="g-mapkey" type="button" style={{ left: 480 + 16, bottom: 16 }}><I n="lines" />What the lines mean</button>
      <Osm style={{ right: 12, bottom: 14 }} />
    </>
  );
}

function PanelHead() {
  return (
    <div className="g-panel-head">
      <Lockup />
      <button className="g-you" type="button" style={{ boxShadow: 'none', background: 'var(--surface-2)', paddingLeft: 14 }}><I n="menu" />You</button>
    </div>
  );
}

function Meaning() {
  return theme() === 'dark'
    ? <p className="g-meaning"><b>Lit streets glow amber.</b> Ligtas prefers them tonight.</p>
    : <p className="g-meaning"><b>Partly checked:</b> some streets here are not checked yet. Routes say so.</p>;
}

// ---------------------------------------------------------------- home

const PLACES = [
  { icon: 'home' as const, name: 'Home', sub: 'Legazpi Village', at: [121.0185, 14.5565] as [number, number] },
  { icon: 'work' as const, name: 'Work', sub: 'One Ayala, EDSA side', at: [121.0279, 14.5505] as [number, number] },
  { icon: 'train' as const, name: 'Ayala Station', sub: 'Recent', line: true, at: MRT_AYALA },
];

function Board() {
  return (
    <ul className="g-board">
      {PLACES.map((p) => (
        <li key={p.name}>
          <a className="g-row" href="#place">
            <span className="g-badge"><I n={p.icon} /></span>
            <span><span className="g-row-name">{p.name}{p.line && <span className="g-line"><i style={{ background: '#3f7fe0' }} />MRT-3</span>}</span><span className="g-row-sub" style={{ display: 'block' }}>{p.sub}</span></span>
            <span className="g-mins"><b>{mins(p.at)}</b><span>min walk</span></span>
          </a>
        </li>
      ))}
    </ul>
  );
}

function Home() {
  const desk = isDesk(); const dark = theme() === 'dark';
  const ready = (m: MLMap) => holdReady(m, () => showMe(m, ME));
  if (desk) {
    return (
      <Frame center={[121.0262, 14.5527]} zoom={16.25} onReady={ready}>
        <aside className="g-panel" aria-label="Plan a walk">
          <PanelHead />
          <div className="g-panel-body">
            <StatusLine night={dark} />
            <div style={{ marginTop: 8 }}><Meaning /></div>
            <div style={{ marginTop: 12 }}><button className="g-ask" type="button"><I n="search" />Where are you going?</button></div>
            <div className="g-sec"><h2 className="g-h2">Your places</h2><a className="g-quiet g-btn" href="#saved">Edit</a></div>
            <Board />
            <a className="g-row" href="#someone" style={{ borderBottom: 0, borderTop: '1px solid var(--line)' }}>
              <span className="g-badge"><I n="people" /></span>
              <span><span className="g-row-name">Plan for someone else</span><span className="g-row-sub" style={{ display: 'block' }}>Set it up here, send it to their phone.</span></span>
              <I n="chev" />
            </a>
            <div className="g-sec"><h2 className="g-h2">Near you today</h2></div>
            <div className="g-note"><span style={{ color: 'var(--fits-ink)' }}><I n="check" /></span><p>The elevator at Ayala Station is working.<small>Checked by riders this morning.</small></p></div>
            <div className="g-note"><span style={{ color: 'var(--lamp)' }}><I n="warn" /></span><p>Sidewalk blocked on Dela Rosa Street.<small>Routes go around it.</small></p></div>
            <div className="g-rest" style={{ marginTop: 10 }}>
              <Turtle small />
              <p>{dark ? <><b>Walking home late?</b>Lit streets glow amber on the map. Ligtas plans along them.</> : <><b>Plan it the night before.</b>Pick a place, then send the route to your phone.</>}</p>
            </div>
          </div>
        </aside>
        <DeskCtrls />
      </Frame>
    );
  }
  return (
    <Frame center={[121.0252, 14.5515]} zoom={15.7} onReady={ready}>
      <div className="g-top">
        <div className="g-toprow">
          <button className="g-you" type="button" aria-label="You: menu, settings and account"><Lockup /><span className="g-you-menu"><I n="menu" size="sm" />You</span></button>
        </div>
        <StatusLine night={dark} compact />
        <Meaning />
      </div>
      <div className="g-ctrls" style={{ bottom: 392 }}>
        <button className="g-ctrl" type="button"><I n="layers" />Map</button>
        <button className="g-ctrl icon" type="button" aria-label="Show where I am"><I n="locate" /></button>
      </div>
      <Osm style={{ left: 12, bottom: 394 }} />
      <section className="g-sheet" aria-label="Where are you going?">
        <div className="g-grab" />
        <button className="g-ask" type="button"><I n="search" />Where are you going?</button>
        <div className="g-sec" style={{ marginTop: 16 }}><h2 className="g-h2">Your places</h2><a className="g-quiet g-btn" href="#saved">Edit</a></div>
        <Board />
      </section>
    </Frame>
  );
}

// ---------------------------------------------------------------- search

const RESULTS = [
  { icon: 'train' as const, name: 'Ayala Station', chip: ['MRT-3', '#3f7fe0'], sub: 'Train station on EDSA', at: MRT_AYALA },
  { icon: 'bus' as const, name: 'Ayala bus stop', chip: ['Carousel', '#c2185b'], sub: 'EDSA Carousel, at One Ayala', at: [121.02817, 14.55028] as [number, number] },
  { icon: 'street' as const, name: 'Ayala Avenue', sub: 'Street in Makati', at: [121.0255, 14.5532] as [number, number] },
  { icon: 'museum' as const, name: 'Ayala Museum', sub: 'Museum on Makati Avenue', at: [121.0233, 14.5533] as [number, number] },
  { icon: 'park' as const, name: 'Ayala Triangle Gardens', sub: 'Park on Ayala Avenue', at: TRIANGLE },
  { icon: 'shop' as const, name: 'One Ayala', sub: 'Mall and bus terminal', at: [121.02793, 14.55047] as [number, number] },
];

function Results() {
  return (
    <ul className="g-board" aria-label="6 places match Ayala">
      {RESULTS.map((r) => (
        <li key={r.name}>
          <a className="g-row" href="#place">
            <span className="g-badge"><I n={r.icon} /></span>
            <span><span className="g-row-name"><Hl text={r.name} />{r.chip && <span className="g-line"><i style={{ background: r.chip[1] }} />{r.chip[0]}</span>}</span><span className="g-row-sub" style={{ display: 'block' }}>{r.sub}</span></span>
            <span className="g-mins dist"><b>{dist(r.at)}</b><span>{mins(r.at)} min walk</span></span>
          </a>
        </li>
      ))}
    </ul>
  );
}
const Hl = ({ text }: { text: string }) => { const i = text.indexOf('Ayala'); return i < 0 ? <>{text}</> : <>{text.slice(0, i)}<mark style={{ background: 'none', color: 'var(--fits-ink)' }}>Ayala</mark>{text.slice(i + 5)}</>; };

function SearchField() {
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
      <label style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 12, minHeight: 60, padding: '0 16px', borderRadius: 16, background: 'var(--surface-2)', boxShadow: 'inset 0 0 0 2px var(--fits)' }}>
        <I n="search" />
        <span className="g-sr" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>Where are you going?</span>
        <input defaultValue="Ayala" style={{ flex: 1, minWidth: 0, border: 0, background: 'transparent', color: 'var(--ink)', font: '700 20px var(--font-read)', outline: 'none', caretColor: 'var(--fits)' }} />
        <button type="button" aria-label="Clear" style={{ border: 0, background: 'var(--surface-3)', borderRadius: 10, width: 36, height: 36, display: 'grid', placeItems: 'center', cursor: 'pointer' }}><I n="close" size="sm" /></button>
      </label>
      {!isDesk() && <button className="g-close" type="button">Cancel</button>}
    </div>
  );
}

function pins(m: MLMap) {
  showMe(m, ME);
  RESULTS.forEach((r, i) => marker(m, r.at, `<div class="g-mk-res"><i class="g-mk-stn" style="width:16px;height:16px;background:var(--surface);box-shadow:inset 0 0 0 4px var(--fits),0 0 0 2.5px var(--surface)"></i><span>${r.name}</span></div>`, 'left', [-7, 0]).getElement().style.zIndex = String(10 - i));
}

function Search() {
  const desk = isDesk();
  const ready = (m: MLMap) => holdReady(m, () => pins(m));
  if (desk) {
    return (
      <Frame center={[121.0262, 14.5524]} zoom={16.1} onReady={ready}>
        <aside className="g-panel" aria-label="Search">
          <PanelHead />
          <div className="g-panel-body">
            <SearchField />
            <p className="g-sub" style={{ margin: '14px 4px 4px' }}>Stations first, then places near you.</p>
            <Results />
            <div className="g-sec"><h2 className="g-h2">Your recent places</h2></div>
            <ul className="g-board">
              {[{ n: 'Greenbelt 5', sub: 'Mall in Makati', at: [121.0218, 14.5532] as [number, number], i: 'shop' as const }, { n: 'Makati Medical Center', sub: 'Hospital on Amorsolo Street', at: [121.0145, 14.5591] as [number, number], i: 'heart' as const }].map((r) => (
                <li key={r.n}><a className="g-row" href="#place"><span className="g-badge"><I n={r.i} /></span><span><span className="g-row-name">{r.n}</span><span className="g-row-sub" style={{ display: 'block' }}>{r.sub}</span></span><span className="g-mins dist"><b>{dist(r.at)}</b><span>{mins(r.at)} min walk</span></span></a></li>
              ))}
            </ul>
            <div className="g-rest" style={{ marginTop: 12 }}>
              <Turtle small />
              <p><b>Not in the list?</b>Try a street name, or a place near where you are going.</p>
            </div>
          </div>
        </aside>
        <DeskCtrls />
      </Frame>
    );
  }
  return (
    <Frame center={[121.0258, 14.5457]} zoom={15} onReady={ready}>
      <section className="g-sheet" aria-label="Search" style={{ top: 168 }}>
        <div className="g-grab" />
        <SearchField />
        <p className="g-sub" style={{ margin: '12px 4px 0' }}>Stations first, then places near you.</p>
        <div className="g-scroll"><Results /></div>
      </section>
    </Frame>
  );
}

// ---------------------------------------------------------------- route

type R = { name: string; why: string; runs: Run[]; label: string; coords: Array<[number, number]>; meters: number; minutes: number };

/** Three routes along real streets; the runs say which parts are checked, and which are lit (night) or covered (day). */
const HAND: Record<string, Array<[number, number]>> = {
  easiest: [[121.023922, 14.555648], [121.024147, 14.555212], [121.024353, 14.554804], [121.025103, 14.55426], [121.02604, 14.55358], [121.026977, 14.552854], [121.027802, 14.551902], [121.027896, 14.551403], [121.028055, 14.550586], [121.027971, 14.549815], [121.027886, 14.549198]],
  second: [[121.023936, 14.555666], [121.024165, 14.555183], [121.024408, 14.554791], [121.024246, 14.554033], [121.024745, 14.553511], [121.025757, 14.552466], [121.026567, 14.551421], [121.027107, 14.550637], [121.027512, 14.549853], [121.02789, 14.549135]],
  short: [[121.023922, 14.555648], [121.024147, 14.555212], [121.024353, 14.554804], [121.025103, 14.55426], [121.02604, 14.55358], [121.026649, 14.553081], [121.026837, 14.552401], [121.027118, 14.551584], [121.027446, 14.550768], [121.027727, 14.549951], [121.027886, 14.549198]],
};

function planRoutes(): R[] {
  const dark = theme() === 'dark';
  const pace = 1.0; // metres a second, an unhurried wheelchair pace
  // Walking distance along the sidewalks is longer than the drawn line (crossings, ramps); each route says how much.
  const mk = (name: string, coords: Array<[number, number]>, runs: Run[], why: string, detour: number): R => {
    const m = lengthOf(coords) * detour;
    return { name, coords, runs, why, meters: m, minutes: Math.round(m / pace / 60), label: `${name}. ${why}` };
  };
  return [
    mk('Easiest', HAND.easiest,
      [{ share: 0.42, state: 'fits', mark: true }, { share: 0.1, state: 'unknown', mark: dark }, { share: 0.48, state: 'fits', mark: true }],
      dark ? 'No steps. Lit almost all the way.' : 'No steps. Covered walkways most of the way.', 1.08),
    mk(dark ? 'Best lit' : 'Most shade', HAND.second,
      [{ share: 0.2, state: 'fits', mark: true }, { share: 0.28, state: 'unknown', mark: true }, { share: 0.52, state: 'fits', mark: true }],
      dark ? 'Lights all the way. Parts not checked.' : 'Through Ayala Center, mostly in shade.', 1.16),
    mk('Shortest', HAND.short,
      [{ share: 0.25, state: 'fits', mark: true }, { share: 0.4, state: 'unknown', mark: false }, { share: 0.35, state: 'fits', mark: true }],
      'Shorter. Parts not checked yet.', 0.92),
  ];
}

function RouteCards({ routes, desk }: { routes: R[]; desk: boolean }) {
  const dark = theme() === 'dark';
  if (!routes.length) return <p className="g-sub">Finding ways that fit you…</p>;
  return (
    <div className="g-routes" role="radiogroup" aria-label="Ways to walk there">
      {routes.map((r, i) => (
        <button key={r.name} className={`g-card${i === 0 ? ' is-on' : ''}`} role="radio" aria-checked={i === 0} type="button">
          <span className="g-card-name">{i === 0 && <span className="g-tick"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg></span>}{r.name}</span>
          <span className="g-card-time"><b>{r.minutes}</b><small>min</small><span className="g-num">{(Math.round(r.meters / 10) * 10).toLocaleString('en')} m</span></span>
          <span className="g-card-meta">{r.why}</span>
          {(i === 0 || desk) && <Strip runs={r.runs} to="Ayala Station" label={r.label} />}
          {i === 0 && (
            <span className="g-strip-key">
              <span><i className="g-k fits" />Checked</span>
              <span><i className="g-k unknown" />Not checked yet</span>
              <span><i className="g-k lamp" />{dark ? 'Lit' : 'Shade'}</span>
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

function Route() {
  const desk = isDesk(); const dark = theme() === 'dark';
  const [routes, setRoutes] = useState<R[]>([]);
  const sheetH = 540;
  const ready = (m: MLMap) => holdReady(m, async () => {
    const rs = planRoutes();
    setRoutes(rs);
    if (!rs.length) return;
    [...rs].reverse().forEach((r, idx) => addRouteLayers(m, `route-${rs.length - 1 - idx}`, r.coords, idx === rs.length - 1));
    const b = boundsOf(rs.map((r) => r.coords));
    if (desk) m.jumpTo({ center: [121.02698, 14.5524], zoom: 16.2 });
    else m.fitBounds(b, { padding: { top: 84, bottom: sheetH + 30, left: 40, right: 40 }, duration: 0, maxZoom: 16.6 });
    marker(m, TRIANGLE, '<div class="g-mk-dot" aria-hidden="true"></div>');
    marker(m, MRT_AYALA, '<div class="g-mk-stn" aria-hidden="true"></div>');
    marker(m, MRT_AYALA, '<div class="g-mk-label">Ayala Station</div>', 'left', [16, 0]);
    // Name tags on the routes, placed a third of the way along each so they do not stack.
    rs.forEach((r, i) => {
      const c = r.coords[Math.floor(r.coords.length * (0.32 + i * 0.16))];
      marker(m, c, `<div class="g-mk-label ${i === 0 ? 'on' : 'alt'}">${r.name}<span class="g-num">${r.minutes} min</span></div>`, i === 1 && desk ? 'right' : 'left', [i === 1 && desk ? -12 : 12, 0]);
    });
    if (motionOn() && rs[0]) {
      // Recording mode: hold the drawn state back, then play the signature move on request.
      const g = (id: string) => m.getSource(id) as GeoJSONSource;
      const tags = [...m.getContainer().querySelectorAll<HTMLElement>('.g-mk-label')];
      const alts = rs.slice(1).map((_, i) => `route-${i + 1}`);
      const reset = () => {
        g('route-0').setData({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [rs[0].coords[0], rs[0].coords[0]] } });
        for (const a of alts) for (const l of ['casing', 'core']) m.setPaintProperty(`${a}-${l}`, 'line-opacity', 0);
        tags.forEach((t) => { t.style.transition = 'opacity 280ms cubic-bezier(.22,1,.36,1)'; t.style.opacity = '0'; });
      };
      reset();
      (window as unknown as { __gabiPlay?: () => Promise<void> }).__gabiPlay = async () => {
        const sheet = document.querySelector<HTMLElement>('.g-sheet, .g-panel');
        if (sheet) { sheet.style.animation = 'none'; void sheet.offsetWidth; sheet.style.animation = ''; }
        await new Promise((r) => setTimeout(r, 380));
        const head = marker(m, rs[0].coords[0], '<div class="g-mk-head"></div>');
        await drawIn(m, 'route-0', rs[0].coords, 1600, (c) => head.setLngLat(c));
        head.remove();
        tags[tags.length - 1 - (rs.length - 1)]?.style.setProperty('opacity', '1');
        for (const a of alts) for (const l of ['casing', 'core']) m.setPaintProperty(`${a}-${l}`, 'line-opacity', 0.9);
        await new Promise((r) => setTimeout(r, 240));
        tags.forEach((t) => (t.style.opacity = '1'));
      };
    }
  });
  const title = <div><h1 className="g-h1">To Ayala Station<span className="g-line" style={{ fontFamily: 'var(--font-read)' }}><i style={{ background: '#3f7fe0' }} />MRT-3</span></h1><p className="g-sub">From Ayala Triangle Gardens. Leaving now.</p></div>;
  const why = <button className="g-why" type="button"><span><I n="qmark" />Why this route?</span><I n="chevDown" size="sm" /></button>;
  if (desk) {
    return (
      <Frame center={[121.0259, 14.5524]} zoom={15.4} onReady={ready}>
        <aside className="g-panel" aria-label="Choose a route">
          <PanelHead />
          <div className="g-panel-body">
            <div className="g-fromto" style={{ display: 'grid', gridTemplateColumns: '24px 1fr', gap: '0 12px', alignItems: 'center', background: 'var(--surface-2)', borderRadius: 18, padding: '10px 16px' }}>
              <span className="g-mk-dot" style={{ width: 16, height: 16, margin: '0 auto' }} />
              <div style={{ minHeight: 52, display: 'flex', flexDirection: 'column', justifyContent: 'center', borderBottom: '1px solid var(--line)' }}><span style={{ fontSize: 14, color: 'var(--ink-2)' }}>From</span><b style={{ fontSize: 18 }}>Ayala Triangle Gardens</b></div>
              <span style={{ width: 3, height: 18, background: 'var(--fits)', margin: '-26px auto 0', gridRow: 2, borderRadius: 2, alignSelf: 'start' }} />
              <div style={{ minHeight: 52, display: 'flex', flexDirection: 'column', justifyContent: 'center', gridRow: 2, gridColumn: 2 }}><span style={{ fontSize: 14, color: 'var(--ink-2)' }}>To</span><b style={{ fontSize: 18 }}>Ayala Station <span className="g-line"><i style={{ background: '#3f7fe0' }} />MRT-3</span></b></div>
              <span className="g-mk-stn" style={{ width: 18, height: 18, margin: '0 auto', gridRow: 2, gridColumn: 1, boxShadow: 'inset 0 0 0 4.5px var(--fits)' }} />
            </div>
            <div style={{ display: 'flex', gap: 8, margin: '12px 0 16px' }}>
              <button className="g-btn g-chipbtn" type="button"><I n="star" size="sm" />Leave now<I n="chevDown" size="sm" /></button>
              <button className="g-btn g-chipbtn" type="button"><I n="wheel" size="sm" />Wheelchair</button>
            </div>
            <h2 className="g-h2" style={{ marginBottom: 10 }}>{routes.length || 3} ways that fit you</h2>
            <RouteCards routes={routes} desk />
            {why}
          </div>
          <div className="g-panel-foot" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
            <button className="g-btn g-primary" type="button"><I n="phone" />Send to my phone</button>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <button className="g-btn g-quiet" type="button">Save</button>
              <button className="g-btn g-quiet" type="button">Download this area</button>
              <button className="g-btn g-quiet" type="button">Share with Hatid</button>
            </div>
          </div>
        </aside>
        <DeskCtrls />
      </Frame>
    );
  }
  return (
    <Frame center={[121.0259, 14.5524]} zoom={15} onReady={ready}>
      <div className="g-top" style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <button className="g-you" type="button" style={{ paddingLeft: 12 }}><I n="back" />Back</button>
        <button className="g-st" type="button" style={{ minHeight: 52 }}><I n="wheel" />Wheelchair</button>
      </div>
      <section className="g-sheet" aria-label="Choose a route" style={{ height: sheetH }}>
        <div className="g-grab" />
        <div className="g-sheet-head">{title}</div>
        <div className="g-scroll" style={{ marginTop: 12 }}><RouteCards routes={routes} desk={false} />{why}</div>
        <div className="g-pin"><button className="g-btn g-primary" type="button">Start walking</button></div>
      </section>
    </Frame>
  );
}

// ---------------------------------------------------------------- status sheet

function StatusBody() {
  const dark = theme() === 'dark';
  return (
    <>
      <div className="g-stat">
        <span className="g-badge" style={{ background: 'var(--fits-soft)', color: 'var(--fits-ink)' }}><I n="wheel" /></span>
        <span className="g-stat-title">Wheelchair</span>
        <p>Routes with no steps and gentle slopes.</p>
        <button className="g-btn g-secondary" type="button">Change your needs</button>
      </div>
      <div className="g-stat">
        <span className="g-badge"><I n="half" /></span>
        <span className="g-stat-title">Makati: partly checked</span>
        <p>Some streets here are not checked yet. Routes say so.</p>
        <a className="g-btn g-quiet" href="#help" style={{ paddingLeft: 0 }}>Help check streets</a>
      </div>
      <div className="g-stat">
        <span className="g-badge" style={dark ? { background: 'var(--lamp-soft)', color: 'var(--lamp)' } : undefined}><I n={dark ? 'lamp' : 'moon'} /></span>
        <span className="g-stat-title">Ligtas (night walking)<em className={dark ? 'on' : ''}>{dark ? 'On' : 'Off until dark'}</em></span>
        <p>{dark ? 'Routes prefer streets with lights. It turned on at sunset.' : 'After dark, routes will prefer streets with lights.'}</p>
        <button className="g-btn g-secondary" type="button">{dark ? 'Turn off for now' : 'Turn on now'}</button>
      </div>
      <div className="g-stat">
        <span className="g-badge"><I n="rain" /></span>
        <span className="g-stat-title">Rain mode<em>Off</em></span>
        <p>When on, routes prefer covered paths and avoid underpasses.</p>
        <button className="g-btn g-secondary" type="button">Turn on</button>
      </div>
      <h2 className="g-h2" style={{ margin: '22px 0 6px' }}>What the lines mean</h2>
      <div className="g-legend">
        <div className="g-leg"><LegendSample kind="fits" /><div><b>Fits you</b><span>Known to suit your needs.</span></div></div>
        <div className="g-leg"><LegendSample kind="unknown" /><div><b>Not checked yet</b><span>We don't know enough yet. Routes say so.</span></div></div>
        <div className="g-leg"><LegendSample kind="blocked" /><div><b>Blocked for you</b><span>Something on it stops you, like steps.</span></div></div>
        <div className="g-leg"><LegendSample kind="lit" /><div><b>Lit at night</b><span>{dark ? 'A street with lights. Shown after dark.' : 'Shown after dark: streets with lights.'}</span></div></div>
      </div>
    </>
  );
}

function Status() {
  const desk = isDesk();
  const ready = (m: MLMap) => holdReady(m, () => showMe(m, ME));
  if (desk) {
    return (
      <Frame center={[121.0247, 14.5538]} zoom={16.9} onReady={ready}>
        <aside className="g-panel" aria-label="What the map is showing">
          <PanelHead />
          <div className="g-panel-body">
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, margin: '4px 0 6px' }}>
              <Turtle still="rest" size={72} />
              <div><h1 className="g-h1">What the map is showing</h1><p className="g-sub">Tap any line to change it.</p></div>
            </div>
            <StatusBody />
          </div>
          <div className="g-panel-foot"><button className="g-btn g-primary" type="button">Got it</button></div>
        </aside>
        <DeskCtrls />
      </Frame>
    );
  }
  return (
    <Frame center={[121.0247, 14.5552]} zoom={16.4} onReady={ready}>
      <section className="g-sheet" aria-label="What the map is showing" style={{ top: 96 }}>
        <div className="g-grab" />
        <div className="g-sheet-head">
          <div><h1 className="g-h1">What the map is showing</h1><p className="g-sub">Each line says what it means.</p></div>
          <button className="g-close" type="button"><I n="close" size="sm" />Close</button>
        </div>
        <div className="g-scroll"><StatusBody /></div>
        <div className="g-pin"><button className="g-btn g-primary" type="button">Got it</button></div>
      </section>
    </Frame>
  );
}

// ---------------------------------------------------------------- account

function Account() {
  const desk = isDesk();
  const main = (
    <div>
      {desk && <h1 className="g-hero" style={{ marginBottom: 8 }}>Your account</h1>}
      <p className="g-p" style={{ marginBottom: 24 }}>You are signed in on this phone. You can use LANDAS without an account. With one, your saved places reach all your phones.</p>
      <section className="g-safe" aria-labelledby="safe-h">
        <div className="g-safe-num">2<small>codes left</small></div>
        <div>
          <h2 className="g-h2" id="safe-h" style={{ fontSize: 24 }}>Get new recovery codes</h2>
          <p className="g-p" style={{ marginTop: 6 }}>If you lose this phone, a code lets you back in. You have only two left.</p>
        </div>
        <button className="g-btn g-primary" type="button"><I n="shield" />Keep your account safe</button>
      </section>
      <section className="g-block" style={{ marginTop: 16 }} aria-labelledby="signin-h">
        <h2 className="g-h2" id="signin-h" style={{ marginBottom: 8 }}>How you sign in</h2>
        <div className="g-line-row"><span className="g-badge"><I n="phone" /></span><div><b>This phone</b><p>Signs in with your screen lock.</p></div><span className="g-tag-ok"><I n="check" size="sm" />In use</span></div>
        <div className="g-line-row"><span className="g-badge"><I n="key" /></span><div><b>Recovery codes</b><p>Use one if you lose your phone.</p></div><span className="g-num" style={{ fontWeight: 800, fontSize: 20, color: 'var(--lamp-ink)' }}>2 left</span></div>
        <div className="g-line-row"><span className="g-badge"><I n="phone" /></span><div><b>Add another phone</b><p>Sign in there too, without a password.</p></div><button className="g-btn g-secondary" type="button">Add</button></div>
      </section>
      <section className="g-block" aria-labelledby="data-h">
        <h2 className="g-h2" id="data-h" style={{ marginBottom: 8 }}>Your data</h2>
        <div className="g-line-row"><span className="g-badge"><I n="download" /></span><div><b>Download my data</b><p>One file with your saved places, needs and reports.</p></div><button className="g-btn g-secondary" type="button">Download</button></div>
        <div className="g-line-row"><span className="g-badge"><I n="out" /></span><div><b>Sign out</b><p>Your downloaded maps stay on this phone.</p></div><button className="g-btn g-quiet" type="button">Sign out</button></div>
      </section>
      <p style={{ margin: '18px 4px 0' }}><a className="g-quiet" href="#more" style={{ color: 'var(--ink-2)', fontSize: 16 }}>More options: sign out everywhere, delete account</a></p>
    </div>
  );
  if (!desk) {
    return (
      <div className="g-acct">
        <div className="g-acct-top">
          <button className="g-you" type="button" style={{ paddingLeft: 10, boxShadow: 'none' }}><I n="back" />Map</button>
          <Lockup />
        </div>
        <div className="g-acct-wrap">
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 4 }}>
            <h1 className="g-hero">Your account</h1>
            <span style={{ marginLeft: 'auto' }}><Turtle still="rest" size={84} /></span>
          </div>
          {main}
        </div>
      </div>
    );
  }
  return (
    <div className="g-acct">
      <div className="g-acct-wrap">
        <aside className="g-acct-side">
          <Lockup big />
          <nav className="g-nav" aria-label="You">
            <a href="#map"><I n="back" />Back to the map</a>
            <a href="#acct" aria-current="page"><I n="user" />Your account</a>
            <a href="#needs"><I n="wheel" />Your needs</a>
            <a href="#saved"><I n="heart" />Saved places</a>
            <a href="#dl"><I n="download" />Downloaded areas</a>
            <a href="#settings"><I n="layers" />Display and sound</a>
          </nav>
          <div className="g-rest" style={{ background: 'var(--surface)' }}>
            <Turtle />
            <p><b>Your needs stay with you.</b>Your walking needs are kept on this phone, not on our servers.</p>
          </div>
        </aside>
        {main}
      </div>
    </div>
  );
}

export const meta = { name: 'Gabi (night line)', summary: 'Built for the walk home at night: a dark-first map where the walkable network glows like a transit line, with a full daylight pairing.' };

export const screens: Record<string, { title: string; render: () => JSX.Element }> = {
  home: { title: 'Map home', render: () => <Home /> },
  search: { title: 'Search', render: () => <Search /> },
  route: { title: 'Route choice', render: () => <Route /> },
  status: { title: 'Status sheet', render: () => <Status /> },
  account: { title: 'Account', render: () => <Account /> },
};
