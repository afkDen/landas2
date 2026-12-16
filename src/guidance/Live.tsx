import { useEffect, useRef, useState } from 'react';
import { m } from '../i18n';
import { formatDistance } from '../i18n/format';
import { Turtle } from '../ui/Turtle';
import type { Alerts } from './alerts';
import { prompt } from './prompts';
import { initial, upcoming, watchWalk, type Walk, type Snapshot } from './session';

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
  const session = useRef<ReturnType<typeof watchWalk> | null>(null);
  useEffect(() => {
    const instance = watchWalk(walk, alerts, set, setAwake);
    session.current = instance;
    return () => {
      instance.stop();
      session.current = null;
      alerts.cancel();
    };
  }, [walk, alerts]);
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
        <button className="btn btn-secondary" onClick={() => lock(true)}>
          {m.guide_pocket()}
        </button>
        <button className="btn btn-secondary" onClick={finish}>
          {m.guide_stop()}
        </button>
      </div>
      {!awake && <p role="status">{m.guide_awake()}</p>}
      {alerts.enabled && feedback && feedback !== m.guide_confirmed() && <p role="status">{feedback}</p>}
      {pocket && <Pocket unlock={() => lock(false)} />}
    </section>
  );
}
