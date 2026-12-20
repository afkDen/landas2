import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { m } from '../i18n';
import { formatDistance } from '../i18n/format';
import { queueReport } from '../offline/outbox';
import { useHatid } from '../hatid/active';
import { applyModes } from '../modes/modes';
import { reportsAlong } from '../modes/reports';
import { useModes } from '../modes/store';
import { aheadSentence } from '../routing/report-words';
import { Icon } from '../ui/Icon';
import { Turtle } from '../ui/Turtle';
import type { Alerts } from './alerts';
import { closureText, prompt } from './prompts';

/** A reported problem on the way shows on screen from this far ahead, and is spoken once from SPEAK_AT_M. */
const SHOW_AHEAD_M = 150;
const SPEAK_AT_M = 60;
import { initial, upcoming, watchWalk, type Walk, type Snapshot } from './session';

// The post-trip questions load only after arrival.
const PostTrip = lazy(() => import('../reports/PostTrip').then((mod) => ({ default: mod.PostTrip })));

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
  const [pins, setPins] = useState<string[]>([]);
  const pinSaving = useRef(false);
  const [pinError, setPinError] = useState('');
  const session = useRef<ReturnType<typeof watchWalk> | null>(null);
  // Where this walk went, for the post-trip questions. It lives in the walk's memory and goes with it.
  const walked = useCallback(() => session.current?.walked() ?? [], []);
  useEffect(() => {
    const instance = watchWalk(walk, alerts, set, setAwake);
    session.current = instance;
    return () => {
      instance.stop();
      session.current = null;
      alerts.cancel();
    };
  }, [walk, alerts]);
  /**
   * One tap saves the place and time on this phone and nothing else happens: no dialog, no speech, so the next
   * direction is never cut off (AC14). The walker says what the problem was after arriving.
   */
  async function pin() {
    if (pinSaving.current) return;
    const at = session.current?.position() ?? walk.from;
    pinSaving.current = true;
    setPinError('');
    try {
      const saved = await queueReport({ lon: at.lon, lat: at.lat, fromWalk: true });
      setPins((list) => [...list, saved.id]);
      if (alerts.buzz) navigator.vibrate?.(40);
    } catch {
      setPinError(m.atlas_needs_pin_error());
    } finally {
      pinSaving.current = false;
    }
  }
  const { guide, routing, denied } = snapshot;
  const { share, status: hatid } = useHatid();
  // Remember that this walk was shared, so the arrived screen can say sharing stopped (and not after a later walk).
  const [sharedThisWalk, setSharedThisWalk] = useState(false);
  if (share && !sharedThisWalk) setSharedThisWalk(true);
  // Problems people reported on this way that do not close it for this walker: said once, shown while near.
  const modes = useModes();
  const along = useMemo(
    () => reportsAlong(walk.route.geometry, modes.reports, applyModes(walk.profile, modes, new Date())).filter((a) => a.effect !== 'closed'),
    [walk, modes],
  );
  const aheadReport = guide.status === 'tracking'
    ? along.find((a) => a.atM - guide.progressM >= -10 && a.atM - guide.progressM <= SHOW_AHEAD_M)
    : undefined;
  const spokenReports = useRef(new Set<string>());
  useEffect(() => {
    if (!aheadReport || spokenReports.current.has(aheadReport.report.id)) return;
    const distance = aheadReport.atM - guide.progressM;
    if (distance > SPEAK_AT_M) return;
    spokenReports.current.add(aheadReport.report.id);
    const problem = aheadSentence(aheadReport.report.hazard);
    alerts.play({ id: 'hazard', text: distance >= 20 ? m.guide_report_in({ problem, distance: formatDistance(distance) }) : problem });
  }, [aheadReport, guide.progressM, alerts]);
  const arrived = guide.status === 'arrived';
  // Arriving ends a Hatid share: contacts who turned on messages hear "has arrived", and the server deletes it.
  useEffect(() => {
    if (!arrived || !share) return;
    void import('../hatid/share').then((mod) => mod.stopShare('arrived')).catch(() => {});
  }, [arrived, share]);
  if (arrived)
    return (
      <section className="guide trip-stack">
        <Turtle size={144} state="success" />
        <div role="status">
          <h1>{m.guide_arrived()}</h1>
        </div>
        <p>{walk.to.name}</p>
        {sharedThisWalk && !share && hatid.ended === 'arrived' && <p role="status">{m.guide_hatid_stopped()}</p>}
        {pins.length > 0 ? (
          <>
            <p>{m.report_arrived_pins({ count: pins.length })}</p>
            <Link className="btn btn-primary" to={'/report/' + encodeURIComponent(pins[0]!)} onClick={finish}>
              {m.report_finish_title_button({ count: pins.length })}
            </Link>
            <button className="btn btn-secondary" onClick={finish}>
              {m.guide_finish()}
            </button>
          </>
        ) : (
          <button className="btn btn-primary" onClick={finish}>
            {m.guide_finish()}
          </button>
        )}
        <Suspense fallback={null}>
          <PostTrip walked={walked} />
        </Suspense>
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
      {aheadReport && !guide.closure && (
        <p className="guide-report" role="status" data-testid="guide-report">
          <Icon name="report" />
          <span>
            {m.guide_report_in({
              problem: aheadSentence(aheadReport.report.hazard),
              distance: formatDistance(Math.max(0, aheadReport.atM - guide.progressM)),
            })}
          </span>
        </p>
      )}
      {denied && (
        <button className="btn btn-primary" onClick={() => session.current?.locate()}>
          {m.place_route_try_again_button()}
        </button>
      )}
      {offer && !busy && (
        <div className="guide-warning" role="alert">
          {guide.closure && <strong>{closureText(guide.closure)}</strong>}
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
        {/* Never disabled while saving: that would drop keyboard and switch focus mid-walk. pin() ignores a second tap. */}
        <button type="button" className="btn btn-secondary" onClick={() => void pin()}>
          <Icon name="report" />
          {m.guide_pin_button()}
        </button>
        <button className="btn btn-secondary" onClick={() => lock(true)}>
          {m.guide_pocket()}
        </button>
        {!share && (
          <Link className="btn btn-secondary" to="/hatid/new">
            <Icon name="share" />
            {m.guide_hatid_button()}
          </Link>
        )}
        <button className="btn btn-secondary" onClick={finish}>
          {m.guide_stop()}
        </button>
      </div>
      {pins.length > 0 && (
        <p className="guide-pin-status" role="status">
          {m.guide_pin_saved({ count: pins.length })}
        </p>
      )}
      {pinError && (
        <p className="guide-pin-error" role="alert">
          {pinError}
        </p>
      )}
      {!awake && <p role="status">{m.guide_awake()}</p>}
      {alerts.enabled && feedback && feedback !== m.guide_confirmed() && <p role="status">{feedback}</p>}
      {pocket && <Pocket unlock={() => lock(false)} />}
    </section>
  );
}
