import type { Map as MapLibreMap } from 'maplibre-gl';
import { type CSSProperties, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ApiError, getMe } from '../account/api';
import { m } from '../i18n';
import { parseMapHash, prefersReducedMotion } from '../map/motion';
import { getHere } from '../places/here';
import { MapTask, TaskMap, ZoomButtons } from '../reports/MapTask';
import { SearchBox } from '../search/SearchBox';
import { Icon } from '../ui/Icon';
import { Notice, Page } from '../ui/Page';
import type { SheetRest } from '../ui/Sheet';
import { EmptyPage } from '../ui/States';
import { createMapathon } from './api';
import { AreaTooBigError, MAX_SPAN_DEG, type BBox, type StreetTask } from './split';
import { KeyScroll } from './KeyScroll';
import { streetsIn } from './streets';
import { StreetsMap } from './StreetsMap';
import './community.css';

/** How much of the map's shorter side the box covers. */
const SIZES = { small: 0.42, medium: 0.62, large: 0.84 } as const;
type Size = keyof typeof SIZES;

type Stage =
  | { s: 'area'; error?: 'big' | 'none' | 'failed' }
  | { s: 'finding' }
  | { s: 'streets'; bbox: BBox; streets: StreetTask[] }
  | { s: 'details'; bbox: BBox; streets: StreetTask[]; error?: 'name' | 'failed' | 'not_allowed' | 'signin' };

const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/** The first view: the address (a shared link), then where the organiser is if already known, then central Manila. */
function firstView() {
  const hash = parseMapHash(window.location.hash);
  if (hash) return { lon: hash.center[0], lat: hash.center[1], zoom: hash.zoom };
  const here = getHere().at;
  return here ? { ...here, zoom: 16 } : { lon: 120.9842, lat: 14.5895, zoom: 16 };
}

/**
 * Start a mapathon (SPEC AC18), for organisers, one step at a time: put the box over an area, see the streets found
 * inside it, then give it a name and a last day. Nothing is saved before the last step. The box stays in the middle and
 * the map moves under it, by drag, by search, or with the arrow keys and the zoom buttons.
 */
export function Component() {
  const [allowed, setAllowed] = useState<'yes' | 'no' | 'signin' | null>(null);
  useEffect(() => {
    let live = true;
    getMe().then(
      (me) => live && setAllowed(!me ? 'signin' : me.roles.some((r) => r.role === 'organiser' || r.role === 'admin') ? 'yes' : 'no'),
      () => live && setAllowed('yes'),
    );
    return () => {
      live = false;
    };
  }, []);
  if (allowed === 'signin' || allowed === 'no')
    return (
      <div data-scope="console">
        <Page title={m.console_mapathon_new_title()} back={{ to: '/community', label: m.community_mapathon_back_link() }}>
          <EmptyPage
            title={allowed === 'signin' ? m.console_new_signin_title() : m.console_new_role_title()}
            object="mapathon"
            turtle="explaining"
            actions={
              <>
                {allowed === 'signin' && <Link className="r2-btn r2-btn-primary" to="/signin?next=/community/new">{m.route_signin()}</Link>}
                <Link className={allowed === 'no' ? 'r2-btn r2-btn-primary' : 'r2-btn r2-btn-secondary'} to="/community">{m.console_new_see()}</Link>
              </>
            }
          >
            {allowed === 'signin' ? m.console_new_signin_body() : m.console_new_role_body()}
          </EmptyPage>
        </Page>
      </div>
    );
  return (
    <div data-scope="console">
      <Steps ready={allowed === 'yes'} />
    </div>
  );
}

