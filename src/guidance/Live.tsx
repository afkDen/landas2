import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { m } from '../i18n';
import { formatDistance } from '../i18n/format';
import { queueReport } from '../offline/outbox';
import { Icon } from '../ui/Icon';
import { Turtle } from '../ui/Turtle';
import type { Alerts } from './alerts';
import { prompt } from './prompts';
import { initial, upcoming, watchWalk, type Walk, type Snapshot } from './session';

const HAZARDS = [
  { id: 'blocked_sidewalk', icon: 'hazard-blocked-sidewalk', label: m.app_icon_hazard_blocked_sidewalk_aria },
  { id: 'broken_surface', icon: 'hazard-broken-surface', label: m.app_icon_hazard_broken_surface_aria },
  { id: 'no_curb_ramp', icon: 'hazard-no-curb-ramp', label: m.app_icon_hazard_no_curb_ramp_aria },
  { id: 'flooding', icon: 'hazard-flooding', label: m.app_icon_hazard_flooding_aria },
  { id: 'construction', icon: 'hazard-construction', label: m.app_icon_hazard_construction_aria },
  { id: 'light_out', icon: 'hazard-light-out', label: m.app_icon_hazard_light_out_aria },
] as const;

function Pocket({ unlock }: { unlock: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const timer = useRef<number | undefined>(undefined);
  function cancel() {
    clearTimeout(timer.current);
  }
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => {
      cancel();
      el.close();
    };
  }, []);
  return (
    <dialog ref={dialog} className="guide-pocket" aria-label={m.guide_pocket()} onCancel={unlock}>
      <p>
        {m.guide_lock()}
        <br />
        <small>{m.guide_tap()}</small>
      </p>
      <button
        type="button"
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          cancel();
          timer.current = window.setTimeout(unlock, 1400);
        }}
        onPointerCancel={cancel}
        onPointerUp={cancel}
        onLostPointerCapture={cancel}
        onContextMenu={(event) => event.preventDefault()}
        onClick={(event) => {
          if (event.detail === 0) unlock();
        }}
      >
        {m.guide_unlock()}
      </button>
    </dialog>
  );
}

function Glyph({ kind }: { kind?: string }) {
  const path =
    kind === 'left'
      ? 'M50 54V31Q50 18 37 18H9M21 6 9 18l12 12'
      : kind === 'right'
        ? 'M14 54V31Q14 18 27 18H55M43 6l12 12-12 12'
        : kind === 'u-turn'
          ? 'M50 54V26a17 17 0 0 0-34 0v20M5 35l11 11 11-11'
          : kind === 'crossing'
            ? 'M8 10h48M8 54h48M11 23v18m14-18v18m14-18v18m14-18v18'
            : kind === 'steps'
              ? 'M6 53h13V39h13V25h13V11h13'
              : kind === 'straight'
                ? 'M32 54V9M12 29 32 9l20 20'
                : 'M32 9a23 23 0 1 0 .01 0M32 24v9m0 9v.2';
  return (
    <svg
      viewBox="0 0 64 64"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={path} />
    </svg>
  );
}

