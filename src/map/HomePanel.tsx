import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useNavigationType, useSearchParams } from 'react-router';
import { savedName } from '../app/active-profile';
import { m } from '../i18n';
import { DEFAULT_PLACE } from '../modes/modes';
import { isLowData } from '../offline/low-data';
import { distanceM, loadStations, loadStops, matchStation, type StopsIndex } from '../places/data';
import { askHere, useHere } from '../places/here';
import { useSaved } from '../places/use-saved';
import { nearestStations, stationDoor } from '../places/station-facts';
import type { StationsData } from '../places/stations-types';
import { useWalkTimes, WALK_REACH_M } from '../places/walk-times';
import { hazardUi } from '../reports/hazards';
import type { BBox, SearchResult } from '../search/engine';
import { kindIcon } from '../search/kinds';
import { readRecent, rememberRecent } from '../search/recent';
import { SearchBox } from '../search/SearchBox';
import { Icon } from '../ui/Icon';
import { NeedsRow } from '../ui/NeedsRow';
import { Notice, type RowProps, Rows, Section } from '../ui/Page';
import type { SheetRest } from '../ui/Sheet';
import { LoadingRows } from '../ui/States';
import { nearbyStops } from './a11y/around';
import { Minutes } from './Minutes';
import { type HomeState, useBack, useMapShell, useOpenCard } from './shell';
import { Surface } from './Surface';
import { accessWords, reportStanding, stopIcon, stopLabel } from './words';

const cards = { report: () => import('./ReportCard'), street: () => import('./StreetCard'), near: () => import('./NearCard') };
const ReportCard = lazy(() => cards.report().then((x) => ({ default: x.ReportCard })));
const StreetCard = lazy(() => cards.street().then((x) => ({ default: x.StreetCard })));
const NearCard = lazy(() => cards.near().then((x) => ({ default: x.NearCard })));

const AREA = {
  well: ['state-ok', m.map_checked_badge_well],
  partly: ['checked-partly', m.map_checked_badge_partly],
  not: ['state-unknown', m.map_checked_badge_not],
} as const;
const REPORT_NEAR_M = 600;
/** The last search of this visit, so Back from a place returns to its results. */
let lastQuery = '';

type Row = RowProps & { key: string };
const placeHref = (p: SearchResult) => `/place/${encodeURIComponent(p.id)}`;

/** The map home's task: home, search (`/?find=1`), or a card about a street, a reported problem or what is close by. */
export function Component() {
  const close = useBack();
  const card = (useLocation().state as HomeState)?.card;
  const open = !!card;
  // Once the map is there its cards are fetched too, so the first tap opens one at once, also when the signal drops.
  const { map, cannotDraw } = useMapShell();
  const ready = !!map;
  useEffect(() => {
    if (ready) for (const load of Object.values(cards)) void load().catch(() => undefined);
  }, [ready]);
  // Escape closes a card from anywhere on the map home; the map options and an open menu answer it first.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || (e.target instanceof Element && e.target.closest('.layers-card, dialog'))) return;
      e.preventDefault();
      e.stopPropagation();
      close();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, close]);
  // Its button left with the card, so reading goes on from the home's title.
  const was = useRef(open);
  useEffect(() => {
    if (was.current && !open) document.getElementById('home-title')?.focus({ preventScroll: true });
    was.current = open;
  }, [open]);
  // The street and the map in words are read from the map itself.
  if (!card || (cannotDraw && card.kind !== 'report')) return <Home />;
  return (
    <Suspense fallback={<Surface id="wait" label={m.find_streets_loading()} back={close}><LoadingRows count={3} label={m.find_streets_loading()} /></Surface>}>
      {card.kind === 'street' ? <StreetCard pick={card.pick} onClose={close} />
        : card.kind === 'report' ? <ReportCard pick={card.pick} onClose={close} />
          : <NearCard onClose={close} />}
    </Suspense>
  );
}

