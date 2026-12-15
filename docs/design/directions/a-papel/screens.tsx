/**
 * Papel (paper atlas): a calm printed city atlas for LANDAS. Five prototype screens over the real map.
 */
import '@fontsource-variable/fraunces';
import './papel.css';
import {
  AT, Icon, KeyLine, Lockup, MapControls, Pawikan, PapelMap, StatusLine, YouButton, isDesk, type MapPlan,
} from './parts';

export const meta = {
  name: 'Papel (paper atlas)',
  summary: 'A calm printed city atlas: paper and ink, one indigo for what fits you, a serif voice for titles.',
};

const desk = isDesk();

/* Phone: the map shows above the sheet; desktop: the map is the right-hand page. */
function frame(sheetPx: number, extra: Partial<MapPlan> = {}): MapPlan['padding'] {
  void extra;
  return desk ? { top: 110, bottom: 80, left: 80, right: 90 } : { top: 150, bottom: sheetPx + 24, left: 36, right: 64 };
}

/* ------------------------------------------------------------------ shared pieces */
function PhoneTop({ status = true, open = false }: { status?: boolean; open?: boolean }) {
  return (
    <div className="topbar only-phone">
      <div className="topbar__row">
        <span className="tab"><Lockup /></span>
        <YouButton />
      </div>
      {status && <StatusLine open={open} />}
    </div>
  );
}
function DeskMast() {
  return (
    <header className="mast only-desk">
      <Lockup tag />
      <YouButton />
    </header>
  );
}
function DeskStatus({ open = false, note }: { open?: boolean; note?: string }) {
  return (
    <div className="status-wrap only-desk">
      <StatusLine open={open} />
      {note && <p className="status__note">{note}</p>}
    </div>
  );
}

function Places() {
  return (
    <section className="sec" aria-labelledby="places-h">
      <div className="sec__h"><h2 id="places-h">Your places</h2><small>Walking times for you</small></div>
      <button className="row">
        <Icon n="home" className="row__ic" />
        <span><span className="row__name">Home</span><span className="row__sub">Bel-Air, near Jupiter Street</span></span>
        <span className="tt"><b>18<span>min</span></b><i>1.2 km</i></span>
      </button>
      <button className="row">
        <Icon n="work" className="row__ic" />
        <span><span className="row__name">Work</span><span className="row__sub">Paseo de Roxas, by the park</span></span>
        <span className="tt"><b>6<span>min</span></b><i>400 m</i></span>
      </button>
      <button className="row">
        <Icon n="train" className="row__ic" />
        <span><span className="row__name">MRT-3 Ayala</span><span className="row__sub">You went here last week</span></span>
        <span className="tt"><b>14<span>min</span></b><i>900 m</i></span>
      </button>
    </section>
  );
}

/* ------------------------------------------------------------------ home */
function Home() {
  const plan: MapPlan = {
    center: AT.avenue, zoom: 16,
    bounds: desk ? [[121.0215, 14.5480], [121.0300, 14.5590]] : [[121.0236, 14.5486], [121.0300, 14.5566]],
    padding: frame(370),
    here: AT.triangle,
    scale: desk,
    markers: [
      { at: AT.mrt, html: '<span class="callout"><svg class="ic" viewBox="0 0 24 24"><rect x="6" y="3.5" width="12" height="13" rx="3"/><path d="M6 10.5h12M8.5 16.5l-2 4M15.5 16.5l2 4"/></svg>MRT-3 Ayala</span>', anchor: desk ? 'left' : 'right' },
    ],
  };
  return (
    <div className="pp" data-screen="home">
      <div className="pp-map">
        <PapelMap plan={plan} />
        <PhoneTop />
        <DeskStatus note="Blue streets fit a wheelchair. Dashed streets are not checked yet." />
        <MapControls bottom={desk ? 32 : 'calc(min(380px, 100% - 132px) + 12px)'} />
        <span className="credit">© OpenStreetMap contributors</span>
      </div>

      <aside className="pp-panel" aria-label="Plan a walk">
        <span className="grab" aria-hidden="true" />
        <div className="pp-panel__scroll">
          <DeskMast />
          <div className="ask">
            <label className="ask__q" htmlFor="go">Where are you going?</label>
            <button id="go" className="search-go">
              <Icon n="search" /> Search a place or street
              <span className="search-go__hint only-desk" aria-hidden="true">/</span>
            </button>
          </div>
          <Places />

          <section className="sec only-desk" aria-labelledby="near-h">
            <div className="sec__h"><h2 id="near-h">Near you today</h2><small>Ayala</small></div>
            <div className="cond">
              <Icon n="problem" className="st-problem" />
              <p><b>The elevator at MRT-3 Ayala is not working</b> on the side going to North Avenue.</p>
              <small>Reported today. Routes use the other side's elevator.</small>
            </div>
            <div className="cond">
              <Icon n="moon" />
              <p><b>Ligtas (night walking)</b> turns on at sunset.</p>
              <small>Then routes prefer streets with lights.</small>
            </div>
          </section>

          <section className="sec only-desk" aria-label="Planning for someone else" style={{ paddingTop: 0 }}>
            <button className="row" style={{ borderTop: '1px solid var(--ink)', borderBottom: '1px solid var(--rule)' }}>
              <Icon n="people" className="row__ic" />
              <span><span className="row__name">Planning for someone else?</span><span className="row__sub">Choose their needs, then send the route to their phone.</span></span>
              <Icon n="right" />
            </button>
          </section>

          <div className="margin-note only-desk">
            <Pawikan size={88} breathe />
            <p><b>Take your time.</b> Every route says what we know and what we have not checked yet. <a href="#key" style={{ color: 'var(--ink)', fontWeight: 700 }}>How to read the map</a></p>
          </div>
        </div>
      </aside>
    </div>
  );
}

