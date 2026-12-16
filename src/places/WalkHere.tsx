import { useEffect, useRef, useState } from 'react';
import { personalAvoids } from '../routing/avoids';
import { getActiveProfile } from '../app/active-profile';
import { routeConditions } from '../modes/modes';
import { getModes } from '../modes/store';
import { m } from '../i18n';
import { formatDistance, formatWalkTime } from '../i18n/format';
import type { Router } from '../routing/client';
import type { MessageKey, Route } from '../routing/types';
import { Icon } from '../ui/Icon';
import { dataFolder } from './data';

type State =
  | { s: 'idle' }
  | { s: 'locating' }
  | { s: 'routing' }
  | { s: 'route'; route: Route }
  | { s: 'error'; text: string; retry: boolean };

const msg = (key: MessageKey, params?: Record<string, string | number>) =>
  (m as unknown as Record<string, (p?: unknown) => string>)[key]?.(params ?? {}) ?? '';

/**
 * "Walk here": the one primary action of a place or station page. Finds the walker, then asks the on-device router
 * (the same background router the plan screen uses) for the way that fits their profile, and shows the walking time, the one
 * plain reason and the shape of the walk. `caution` is the station's route caution (elevator not known to work).
 */
export function WalkHere({ to, placeName, caution }: { to: { lon: number; lat: number }; placeName: string; caution?: string | null }) {
  const [state, setState] = useState<State>({ s: 'idle' });
  const router = useRef<Router | null>(null);
  const ctrl = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      ctrl.current?.abort();
      router.current?.terminate();
    },
    [],
  );

  const routeFrom = async (from: { lon: number; lat: number }) => {
    setState({ s: 'routing' });
    ctrl.current?.abort();
    const c = new AbortController();
    ctrl.current = c;
    try {
      const folder = await dataFolder();
      if (!folder) throw new Error('no data');
      if (!router.current) {
        const { createRouter } = await import('../routing/client');
        router.current = createRouter({ dataBaseUrl: folder.replace(/\/+$/, '') });
      }
      const profile = getActiveProfile();
      const conditions = routeConditions(profile, getModes(), new Date(), personalAvoids(profile.id), from);
      const res = await router.current.route({ from, to, ...conditions }, { signal: c.signal });
      if (c.signal.aborted) return;
      const best = res.routes[0];
      if (best) setState({ s: 'route', route: best });
      else if (res.error === 'passage_unverified') setState({s:'error',text:m.planner_unverified(),retry:true});
      else if (res.error === 'too_far') setState({ s: 'error', text: m.place_route_too_far(), retry: false });
      else if (res.error) setState({ s: 'error', text: m.place_route_no_data(), retry: false });
      else setState({ s: 'error', text: m.place_route_none(), retry: false });
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      setState({ s: 'error', text: m.place_route_error(), retry: true });
    }
  };

  const start = () => {
    if (!('geolocation' in navigator)) return setState({ s: 'error', text: m.place_route_location_error(), retry: true });
    setState({ s: 'locating' });
    navigator.geolocation.getCurrentPosition(
      (pos) => void routeFrom({ lon: pos.coords.longitude, lat: pos.coords.latitude }),
      () => setState({ s: 'error', text: m.place_route_location_error(), retry: true }),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
    );
  };

  const busy = state.s === 'locating' || state.s === 'routing';
  return (
    <div className="plc-walk">
      {state.s !== 'route' && (
        <button type="button" className="btn btn-primary plc-walk-button" onClick={start} disabled={busy} aria-describedby="plc-walk-status">
          <Icon name="navigate" />
          <span>{m.place_walk_here_button()}</span>
        </button>
      )}
      <div id="plc-walk-status" role="status" aria-live="polite" className="plc-walk-status">
        {busy && <p className="plc-quiet">{m.place_route_finding()}</p>}
        {state.s === 'error' && (
          <div className="plc-walk-error">
            <p>{state.text}</p>
            {state.retry && (
              <button type="button" className="btn btn-secondary" onClick={start}>
                {m.place_route_try_again_button()}
              </button>
            )}
          </div>
        )}
        {state.s === 'route' && (
          <div className="plc-route" data-testid="walk-result">
            <p className="plc-route-time">{m.place_route_summary({ walkTime: formatWalkTime(state.route.durationS / 60), distance: formatDistance(state.route.distanceM) })}</p>
            <p className="plc-route-reason">
              <Icon name={state.route.checkedLevel === 'well' ? 'state-ok' : state.route.checkedLevel === 'partly' ? 'checked-partly' : 'state-unknown'} size={20} />
              <span>{msg(state.route.headline.key, state.route.headline.params)}</span>
            </p>
            {caution && (
              <p className="plc-route-caution">
                <Icon name="state-problem" size={20} />
                <span>{caution}</span>
              </p>
            )}
            <RouteSketch geometry={state.route.geometry} label={m.place_route_sketch_aria({ placeName })} />
          </div>
        )}
      </div>
    </div>
  );
}

/** The shape of the walk as a small drawing: start dot, the line, the place's pin. No map needed. */
export function RouteSketch({ geometry, label }: { geometry: Array<[number, number]>; label: string }) {
  if (geometry.length < 2) return null;
  const W = 320;
  const H = 120;
  const pad = 14;
  const k = Math.cos((geometry[0]![1] * Math.PI) / 180);
  const xs = geometry.map(([x]) => x * k);
  const ys = geometry.map(([, y]) => y);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const scale = Math.min((W - 2 * pad) / Math.max(maxX - minX, 1e-9), (H - 2 * pad) / Math.max(maxY - minY, 1e-9));
  const ox = (W - (maxX - minX) * scale) / 2;
  const oy = (H - (maxY - minY) * scale) / 2;
  const pts = geometry.map(([x, y]) => [ox + (x * k - minX) * scale, H - (oy + (y - minY) * scale)] as const);
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const [sx, sy] = pts[0]!;
  const [ex, ey] = pts[pts.length - 1]!;
  return (
    <svg className="plc-sketch" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} preserveAspectRatio="xMidYMid meet">
      <path d={d} className="plc-sketch-casing" />
      <path d={d} className="plc-sketch-line" />
      <circle cx={sx} cy={sy} r="6" className="plc-sketch-start" />
      <circle cx={ex} cy={ey} r="7" className="plc-sketch-end" />
    </svg>
  );
}
