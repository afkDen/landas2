import type { Map as MapLibreMap } from 'maplibre-gl';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { m } from '../i18n';
import { prefersReducedMotion } from '../map/motion';
import { queueReport } from '../offline/outbox';
import { Icon } from '../ui/Icon';
import { MapTask, SpotPin, TaskMap, ZoomButtons } from './MapTask';
import { readDraftPlace, type DraftPlace } from './draft-place';
import { HAZARD_UI } from './hazards';
import { ReportSteps } from './ReportSteps';
import type { Hazard } from './rules';
import './report.css';

type Spot = { lon: number; lat: number };
/** Close enough that the middle of the map is one spot on a street, not a district. */
const SPOT_ZOOM = 15;
/** Central Manila, only as a first picture: it is never taken as the place of a report. */
const FIRST_LOOK = { lon: 120.9848, lat: 14.5826, zoom: 12.5 };

function locate(): Promise<Spot> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('no location'));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lon: p.coords.longitude, lat: p.coords.latitude }),
      reject,
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 },
    );
  });
}

/**
 * Report a problem (/report/new#lat&lng&kind&what): the pin on the map, what is in the way, one button. The place comes
 * from the address, from the walker's location or from moving the map; it is saved on this phone and leaves it only
 * when they press Send on the next step. The place sits after the "#", which browsers never send, and the address is
 * cleaned at once.
 */