function Home() {
  const navigate = useNavigate();
  const back = useBack();
  const location = useLocation();
  const arrived = useNavigationType();
  const { view, wide } = useMapShell();
  const [params] = useSearchParams();
  const finding = params.get('find') === '1';
  const adding = !!(location.state as HomeState)?.add;
  const [rest, setRest] = useState<SheetRest>('half');
  const [typed, setTyped] = useState(() => finding && lastQuery !== '');
  const title = finding ? m.search_title() : m.shell_home_title();

  const leave = useCallback(() => {
    lastQuery = '';
    back();
  }, [back]);
  const open = useCallback(() => void navigate('/?find=1'), [navigate]);
  const onSelect = useCallback((place: SearchResult) => {
    rememberRecent(place);
    void navigate(placeHref(place), { state: { place } });
  }, [navigate]);
  // Leaving search puts the phone's keyboard away and starts the screen from its title.
  useEffect(() => {
    if (finding) return;
    const field = document.activeElement;
    if (field?.closest('.srch')) document.getElementById('home-title')?.focus({ preventScroll: true });
  }, [finding]);

  // Results near the part of the map on screen come first.
  const { bbox, near } = useMemo(() => {
    const at = view && view.zoom >= 10 ? view : { ...DEFAULT_PLACE, zoom: 13 };
    const half = Math.min(0.5, 180 / 2 ** at.zoom);
    return { bbox: [at.lon - half, at.lat - half, at.lon + half, at.lat + half] as BBox, near: [at.lon, at.lat] as [number, number] };
  }, [view]);

  const hints = useResultHints();
  return (
    <Surface id="home" label={title} rest={finding ? 'full' : rest} onRest={(next) => (finding ? next !== 'full' && leave() : setRest(next))}>
      <h1 id="home-title" tabIndex={-1} className={wide && !finding ? 'r2-title' : 'sr'}>{title}</h1>
      {adding && finding && <Notice icon="save" title={m.find_add_hint()} />}
      <SearchBox
        key={finding && arrived === 'POP' ? 'again' : 'field'}
        onSelect={onSelect}
        bbox={bbox}
        near={near}
        focusOnEntry={finding && arrived !== 'POP'}
        shell={{ open: finding, onOpen: open, onLeave: leave }}
        initialQuery={finding ? lastQuery : ''}
        onQuery={(q) => {
          lastQuery = q;
          setTyped(q !== '');
        }}
        {...hints}
      />
      {(!finding || !typed) && <HomeRows only={finding ? 'near' : undefined} />}
    </Surface>
  );
}

/** What a search row says beyond its name: how you get into a station, and the walk there when the location is known. */
function useResultHints() {
  const [shown, setShown] = useState<SearchResult[]>([]);
  const [stations, setStations] = useState<StationsData | null>(null);
  const some = shown.some((p) => p.kind === 'station');
  useEffect(() => {
    if (some) void loadStations().then(setStations, () => undefined);
  }, [some]);
  const times = useWalkTimes(isLowData() ? [] : shown.slice(0, 5));
  const note = useCallback((p: SearchResult) => {
    const s = stations && p.kind === 'station' ? matchStation(stations, p) : null;
    return s ? accessWords(s) : undefined;
  }, [stations]);
  const end = useCallback((p: SearchResult) => <Minutes min={times.get(p.id)} />, [times]);
  return { onOptions: setShown, note, end };
}

/**
 * Everything under the search field: your places, your needs, what is near, and how well this area is known. Before
 * anything is typed, search shows only what is near.
 */
