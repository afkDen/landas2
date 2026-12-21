import { speakDistance } from '../i18n/format';
import { addFix, type Fix } from '../reports/post-trip';
import { m } from '../i18n';
import { addNativeLocationListener, isNativeAndroid, startWalkGuidance, stopWalkGuidance } from '../platform';
import { distE7, toE7 } from '../routing/geo';
import { applyModes, floodClosures, routeConditions } from '../modes/modes';
import { reportAvoids } from '../modes/reports';
import { cellAt } from '../modes/grid';
import { getModes, onModes, setModePlace, setWalkPlaces } from '../modes/store';
import { dataFolder } from '../places/data';
import { createRouter, type Router } from '../routing/client';
import type { trip } from '../routing/trip';
import type { LngLat, Route } from '../routing/types';
import type { Alerts } from './alerts';
import { accurate, createGuidance, GOOD_FOR_MS, joinFromPosition, updateClosures, updateGuidance, type Guidance } from './engine';
import { closureText, pathEnds, prompt } from './prompts';
import { stillLeftM } from '../routing/still-left';

export type Walk = NonNullable<typeof trip.walk>;
export interface Snapshot {
  guide: Guidance;
  routing?: 'pending' | 'failed' | 'changed';
  denied?: boolean;
  /** The way being walked now: the chosen one, or the one that replaced it after leaving it. */
  route: Route;
  /** Metres walked on earlier ways, before the one being walked now replaced them. */
  doneM: number;
  /** The last position, for the map; undefined before the first one. */
  at?: LngLat;
}
export function initial(walk: Walk) {
  return createGuidance(walk.route, {
    speedMps: walk.profile.limits.speedMps.value,
    closures: walk.avoid.filter((a) => a.type === 'closure'),
  });
}

export function upcoming(guide: Guidance) {
  if (guide.status !== 'tracking') return null;
  const first =
    guide.next && guide.next.atM >= guide.progressM
      ? guide.next
      : guide.internal.path.landmarks.find((l) => l.atM >= guide.progressM);
  // At a shared corner, show the crossing detail when the engine announces it.
  const item = guide.cue && 'atM' in guide.cue && guide.cue.atM === first?.atM ? guide.cue : first;
  if (!item) return null;
  const distanceM = item.atM - guide.progressM;
  return { ...item, distanceM, phase: distanceM <= guide.speedMps * 2 ? ('now' as const) : ('prepare' as const) };
}

