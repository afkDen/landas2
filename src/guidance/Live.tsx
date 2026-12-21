import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { Link } from 'react-router';
import { setDisplay } from '../app/display';
import { useHatid } from '../hatid/active';
import { m } from '../i18n';
import { formatArrival, formatDistance, formatWalkTime } from '../i18n/format';
import { applyModes } from '../modes/modes';
import { reportsAlong } from '../modes/reports';
import { useModes } from '../modes/store';
import { queueReport } from '../offline/outbox';
import { LegList } from '../routing/LegList';
import { alongLine, legs, streetOnto } from '../routing/legs';
import { aheadSentence, streetAt } from '../routing/report-words';
import { stillLeftM } from '../routing/still-left';
import { Icon } from '../ui/Icon';
import { useWide } from '../ui/media';
import { Panel } from '../ui/Panel';
import type { Alerts } from './alerts';
import { Arrived } from './Arrived';
import { cueIcon, thenLine } from './cue-view';
import { GuideMap } from './GuideMap';
import { Pocket } from './Pocket';
import { closureText, prompt } from './prompts';
import { initial, upcoming, watchWalk, type Snapshot, type Walk } from './session';
import { WalkOptions } from './WalkOptions';

/** A reported problem on the way shows on screen from this far ahead, and is spoken once from SPEAK_AT_M. */
const SHOW_AHEAD_M = 150;
const SPEAK_AT_M = 60;

// The post-trip questions are fetched while walking, so arriving without signal still works. If they never came, the
// arrival is shown without them.
const loadPostTrip = () => import('../reports/PostTrip');
const PostTrip = lazy(() => loadPostTrip().then((mod) => ({ default: mod.PostTrip }), () => ({ default: () => null })));

/** How much of the map the banner and the foot cover on a phone, kept current as they wrap or grow with the text size. */
function useCover(top: RefObject<HTMLElement | null>, bottom: RefObject<HTMLElement | null>, wide: boolean) {
  const [cover, setCover] = useState({ top: 0, bottom: 0 });
  useLayoutEffect(() => {
    const read = () => {
      const next = { top: top.current?.offsetHeight ?? 0, bottom: bottom.current?.offsetHeight ?? 0 };
      setCover((was) => (was.top === next.top && was.bottom === next.bottom ? was : next));
    };
    read();
    const watch = new ResizeObserver(read);
    for (const el of [top.current, bottom.current]) if (el) watch.observe(el);
    return () => watch.disconnect();
  }, [top, bottom, wide]);
  return wide ? { top: 0, bottom: 0 } : cover;
}

/**
 * Live guidance (W3-GO): the map always in view and turned the way the walker goes, the next instruction on top, time
 * left and End below. Everything on it is also said by voice, vibration and to screen readers.
 */
