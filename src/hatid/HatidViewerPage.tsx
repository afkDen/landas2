import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { Disclosure } from '../account/Disclosure';
import '../account/account.css';
import { ApiError } from '../account/api';
import { m } from '../i18n';
import { formatClock, formatDistance } from '../i18n/format';
import { MapTask } from '../reports/MapTask';
import { Icon } from '../ui/Icon';
import { FocusCard, Rows } from '../ui/Page';
import { LoadingRows } from '../ui/States';
import { call, needsHomeScreen, pushSupported, subscribe, type EndedView, type ViewerView } from './api';
import { SID_RE, importKey, keyFromHash, open, posLabel, randomText, unpackBox, type Position, type SharedRoute } from './crypto';
import { TIME_MARK, dropFollow, getFollow, saveFollow } from './follows';
import { HATID, freshness, remainingAlong, type Kind } from './rules';
import { WalkMap, WalkMark } from './WalkMap';
import './hatid.css';

/**
 * The contact's view of a Hatid walk (SPEC AC20; docs/VOICE.md §9.3). No account: the link is the permission and
 * its fragment holds the key, so this page decrypts what the server only stores. No turtle anywhere on this page
 * (DESIGN.md §15): a contact may be reading it in a worrying moment.
 */

type Phase = 'loading' | 'broken' | 'live' | 'ended';
/** How the walk ended, as the server kept it for 24 hours; the name is opened here with the link key. */
type Ending = { reason: EndedView['ended']['reason']; at: number; name: string | null };

function viewerId(): string {
  try {
    const saved = sessionStorage.getItem('landas-hatid-viewer');
    if (saved && /^[A-Za-z0-9_-]{22}$/.test(saved)) return saved;
    const id = randomText(16);
    sessionStorage.setItem('landas-hatid-viewer', id);
    return id;
  } catch {
    return randomText(16);
  }
}

export function Component() {
  const { id = '' } = useParams();
  const [keyText] = useState(() => keyFromHash(window.location.hash));
  const [phase, setPhase] = useState<Phase>(() => (keyText && SID_RE.test(id) ? 'loading' : 'broken'));
  const [route, setRoute] = useState<SharedRoute | null>(null);
  const [pos, setPos] = useState<Position | null>(null);
  const [view, setView] = useState<ViewerView | null>(null);
  const [ending, setEnding] = useState<Ending | null>(null);
  const [offline, setOffline] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!keyText || !SID_RE.test(id)) return;
    let alive = true;
    let timer: number | undefined;
    let failures = 0;
    let lastSeq = 0;
    let routeBox = '';
    const viewer = viewerId();
    const keyPromise = importKey(keyText);

    async function poll() {
      clearTimeout(timer);
      try {
        const answer = await call<ViewerView | EndedView>('GET', `/api/hatid/${id}`, undefined, { 'x-hatid-viewer': viewer });
        if (!alive) return;
        const key = await keyPromise;
        if ('ended' in answer) {
          // The walk is over: no position or route any more, only why and when. Stop asking.
          const { reason, at, name: box } = answer.ended;
          let name: string | null = null;
          if (box) name = await open<{ name: string }>(key, id, 'name', unpackBox(box)).then((n) => n.name, () => null);
          if (!alive) return;
          setEnding({ reason, at, name });
          setPhase('ended');
          void dropFollow(id).catch(() => {});
          return;
        }
        const v = answer;
        if (v.route && v.route !== routeBox) {
          setRoute(await open<SharedRoute>(key, id, 'route', unpackBox(v.route)));
          routeBox = v.route;
        }
        // Positions only move forward (THREAT_MODEL H4): an older or replayed one is ignored.
        if (v.pos && v.seq > lastSeq) {
          setPos(await open<Position>(key, id, posLabel(v.seq), v.pos));
          lastSeq = v.seq;
        }
        if (!alive) return;
        setView(v);
        setOffline(false);
        setPhase('live');
        failures = 0;
      } catch (err) {
        if (!alive) return;
        if (err instanceof ApiError && err.status === 404) {
          setPhase('ended');
          void dropFollow(id).catch(() => {});
          return;
        }
        if (!(err instanceof ApiError)) {
          // The key does not open this walk: the link was cut short or changed.
          setPhase((p) => (p === 'live' ? p : 'broken'));
          if (!routeBox) return;
        }
        failures++;
        setOffline(true);
      }
      setNow(Date.now());
      const wait = failures ? Math.min(60_000, 10_000 * failures) : document.hidden ? 30_000 : 10_000;
      timer = window.setTimeout(() => void poll(), wait);
    }
    const onVisible = () => {
      if (!document.hidden) void poll();
    };
    document.addEventListener('visibilitychange', onVisible);
    void poll();
    // The "Updated just now" line ages on its own between polls.
    const clock = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      alive = false;
      clearTimeout(timer);
      clearInterval(clock);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [id, keyText]);

  if (phase === 'broken')
    return (
      <Page title={m.hatid_viewer_broken_title()} intro={m.hatid_viewer_broken_body()}>
        <Safety name={null} />
      </Page>
    );
  if (phase === 'ended' && ending) {
    // Someone who watched the walk already knows the name; someone who opens the link late reads it from the note.
    // Older links have no sealed name: the words then name no one.
    const name = route?.name ?? ending.name;
    const time = formatClock(new Date(ending.at));
    const [title, intro] =
      ending.reason === 'arrived'
        ? [name ? m.hatid_viewer_arrived_title({ name, time }) : m.hatid_viewer_arrived_title_anon({ time }), m.hatid_viewer_arrived_body()]
        : ending.reason === 'stopped'
          ? [name ? m.hatid_viewer_stopped_title({ name, time }) : m.hatid_viewer_stopped_title_anon({ time }), m.hatid_viewer_stopped_body()]
          : [m.hatid_viewer_expired_title({ time }), m.hatid_viewer_expired_body()];
    return (
      <Page title={title} intro={intro} live icon={ending.reason === 'arrived' ? 'arrive' : 'share'}>
        <Safety name={ending.reason === 'arrived' ? null : name} />
        <Next />
      </Page>
    );
  }
  if (phase === 'ended')
    return (
      <Page title={m.hatid_viewer_ended_title()} intro={m.hatid_viewer_ended_body()} live icon="share">
        <Safety name={route?.name ?? null} />
        <Next />
      </Page>
    );
  if (!view || !route) return <FocusCard><LoadingRows count={2} /></FocusCard>;

  const deadline = view.deadline_at;
  // When the server cannot be reached, lateness is worked out here (THREAT_MODEL H7). Otherwise the server's
  // answer wins: it knows when the walker said "I'm OK".
  const localLate = now >= deadline + view.grace_s * 1000 + HATID.answerMs;
  const alert: Kind | null = view.alert ?? (offline && localLate ? 'overdue' : null);
  return <Live sid={id} route={route} pos={pos} view={view} alert={alert} offline={offline} now={now} />;
}

