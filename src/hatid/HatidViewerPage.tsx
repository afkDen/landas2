import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router';
import { Disclosure } from '../account/Disclosure';
import '../account/account.css';
import { ApiError } from '../account/api';
import { useDisplay } from '../app/display';
import { m } from '../i18n';
import { formatClock, formatDistance } from '../i18n/format';
import { resolveArchives } from '../map/archives';
import { dataBaseUrl } from '../map/data-url';
import { useLowData } from '../offline/low-data';
import type { Route } from '../routing/types';
import { Icon } from '../ui/Icon';
import { call, needsHomeScreen, pushSupported, subscribe, type EndedView, type ViewerView } from './api';
import { SID_RE, importKey, keyFromHash, open, posLabel, randomText, unpackBox, type Position, type SharedRoute } from './crypto';
import { TIME_MARK, dropFollow, getFollow, saveFollow } from './follows';
import { HATID, freshness, remainingAlong, type Kind } from './rules';
import '../places/places.css';
import '../routing/trip.css';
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
      <Page title={title} intro={intro} live>
        <Safety name={ending.reason === 'arrived' ? null : name} />
      </Page>
    );
  }
  if (phase === 'ended')
    return (
      <Page title={m.hatid_viewer_ended_title()} intro={m.hatid_viewer_ended_body()} live>
        <Safety name={route?.name ?? null} />
      </Page>
    );
  if (!view || !route) return <section className="hatid-viewer" aria-busy="true" />;

  const deadline = view.deadline_at;
  // When the server cannot be reached, lateness is worked out here (THREAT_MODEL H7). Otherwise the server's
  // answer wins: it knows when the walker said "I'm OK".
  const localLate = now >= deadline + view.grace_s * 1000 + HATID.answerMs;
  const alert: Kind | null = view.alert ?? (offline && localLate ? 'overdue' : null);
  return <Live sid={id} route={route} pos={pos} view={view} alert={alert} offline={offline} now={now} />;
}

function Page({ title, intro, children, live }: { title: string; intro: string; children?: React.ReactNode; live?: boolean }) {
  return (
    <section className="hatid-viewer hatid-viewer-single">
      <header className="hatid-viewer-head">
        <p className="hatid-kicker">{m.hatid_viewer_kicker()}</p>
        <h1>{title}</h1>
        <p role={live ? 'status' : undefined}>{intro}</p>
      </header>
      <div className="hatid-viewer-side">{children}</div>
    </section>
  );
}