export function Component() {
  const location = useLocation();
  const navigate = useNavigate();
  const [draft] = useState<DraftPlace>(() =>
    location.hash ? readDraftPlace(location.hash) : ((location.state as { draft?: DraftPlace } | null)?.draft ?? {}));
  useLayoutEffect(() => {
    if (location.hash) void navigate('/report/new', { replace: true, state: { draft } });
  }, [location.hash, navigate, draft]);

  const [hazard, setHazard] = useState<Hazard | undefined>(draft.kind);
  const [spot, setSpot] = useState<Spot | undefined>(draft.at);
  const [street, setStreet] = useState<string>();
  const [state, setState] = useState<'idle' | 'locating' | 'no_location' | 'save_error' | 'pick_first'>('idle');
  const [moving, setMoving] = useState(false);
  const [mapOff, setMapOff] = useState(false);
  const mapRef = useRef<MapLibreMap | null>(null);
  const ownMove = useRef(false);
  const kinds = useRef<HTMLFieldSetElement>(null);
  const name = useId();
  const hint = useId();
  const [center] = useState(() => (draft.at ? { ...draft.at, zoom: 17.5 } : FIRST_LOOK));

  const goTo = useCallback((to: Spot) => {
    setSpot(to);
    const map = mapRef.current;
    if (!map) return;
    ownMove.current = true;
    const view = { center: [to.lon, to.lat] as [number, number], zoom: Math.max(map.getZoom(), 17.5) };
    if (prefersReducedMotion()) map.jumpTo(view);
    else map.easeTo({ ...view, duration: 500 });
  }, []);

  // Where location is already allowed, start at the walker. Otherwise ask only when they press the button.
  useEffect(() => {
    if (draft.at) return;
    let live = true;
    void navigator.permissions?.query({ name: 'geolocation' }).then(async (p) => {
      if (p.state !== 'granted' || !live) return;
      const here = await locate().catch(() => null);
      if (here && live) goTo(here);
    }, () => undefined);
    return () => {
      live = false;
    };
  }, [draft.at, goTo]);

  const latestSpot = useRef(spot);
  useEffect(() => {
    latestSpot.current = spot;
  }, [spot]);

  const onMap = useCallback((map: MapLibreMap | null) => {
    mapRef.current = map;
    if (!map) return;
    // A place found before the map was ready.
    const known = latestSpot.current;
    if (known) map.jumpTo({ center: [known.lon, known.lat], zoom: 17.5 });
    map.on('movestart', () => setMoving(true));
    map.on('moveend', () => {
      setMoving(false);
      if (ownMove.current) {
        ownMove.current = false;
        return;
      }
      const c = map.getCenter();
      const now = latestSpot.current;
      // A resize (the sheet opening) ends a move too, without going anywhere.
      if (now && Math.abs(c.lng - now.lon) < 1e-6 && Math.abs(c.lat - now.lat) < 1e-6) return;
      if (map.getZoom() < SPOT_ZOOM) return;
      setSpot({ lon: c.lng, lat: c.lat });
      setState((s) => (s === 'no_location' ? 'idle' : s));
    });
    // Tapping a spot does the same as dragging the map under the pin.
    map.on('click', (e) => {
      map.easeTo({ center: e.lngLat, zoom: Math.max(map.getZoom(), SPOT_ZOOM + 1), duration: prefersReducedMotion() ? 0 : 300 });
    });
    map.on('idle', () => {
      void import('../map/MapView').then(({ streetNear }) => {
        if (mapRef.current !== map) return;
        setStreet(map.getZoom() >= SPOT_ZOOM ? streetNear(map, map.project(map.getCenter()), 90) : undefined);
      });
    });
  }, []);

  async function here() {
    setState('locating');
    const found = await locate().catch(() => null);
    setState(found ? 'idle' : 'no_location');
    if (found) goTo(found);
    return found;
  }

  async function pin() {
    if (!hazard) {
      setState('pick_first');
      kinds.current?.querySelector('input')?.focus();
      return;
    }
    const at = spot ?? (await here());
    if (!at) return;
    const item = await queueReport({ hazard, ...at }).catch(() => null);
    if (!item) return setState('save_error');
    void navigate('/report/pin/' + encodeURIComponent(item.id), { replace: true });
  }

  const where = !spot
    ? mapOff ? m.share_report_map_off() : m.share_report_nowhere()
    : street
      ? m.share_report_near({ street })
      : m.share_report_at_pin();
  const back = draft.at
    ? { to: `/#18/${draft.at.lat.toFixed(5)}/${draft.at.lon.toFixed(5)}`, label: m.report_done_map() }
    : { to: '/', label: m.report_done_map() };

  return (
    <MapTask
      label={m.share_report_title()}
      back={back}
      className="rp-new"
      fabs={!mapOff && <ZoomButtons map={() => mapRef.current} />}
      map={
        <>
          <TaskMap center={center} onMap={onMap} describedBy={hint} onOff={() => setMapOff(true)} />
          <p id={hint} className="sr">{m.share_report_map_hint()}</p>
          {mapOff ? <p className="mt-off">{m.share_report_map_off()}</p> : <SpotPin lifted={moving} />}
        </>
      }
      foot={
        <button type="button" className="r2-btn r2-btn-primary" disabled={state === 'locating'} onClick={() => void pin()}>
          <Icon name="report" />
          {m.offline_pin_button()}
        </button>
      }
    >
      <div>
        <h1 tabIndex={-1}>{m.share_report_title()}</h1>
        {draft.what && <p className="r2-sub">{m.share_report_about({ place: draft.what })}</p>}
      </div>
      <div className="r2-card rp-spot">
        <Icon name="place" variant="tint" />
        <div>
          <p className="rp-spot-name" role="status">
            {state === 'locating' ? m.offline_pin_locating() : where}
          </p>
          {!mapOff && <p className="r2-sub">{m.share_report_move()}</p>}
        </div>
        <button type="button" className="r2-btn r2-btn-tonal rp-here" disabled={state === 'locating'} aria-label={m.share_report_here_button()} onClick={() => void here()}>
          <Icon name="locate" />
        </button>
      </div>
      {state === 'no_location' && <p className="rp-note" role="alert">{m.offline_pin_location_error()}</p>}
      <fieldset className="rp-tiles" ref={kinds} aria-describedby={state === 'pick_first' ? `${name}-e` : undefined}>
        <legend className="r2-section-title">{m.share_report_what()}</legend>
        {state === 'pick_first' && <p id={`${name}-e`} className="rp-error" role="alert">{m.share_report_pick_first()}</p>}
        <div className="rp-tile-grid">
          {HAZARD_UI.map((h) => (
            <label key={h.id} className="rp-tile">
              <input
                type="radio"
                name={name}
                value={h.id}
                checked={hazard === h.id}
                onChange={() => {
                  setHazard(h.id);
                  setState((s) => (s === 'pick_first' ? 'idle' : s));
                }}
              />
              <Icon name={h.icon} size={28} variant="tint" />
              <span>{h.label()}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {state === 'save_error' && <p className="rp-error" role="alert">{m.atlas_needs_pin_error()}</p>}
      <p className="r2-sub">{m.share_report_private()}</p>
      <ReportSteps />
    </MapTask>
  );
}