function Page({ title, intro, children, live, icon }: {
  title: string;
  intro: string;
  children?: React.ReactNode;
  live?: boolean;
  icon?: string;
}) {
  return (
    <FocusCard labelledBy="hatid-title">
      <header className="hatid-head">
        {icon && <span className="hatid-end-mark"><Icon name={icon} variant="tint" /></span>}
        <p className="r2-sub">{m.hatid_viewer_kicker()}</p>
        <h1 id="hatid-title">{title}</h1>
        <p role={live ? 'status' : undefined}>{intro}</p>
      </header>
      {children}
    </FocusCard>
  );
}

/** Always in reach; red only when the walk needs attention, so a calm walk looks calm. */
function Call911({ urgent }: { urgent: boolean }) {
  return (
    <a className={urgent ? 'r2-btn hatid-sos' : 'r2-btn r2-btn-secondary hatid-call'} href="tel:911">
      <Icon name="call" />
      {m.hatid_viewer_call_button()}
    </a>
  );
}

/** After the walk: where to go from a page that has nothing left to show. */
function Next() {
  return (
    <section className="hatid-next" aria-labelledby="hatid-next">
      <h2 id="hatid-next" className="r2-section-title">{m.hatid_viewer_next()}</h2>
      <Rows rows={[
        { key: 'share', icon: 'navigate', title: m.hatid_viewer_next_share(), sub: m.hatid_viewer_next_share_sub(), to: '/?find=1' },
        { key: 'private', icon: 'eye', title: m.hatid_viewer_next_private(), sub: m.hatid_viewer_next_private_sub(), to: '/privacy' },
      ]} />
    </section>
  );
}

function Safety({ name }: { name: string | null }) {
  return (
    <div className="hatid-safety">
      {name && <p>{m.hatid_viewer_cannot({ name })}</p>}
      <Call911 urgent={false} />
      <p className="r2-sub">{m.hatid_viewer_aid()}</p>
    </div>
  );
}