export function Live({
  walk,
  alerts,
  feedback,
  finish,
}: {
  walk: Walk;
  alerts: Alerts;
  feedback: string;
  finish: () => void;
}) {
  const [snapshot, set] = useState<Snapshot>(() => ({ guide: initial(walk) }));
  const [pocket, lock] = useState(false);
  const [awake, setAwake] = useState(true);
  const [pinnedCount, setPinnedCount] = useState(0);
  const [pinSaving, setPinSaving] = useState(false);
  const [pinError, setPinError] = useState('');
  const session = useRef<ReturnType<typeof watchWalk> | null>(null);
  const pinTriggerRef = useRef<HTMLButtonElement>(null);
  const pinDialogRef = useRef<HTMLDialogElement>(null);
  const firstHazardRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const instance = watchWalk(walk, alerts, set, setAwake);
    session.current = instance;
    return () => {
      instance.stop();
      session.current = null;
      alerts.cancel();
    };
  }, [walk, alerts]);
  function openPin() {
    const el = pinDialogRef.current;
    if (!el || el.open) return;
    setPinError('');
    el.showModal();
    firstHazardRef.current?.focus();
  }
  function closePin() {
    const el = pinDialogRef.current;
    if (el?.open) el.close();
  }
  function handlePinClose() {
    setPinError('');
    pinTriggerRef.current?.focus();
  }
  async function pickHazard(hazard: string) {
    if (pinSaving) return;
    const at = session.current?.position() ?? walk.from;
    setPinSaving(true);
    setPinError('');
    try {
      await queueReport({ hazard, lon: at.lon, lat: at.lat });
      setPinnedCount((c) => c + 1);
      closePin();
      pinTriggerRef.current?.focus();
    } catch {
      setPinError(m.atlas_needs_pin_error());
    } finally {
      setPinSaving(false);
    }
  }
  const { guide, routing, denied } = snapshot;
  if (guide.status === 'arrived')
    return (
      <section className="guide trip-stack">
        <Turtle size={144} state="success" />
        <div role="status">
          <h1>{m.guide_arrived()}</h1>
        </div>
        <p>{walk.to.name}</p>
        <button className="btn btn-primary" onClick={finish}>
          {m.guide_finish()}
        </button>
        {pinnedCount > 0 && (
          <Link className="btn btn-quiet" to="/me/reports">
            {m.guide_finish_pins_link()}
          </Link>
        )}
      </section>
    );
  const next = upcoming(guide);
  const tracking = guide.status === 'tracking';
  const busy = routing === 'pending';
  const failed = routing === 'failed';
  const notice = denied
    ? m.guide_denied()
    : guide.status === 'weak'
      ? m.guide_weak()
      : busy
        ? m.guide_finding()
        : guide.status === 'waiting'
          ? m.guide_waiting()
          : guide.status === 'drifting'
            ? m.guide_drifting()
            : guide.status === 'off-route'
              ? failed
                ? m.guide_failed()
                : m.guide_off()
              : null;
  const words = notice ?? (next ? prompt(next).text : guide.remainingM < 15 ? m.guide_here() : m.guide_ahead());
  const offer = guide.closure || failed;
  return (
    <section className="guide trip-stack">
      <p className="guide-end">
        {m.atlas_trip_to()} <strong>{walk.to.name}</strong>
      </p>
      <div className="guide-sign">
        <Glyph kind={notice ? undefined : (next?.kind ?? 'straight')} />
        <div>
          {next && !notice && next.distanceM >= 5 && (
            <p>
              {m.guide_next()} · {formatDistance(next.distanceM)}
            </p>
          )}
          <h1 aria-live="polite" aria-atomic="true">
            {words}
          </h1>
        </div>
        {tracking && !busy && guide.remainingM >= 10 && (
          <p>{m.guide_remaining({ distance: formatDistance(guide.remainingM) })}</p>
        )}
      </div>
      {routing === 'changed' && <p role="status">{m.guide_changed()}</p>}
      {denied && (
        <button className="btn btn-primary" onClick={() => session.current?.locate()}>
          {m.place_route_try_again_button()}
        </button>
      )}
      {offer && !busy && (
        <div className="guide-warning" role="alert">
          {guide.closure && <strong>{m.guide_hazard()}</strong>}
          {failed && notice !== m.guide_failed() && <p>{m.guide_failed()}</p>}
          {(tracking || guide.status === 'off-route') && (
            <button className="btn btn-primary" onClick={() => void session.current?.reroute()}>
              {failed ? m.atlas_trip_retry() : m.guide_change()}
            </button>
          )}
        </div>
      )}
      <div className="guide-actions">
        {(alerts.enabled || alerts.buzz) && (
          <button
            className="btn btn-secondary"
            disabled={!tracking || busy}
            onClick={() => session.current?.repeat()}
          >
            {m.guide_repeat()}
          </button>
        )}
        <button ref={pinTriggerRef} type="button" className="btn btn-secondary" onClick={openPin}>
          {m.guide_pin_button()}
        </button>
        <button className="btn btn-secondary" onClick={() => lock(true)}>
          {m.guide_pocket()}
        </button>
        <button className="btn btn-secondary" onClick={finish}>
          {m.guide_stop()}
        </button>
      </div>
      {pinnedCount > 0 && (
        <p className="guide-pin-status" role="status">
          {m.guide_pin_saved({ count: pinnedCount })}
        </p>
      )}
      {!awake && <p role="status">{m.guide_awake()}</p>}
      {alerts.enabled && feedback && feedback !== m.guide_confirmed() && <p role="status">{feedback}</p>}
      {pocket && <Pocket unlock={() => lock(false)} />}
      <dialog
        ref={pinDialogRef}
        className="guide-pin-dialog"
        aria-labelledby="guide-pin-title"
        aria-describedby="guide-pin-desc"
        onCancel={(event) => {
          if (pinSaving) event.preventDefault();
        }}
        onClose={handlePinClose}
      >
        <div className="guide-pin-head">
          <h2 id="guide-pin-title" className="t-title">
            {m.offline_pin_title()}
          </h2>
          <p id="guide-pin-desc">{m.offline_pin_legend()}</p>
        </div>
        <div className="guide-pin-grid">
          {HAZARDS.map((h, i) => (
            <button
              key={h.id}
              ref={i === 0 ? firstHazardRef : undefined}
              type="button"
              className="btn btn-secondary guide-pin-choice"
              disabled={pinSaving}
              onClick={() => void pickHazard(h.id)}
            >
              <Icon name={h.icon} size={24} />
              <span>{h.label()}</span>
            </button>
          ))}
        </div>
        {pinError && (
          <p className="guide-pin-error" role="alert">
            {pinError}
          </p>
        )}
        <div className="guide-pin-foot">
          <button type="button" className="btn btn-quiet" disabled={pinSaving} onClick={closePin}>
            {m.needs_cancel()}
          </button>
        </div>
      </dialog>
    </section>
  );
}