/* ------------------------------------------------------------------ search */
type Hit = { k: string; ic: string; name: string; badge?: [string, string?]; sub: string; min: string; dist: string; at?: [number, number] };
const HITS: Array<{ group: string; rows: Hit[] }> = [
  { group: 'Stations and stops', rows: [
    { k: 'A', ic: 'train', name: 'Ayala', badge: ['MRT-3'], sub: 'Train station on EDSA. Elevator on one side.', min: '14', dist: '900 m', at: [121.0281, 14.5491] },
    { k: 'B', ic: 'bus', name: 'Ayala', badge: ['Bus', 'bus'], sub: 'EDSA Carousel stop, under One Ayala', min: '15', dist: '950 m', at: [121.0285, 14.5508] },
  ] },
  { group: 'Places', rows: [
    { k: 'C', ic: 'park', name: 'Ayala Triangle Gardens', sub: 'Park on Ayala Avenue', min: '2', dist: '100 m', at: [121.0239, 14.5562] },
    { k: 'D', ic: 'mall', name: 'Ayala Center', sub: 'Glorietta and Greenbelt malls', min: '8', dist: '500 m', at: [121.0236, 14.5520] },
    { k: 'E', ic: 'mall', name: 'Ayala Malls Manila Bay', sub: 'Mall in Parañaque. Too far to walk.', min: '', dist: '11 km' },
  ] },
  { group: 'Streets', rows: [
    { k: 'F', ic: 'street', name: 'Ayala Avenue', sub: 'Street in Makati', min: '1', dist: '50 m', at: [121.0262, 14.5533] },
  ] },
];
function Search() {
  const plan: MapPlan = {
    center: AT.avenue, zoom: 15.6,
    bounds: [[121.0228, 14.5488], [121.0285, 14.5565]],
    padding: desk ? { top: 100, bottom: 80, left: 100, right: 100 } : { top: 24, bottom: 664, left: 40, right: 40 },
    here: AT.triangle,
    markers: HITS.flatMap((g) => g.rows).filter((r) => r.at).map((r) => ({ at: r.at!, html: `<span class="pin" aria-hidden="true">${r.k}</span>` })),
  };
  return (
    <div className="pp" data-screen="search">
      <div className="pp-map">
        <PapelMap plan={plan} />
        <DeskStatus />
        <MapControls bottom={desk ? 32 : '9999px'} />
        <span className="credit only-desk">© OpenStreetMap contributors</span>
      </div>
      <aside className="pp-panel" data-h="search" aria-label="Search">
        <span className="grab" aria-hidden="true" />
        <div className="pp-panel__scroll">
          <DeskMast />
          <div className="ask">
            <label className="ask__q" htmlFor="q">Where are you going?</label>
            <div className="field">
              <Icon n="search" />
              <input id="q" defaultValue="Ayala" aria-describedby="q-count" autoComplete="off" />
              <button className="btn btn--quiet btn--small" aria-label="Clear the search">Clear</button>
            </div>
            <p id="q-count" className="sr">6 places found.</p>
          </div>
          {HITS.map((g) => (
            <section className="sec" key={g.group} aria-label={g.group}>
              <div className="sec__h"><h2>{g.group}</h2>{g.group === 'Stations and stops' && <small>Walking times for you</small>}</div>
              {g.rows.map((r) => (
                <button className="row" key={r.k} style={{ gridTemplateColumns: '28px 1fr auto' }}>
                  {r.at ? <span className="keyletter" aria-hidden="true">{r.k}</span> : <Icon n={r.ic} className="row__ic st-unknown" />}
                  <span>
                    <span className="row__name">{r.badge && <span className={`line-badge ${r.badge[1] === 'bus' ? 'line-badge--bus' : ''}`}><Icon n={r.ic} size={20} className="" />{r.badge[0]}</span>}{r.name}</span>
                    <span className="row__sub">{r.sub}</span>
                  </span>
                  <span className="tt">{r.min ? <b>{r.min}<span>min</span></b> : <b style={{ fontSize: '1rem' }}>Far</b>}<i>{r.dist}</i></span>
                </button>
              ))}
            </section>
          ))}
          <button className="row" style={{ marginTop: 18, borderTop: '1px solid var(--ink)' }}>
            <Icon n="locate" className="row__ic" />
            <span><span className="row__name">Not in the list?</span><span className="row__sub">Put a pin on the map where you want to go.</span></span>
            <Icon n="right" />
          </button>
        </div>
      </aside>
    </div>
  );
}