export function Live({ walk, alerts, feedback, say, end, finish }: {
  walk: Walk;
  alerts: Alerts;
  feedback: string;
  say: (message: string) => void;
  /** Stop before arriving: back to the plan. */
  end: () => void;
  /** Done after arriving: `home` unless a link already leads somewhere. */
  finish: (home: boolean) => void;
}) {
  const wide = useWide();
  const [snapshot, set] = useState<Snapshot>(() => ({ guide: initial(walk), route: walk.route, doneM: 0 }));
  const [pocket, lock] = useState(false);
  const [more, setMore] = useState(false);
  const [voice, setVoice] = useState(alerts.enabled);
  const [awake, setAwake] = useState(true);
  const [pins, setPins] = useState<string[]>([]);
  const pinSaving = useRef(false);
  const [pinError, setPinError] = useState('');
  const session = useRef<ReturnType<typeof watchWalk> | null>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const footRef = useRef<HTMLDivElement>(null);
  const cover = useCover(topRef, footRef, wide);
  useEffect(() => void loadPostTrip().catch(() => {}), []);
  const shellRef = useRef<HTMLDivElement>(null);
  const [sheetH, setSheetH] = useState(0);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, []);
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
  const { guide, routing, denied, route } = snapshot;
  const { share, status: hatid } = useHatid();
  // Remember that this walk was shared, so the arrived screen can say sharing stopped (and not after a later walk).
  const [sharedThisWalk, setSharedThisWalk] = useState(false);
  if (share && !sharedThisWalk) setSharedThisWalk(true);
  // Problems people reported on this way that do not close it for this walker: said once, shown while near.
  const modes = useModes();
  const along = useMemo(
    () => reportsAlong(route.geometry, modes.reports, applyModes(walk.profile, modes, new Date())).filter((a) => a.effect !== 'closed'),
    [route, walk.profile, modes],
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
  // The arrived card is as tall as what it says; the place stays in view above it.
  useLayoutEffect(() => {
    const sheet = arrived && !wide ? shellRef.current?.querySelector<HTMLElement>('.r2-sheet') : null;
    if (!sheet) return;
    const watch = new ResizeObserver(() => setSheetH(sheet.offsetHeight));
    watch.observe(sheet);
    return () => watch.disconnect();
  }, [arrived, wide]);
  // Arriving ends a Hatid share: contacts who turned on messages hear "has arrived", and the server deletes it.
  const sharing = share?.id;
  useEffect(() => {
    if (!arrived || !sharing) return;
    void import('../hatid/share').then((mod) => mod.stopShare('arrived')).catch(() => {});
  }, [arrived, sharing]);
  const vertices = useMemo(() => alongLine(route.geometry), [route]);
  const parts = useMemo(() => legs(route), [route]);

  const tracking = guide.status === 'tracking';
  const { at } = snapshot;
  const map = (
    <div className="map-shell-map">
      <GuideMap
        route={route}
        name={walk.to.name}
        profile={walk.profile}
        progressM={guide.progressM}
        at={at && !tracking && !arrived ? [at.lon, at.lat] : undefined}
        sure={tracking || arrived}
        cover={arrived ? { top: 0, bottom: 0 } : cover}
      />
    </div>
  );
  const shell = (children: ReactNode, state: string) => (
    <div ref={shellRef} className="map-shell walk-shell guide" data-state={state} style={{ '--guide-foot': `${arrived ? sheetH : cover.bottom}px` } as CSSProperties}>
      {children}
      {map}
    </div>
  );

  if (arrived) {
    return shell(
      <Arrived
        to={walk.to}
        leftM={stillLeftM(route, walk.to)}
        distanceM={snapshot.doneM + guide.progressM}
        pins={pins}
        hatidStopped={sharedThisWalk && !share && hatid.ended === 'arrived'}
        finish={finish}
      >
        <Suspense fallback={null}>
          <PostTrip walked={walked} />
        </Suspense>
      </Arrived>,
      'arrived',
    );
  }

  const next = upcoming(guide);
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
  const near = guide.remainingM < 15;
  const words = notice ?? (next ? prompt(next).text : near ? m.guide_here() : m.guide_ahead());
  const icon = notice
    ? guide.status === 'off-route' || busy ? 'navigate' : 'locate'
    : next ? cueIcon(next) : near ? 'arrive' : 'straight';
  const onto = !notice && next ? streetOnto(route, next.index) : null;
  const index = vertices.findLastIndex((d) => d <= guide.progressM);
  const on = !notice && !next && !near ? streetAt(route, index) : null;
  const then = !notice && next ? thenLine(guide.internal.path.landmarks, next) : null;
  const offer = guide.closure || failed;
  // The same pace the plan promised, over what is left.
  const leftS = route.distanceM > 0 ? route.durationS * Math.min(1, guide.remainingM / route.distanceM) : 0;
  const done = Math.min(1, guide.progressM / Math.max(1, guide.progressM + guide.remainingM));

  const banner = (
    <div className="guide-sign" data-kind={notice ? 'notice' : (next?.kind ?? 'ahead')}>
      <Icon name={icon} className="guide-turn" />
      {next && !notice && next.distanceM >= 5 && <p className="guide-dist">{formatDistance(next.distanceM)}</p>}
      <div className="guide-what">
        <h1 aria-live="polite" aria-atomic="true">{words}</h1>
        {onto && <p>{m.walk_onto({ street: onto })}</p>}
        {on && <p>{m.walk_on({ street: on })}</p>}
      </div>
    </div>
  );
  // One thing at a time over the map: how the voice works can wait until nothing more pressing is up.
  const quietFeedback = !notice && routing !== 'changed' && !offer && voice && feedback && feedback !== m.guide_confirmed() && feedback !== m.guide_question();
  const notices = (
    <>
      {routing === 'changed' && <p className="guide-note" role="status">{m.guide_changed()}</p>}
      {aheadReport && !guide.closure && (
        <p className="guide-note guide-report" role="status" data-testid="guide-report">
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
        <button type="button" className="r2-btn r2-btn-secondary" onClick={() => session.current?.locate()}>
          {m.place_route_try_again_button()}
        </button>
      )}
      {offer && !busy && (
        <div className="guide-note guide-warning" role="alert">
          {guide.closure && <strong>{closureText(guide.closure)}</strong>}
          {failed && notice !== m.guide_failed() && <p>{m.guide_failed()}</p>}
          {(tracking || guide.status === 'off-route') && (
            <button type="button" className="r2-btn r2-btn-primary" onClick={() => void session.current?.reroute()}>
              {failed ? m.atlas_trip_retry() : m.guide_change()}
            </button>
          )}
        </div>
      )}
      {pins.length > 0 && <p className="guide-note" role="status">{m.guide_pin_saved({ count: pins.length })}</p>}
      {pinError && <p className="guide-note guide-warning" role="alert">{pinError}</p>}
      {!awake && <p className="guide-note" role="status">{m.guide_awake()}</p>}
      {quietFeedback && (
        <div className="guide-note">
          <p role="status">{feedback}</p>
          <button type="button" className="btn-icon-quiet" aria-label={m.app_icon_close_aria()} onClick={() => say('')}>
            <Icon name="close" />
          </button>
        </div>
      )}
    </>
  );
  const turnOnVoice = () => {
    alerts.configure({ enabled: true });
    alerts.unlock();
    setVoice(true);
    setDisplay({ voice: true });
    session.current?.repeat();
  };
  /** In a pocket only sound or a buzz can tell the next turn, so with both off the voice goes on. */
  const pocketView = () => {
    if (!alerts.enabled && !alerts.buzz) turnOnVoice();
    lock(true);
  };
  const first = voice || alerts.buzz ? (
    <button type="button" aria-disabled={!tracking || busy} onClick={() => session.current?.repeat()}>
      <Icon name="voice" />
      {m.guide_repeat()}
    </button>
  ) : (
    <button type="button" aria-label={m.walk_voice_aria()} onClick={turnOnVoice}>
      <Icon name="voice" />
      {m.walk_voice()}
    </button>
  );
  // Never disabled while saving: that would drop keyboard and switch focus mid-walk. pin() ignores a second tap.
  const pinButton = (
    <button type="button" aria-label={m.guide_pin_button()} onClick={() => void pin()}>
      <Icon name="report" />
      {wide ? m.guide_pin_button() : m.walk_pin()}
    </button>
  );
  const eta = (
    <div className="guide-eta">
      <p>
        <b>{formatWalkTime(leftS / 60)}</b>
        <span>
          {guide.remainingM >= 10 && <span>{m.guide_remaining({ distance: formatDistance(guide.remainingM) })}</span>}
          <span>{formatArrival(new Date(now + leftS * 1000))}</span>
        </span>
      </p>
      <button type="button" className="guide-more-open" aria-label={m.walk_more()} aria-haspopup="dialog" onClick={() => setMore(true)}>
        <Icon name="more-info" />
      </button>
      <button type="button" className="r2-btn r2-btn-secondary" onClick={end}>{m.walk_end()}</button>
      <span className="guide-bar" aria-hidden="true"><i style={{ transform: `scaleX(${done})` }} /></span>
    </div>
  );
  const overlays = (
    <>
      {pocket && <Pocket unlock={() => lock(false)} />}
      {more && (
        <WalkOptions
          alerts={alerts}
          feedback={feedback}
          say={say}
          sharing={!!share}
          changed={() => setVoice(alerts.enabled)}
          close={() => setMore(false)}
          pocket={() => {
            setMore(false);
            pocketView();
          }}
        />
      )}
    </>
  );
  const chip = then && (
    <p className="guide-then">
      <Icon name={then.icon} />
      {then.text}
    </p>
  );

  if (wide) {
    const ahead = parts.filter((leg) => leg.fromM > guide.progressM + (next ? next.distanceM + 1 : 0));
    return shell(
      <>
        <Panel
          label={m.atlas_trip_walk()}
          foot={
            <div className="guide-tools">
              {first}
              {pinButton}
              {!share && (
                <Link to="/hatid/new" aria-label={m.guide_hatid_button()}>
                  <Icon name="share" />
                  {m.app_icon_share_aria()}
                </Link>
              )}
            </div>
          }
        >
          {banner}
          {chip}
          {notices}
          {eta}
          <LegList id="walk-after" title={m.walk_after()} legs={ahead} />
        </Panel>
        {overlays}
      </>,
      'walking',
    );
  }
  return shell(
    <>
      <div className="guide-top" ref={topRef}>
        {banner}
        {chip}
        {notices}
      </div>
      <div className="guide-low" ref={footRef}>
        <div className="guide-tools">
          {first}
          {pinButton}
          <button type="button" aria-label={m.guide_pocket()} onClick={pocketView}>
            <Icon name="pocket" />
            {m.walk_pocket()}
          </button>
        </div>
        {eta}
      </div>
      {overlays}
    </>,
    'walking',
  );
}
