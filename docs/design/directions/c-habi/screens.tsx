/**
 * Habi, soft (tactile weave): the five prototype screens. One component tree serves the phone (390 px: map
 * full-bleed, a sheet) and the desktop (1440 px: a sand panel and the map laid in as a soft tile).
 */
import '@fontsource-variable/figtree/wght.css';
import './tokens.css';
import './habi.css';
import {
  CheckedGlyph, HabiMap, HabiStrip, Icon, MapControls, Shell, StatusLine, Turtle, Well, Wordmark, settle, useWide,
  type Pin,
} from './parts';
import { isDark, type Route } from './map';

export const meta = {
  name: 'Habi, soft',
  summary: 'The Habi weave and the matte turtle carried into the whole interface: soft tactile tiles on sand, sea-glass and sand colours, turtle-paced motion.',
};

/* ---------- routes (hand-placed along real streets: Ayala Triangle Gardens to MRT-3 Ayala) ---------- */
const START: [number, number] = [121.02448, 14.55498];
const END: [number, number] = [121.02822, 14.54902];
const EASIEST: Route = {
  id: 'easiest', selected: true,
  coords: [START, [121.0244, 14.55475], [121.02526, 14.55401], [121.02556, 14.5538], [121.02632, 14.55323], [121.02661, 14.55302], [121.02721, 14.55246], [121.02731, 14.55233], [121.02801, 14.55163], [121.02815, 14.55145], [121.0294, 14.55007], [121.029, 14.54975], [121.02851, 14.54934], END],
};
/** The part of the easiest route nobody has checked (drawn hollow on the map, the bare cell of its habi strip). */
const EASIEST_BARE: Route = { id: 'easiest-bare', bare: true, coords: [[121.02661, 14.55302], [121.02721, 14.55246], [121.02731, 14.55233], [121.02801, 14.55163]] };
const SHORTEST: Route = {
  id: 'shortest',
  coords: [START, [121.0244, 14.55475], [121.02526, 14.55401], [121.02556, 14.5538], [121.02632, 14.55323], [121.02577, 14.55273], [121.0261, 14.55229], [121.02671, 14.55175], [121.02725, 14.55123], [121.02725, 14.55102], [121.02679, 14.55063], [121.0276, 14.5497], END],
};
const COVERED: Route = {
  id: 'covered',
  coords: [START, [121.0244, 14.55457], [121.02347, 14.553], [121.02351, 14.55287], [121.02444, 14.55242], [121.02521, 14.55232], [121.02566, 14.55176], [121.02628, 14.55017], [121.02679, 14.55063], [121.0276, 14.5497], END],
};
const ROUTE_PINS: Pin[] = [
  { at: START, icon: 'x-park', label: 'Ayala Triangle', kind: 'start' },
  { at: END, icon: 'i-rail', label: 'Ayala Station', kind: 'end' },
];

/* ---------- small pieces ---------- */
function PrimaryKey({ icon, children, wide }: { icon?: string; children: string; wide?: boolean }) {
  return (
    <button className={`c-key ${wide ? 'c-key--wide' : ''}`}>
      {icon && <span className="c-key__well"><Icon id={icon} size={24} /></span>}
      <span>{children}</span>
    </button>
  );
}

function PhoneTop({ night = false, meaning = true, status = true }: { night?: boolean; meaning?: boolean; status?: boolean }) {
  return (
    <header className="c-top">
      <div className="c-top__row">
        <button className="c-youbtn" aria-label="LANDAS. Open the You menu">
          <Wordmark size="s" />
          <span className="c-youbtn__sep" aria-hidden="true" />
          <span className="c-youbtn__you"><Icon id="x-menu" size={20} />You</span>
        </button>
        {status && night && (
          <button className="c-chip c-chip--night c-chip--tall" aria-label="Ligtas night walking is on. What this means">
            <Icon id="i-mode-night" size={22} /><span className="c-chip__words"><b>Ligtas</b><span className="c-chip__more">On</span></span>
          </button>
        )}
      </div>
      {status && <StatusLine night={night} meaning={meaning} stack nightChip={false} />}
    </header>
  );
}