/* ------------------------------------------------------------------ route */
const TRAIN_SVG = '<svg class="ic" viewBox="0 0 24 24"><rect x="6" y="3.5" width="12" height="13" rx="3"/><path d="M6 10.5h12M8.5 16.5l-2 4M15.5 16.5l2 4"/></svg>';
function Route() {
  const sheet = 500;
  const plan: MapPlan = {
    center: AT.glorietta, zoom: 16.2,
    bounds: [[121.0244, 14.5487], [121.0297, 14.5552]],
    padding: desk ? { top: 120, bottom: 90, left: 140, right: 160 } : { top: 90, bottom: sheet + 24, left: 40, right: 150 },
    routes: { selected: 'easiest', ink: true },
    scale: desk,
    markers: [
      { at: [121.0279, 14.5519], html: '<span class="callout callout--sel">Easiest, 14 min</span>', anchor: 'left' },
      ...(desk ? [{ at: [121.0251, 14.5523] as [number, number], html: '<span class="callout callout--quiet">Most shade, 16 min</span>', anchor: 'right' as const }] : []),
      { at: AT.mrt, html: `<span class="callout">${TRAIN_SVG}MRT-3 Ayala</span>`, anchor: desk ? 'top-left' : 'top-right' },
    ],
  };
  return (
    <div className="pp" data-screen="route">
      <div className="pp-map">
        <PapelMap plan={plan} />
        <div className="topbar only-phone">
          <div className="topbar__row">
            <button className="you" aria-label="Back to search"><Icon n="back" /> Back</button>
          </div>
        </div>
        <DeskStatus />
        <MapControls bottom={desk ? 32 : `${sheet + 12}px`} />
        <span className="credit only-desk">© OpenStreetMap contributors</span>
      </div>
      <aside className="pp-panel" aria-label="Choose a route" style={desk ? undefined : { height: sheet }}>
        <span className="grab" aria-hidden="true" />
        <div className="pp-panel__scroll">
          <DeskMast />
          <div className="only-desk" style={{ paddingTop: 16 }}>
            <button className="btn btn--quiet btn--small" style={{ marginLeft: -10 }}><Icon n="back" size={20} /> Back to search</button>
          </div>
          <div className="trip only-desk" aria-label="From Ayala Triangle Gardens to MRT-3 Ayala">
            <span className="trip__dot" /><span className="trip__k">From <b>Ayala Triangle Gardens</b></span>
            <span className="trip__line" /><span />
            <span className="trip__sq" /><span className="trip__k">To <b>MRT-3 Ayala</b>, platform elevator</span>
          </div>
          <h1 className="h-title only-desk">Three ways to walk there</h1>
          <div className="only-phone">
            <h1 className="h-title">To MRT-3 Ayala</h1>
            <p className="trip__k" style={{ marginTop: 2 }}>From Ayala Triangle Gardens. Three ways that fit you.</p>
          </div>
          <ul className="routes" role="radiogroup" aria-label="Routes">
            <li className="route" role="radio" aria-checked="true" tabIndex={0}>
              <span className="route__name"><span className="tick"><Icon n="fits" /></span>Easiest</span>
              <span className="route__tt"><b>14<span>min</span></b><i>900 m</i></span>
              <span className="route__why"><Icon n="fits" className="st-fits" />No steps. Ramps at both crossings.</span>
              <details className="route__more">
                <summary><Icon n="why" size={20} />Why this route?<Icon n="down" size={20} /></summary>
              </details>
            </li>
            <li className="route route--compact" role="radio" aria-checked="false" tabIndex={-1}>
              <span className="route__name"><span className="ring" />Most shade</span>
              <span className="route__tt"><b>16<span>min</span></b><i>950 m</i></span>
              <span className="route__why"><Icon n="shade" />Covered walks through Glorietta.</span>
            </li>
            <li className="route route--compact" role="radio" aria-checked="false" tabIndex={-1}>
              <span className="route__name"><span className="ring" />Shortest that fits</span>
              <span className="route__tt"><b>12<span>min</span></b><i>800 m</i></span>
              <span className="route__why"><Icon n="unknown" className="st-unknown" />Shorter, but one part is not checked yet.</span>
            </li>
          </ul>
          <p className="only-desk" style={{ marginTop: 16, fontSize: '1rem', color: 'var(--ink-2)' }}>Arrive about 9:24 am. The elevator on the North Avenue side is not working, so this route uses the other side.</p>
        </div>
        <div className="pp-panel__foot">
          <button className="btn btn--primary btn--block only-phone"><Icon n="right" /> Start walking</button>
          <button className="btn btn--primary btn--block only-desk"><Icon n="phone" /> Send to my phone</button>
          <div className="actions only-desk">
            <button className="btn btn--quiet btn--small"><Icon n="save" size={20} />Save</button>
            <button className="btn btn--quiet btn--small"><Icon n="download" size={20} />Download this area</button>
            <button className="btn btn--quiet btn--small" aria-label="Hatid (safe-walk sharing): share this walk"><Icon n="share" size={20} />Share with Hatid (safe-walk sharing)</button>
          </div>
        </div>
      </aside>
    </div>
  );
}