function Steps({ ready }: { ready: boolean }) {
  const navigate = useNavigate();
  const ids = { name: useId(), end: useId(), size: useId(), hint: useId() };
  const [center, setCenter] = useState(firstView);
  const near = useMemo<[number, number]>(() => [center.lon, center.lat], [center]);
  const [mapOff, setMapOff] = useState(false);
  const [rest, setRest] = useState<SheetRest>('half');
  const [size, setSize] = useState<Size>('medium');
  const [tooWide, setTooWide] = useState(false);
  const [name, setName] = useState('');
  const [end, setEnd] = useState(() => isoDay(new Date(Date.now() + 14 * 86_400_000)));
  const [[today, latest]] = useState(() => [isoDay(new Date()), isoDay(new Date(Date.now() + 89 * 86_400_000))]);
  const [stage, setStage] = useState<Stage>({ s: 'area' });
  const [saving, setSaving] = useState(false);
  const mapRef = useRef<MapLibreMap | null>(null);
  const [map, setMap] = useState<MapLibreMap | null>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const first = useRef(true);
  const area = stage.s === 'area' || stage.s === 'finding';
  const step = area ? 1 : stage.s === 'streets' ? 2 : 3;

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    heading.current?.closest('.r2-sheet-body, .r2-panel-body')?.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [step]);

  /** The ground under the box, or null while the map is still on its way. */
  const boxNow = useCallback((): BBox | null => {
    const now = mapRef.current;
    const box = frameRef.current?.getBoundingClientRect();
    if (!now || !box?.width) return null;
    const host = now.getContainer().getBoundingClientRect();
    const sw = now.unproject([box.left - host.left, box.bottom - host.top]);
    const ne = now.unproject([box.right - host.left, box.top - host.top]);
    const r = (n: number) => Math.round(n * 1e5) / 1e5;
    return [r(sw.lng), r(sw.lat), r(ne.lng), r(ne.lat)];
  }, []);
  const measure = useCallback(() => {
    const box = boxNow();
    setTooWide(!!box && Math.max(box[2] - box[0], box[3] - box[1]) > MAX_SPAN_DEG - 2e-5);
  }, [boxNow]);
  useEffect(() => {
    if (!map) return;
    const drawn = requestAnimationFrame(measure);
    map.on('moveend', measure);
    map.on('resize', measure);
    return () => {
      cancelAnimationFrame(drawn);
      map.off('moveend', measure);
      map.off('resize', measure);
    };
  }, [map, size, measure]);
  const onMap = useCallback((next: MapLibreMap | null) => {
    mapRef.current = next;
    setMap(next);
  }, []);
  const turnOff = useCallback(() => setMapOff(true), []);

  async function takeArea() {
    const bbox = boxNow();
    const now = mapRef.current;
    if (!bbox || !now) return;
    const c = now.getCenter();
    setCenter({ lon: c.lng, lat: c.lat, zoom: now.getZoom() });
    setStage({ s: 'finding' });
    try {
      const streets = await streetsIn(bbox);
      setStage(streets.length ? { s: 'streets', bbox, streets } : { s: 'area', error: 'none' });
    } catch (err) {
      setStage({ s: 'area', error: err instanceof AreaTooBigError ? 'big' : 'failed' });
    }
  }

  async function start() {
    if (stage.s !== 'details') return;
    const clean = name.normalize('NFC').replace(/\s+/g, ' ').trim();
    if (clean.length < 3) {
      setStage({ ...stage, error: 'name' });
      input.current?.focus();
      return;
    }
    setSaving(true);
    try {
      // The end of the chosen day in the Philippines (UTC+8).
      const ends = new Date(`${end}T23:59:59+08:00`);
      const { id } = await createMapathon({ name: clean, bbox: stage.bbox, ends_at: ends.toISOString(), tasks: stage.streets.map((s) => s.key) });
      void navigate(`/mapathon/${id}`);
    } catch (err) {
      const code = err instanceof ApiError ? err.status : 0;
      setStage({ ...stage, error: code === 401 ? 'signin' : code === 403 ? 'not_allowed' : 'failed' });
      setSaving(false);
    }
  }

  const back = (text: string, to: Stage) => (
    <button type="button" className="r2-btn r2-btn-secondary" onClick={() => setStage(to)}>{text}</button>
  );
  const head = (title: string) => (
    <header className="cm-head">
      <p className="r2-sub">{m.console_new_step({ number: step })}</p>
      <h1 ref={heading} tabIndex={-1}>{title}</h1>
    </header>
  );
  const problem = stage.s === 'area' ? stage.error : undefined;
  const nameError = stage.s === 'details' && stage.error === 'name';
  const sizes: Array<[Size, string]> = [['small', m.console_new_small()], ['medium', m.console_new_medium()], ['large', m.console_new_large()]];

  return (
    <MapTask
      label={m.console_mapathon_new_title()}
      back={{ to: '/community', label: m.community_mapathon_back_link() }}
      className="cm-new"
      rest={rest}
      onRest={setRest}
      fabs={area && !mapOff && <ZoomButtons map={() => mapRef.current} />}
      map={!area ? (
        <StreetsMap
          lines={stage.streets.map((s) => ({ key: s.key, line: s.line, state: 'todo' }))}
          area={stage.bbox}
          label={m.community_mapathon_sketch_aria()}
        />
      ) : mapOff ? <p className="mt-off">{m.console_mapathon_new_map_error()}</p> : (
        <>
          <TaskMap center={center} onMap={onMap} onOff={turnOff} describedBy={ids.hint} fit={false} />
          <p id={ids.hint} className="sr">{m.share_report_map_hint()}</p>
          <div
            ref={frameRef}
            className="cm-frame"
            data-off={tooWide || undefined}
            style={{ '--cm-frame': String(SIZES[size]) } as CSSProperties}
            aria-hidden="true"
          />
        </>
      )}
      foot={
        area && mapOff ? undefined : area ? (
          <button type="button" className="r2-btn r2-btn-primary" disabled={!map || tooWide || !ready || stage.s === 'finding'} onClick={() => void takeArea()}>
            {stage.s === 'finding' ? m.console_mapathon_new_finding() : m.console_mapathon_new_use_button()}
          </button>
        ) : stage.s === 'streets' ? (
          <>
            {back(m.console_mapathon_new_again_button(), { s: 'area' })}
            <button type="button" className="r2-btn r2-btn-primary" onClick={() => setStage({ ...stage, s: 'details' })}>{m.console_new_next()}</button>
          </>
        ) : (
          <>
            {back(m.console_new_back(), { s: 'streets', bbox: stage.bbox, streets: stage.streets })}
            <button type="button" className="r2-btn r2-btn-primary" onClick={() => void start()} disabled={saving}>{m.console_mapathon_new_start_button()}</button>
          </>
        )
      }
    >
      {area && mapOff && (
        <>
          {head(m.console_new_area_title())}
          <Notice title={m.console_mapathon_new_map_error()} />
        </>
      )}
      {area && !mapOff && (
        <>
          {head(m.console_new_area_title())}
          <p className={problem || tooWide ? 'cm-field-error' : undefined} role="status">
            {(problem || tooWide) && <Icon name="state-problem" />}
            {tooWide ? m.console_mapathon_new_zoom_hint()
              : problem === 'big' ? m.console_mapathon_new_too_big()
              : problem === 'none' ? m.console_mapathon_new_none()
              : problem === 'failed' ? m.console_mapathon_new_map_error()
              : m.console_new_area_body()}
          </p>
          <div onFocus={(e) => e.target instanceof HTMLInputElement && setRest('full')}>
            <SearchBox
              near={near}
              onSelect={(p) => {
                setRest('half');
                mapRef.current?.easeTo({ center: [p.lon, p.lat], zoom: 16, duration: prefersReducedMotion() ? 0 : 500 });
              }}
            />
          </div>
          <fieldset className="cm-sizes">
            <legend>{m.console_new_size()}</legend>
            {sizes.map(([key, text]) => (
              <label key={key}>
                <input type="radio" name={ids.size} checked={size === key} onChange={() => setSize(key)} />
                <span>{text}</span>
              </label>
            ))}
          </fieldset>
          <p className="r2-sub">{m.console_mapathon_new_note()}</p>
        </>
      )}
      {stage.s === 'streets' && (
        <>
          {head(m.console_new_streets_title())}
          <p className="cm-say">{m.console_mapathon_new_found({ count: stage.streets.length })}</p>
          <p>{m.console_new_streets_body()}</p>
          {stage.streets.length > 30 && <p className="r2-sub">{m.console_mapathon_new_note()}</p>}
          <KeyScroll />
        </>
      )}
      {stage.s === 'details' && (
        <>
          {head(m.console_new_details_title())}
          <div className="cm-field">
            <label htmlFor={ids.name}>{m.console_mapathon_new_name_label()}</label>
            <small id={`${ids.name}-hint`}>{m.console_mapathon_new_name_hint()}</small>
            <input
              ref={input}
              id={ids.name}
              name="mapathon-name"
              value={name}
              maxLength={80}
              autoComplete="off"
              aria-describedby={`${ids.name}-hint${nameError ? ` ${ids.name}-error` : ''}`}
              aria-invalid={nameError}
              onChange={(e) => setName(e.target.value)}
            />
            {nameError && (
              <p id={`${ids.name}-error`} className="cm-field-error">
                <Icon name="state-problem" />
                {m.console_mapathon_new_no_name()}
              </p>
            )}
          </div>
          <div className="cm-field">
            <label htmlFor={ids.end}>{m.console_mapathon_new_end_label()}</label>
            <small id={`${ids.end}-hint`}>{m.console_mapathon_new_end_hint()}</small>
            <input
              id={ids.end}
              name="last-day"
              type="date"
              value={end}
              min={today}
              max={latest}
              aria-describedby={`${ids.end}-hint`}
              onChange={(e) => e.target.value && setEnd(e.target.value)}
            />
          </div>
          {stage.error && stage.error !== 'name' && (
            <p className="cm-field-error" role="alert">
              <Icon name="state-problem" />
              {stage.error === 'not_allowed' ? m.console_mapathon_new_not_allowed()
                : stage.error === 'signin' ? m.console_mapathon_new_signin()
                : m.console_mapathon_new_failed()}
            </p>
          )}
        </>
      )}
    </MapTask>
  );
}