function HomeRows({ only }: { only?: 'near' }) {
  const { cannotDraw, view, area, modes, profile, wide } = useMapShell();
  const here = useHere();
  const open = useOpenCard();
  const { places, shortcuts } = useSaved();
  const [recent] = useState(readRecent);
  const [stations, setStations] = useState<StationsData | null>(null);
  const [stops, setStops] = useState<StopsIndex | null>(null);
  useEffect(() => {
    let live = true;
    void loadStations().then((d) => live && setStations(d), () => undefined);
    return () => {
      live = false;
    };
  }, []);

  // Near where the walker is; until that is known, near the middle of the map.
  const lon = here.at?.lon ?? view?.lon;
  const lat = here.at?.lat ?? view?.lat;
  const far = !here.at && !!view && view.zoom < 10;
  const from = useMemo(() => (lon === undefined || lat === undefined || far ? null : { lon, lat }), [lon, lat, far]);
  const near = useMemo(() => (stations && from ? nearestStations(stations.stations, from, 3, WALK_REACH_M) : []), [stations, from]);

  // Where no train runs, the nearest places to stop or rest answer the same question.
  const noTrains = !!stations && !!from && near.length === 0;
  useEffect(() => {
    if (noTrains && !isLowData()) void loadStops().then(setStops);
  }, [noTrains]);
  const around = useMemo(() => {
    if (!noTrains || !from || !stops) return [];
    const seen = new Set<string>();
    return nearbyStops(from, stops, null, 1000, 60).filter((s) => !seen.has(s.kind) && seen.add(s.kind)).slice(0, 3);
  }, [noTrains, from, stops]);

  const avoidsSteps = !profile.limits.stairsAllowed.value;
  const own = useMemo(() => {
    const kept = [shortcuts.home, shortcuts.work].filter((p) => p !== undefined);
    const ids = new Set(kept.map((p) => p.id));
    return { kept, rest: [...places, ...recent].filter((p) => !ids.has(p.id) && ids.add(p.id)) };
  }, [shortcuts, places, recent]);
  const doors = useMemo(() => near.map((s) => ({ id: s.id, ...pointOf(stationDoor(s, avoidsSteps, from)) })), [near, avoidsSteps, from]);
  const mine = useMemo(() => [...own.kept, ...own.rest].slice(0, 4), [own]);
  const targets = useMemo(() => (isLowData() ? [] : [...doors, ...around, ...(here.at ? mine : [])]), [doors, around, mine, here.at]);
  const times = useWalkTimes(targets, from);

  const nearRows: Row[] = [
    ...near.map((s): Row => ({
      key: s.id, icon: 'station', title: s.name,
      sub: m.find_place_station_line({ line: stations!.lines[s.line].name, fact: accessWords(s) }),
      end: <Minutes min={times.get(s.id)} metres={distanceM(from!, s)} />, to: `/station/${encodeURIComponent(s.id)}`,
    })),
    ...around.map((s): Row => ({
      key: s.id, icon: stopIcon(s.kind), tone: 'jade', title: s.name || stopLabel(s.kind), sub: s.name ? stopLabel(s.kind) : undefined,
      end: <Minutes min={times.get(s.id)} metres={s.distanceM} />, to: s.href, state: { place: s.placeHint },
    })),
  ];
  const report = from && modes.reports.map((r) => ({ r, d: distanceM(from, r) })).filter((x) => x.d <= REPORT_NEAR_M).sort((a, b) => a.d - b.d)[0]?.r;
  if (report) {
    nearRows.push({
      key: report.id, icon: hazardUi(report.hazard)?.icon ?? 'report', tone: 'warn', title: hazardUi(report.hazard)?.label() ?? '',
      sub: reportStanding(report), onClick: () => open({ kind: 'report', pick: { id: report.id } }),
    });
  }

  const labelOf = (p: SearchResult) => (p === shortcuts.home ? m.shell_saved_home() : p === shortcuts.work ? m.shell_saved_work() : p.name);
  const iconOf = (p: SearchResult) => (p === shortcuts.home ? 'home' : places.some((x) => x.id === p.id) || p === shortcuts.work ? 'saved' : kindIcon(p.kind));
  const add = { to: '/?find=1', state: { add: true } satisfies HomeState };

  const nearby = (
    <Section title={here.at ? m.find_near_you() : m.find_near_here()} id="home-near" end={!here.at && here.state !== 'off' && (
      <button type="button" className="r2-link" disabled={here.state === 'finding'} onClick={() => void askHere()}>
        {here.state === 'finding' ? m.find_locating() : m.find_use_location()}
      </button>
    )}>
      {nearRows.length > 0 ? <Rows rows={nearRows} /> : from && stations && <Notice icon="station" title={m.find_near_none()} />}
      {!here.at && !cannotDraw && nearRows.length > 0 && <p className="r2-sub">{here.state === 'off' ? m.find_location_off() : m.find_near_from_map()}</p>}
    </Section>
  );
  if (only) return nearby;

  return (
    <>
      {wide ? (
        <Section title={own.kept.length || places.length || !recent.length ? m.shell_saved_title() : m.shell_home_recent()} id="home-places">
          <Rows rows={[
            ...mine.slice(0, 3).map((p): Row => ({
              key: p.id, icon: iconOf(p), tone: 'jade', title: labelOf(p), sub: labelOf(p) === p.name ? p.area : p.name,
              end: here.at ? <Minutes min={times.get(p.id)} /> : undefined, to: placeHref(p), state: { place: p },
            })),
            { key: 'add', icon: 'save', title: m.find_add_place(), sub: m.find_add_place_sub(), ...add },
          ]} />
        </Section>
      ) : (
        <ul className="r2-chips find-chips" aria-label={m.shell_saved_title()}>
          {mine.map((p) => (
            <li key={p.id}><Link className="r2-chip" to={placeHref(p)} state={{ place: p }}><Icon name={iconOf(p)} /><span>{labelOf(p)}</span></Link></li>
          ))}
          <li><Link className="r2-chip" {...add}><Icon name="save" /><span>{m.find_add_place()}</span></Link></li>
        </ul>
      )}
      <NeedsRow profile={profile} name={savedName(profile)} />
      {nearby}
      {(!cannotDraw || area) && (
        <Section title={m.find_this_area()} id="home-area">
          <div className="r2-card">
            <ul className="r2-rows">
              {!cannotDraw && (
                <li>
                  <button type="button" className="r2-row" onClick={() => open({ kind: 'near' })}>
                    <span className="lead ok" aria-hidden="true"><Icon name="layer-street-details" variant="tint" /></span>
                    <span className="text"><b>{m.find_look_title()}</b><span>{m.find_look_sub()}</span></span>
                    <Icon name="chevron-right" className="chev" />
                  </button>
                </li>
              )}
              {area && (
                <li className="r2-cq">
                  <Link className="r2-row" to="/about/coverage">
                    <span className="lead" aria-hidden="true"><Icon name={AREA[area.level][0]} variant="tint" /></span>
                    <span className="text"><b>{AREA[area.level][1]({ placeName: area.name })}</b><span>{m.shell_area_sub()}</span></span>
                    <Icon name="chevron-right" className="chev" />
                  </Link>
                </li>
              )}
            </ul>
          </div>
        </Section>
      )}
    </>
  );
}

const pointOf = ({ lon, lat }: { lon: number; lat: number }) => ({ lon, lat });