/* ------------------------------------------------------------------ status */
function KeyList() {
  return (
    <ul className="key">
      <li><KeyLine kind="fits" /><span><b>Fits you</b>Solid blue line.</span></li>
      <li><KeyLine kind="blocked" /><span><b>Blocked for you</b>Red bars, like curb paint.</span></li>
      <li><KeyLine kind="unknown" /><span><b>Not checked yet</b>Grey dashes. We don't know yet.</span></li>
      <li><KeyLine kind="problem" /><span><b>Problem reported</b>Someone told us this week.</span></li>
    </ul>
  );
}
function Stat({ ic, name, state, say, act, actLabel, strong }: { ic: string; name: string; state?: string; say: string; act: string; actLabel?: string; strong?: boolean }) {
  return (
    <div className="stat">
      <Icon n={ic} />
      <div className="stat__top">
        <p className="stat__name">{name}</p>
        <button className={`btn ${strong ? 'btn--secondary' : 'btn--quiet'} btn--small`} aria-label={actLabel}>{act}</button>
      </div>
      <p className="stat__say">{state && <b>{state}. </b>}{say}</p>
    </div>
  );
}
function Status() {
  const plan: MapPlan = {
    center: AT.avenue, zoom: 16,
    bounds: desk ? [[121.0215, 14.5480], [121.0300, 14.5590]] : [[121.0236, 14.5520], [121.0270, 14.5570]],
    padding: desk ? { top: 110, bottom: 80, left: 380, right: 90 } : { top: 20, bottom: 600, left: 30, right: 30 },
    here: AT.triangle,
  };
  return (
    <div className="pp" data-screen="status">
      <div className="pp-map">
        <PapelMap plan={plan} />
        <div className="scrim only-phone" />
        <PhoneTop open />
        <DeskStatus open />
        <section className="legend only-desk" aria-labelledby="key-h">
          <h2 id="key-h">What the lines mean</h2>
          <KeyList />
        </section>
        <span className="credit only-desk">© OpenStreetMap contributors</span>
      </div>
      <aside className="pp-panel" data-h="status" aria-labelledby="st-h">
        <span className="grab" aria-hidden="true" />
        <div className="pp-panel__scroll">
          <DeskMast />
          <div className="sheet-head" style={{ paddingTop: desk ? 28 : 0 }}>
            <h1 id="st-h" className="h-title">What the map is showing</h1>
            <button className="btn btn--secondary btn--small" aria-label="Close and go back to the map"><Icon n="close" size={20} />Close</button>
          </div>
          <div className="lede">
            <Pawikan size={44} />
            <p>Each of these changes your routes. Change any of them here.</p>
          </div>
          <Stat ic="wheelchair" name="Wheelchair" say="Routes with no steps and gentle slopes. Your needs stay on this phone." act="Change" actLabel="Change your needs" strong />
          <Stat ic="partly" name="Makati" state="Partly checked" say="Some streets here are not checked yet. Every route tells you where." act="How we check" actLabel="How we check streets" />
          <Stat ic="moon" name="Ligtas (night walking)" state="Off until sunset" say="At night, routes prefer streets with lights." act="Turn on" actLabel="Turn on Ligtas now" />
          <Stat ic="rain" name="Rain" state="No rain now" say="When it rains, routes prefer covered paths." act="Turn on" actLabel="Turn on rain mode" />
          <section className="sec only-phone" aria-labelledby="key-hp">
            <div className="sec__h"><h2 id="key-hp">What the lines mean</h2></div>
            <KeyList />
          </section>
        </div>
        <div className="pp-panel__foot">
          <button className="btn btn--primary btn--block">{desk ? 'Done' : 'Got it'}</button>
        </div>
      </aside>
    </div>
  );
}