function Live({
  sid,
  route,
  pos,
  view,
  alert,
  offline,
  now,
}: {
  sid: string;
  route: SharedRoute;
  pos: Position | null;
  view: ViewerView;
  alert: Kind | null;
  offline: boolean;
  now: number;
}) {
  const name = route.name;
  const headline =
    alert === 'overdue'
      ? m.hatid_viewer_overdue({ name })
      : alert === 'stop'
        ? m.hatid_viewer_stop({ name })
        : m.hatid_viewer_walking({ name, placeName: route.to });
  const fresh = pos ? freshness(pos.t, now) : null;
  const freshText =
    fresh === 'now'
      ? m.hatid_viewer_fresh_now()
      : fresh === 'minutes'
        ? m.hatid_viewer_fresh_minutes()
        : fresh === 'old'
          ? m.hatid_viewer_fresh_old({ time: formatClock(new Date(pos!.t)) })
          : m.hatid_viewer_waiting({ name });
  const left = pos ? remainingAlong(route.line, pos) : route.distanceM;
  // Announce what changed in meaning, not every position.
  const announcement = `${headline} ${fresh === 'old' ? freshText : ''}`.trim();

  return (
    <MapTask
      label={m.route_hatid_viewer()}
      className="hatid-viewer"
      map={
        <WalkMap
          route={route.line}
          at={pos}
          walker={name}
          to={route.to}
          label={m.hatid_viewer_map_aria({ name, placeName: route.to })}
        />
      }
      foot={<Call911 urgent={!!alert} />}
    >
      <header className="hatid-head" data-alert={alert ?? undefined}>
        <p className="r2-sub">{m.hatid_viewer_kicker()}</p>
        <h1>{headline}</h1>
      </header>
      {offline && <p className="hatid-note">{m.hatid_viewer_offline()}</p>}
      <ul className="r2-card r2-rows hatid-marks">
        <li key={pos?.seq ?? 0} className="r2-row" data-tone={fresh === 'old' || !pos ? 'warn' : undefined} data-pulse={pos ? '' : undefined}>
          <WalkMark kind="you" />
          <span className="text"><b>{name}</b><span>{freshText}</span></span>
        </li>
        <li className="r2-row">
          <WalkMark kind="goal" />
          <span className="text">
            <b>{route.to}</b>
            {!alert && <span className="hatid-arrive">{m.hatid_viewer_arrive({ time: formatClock(new Date(view.deadline_at)) })}</span>}
            {pos && left > 30 && <span>{m.hatid_viewer_left({ distance: formatDistance(left) })}</span>}
          </span>
        </li>
      </ul>
      <p className="sr" role="status" aria-live="polite">
        {announcement}
      </p>
      <Messages sid={sid} name={name} to={route.to} view={view} />
      <div className="hatid-safety">
        <p>{m.hatid_viewer_cannot({ name })}</p>
        <p className="r2-sub">{m.hatid_viewer_aid()}</p>
      </div>
      <Disclosure label={m.hatid_more_button()}>
        <p>{m.hatid_viewer_more_private()}</p>
      </Disclosure>
    </MapTask>
  );
}

function Messages({ sid, name, to, view }: { sid: string; name: string; to: string; view: ViewerView }) {
  const [state, setState] = useState<'off' | 'on' | 'refused' | 'busy'>('off');
  useEffect(() => {
    let alive = true;
    getFollow(sid)
      .then((f) => alive && f && setState('on'))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [sid]);
  if (!view.push) return <p className="r2-sub">{m.hatid_viewer_push_unavailable()}</p>;
  if (state === 'on') return <p className="r2-sub" role="status">{m.hatid_viewer_push_on()}</p>;
  if (state === 'refused') return <p className="r2-sub" role="status">{m.hatid_viewer_push_off()}</p>;
  if (!pushSupported() || needsHomeScreen())
    return <p className="r2-sub">{needsHomeScreen() ? m.hatid_viewer_push_ios() : m.hatid_viewer_push_off()}</p>;
  return (
    <div className="r2-card r2-card-pad hatid-push">
      <p>{m.hatid_viewer_push_body({ name })}</p>
      <button
        type="button"
        className="r2-btn r2-btn-secondary"
        disabled={state === 'busy'}
        onClick={async () => {
          setState('busy');
          const { outcome } = await subscribe(sid);
          if (outcome !== 'on') return setState('refused');
          const t = (title: string, body: string) => ({ title, body });
          await saveFollow({
            sid,
            role: 'contact',
            link: window.location.pathname + window.location.hash,
            expiresAt: view.expires_at,
            texts: {
              stop: t(m.notif_hatid_stop_title({ name }), m.notif_hatid_stop_body({ name, time: TIME_MARK })),
              overdue: t(m.notif_hatid_overdue_title({ name }), m.notif_hatid_overdue_body({ name, time: TIME_MARK })),
              arrived: t(m.notif_hatid_arrived_title({ name }), m.notif_hatid_arrived_body({ name, placeName: to })),
              ended: t(m.notif_hatid_ended_title({ name }), m.notif_hatid_ended_body()),
            },
          }).catch(() => {});
          setState('on');
        }}
      >
        {m.hatid_active_push_button()}
      </button>
    </div>
  );
}
