/**
 * One-tap hazard pin that works with or without signal (SPEC AC12). The pin is always saved on the phone first
 * (outbox.ts), then sent straight away when there is signal; otherwise it waits and is sent when the phone is back
 * online. The full report (photo, details, lifecycle) builds on this screen later.
 */
import { useId, useState } from 'react';
import { Link } from 'react-router';
import { m } from '../i18n';
import { Turtle } from '../ui/Turtle';
import { Icon } from '../ui/Icon';
import { flushOutbox, queueReport } from './outbox';
import './offline.css';

const HAZARDS = [
  { id: 'blocked_sidewalk', icon: 'hazard-blocked-sidewalk', label: m.app_icon_hazard_blocked_sidewalk_aria },
  { id: 'broken_surface', icon: 'hazard-broken-surface', label: m.app_icon_hazard_broken_surface_aria },
  { id: 'no_curb_ramp', icon: 'hazard-no-curb-ramp', label: m.app_icon_hazard_no_curb_ramp_aria },
  { id: 'flooding', icon: 'hazard-flooding', label: m.app_icon_hazard_flooding_aria },
  { id: 'construction', icon: 'hazard-construction', label: m.app_icon_hazard_construction_aria },
  { id: 'light_out', icon: 'hazard-light-out', label: m.app_icon_hazard_light_out_aria },
] as const;

type State = 'save_error' | 'idle' | 'locating' | 'location_error' | 'sent' | 'saved_offline' | 'saved_later';

function here(): Promise<{ lon: number; lat: number }> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('no location'));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lon: p.coords.longitude, lat: p.coords.latitude }),
      reject,
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 },
    );
  });
}

export function QuickPin() {
  const [hazard, setHazard] = useState<string>(HAZARDS[0].id);
  const [state, setState] = useState<State>('idle');
  const name = useId();

  const pin = async () => {
    setState('locating');
    let at: { lon: number; lat: number };
    try {
      at = await here();
    } catch {
      setState('location_error');
      return;
    }
    const item = await queueReport({ hazard, ...at }).catch(() => null);
    if (!item) {
      setState('save_error');
      return;
    }
    if (!navigator.onLine) {
      setState('saved_offline');
      return;
    }
    await flushOutbox().catch(() => null);
    const { listOutbox } = await import('./outbox');
    const still = (await listOutbox()).some((r) => r.id === item.id);
    setState(!still ? 'sent' : navigator.onLine ? 'saved_later' : 'saved_offline');
  };

  const done = state === 'sent' || state === 'saved_offline' || state === 'saved_later';
  return (
    <section className="folio">
      <header className="folio-heading">
        <h1>{m.offline_pin_title()}</h1>
        <p>{m.offline_pin_body()}</p>
      </header>
      <div className="folio-body off-page">
        {!done && (
          <>
            <fieldset className="off-hazards" disabled={state === 'locating'}>
              <legend className="off-label">{m.offline_pin_legend()}</legend>
              {HAZARDS.map((h) => (
                <label key={h.id} className="off-hazard">
                  <input
                    type="radio"
                    name={name}
                    value={h.id}
                    checked={hazard === h.id}
                    onChange={() => setHazard(h.id)}
                  />
                  <Icon name={h.icon} size={32} />
                  <span>{h.label()}</span>
                </label>
              ))}
            </fieldset>
            <button
              type="button"
              className="btn btn-primary off-primary"
              disabled={state === 'locating'}
              onClick={() => void pin()}
            >
              <Icon name="report" />
              {m.offline_pin_button()}
            </button>
          </>
        )}
        <div role="status" className="off-pin-status">
          {state === 'locating' && <p className="off-busy">{m.offline_pin_locating()}</p>}
          {state === 'save_error' && <p className="off-note">{m.atlas_needs_pin_error()}</p>}
          {state === 'location_error' && <p className="off-note">{m.offline_pin_location_error()}</p>}
          {state === 'sent' && <p className="off-size">{m.offline_pin_sent()}</p>}
          {state === 'saved_offline' && <p className="off-size">{m.offline_pin_saved_offline()}</p>}
          {state === 'saved_later' && <p className="off-size">{m.offline_pin_saved_later()}</p>}
        </div>
        {done && (
          <div className="off-actions">
            <Link className="btn btn-primary" to="/">
              {m.route_home()}
            </Link>
            <button type="button" className="btn btn-quiet" onClick={() => setState('idle')}>
              {m.offline_pin_another_button()}
            </button>
          </div>
        )}
      </div>
      <div className="folio-note folio-tip">
        <Turtle state={done ? 'success' : 'explaining'} size={88} />
        <p>{m.atlas_needs_pin()}</p>
      </div>
    </section>
  );
}