export function watchWalk(
  walk: Walk,
  alerts: Alerts,
  render: (s: Snapshot) => void,
  awake: (on: boolean) => void,
) {
  let guide = initial(walk);
  let route = walk.route;
  let doneM = 0;
  let at: LngLat | undefined;
  let fix: GeolocationPosition | undefined;
  let routing: Snapshot['routing'];
  let router: Router | undefined;
  let active = true;
  let lock: WakeLockSentinel | undefined;
  let watch: number | undefined;
  let nativeRemove: (() => Promise<void>) | undefined;
  let locateGeneration = 0;
  let timer: number | undefined;
  let pending = false;
  let denied = false;
  let cell = cellAt(walk.from.lat, walk.from.lon);
  let observed = -Infinity;
  // Accepted positions, thinned to one every 8 m, for the post-trip questions. Memory only, dropped with the walk.
  const track: Fix[] = [];
  let losses = 0;
  const controller = new AbortController();
  const geo = navigator.geolocation;

  async function wake() {
    if (!active || document.hidden || lock || pending) return;
    pending = true;
    try {
      const acquired = await navigator.wakeLock.request('screen');
      if (!active || document.hidden) {
        void acquired.release();
        return;
      }
      lock = acquired;
      awake(true);
      acquired.addEventListener(
        'release',
        () => {
          lock = undefined;
          if (active) awake(false);
        },
        { once: true },
      );
    } catch {
      if (active) awake(false);
    } finally {
      pending = false;
    }
  }
  function visible() {
    if (document.hidden) {
      if (!isNativeAndroid()) alerts.cancel();
      return;
    }
    if (fix && Date.now() - fix.timestamp >= 15000) lost();
    void wake();
  }
  document.addEventListener('visibilitychange', visible);
  void wake();

  const show = () => render({ guide, routing, denied, route, doneM, at });
  function publish(next: Guidance) {
    guide = next;
    if (guide.cue) {
      const left = guide.cue.kind === 'arrived' ? stillLeftM(route, walk.to) : 0;
      alerts.play(left ? pathEnds(left) : prompt(guide.cue));
    }
    show();
  }
  /** Everything closed for this walker now: reported floods, and problems people reported that stop this profile. */
  function closures() {
    const modes = getModes();
    const reported = reportAvoids(modes.reports, applyModes(walk.profile, modes, new Date()));
    return [...floodClosures(modes.floods), ...reported].filter((a) => a.type === 'closure');
  }
  if (cell) setModePlace(cell.lat, cell.lon);
  // The reports along the whole walk, not only where the walker stands.
  setWalkPlaces([walk.from, walk.to]);
  const unsubscribe = onModes(() => {
    if (active) publish(updateClosures(guide, closures()));
  });
  function stop() {
    active = false;
    locateGeneration++;
    unsubscribe();
    setWalkPlaces([]);
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', visible);
    controller.abort();
    router?.terminate();
    router = undefined;
    if (watch !== undefined) geo.clearWatch(watch);
    watch = undefined;
    const remove = nativeRemove;
    nativeRemove = undefined;
    if (remove) void remove();
    if (isNativeAndroid()) void stopWalkGuidance();
    void lock?.release().catch(() => {});
    lock = undefined;
    fix = undefined;
  }
  async function reroute() {
    if (!active || !fix || routing === 'pending' || Date.now() - fix.timestamp >= 15000) return;
    const generation = losses;
    const from = { lon: fix.coords.longitude, lat: fix.coords.latitude };
    routing = 'pending';
    show();
    try {
      const folder = await dataFolder();
      if (!active) return;
      if (!folder) throw new Error();
      router = createRouter({ dataBaseUrl: folder.replace(/\/+$/, '') });
      const conditions = routeConditions(walk.profile, getModes(), new Date(), [], from);
      conditions.avoid.push(...walk.avoid.filter((a) => a.type !== 'closure'));
      const result = await router.route({ from, to: walk.to, ...conditions }, { signal: controller.signal });
      if (!active) return;
      const found = result.routes[0];
      if (!found) throw new Error();
      if (generation !== losses || !fix || Date.now() - fix.timestamp >= 15000) throw new Error();
      const here = fix;
      const follow = (r: Route | null) => {
        if (!r) return null;
        const checked = updateClosures(initial({ ...walk, route: r, avoid: conditions.avoid }), closures());
        if (checked.closure) return null;
        const matched = updateGuidance(checked, here, Date.now());
        return matched.status === 'tracking' ? { matched, route: r } : null;
      };
      // Standing off any mapped path (a plaza, a car park): the new route starts on the nearest street, so walk
      // them to it in a straight line instead of reporting that no way was found.
      const next = follow(found) ?? follow(joinFromPosition(found, here.coords.longitude, here.coords.latitude));
      if (!next) throw new Error();
      routing = 'changed';
      doneM += Math.max(0, guide.progressM);
      route = next.route;
      publish(next.matched);
    } catch {
      if (active) {
        routing = fix ? 'failed' : undefined;
        show();
      }
    } finally {
      router?.terminate();
      router = undefined;
    }
  }
  function lost(error?: GeolocationPositionError) {
    if (!active) return;
    // One failed reading does not undo a position that is seconds old; the timer below still ends it when it ages.
    if (error && error.code !== 1 && fix && Date.now() - fix.timestamp < 15000) return;
    fix = undefined;
    losses++;
    if (routing !== 'pending') routing = undefined;
    clearTimeout(timer);
    denied = (!isNativeAndroid() && !geo) || error?.code === 1;
    alerts.cancel();
    guide = {
      ...guide,
      status: 'weak',
      next: null,
      cue: null,
      internal: { ...guide.internal, nearEnd: undefined, driftSince: undefined },
    };
    show();
  }
  function onFix(p: GeolocationPosition) {
    const now = Date.now();
    if (
      !active ||
      !Number.isFinite(p.timestamp) ||
      p.timestamp <= observed ||
      now - p.timestamp >= 15000 ||
      p.timestamp > now + 1000
    )
      return;
    // A poor reading leaves everything as it is while the last good one is fresh. The timer keeps running from that
    // good one, so poor readings alone still end in "weak" after 15 seconds.
    if (!accurate(p) && fix && now - fix.timestamp < GOOD_FOR_MS) return;
    observed = p.timestamp;
    denied = false;
    clearTimeout(timer);
    timer = window.setTimeout(lost, 15000 - (now - p.timestamp));
    if (routing === 'changed') routing = undefined;
    const next = updateGuidance(guide, p, Date.now());
    if (next.status === 'weak') {
      lost();
      return;
    }
    if (next.internal.observed !== p.timestamp) return;
    fix = p;
    at = { lon: p.coords.longitude, lat: p.coords.latitude };
    addFix(track, at);
    if (next.status === 'drifting') alerts.cancel();
    publish(next);
    if (next.status === 'arrived') {
      stop();
      return;
    }
    const area = cellAt(p.coords.latitude, p.coords.longitude);
    if (area && area.id !== cell?.id) {
      cell = area;
      setModePlace(cell.lat, cell.lon);
    }
    if (next.status === 'off-route' && next.cue?.kind === 'off-route') void reroute();
  }
  function currentPosition(): { lon: number; lat: number } {
    if (fix) return { lon: fix.coords.longitude, lat: fix.coords.latitude };
    const pts = route.geometry;
    if (!pts.length) return walk.from;
    let acc = 0;
    let best = pts[0]!;
    let bestDiff = Math.abs(guide.progressM);
    for (let i = 1; i < pts.length; i++) {
      const prev = pts[i - 1]!;
      const cur = pts[i]!;
      acc += distE7(toE7(prev[0]), toE7(prev[1]), toE7(cur[0]), toE7(cur[1]));
      const diff = Math.abs(acc - guide.progressM);
      if (diff < bestDiff) {
        bestDiff = diff;
        best = cur;
      }
    }
    return { lon: best[0], lat: best[1] };
  }
  function locate() {
    if (!active) return;
    const gen = ++locateGeneration;
    if (watch !== undefined) geo.clearWatch(watch);
    watch = undefined;
    const prevRemove = nativeRemove;
    nativeRemove = undefined;
    if (prevRemove) void prevRemove();
    clearTimeout(timer);
    timer = window.setTimeout(lost, 15000);
    if (isNativeAndroid()) {
      void (async () => {
        let remove: (() => Promise<void>) | undefined;
        try {
          remove = await addNativeLocationListener(onFix, (code) => {
            if (active && gen === locateGeneration) {
              lost({ code } as GeolocationPositionError);
            }
          });
          if (!active || gen !== locateGeneration) {
            await remove();
            return;
          }
          nativeRemove = remove;
          const started = await startWalkGuidance({
            title: m.guide_android_fg_title(),
            body: m.guide_android_fg_body(),
          });
          if (!active || gen !== locateGeneration) {
            if (nativeRemove === remove) nativeRemove = undefined;
            await remove();
            await stopWalkGuidance();
            return;
          }
          if (!started) {
            if (nativeRemove === remove) nativeRemove = undefined;
            await remove();
            lost({ code: 1 } as GeolocationPositionError);
          }
        } catch {
          if (remove) await remove().catch(() => {});
          if (nativeRemove === remove) nativeRemove = undefined;
          if (active && gen === locateGeneration) {
            lost({ code: 1 } as GeolocationPositionError);
          }
        }
      })();
      return;
    }
    try {
      if (geo)
        watch = geo.watchPosition(onFix, lost, { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 });
      else lost();
    } catch {
      lost();
    }
  }
  locate();
  return {
    stop,
    reroute,
    locate,
    position: currentPosition,
    walked: (): readonly Fix[] => track.slice(),
    repeat() {
      if (!fix || Date.now() - fix.timestamp >= 15000 || guide.status !== 'tracking' || routing === 'pending')
        return;
      if (guide.closure) {
        alerts.play({ id: 'hazard', text: closureText(guide.closure) });
        return;
      }
      const next = upcoming(guide);
      if (!next) {
        alerts.play({ id: 'reassurance', text: m.guide_reassurance() });
        return;
      }
      const cue = prompt(next);
      if (next.distanceM >= 20) cue.text += ' ' + speakDistance(next.distanceM);
      alerts.play(cue);
    },
  };
}
