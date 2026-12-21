/**
 * The plan screen's state: the two places, when to leave, and the ways the on-device router finds between them. Nothing
 * here is stored or sent; the places stay in memory (trip.ts) so a change of needs does not lose them.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useOnline } from '../app/offline/online';
import { m } from '../i18n';
import { routeConditions } from '../modes/modes';
import { getModes, setWalkPlaces, useModes } from '../modes/store';
import { dataFolder, loadStations, matchStation } from '../places/data';
import { stationDoor } from '../places/station-facts';
import { askHere, getHere, useHere, type Point } from '../places/here';
import type { SearchResult } from '../search/engine';
import { avoidStorageKey, personalAvoids } from './avoids';
import { createRouter, type Router } from './client';
import type { Request } from './Street';
import { trip, type Places } from './trip';
import type { Profile, RouteResult, SegmentRef } from './types';

/** Who should end a station walk at a door without steps: those who cannot use stairs, and those they wear out. */
const avoidsSteps = (p: Profile) => !p.limits.stairsAllowed.value || p.base === 'cane_senior';

/** One id for "My location" wherever it was, so recent walks keep one entry per destination and never reuse an old spot. */
const HERE = 'here:me';
export const isHere = (place?: SearchResult) => place?.id === HERE;

function herePlace({ lon, lat }: Point): SearchResult {
  return { lon, lat, id: HERE, name: m.planner_here(), area: '', kind: 'pin', approx: false, fromDevice: true };
}

interface Answer {
  key: string;
  result: RouteResult | null;
  request?: Request;
  /** Where the walk really ends: the station door that suits this walker instead of its middle. */
  end: SearchResult;
  /** That door was picked because it has no steps. */
  stepFree?: boolean;
}

export function usePlan(profile: Profile) {
  const online = useOnline();
  const modes = useModes();
  const here = useHere();
  // An earlier "My location" is read again: the walker may have moved since. No start chosen means "from where I am".
  const [places, setPlaces] = useState<Places>(() => {
    if (isHere(trip.places.from)) trip.places = { to: trip.places.to };
    return trip.places;
  });
  useEffect(() => {
    if (!places.from && getHere().state === 'known') void askHere();
    // Only when the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [lon, lat] = [here.at?.lon, here.at?.lat];
  const from = useMemo(
    () => places.from ?? (lon !== undefined && lat !== undefined ? herePlace({ lon, lat }) : undefined),
    [places.from, lon, lat],
  );
  const { to } = places;

  const [departure, setDeparture] = useState(trip.departure ?? '');
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);
  const past = !!departure && !(new Date(departure + '+08:00').getTime() > now);

  const [avoids, setAvoids] = useState(() => personalAvoids(profile.id));
  const [storageFailed, setStorageFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [selected, select] = useState(0);
  const [answer, setAnswer] = useState<Answer | null>(null);

  // The reports along a walk between the two places count for the router and the warnings.
  useEffect(() => {
    setWalkPlaces(from && to ? [from, to] : []);
  }, [from, to]);
  useEffect(() => () => setWalkPlaces([]), []);
  /** Reports the router acts on, as a key: a new or cleared report finds the routes again. */
  const reportsKey = modes.reports.map((r) => `${r.id}${r.confirmed ? '+' : '-'}`).join(';');

  const same = !!(from && to && from.lat === to.lat && from.lon === to.lon);
  const ready = !!(from && to && !past && !same);
  const key = ready
    ? JSON.stringify([from, to, profile.id, departure, avoids, modes.floods, reportsKey, modes.night.on, modes.rain.on, attempt])
    : '';

  useEffect(() => {
    if (!ready || !from || !to) return;
    const ctrl = new AbortController();
    let router: Router | undefined;
    async function find(start: SearchResult, place: SearchResult) {
      const folder = await dataFolder();
      if (ctrl.signal.aborted) return;
      if (!folder) throw new Error('Missing walking data');
      router = createRouter({ dataBaseUrl: folder.replace(/\/+$/, '') });
      const date = departure ? new Date(departure + '+08:00') : new Date();
      const conditions = routeConditions(profile, getModes(), date, avoids, start);
      const stations = place.kind === 'station' ? await loadStations() : null;
      const station = stations && (stations.stations.find((s) => s.id === place.id) ?? matchStation(stations, place));
      const door = station && stationDoor(station, avoidsSteps(profile), start);
      const end = door ? { ...place, lon: door.lon, lat: door.lat } : place;
      if (ctrl.signal.aborted) return;
      const result = await router.route({ from: start, to: end, ...conditions }, { signal: ctrl.signal });
      if (ctrl.signal.aborted) return;
      setAnswer({ key, result, request: { router, ...conditions }, end, stepFree: door?.stepFree === 'yes' && avoidsSteps(profile) });
      select(0);
    }
    find(from, to).catch(() => {
      if (!ctrl.signal.aborted) setAnswer({ key, result: null, end: to });
    });
    return () => {
      ctrl.abort();
      router?.terminate();
    };
    // `key` holds every value the search depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, key, profile]);

  const current = ready && answer?.key === key ? answer : null;
  const routes = useMemo(() => (current?.result?.routes ?? []).filter((r) => r.distanceM > 0), [current]);
  const index = Math.min(selected, Math.max(0, routes.length - 1));

  const update = useCallback((next: Places) => {
    trip.places = next;
    delete trip.walk;
    setPlaces(next);
  }, []);

  return {
    from,
    to,
    here,
    online,
    modes,
    departure,
    past,
    avoids,
    storageFailed,
    routes,
    index,
    route: routes[index],
    end: current?.end,
    stepFree: current?.stepFree,
    request: current?.request,
    result: current?.result,
    status: !from ? ('start' as const)
      : same ? ('same' as const)
        : past ? ('past' as const)
          : !current ? ('finding' as const)
            : !current.result ? ('failed' as const)
              : routes.length ? ('routes' as const) : ('none' as const),
    select,
    update,
    /** Start from where the walker stands; the browser may ask first. */
    startHere(): Promise<Point | null> {
      update({ to: trip.places.to });
      return askHere();
    },
    leave(value: string) {
      setNow(Date.now());
      delete trip.walk;
      trip.departure = value || undefined;
      setDeparture(value);
    },
    retry: () => setAttempt((n) => n + 1),
    avoid(next: SegmentRef[]) {
      delete trip.walk;
      setAvoids(next);
      try {
        localStorage.setItem(avoidStorageKey(profile.id), JSON.stringify(next));
        setStorageFailed(false);
      } catch {
        setStorageFailed(true);
      }
    },
  };
}

export type Plan = ReturnType<typeof usePlan>;
