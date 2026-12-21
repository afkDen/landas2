/**
 * Walking minutes to a few places for the active profile, from the same on-device router and the same conditions the
 * plan screen uses, so a time in a list never disagrees with the walk it opens. Answers are kept for the visit, per
 * profile and starting spot. A place too far to walk, or with no known way, simply has no time.
 *
 *   const times = useWalkTimes(places);          // from where the walker is, once that is known
 *   const times = useWalkTimes(places, center);  // from another spot, such as the middle of the map
 *   times.get(place.id)                          // minutes, or undefined
 */
import { useEffect, useMemo, useState } from 'react';
import { useActiveProfile } from '../app/active-profile';
import { whenQuiet } from '../app/quiet';
import { routeConditions } from '../modes/modes';
import { getModes } from '../modes/store';
import { personalAvoids } from '../routing/avoids';
import type { Router } from '../routing/client';
import type { Profile } from '../routing/types';
import { dataFolder, distanceM } from './data';
import { useHere, type Point } from './here';

export interface WalkTarget {
  id: string;
  lon: number;
  lat: number;
}

/** Farther than this in a straight line a list shows no walking time: people ride there. */
export const WALK_REACH_M = 3000;
/** The router's thread is let go this long after the last list that used it closed. */
const REST_MS = 30_000;

let routing: Promise<Router | null> | null = null;
let users = 0;
let rest = 0;

function router(): Promise<Router | null> {
  routing ??= Promise.all([dataFolder(), import('../routing/client')]).then(
    ([folder, { createRouter }]) => (folder ? createRouter({ dataBaseUrl: folder.replace(/\/+$/, '') }) : null),
    () => null,
  );
  return routing;
}

function letGo() {
  const was = routing;
  routing = null;
  void was?.then((r) => r?.terminate());
}

/** null: asked, and there is no walk to show. */
const known = new Map<string, number | null>();
/** About 50 m: small moves do not ask again. */
const spot = (p: Point) => `${p.lon.toFixed(4).slice(0, -1)},${p.lat.toFixed(4).slice(0, -1)}`;
const keyFor = (from: Point, to: WalkTarget, profile: Profile, night: boolean) =>
  `${spot(from)}|${to.id}|${to.lon.toFixed(5)},${to.lat.toFixed(5)}|${profile.id}|${JSON.stringify(profile.limits)}|${night}`;

/** The street each spot is on or beside, as spots are named to people; null once asked where no street has a name. */
export function useStreetNames(spots: readonly WalkTarget[]): ReadonlyMap<string, string | null> {
  const [names, setNames] = useState<ReadonlyMap<string, string | null>>(new Map());
  const key = spots.map((s) => s.id).join();
  useEffect(() => {
    if (!spots.length) return;
    let live = true;
    window.clearTimeout(rest);
    users++;
    void router().then((r) => {
      for (const s of spots) {
        void Promise.resolve(r?.streetAt(s) ?? null).catch(() => null)
          .then((name) => live && setNames((was) => new Map(was).set(s.id, name)));
      }
    });
    return () => {
      live = false;
      if (--users === 0) rest = window.setTimeout(letGo, REST_MS);
    };
    // Compared by id: callers pass fresh arrays on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return names;
}

const NONE: ReadonlyMap<string, number> = new Map();

/** Minutes on foot by place id. Without a starting spot (location not known, none given) the map is empty. */
export function useWalkTimes(places: readonly WalkTarget[], from?: Point | null): ReadonlyMap<string, number> {
  const here = useHere();
  const profile = useActiveProfile();
  const start = from === undefined ? here.at : from;
  const placesKey = places.map((p) => `${p.id}@${p.lon},${p.lat}`).join(';');
  const startKey = start ? spot(start) : '';
  const [answered, setAnswered] = useState(0);

  useEffect(() => {
    if (!start || !places.length) return;
    let live = true;
    const ctrl = new AbortController();
    window.clearTimeout(rest);
    users++;
    const wanted = places.filter((p) => distanceM(start, p) <= WALK_REACH_M);
    // A short pause, so a map that is still moving or a word still being typed does not start walks nobody will see.
    // On a first visit the map draws before the router's thread starts.
    let forget = () => {};
    const pause = window.setTimeout(() => {
      forget = whenQuiet(() => void (async () => {
        const modes = getModes();
        for (const to of wanted) {
          const key = keyFor(start, to, profile, modes.night.on);
          if (known.has(key)) continue;
          const r = await router();
          if (!live || !r) return;
          try {
            const conditions = routeConditions(profile, modes, new Date(), personalAvoids(profile.id), start);
            const res = await r.route({ from: start, to, ...conditions }, { signal: ctrl.signal });
            const best = res.routes[0];
            known.set(key, best ? Math.max(1, Math.round(best.durationS / 60)) : null);
          } catch (error) {
            if ((error as Error)?.name === 'AbortError') return;
            known.set(key, null);
          }
          if (live) setAnswered((n) => n + 1);
        }
      })());
    }, 250);
    return () => {
      live = false;
      window.clearTimeout(pause);
      forget();
      ctrl.abort();
      if (--users === 0) rest = window.setTimeout(letGo, REST_MS);
    };
    // The places and the start are compared by value: callers pass fresh arrays on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placesKey, startKey, profile]);

  return useMemo(() => {
    if (!start) return NONE;
    const night = getModes().night.on;
    const out = new Map<string, number>();
    for (const p of places) {
      const min = known.get(keyFor(start, p, profile, night));
      if (min) out.set(p.id, min);
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placesKey, startKey, profile, answered]);
}