function SavedPlaces({ layout }: { layout: 'row' | 'list' }) {
  const places = [
    { icon: 'i-home', name: 'Home', sub: 'Bel-Air', time: '12 min' },
    { icon: 'x-work', name: 'Work', sub: 'Paseo de Roxas', time: '8 min' },
    { icon: 'i-rail', name: 'Ayala Station', sub: 'MRT-3', time: '6 min' },
  ];
  if (layout === 'row') {
    return (
      <div className="c-places" role="list" aria-label="Saved places">
        {places.map((p, i) => (
          <button key={p.name} className="c-place-tile" role="listitem" style={settle(i + 1)}>
            <Well id={p.icon} size={36} />
            <span className="c-place-tile__name">{p.name}</span>
            <span className="c-place-tile__time">{p.time} walk</span>
          </button>
        ))}
      </div>
    );
  }
  return (
    <ul className="c-rows" aria-label="Saved places">
      {places.map((p, i) => (
        <li key={p.name} style={settle(i + 1)}>
          <button className="c-row">
            <Well id={p.icon} />
            <span className="c-row__text"><b>{p.name}</b><span>{p.sub}</span></span>
            <span className="c-row__end"><span className="c-num">{p.time}</span> walk</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/* ================= HOME ================= */
function Home() {
  const wide = useWide();
  const night = isDark();
  const panel = (
    <>
      <header className="c-panel__head">
        <Wordmark size="m" tagline />
      </header>
      <div className="c-settle" style={settle(0)}>
        <PrimaryKey icon="i-search" wide>Where are you going?</PrimaryKey>
      </div>
      <section className="c-group">
        <h2 className="c-h3">Saved places</h2>
        <SavedPlaces layout="list" />
      </section>
      <section className="c-group">
        <h2 className="c-h3">Near you today</h2>
        <ul className="c-rows">
          <li style={settle(4)}>
            <button className="c-row">
              <Well id="i-elevator" tone="fits" />
              <span className="c-row__text"><b>Ayala Station elevator is working</b><span>Staff updated it this morning.</span></span>
              <Icon id="x-chev" size={20} className="c-row__chev" />
            </button>
          </li>
          <li style={settle(5)}>
            <button className="c-row">
              <Well id="i-report-open" tone="luyang" />
              <span className="c-row__text"><b>Broken sidewalk on Paseo de Roxas</b><span>Routes go around it.</span></span>
              <Icon id="x-chev" size={20} className="c-row__chev" />
            </button>
          </li>
        </ul>
      </section>
      <button className="c-quiet-row" style={settle(6)}>
        <Icon id="x-people" size={22} />
        <span><b>Plan for someone else</b><span>Set up routes for a parent or a child.</span></span>
      </button>
      <section className="c-companion" style={settle(7)}>
        <Turtle pose="rest" size={112} loop="breathe" />
        <div>
          <p className="c-companion__lead">Take it at your pace.</p>
          <p className="c-companion__body">Blue strips fit you. Dashed lines are not checked yet.</p>
          <button className="c-quiet">How the map works</button>
        </div>
      </section>
    </>
  );
  const map = (
    <>
      <HabiMap center={wide ? [121.0268, 14.5529] : [121.0256, 14.5532]} zoom={wide ? 16.1 : 15.6} pins={[{ at: START, icon: 'i-place', label: 'You are here', kind: 'me' }]} />
      {wide && <div className="c-onmap-top"><StatusLine night={night} meaning /></div>}
      <MapControls zoom={wide} />
    </>
  );
  const sheet = (
    <div className="c-sheet__body">
      <div className="c-settle" style={settle(0)}>
        <PrimaryKey icon="i-search" wide>Where are you going?</PrimaryKey>
      </div>
      <SavedPlaces layout="row" />
    </div>
  );
  return <Shell panel={panel} map={map} phoneTop={<PhoneTop night={night} />} phoneSheet={sheet} sheetClass="c-sheet--peek" />;
}

/* ================= SEARCH ================= */
const RESULTS = [
  { icon: 'i-rail', name: 'Ayala Station', line: 'MRT-3', sub: 'Train station on EDSA', time: '6 min', at: [121.02822, 14.54902] as [number, number] },
  { icon: 'i-bus', name: 'Ayala', line: 'EDSA Carousel', sub: 'Bus stop in the middle of EDSA', time: '8 min', at: [121.02905, 14.5487] as [number, number] },
  { icon: 'x-park', name: 'Ayala Triangle Gardens', sub: 'Park', time: '1 min', at: [121.0249, 14.5557] as [number, number] },
  { icon: 'x-street', name: 'Ayala Avenue', sub: 'Street in Makati', time: '1 min', at: [121.0262, 14.5532] as [number, number] },
  { icon: 'i-jeepney', name: 'One Ayala Terminal', line: 'Bus and jeepney', sub: 'Stops inside the mall', time: '7 min', at: [121.0273, 14.5497] as [number, number] },
  { icon: 'x-museum', name: 'Ayala Museum', sub: 'Museum in Greenbelt', time: '9 min', at: [121.0226, 14.5532] as [number, number] },
];

function Hit({ name }: { name: string }) {
  const i = name.indexOf('Ayala');
  if (i < 0) return <>{name}</>;
  return <>{name.slice(0, i)}<mark>Ayala</mark>{name.slice(i + 5)}</>;
}

function SearchBody() {
  return (
    <>
      <div className="c-searchbar">
        <label className="c-field">
          <Icon id="i-search" size={24} />
          <input defaultValue="Ayala" aria-label="Where are you going?" />
          <button className="c-field__clear" aria-label="Clear"><Icon id="i-close" size={20} /></button>
        </label>
        <button className="c-close"><Icon id="i-close" size={20} /><span>Close</span></button>
      </div>
      <p className="c-hint">6 places match. Walking times are from where you are.</p>
      <ul className="c-rows c-rows--results" aria-label="Results">
        {RESULTS.map((r, i) => (
          <li key={r.name + i} style={settle(i)}>
            <button className="c-row c-row--result">
              <Well id={r.icon} />
              <span className="c-row__text">
                <b><Hit name={r.name} />{r.line && <span className="c-line">{r.line}</span>}</b>
                <span>{r.sub}</span>
              </span>
              <span className="c-row__end"><span className="c-num">{r.time}</span> walk</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

function Recent() {
  return (
    <section className="c-group c-recent">
      <h2 className="c-h3">Recent</h2>
      <div className="c-recent__chips">
        <button className="c-soft c-soft--s"><Icon id="x-clock" size={18} />Greenbelt 5</button>
        <button className="c-soft c-soft--s"><Icon id="x-clock" size={18} />Makati Medical Center</button>
      </div>
    </section>
  );
}

function Search() {
  const wide = useWide();
  const pins: Pin[] = RESULTS.map((r) => ({ at: r.at, icon: r.icon, label: r.name, kind: 'result' }));
  const map = (
    <>
      <HabiMap center={wide ? [121.0262, 14.5521] : [121.0262, 14.5545]} zoom={wide ? 15.75 : 15} pins={pins} />
      {wide && <div className="c-onmap-top"><StatusLine /></div>}
      <MapControls zoom={wide} />
    </>
  );
  const panel = (
    <>
      <header className="c-panel__head"><Wordmark size="m" /></header>
      <SearchBody />
      <Recent />
    </>
  );
  return <Shell panel={panel} map={map} phoneTop={<PhoneTop status={false} />} phoneSheet={<div className="c-sheet__body"><SearchBody /><Recent /></div>} sheetClass="c-sheet--tall" />;
}

/* ================= ROUTE ================= */
type RouteCard = { id: string; name: string; min: number; dist: string; reason: string; icon: string; tone: 'fits' | 'unknown' | 'deep' };
const CARDS = (night: boolean): RouteCard[] => [
  { id: 'easiest', name: 'Easiest', min: 14, dist: '900 m', reason: night ? 'No steps, lit all the way' : 'Avoids stairs and busy crossings', icon: 'i-state-ok', tone: 'fits' },
  { id: 'shortest', name: 'Shortest that fits', min: 11, dist: '750 m', reason: '2 short parts not checked yet', icon: 'i-state-unknown', tone: 'unknown' },
  { id: 'covered', name: 'Most covered', min: 16, dist: '1.1 km', reason: night ? 'Under roofs, one part is dark' : 'Under roofs most of the way', icon: 'i-shelter', tone: 'deep' },
];

function FromTo() {
  return (
    <div className="c-fromto">
      <button className="c-back" aria-label="Back to the place"><Icon id="i-back" size={22} /></button>
      <div className="c-fromto__ends">
        <span className="c-fromto__end"><i className="c-dot c-dot--from" aria-hidden="true" /><span className="c-fromto__k">From</span><b>Ayala Triangle Gardens</b></span>
        <span className="c-fromto__end"><i className="c-dot c-dot--to" aria-hidden="true" /><span className="c-fromto__k">To</span><b>Ayala Station, MRT-3</b></span>
      </div>
    </div>
  );
}

function RouteCards({ compact }: { compact: boolean }) {
  const night = isDark();
  return (
    <ul className="c-routes" aria-label="Ways to walk there">
      {CARDS(night).map((c, i) => {
        const sel = i === 0;
        return (
          <li key={c.id} style={settle(i + 1)}>
            <article className={`c-route ${sel ? 'is-selected' : ''} ${compact && !sel ? 'is-compact' : ''}`} aria-current={sel ? 'true' : undefined}>
              <button className="c-route__main" aria-label={`${c.name}, ${c.min} minutes, ${c.dist}. ${c.reason}`}>
                <span className="c-route__line">
                  <span className="c-route__name">{c.name}</span>
                  <span className="c-route__time"><span className="c-num">{c.min}</span> min</span>
                </span>
                <span className="c-route__why">
                  <span className={`c-route__reason c-tone--${c.tone}`}><Icon id={c.icon} size={20} />{c.reason}</span>
                  {(!compact || sel) && <span className="c-route__dist">{c.dist}</span>}
                </span>
              </button>
              {sel && (
                <button className="c-why" aria-expanded="false">
                  <HabiStrip cells="wwwbww" size="s" />
                  <span>Why this route?</span>
                  <Icon id="x-chev-down" size={18} />
                </button>
              )}
            </article>
          </li>
        );
      })}
    </ul>
  );
}

function RouteScreen() {
  const wide = useWide();
  const night = isDark();
  const map = (
    <>
      <HabiMap center={wide ? [121.0266, 14.5523] : [121.0266, 14.5474]} zoom={wide ? 16.0 : 14.55} routes={[COVERED, SHORTEST, EASIEST, EASIEST_BARE]} pins={ROUTE_PINS} />
      {wide && <div className="c-onmap-top"><StatusLine night={night} /></div>}
      <MapControls zoom={wide} />
    </>
  );
  const panel = (
    <>
      <header className="c-panel__head"><Wordmark size="m" /></header>
      <FromTo />
      <div className="c-routes-head">
        <h1 className="c-h2">3 ways to walk there</h1>
        <button className="c-select"><Icon id="x-clock" size={20} />Leave now<Icon id="x-chev-down" size={18} /></button>
      </div>
      <RouteCards compact={false} />
      <div className="c-actions">
        <PrimaryKey icon="x-phone" wide>Send to my phone</PrimaryKey>
        <div className="c-actions__more">
          <button className="c-tool"><Icon id="i-save" size={22} /><span>Save route</span></button>
          <button className="c-tool"><Icon id="i-download" size={22} /><span>Download this area</span></button>
          <button className="c-tool"><Icon id="i-share" size={22} /><span>Share with Hatid</span></button>
        </div>
        <p className="c-fine">Hatid (safe-walk sharing) lets someone you trust follow your walk.</p>
      </div>
    </>
  );
  const sheet = (
    <div className="c-sheet__body c-sheet__body--route">
      <div className="c-routes-head">
        <h1 className="c-h2">3 ways to walk there</h1>
        <button className="c-select c-select--s"><Icon id="x-clock" size={18} />Now</button>
      </div>
      <RouteCards compact />
      <div className="c-pinned">
        <PrimaryKey icon="i-navigate" wide>Start walking</PrimaryKey>
      </div>
    </div>
  );
  return <Shell panel={panel} map={map} phoneTop={<div className="c-top c-top--route"><FromTo /></div>} phoneSheet={sheet} sheetClass="c-sheet--route" />;
}

/* ================= STATUS ================= */
function LineSample({ kind }: { kind: 'woven' | 'barred' | 'bare' | 'problem' }) {
  return (
    <svg className={`c-sample c-sample--${kind}`} width="56" height="24" viewBox="0 0 56 24" aria-hidden="true">
      {kind === 'woven' && (<><rect x="3" y="8.5" width="50" height="9" rx="4.5" className="s-shadow" /><rect x="2" y="6.5" width="50" height="9" rx="4.5" className="s-edge" /><rect x="3.5" y="8" width="47" height="6" rx="3" className="s-fits" /></>)}
      {kind === 'barred' && (<><rect x="2" y="10.5" width="52" height="3" rx="1.5" className="s-blocked" />{[6, 14, 22, 30, 38, 46].map((x) => <rect key={x} x={x} y="5" width="3.2" height="14" rx="1" className="s-blocked" />)}</>)}
      {kind === 'bare' && (<path d="M3 12H53" className="s-bare" />)}
      {kind === 'problem' && (<><rect x="2" y="9" width="52" height="6" rx="3" className="s-fits" /><path d="M28 3.5l7.5 13h-15z" className="s-problem" /></>)}
    </svg>
  );
}

function StatusBody() {
  const items = [
    { icon: 'i-profile-wheelchair', title: 'Wheelchair', text: 'Routes with no steps and gentle slopes.', action: 'Change' },
    { glyph: true, title: 'Makati · Partly checked', text: 'Some streets here are not checked yet. Routes say so.', action: 'More info' },
    { icon: 'i-mode-night', title: 'Ligtas (night walking)', sub: 'Turns on by itself at sunset.', text: 'After dark, routes prefer streets with lights.', action: 'Turn on' },
    { icon: 'i-mode-rain', title: 'Rain mode · Off', text: 'Routes prefer covered paths and avoid underpasses.', action: 'Turn on' },
  ];
  const lines = [
    { kind: 'woven' as const, word: 'Fits you', text: 'Someone checked it. It fits your needs.' },
    { kind: 'barred' as const, word: 'Blocked for you', text: 'Something here stops you, like steps.' },
    { kind: 'bare' as const, word: 'Not checked yet', text: 'Nobody has checked it yet. It may still be fine.' },
    { kind: 'problem' as const, word: 'Problem reported', text: 'Someone saw a problem here lately.' },
  ];
  return (
    <>
      <div className="c-sheet-head">
        <h1 className="c-h2">Your map right now</h1>
        <button className="c-close"><Icon id="i-close" size={20} /><span>Close</span></button>
      </div>
      <ul className="c-statuslist">
        {items.map((it, i) => (
          <li key={it.title} className="c-statusitem" style={settle(i)}>
            {it.glyph ? <span className="c-well c-well--glyph" style={{ width: 44, height: 44 }}><CheckedGlyph /></span> : <Well id={it.icon!} size={44} />}
            <div className="c-statusitem__text">
              <span className="c-statusitem__top"><b>{it.title}</b><button className="c-quiet">{it.action}</button></span>
              <p>{it.text}{it.sub && <span className="c-statusitem__sub"> {it.sub}</span>}</p>
            </div>
          </li>
        ))}
      </ul>
      <section className="c-legend" style={settle(4)}>
        <div className="c-legend__head">
          <Turtle pose="rest" size={52} />
          <h2 className="c-h3">What the lines mean</h2>
        </div>
        <ul>
          {lines.map((l) => (
            <li key={l.kind}><LineSample kind={l.kind} /><span><b>{l.word}</b>{l.text}</span></li>
          ))}
        </ul>
      </section>
    </>
  );
}

function Status() {
  const wide = useWide();
  const map = (
    <>
      <HabiMap center={wide ? [121.0262, 14.5531] : [121.0262, 14.5545]} zoom={wide ? 16.1 : 15.2} />
      {wide && <div className="c-onmap-top"><StatusLine active="checked" /></div>}
      <MapControls zoom={wide} />
    </>
  );
  const panel = (
    <>
      <header className="c-panel__head"><Wordmark size="m" /></header>
      <StatusBody />
    </>
  );
  const sheet = (
    <div className="c-sheet__body c-sheet__body--scroll">
      <StatusBody />
      <div className="c-pinned"><PrimaryKey wide>Got it</PrimaryKey></div>
    </div>
  );
  return <Shell panel={panel} map={map} phoneTop={<PhoneTop status={false} />} phoneSheet={sheet} sheetClass="c-sheet--tall"
    footer={<div className="c-panel__foot"><PrimaryKey wide>Got it</PrimaryKey></div>} />;
}

/* ================= ACCOUNT ================= */
function Account() {
  const wide = useWide();
  const nav = ['Your account', 'Your needs', 'Downloaded areas', 'Display and sound', 'About LANDAS'];
  const content = (
    <div className="c-acct__main">
      <header className="c-acct__head">
        <h1 className="c-h1">Your account</h1>
        <p className="c-lead">Signed in with this phone's screen lock. No password to remember.</p>
      </header>

      <section className="c-attn c-settle" style={settle(1)} aria-labelledby="codes-h">
        <span className="c-attn__badge"><Well id="x-key" tone="luyang" size={48} /></span>
        <div className="c-attn__text">
          <h2 id="codes-h" className="c-h3">1 recovery code left</h2>
          <HabiStrip cells="wbbbbbbbbb" label="1 of 10 recovery codes left" size="m" />
          <p>Recovery codes let you sign in if you lose this phone. Get new ones before this one runs out.</p>
        </div>
        <PrimaryKey icon="x-key" wide>Keep your account safe</PrimaryKey>
      </section>

      <section className="c-acct__group c-settle" style={settle(2)} aria-labelledby="data-h">
        <h2 id="data-h" className="c-h3">Your data</h2>
        <div className="c-acct__row">
          <Well id="i-download" />
          <div><b>Download my data</b><p>A copy of your reports and saved places, as one file.</p></div>
          <button className="c-soft">Download</button>
        </div>
        <div className="c-acct__row">
          <Well id="i-home" />
          <div><b>Saved places stay on this phone</b><p>Your needs and saved places are never sent to us.</p></div>
          <button className="c-quiet">Why?</button>
        </div>
      </section>

      <section className="c-acct__group c-settle" style={settle(3)} aria-labelledby="out-h">
        <h2 id="out-h" className="c-h3">Sign out</h2>
        <div className="c-acct__row">
          <Well id="x-out" />
          <div><b>Sign out on this phone</b><p>Directions and your saved places keep working.</p></div>
          <button className="c-soft">Sign out</button>
        </div>
        <button className="c-quiet c-more">More options: sign out everywhere, delete account</button>
      </section>
    </div>
  );
  if (wide) {
    return (
      <div className="c-page">
        <aside className="c-page__side">
          <Wordmark size="m" tagline />
          <button className="c-soft c-soft--back"><Icon id="i-back" size={20} />Back to the map</button>
          <nav aria-label="You">
            <ul className="c-nav">
              {nav.map((n, i) => (
                <li key={n}><a href="#a" className={i === 0 ? 'is-here' : ''} aria-current={i === 0 ? 'page' : undefined}>{n}</a></li>
              ))}
            </ul>
          </nav>
          <div className="c-side-turtle">
            <Turtle pose="rest" size={128} loop="breathe" />
            <p>Your account only keeps your reports. Everything else stays with you.</p>
          </div>
        </aside>
        <main className="c-page__main">{content}</main>
      </div>
    );
  }
  return (
    <div className="c-page c-page--phone">
      <header className="c-pagebar">
        <button className="c-soft c-soft--back"><Icon id="i-back" size={20} />Map</button>
        <Wordmark size="s" />
      </header>
      <main className="c-page__main">{content}
        <div className="c-side-turtle c-side-turtle--phone">
          <Turtle pose="rest" size={96} loop="breathe" />
          <p>Your account only keeps your reports. Everything else stays with you.</p>
        </div>
      </main>
    </div>
  );
}

export const screens = {
  home: { title: 'Home, Makati (wheelchair)', render: () => <Home /> },
  search: { title: 'Search: "Ayala"', render: () => <Search /> },
  route: { title: 'Route choice: Ayala Triangle to MRT-3 Ayala', render: () => <RouteScreen /> },
  status: { title: 'Status sheet', render: () => <Status /> },
  account: { title: 'Account (signed in)', render: () => <Account /> },
};