function Safety({ name }: { name: string | null }) {
  return (
    <div className="hatid-safety">
      {name && <p>{m.hatid_viewer_cannot({ name })}</p>}
      <a className="btn hatid-sos" href="tel:911">
        <Icon name="call" />
        {m.hatid_viewer_call_button()}
      </a>
      <p className="hatid-hint">{m.hatid_viewer_aid()}</p>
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
    <section className="hatid-viewer" data-alert={alert ?? undefined}>
      <header className="hatid-viewer-head">
        <p className="hatid-kicker">{m.hatid_viewer_kicker()}</p>
        <h1>{headline}</h1>
        {!alert && <p className="hatid-arrive">{m.hatid_viewer_arrive({ time: formatClock(new Date(view.deadline_at)) })}</p>}
      </header>
      <div className="hatid-viewer-side">
        <ul className="hatid-ledger">
          <li key={pos?.seq ?? 0} data-tone={fresh === 'old' || !pos ? 'warn' : undefined} data-pulse={pos ? '' : undefined}>
            <span className="hatid-ledger-mark" aria-hidden="true" />
            {freshText}
          </li>
          {pos && left > 30 && <li>{m.hatid_viewer_left({ distance: formatDistance(left) })}</li>}
          {offline && <li data-tone="warn">{m.hatid_viewer_offline()}</li>}
        </ul>
        <p className="sr" role="status" aria-live="polite">
          {announcement}
        </p>
        <Messages sid={sid} name={name} to={route.to} view={view} />
        <Safety name={name} />
        <Disclosure label={m.hatid_more_button()}>
          <p>{m.hatid_viewer_more_private()}</p>
        </Disclosure>
      </div>
      <ViewerMap route={route} pos={pos} />
    </section>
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
  if (!view.push) return <p className="hatid-hint">{m.hatid_viewer_push_unavailable()}</p>;
  if (state === 'on') return <p className="hatid-hint" role="status">{m.hatid_viewer_push_on()}</p>;
  if (state === 'refused') return <p className="hatid-hint" role="status">{m.hatid_viewer_push_off()}</p>;
  if (!pushSupported() || needsHomeScreen())
    return <p className="hatid-hint">{needsHomeScreen() ? m.hatid_viewer_push_ios() : m.hatid_viewer_push_off()}</p>;
  return (
    <div className="hatid-push">
      <p>{m.hatid_viewer_push_body({ name })}</p>
      <button
        type="button"
        className="btn btn-primary"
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

/** The walk on the real map with the walker's dot; a drawn sketch stays underneath when the map cannot load. */
function ViewerMap({ route, pos }: { route: SharedRoute; pos: Position | null }) {
  const host = useRef<HTMLDivElement>(null);
  const handle = useRef<{ setFocus: (at: { lon: number; lat: number } | null) => void; dispose: () => void } | null>(null);
  const { resolved, highContrast } = useDisplay();
  const lowData = useLowData();
  const lon = pos?.lon;
  const lat = pos?.lat;
  const at = lon !== undefined && lat !== undefined ? { lon, lat } : null;
  const atRef = useRef<{ lon: number; lat: number } | null>(null);
  const routes = useMemo(
    () => [{ kind: 'easiest', geometry: route.line, distanceM: route.distanceM } as unknown as Route],
    [route],
  );

  useEffect(() => {
    if (lowData || !host.current || route.line.length < 2) return;
    const ctrl = new AbortController();
    void (async () => {
      const archives = await resolveArchives(dataBaseUrl(), undefined, ctrl.signal);
      if (!archives || ctrl.signal.aborted || !host.current) return;
      const { createRouteMap } = await import('../routing/inset');
      if (ctrl.signal.aborted || !host.current) return;
      handle.current = createRouteMap({
        container: host.current,
        archives,
        theme: resolved,
        highContrast,
        routes,
        selectedIndex: 0,
        focusAt: atRef.current,
        interactive: true,
      });
    })().catch(() => {});
    return () => {
      ctrl.abort();
      handle.current?.dispose();
      handle.current = null;
    };
  }, [routes, resolved, highContrast, lowData, route.line.length]);

  useEffect(() => {
    const next = lon !== undefined && lat !== undefined ? { lon, lat } : null;
    atRef.current = next;
    handle.current?.setFocus(next);
  }, [lon, lat]);

  return (
    <figure className="hatid-map">
      <div
        className="trip-inset"
        role="img"
        aria-label={m.hatid_viewer_map_aria({ name: route.name, placeName: route.to })}
        data-at={at ? `${at.lat.toFixed(5)},${at.lon.toFixed(5)}` : undefined}
      >
        <Sketch line={route.line} at={at} />
        {!lowData && <div ref={host} aria-hidden="true" className="trip-map" data-interactive="true" />}
      </div>
      <a className="trip-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">
        {m.app_credit_osm()}
      </a>
    </figure>
  );
}

/** The route as a drawn line with the walker's dot: always there, even on low data or without WebGL. */
function Sketch({ line, at }: { line: Array<[number, number]>; at: { lon: number; lat: number } | null }) {
  if (line.length < 2) return null;
  const W = 320;
  const H = 180;
  const pad = 16;
  const k = Math.cos((line[0]![1] * Math.PI) / 180);
  const pts = at ? [...line, [at.lon, at.lat] as [number, number]] : line;
  const xs = pts.map(([x]) => x * k);
  const ys = pts.map(([, y]) => y);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const scale = Math.min((W - 2 * pad) / Math.max(maxX - minX, 1e-9), (H - 2 * pad) / Math.max(maxY - minY, 1e-9));
  const ox = (W - (maxX - minX) * scale) / 2;
  const oy = (H - (maxY - minY) * scale) / 2;
  const project = ([x, y]: [number, number]) => [ox + (x * k - minX) * scale, H - (oy + (y - minY) * scale)] as const;
  const d = line.map((p, i) => `${i ? 'L' : 'M'}${project(p)[0].toFixed(1)} ${project(p)[1].toFixed(1)}`).join(' ');
  const [ex, ey] = project(line[line.length - 1]!);
  const dot = at ? project([at.lon, at.lat]) : null;
  return (
    <svg className="plc-sketch hatid-sketch" viewBox={`0 0 ${W} ${H}`} aria-hidden="true" preserveAspectRatio="xMidYMid meet">
      <path d={d} className="plc-sketch-casing" />
      <path d={d} className="plc-sketch-line" />
      <circle cx={ex} cy={ey} r="7" className="plc-sketch-end" />
      {dot && <circle cx={dot[0]} cy={dot[1]} r="8" className="hatid-sketch-you" />}
    </svg>
  );
}