/* ------------------------------------------------------------------ account */
function Account() {
  return (
    <div className="acct pp" data-screen="account">
      <header className="acct__bar">
        <Lockup />
        <a className="btn btn--quiet btn--small" href="#map"><Icon n="back" size={20} />Back to the map</a>
      </header>
      <div className="acct__wrap">
        <nav className="acct__side" aria-label="Account sections">
          <ul className="toc">
            <li><a href="#safe" aria-current="true"><Icon n="key" size={20} />Keep your account safe</a></li>
            <li><a href="#devices"><Icon n="phone" size={20} />Where you are signed in</a></li>
            <li><a href="#data"><Icon n="file" size={20} />Your data</a></li>
            <li><a href="#out"><Icon n="signout" size={20} />Sign out</a></li>
          </ul>
          <div className="margin-note" style={{ marginTop: 32, borderTop: '1px solid var(--rule)', paddingTop: 24, gridTemplateColumns: '1fr', justifyItems: 'start' }}>
            <Pawikan size={120} breathe />
            <p>Your needs and saved places stay on this phone. Your account only keeps your reports and your downloads list.</p>
          </div>
        </nav>

        <main className="acct__main">
          <h1>Your account</h1>
          <p className="acct__lede">You sign in with your phone's lock. There is no password to remember.</p>

          <section id="safe" className="block block--safe" aria-labelledby="safe-h">
            <h2 id="safe-h">Keep your account safe</h2>
            <div className="codes">
              <Icon n="problem" />
              <p>You have <b>1 recovery code</b> left. If you lose your phone, a code is the only way back in.</p>
            </div>
            <button className="btn btn--primary"><Icon n="key" />Get new recovery codes</button>
            <p className="muted" style={{ marginTop: 12, fontSize: '1rem' }}>Print them or write them down. Keep them somewhere safe at home.</p>
          </section>

          <section id="devices" className="block" aria-labelledby="dev-h">
            <h2 id="dev-h">Where you are signed in</h2>
            <div style={{ marginTop: 6 }}>
              <div className="device"><Icon n="phone" /><span><b>This phone</b><small>Signed in with your phone's lock</small></span><span className="muted" style={{ fontSize: '0.9375rem' }}>Now</span></div>
              <div className="device"><Icon n="phone" /><span><b>Laptop at home</b><small>Signed in with a security key</small></span><span className="muted" style={{ fontSize: '0.9375rem' }}>Last week</span></div>
            </div>
          </section>

          <section id="data" className="block" aria-labelledby="data-h">
            <h2 id="data-h">Your data</h2>
            <p className="muted">One file with your reports, saved routes and settings.</p>
            <button className="btn btn--secondary" style={{ marginTop: 14 }}><Icon n="download" />Download my data</button>
          </section>

          <section id="out" className="block" aria-labelledby="out-h">
            <h2 id="out-h">Sign out</h2>
            <p className="muted">Your saved places and downloaded maps stay on this phone.</p>
            <button className="btn btn--quiet" style={{ marginTop: 8, marginLeft: -10 }}><Icon n="signout" />Sign out</button>
            <details className="more">
              <summary><Icon n="down" size={20} />More info: sign out everywhere, delete your account</summary>
            </details>
          </section>
          <div className="margin-note only-phone" style={{ marginTop: 24 }}>
            <Pawikan size={72} />
            <p>Your needs and saved places stay on this phone.</p>
          </div>
        </main>
      </div>
    </div>
  );
}

export const screens: Record<string, { title: string; render: () => JSX.Element }> = {
  home: { title: 'Map home (Makati, wheelchair)', render: () => <Home /> },
  search: { title: 'Search: "Ayala"', render: () => <Search /> },
  route: { title: 'Route choice: Ayala Triangle to MRT-3 Ayala', render: () => <Route /> },
  status: { title: 'Status sheet', render: () => <Status /> },
  account: { title: 'Your account', render: () => <Account /> },
};
