import { useRef, useState, useEffect } from 'react';
import { Link } from 'react-router';
import { m } from '../i18n';
import {
  getShortcuts,
  savedPlaces,
  setShortcut,
  subscribeSavedPlaces,
  toggleSavedPlace,
} from '../places/saved-places';
import type { SearchResult } from '../search/engine';
import type { PlaceHint } from '../places/links';
import { Icon } from '../ui/Icon';
import { trip } from './trip';
import type { LngLat } from './types';
import { PinMap } from './PinMap';

export function PlanLink({ place }: { place: PlaceHint }) {
  return (
    <Link
      className="plc-link"
      to="/plan"
      onClick={() => {
        trip.places = {
          from: trip.places.from,
          to: {
            id: place.id,
            name: place.name,
            area: place.area ?? '',
            kind: place.kind,
            lon: place.lon,
            lat: place.lat,
            fromDevice: false,
            approx: 'approx' in place && place.approx === true,
          },
        };
        delete trip.walk;
      }}
    >
      {m.planner_plan()}
    </Link>
  );
}

export function pin(point: LngLat, name: string): SearchResult {
  return {
    lon: point.lon,
    lat: point.lat,
    id: 'pin:' + point.lon + ',' + point.lat,
    name,
    area: '',
    kind: 'pin',
    approx: false,
    fromDevice: true,
  };
}

export function PlaceOptions({
  place,
  other,
  change,
}: {
  place?: SearchResult;
  other?: SearchResult;
  change: (next: SearchResult) => void;
}) {
  const [saved, setSaved] = useState(savedPlaces);
  const [shortcuts, setShortcuts] = useState(getShortcuts);
  useEffect(() => {
    const refresh = () => {
      setSaved(savedPlaces());
      setShortcuts(getShortcuts());
    };
    return subscribeSavedPlaces(refresh);
  }, []);
  const [error, setError] = useState('');
  const [picking, setPicking] = useState(false);
  const [locating, setLocating] = useState(false);
  const active = useRef(false);
  useEffect(
    () => () => {
      active.current = false;
    },
    [],
  );
  function locate() {
    setError('');
    if (!navigator.geolocation) return setError(m.place_route_location_error());
    active.current = true;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (active.current) change(pin({ lon: coords.longitude, lat: coords.latitude }, m.planner_here()));
      },
      () => {
        if (active.current) {
          setError(m.place_route_location_error());
          setLocating(false);
        }
      },
      { timeout: 15000, enableHighAccuracy: true },
    );
  }
  const has = saved.some((p) => p.id === place?.id);
  const isHome = !!place && shortcuts.home?.id === place.id;
  const isWork = !!place && shortcuts.work?.id === place.id;
  function toggle(p: SearchResult) {
    setError(toggleSavedPlace(p) ? '' : m.planner_storage());
  }
  function toggleRole(kind: 'home' | 'work', activeRole: boolean, p: SearchResult) {
    setError(setShortcut(kind, activeRole ? null : p) ? '' : m.planner_storage());
  }
  return (
    <>
      {place ? (
        <div className="trip-actions">
          <button type="button" className="btn btn-quiet" onClick={() => toggle(place)}>
            {has ? m.planner_remove() : m.planner_save()}
          </button>
          <button
            type="button"
            className="btn btn-quiet trip-shortcut"
            aria-pressed={isHome}
            onClick={() => toggleRole('home', isHome, place)}
          >
            <Icon name="home" size={20} />
            <span>{isHome ? m.planner_shortcut_home() : m.planner_set_home_button()}</span>
          </button>
          <button
            type="button"
            className="btn btn-quiet trip-shortcut"
            aria-pressed={isWork}
            onClick={() => toggleRole('work', isWork, place)}
          >
            <Icon name="place" size={20} />
            <span>{isWork ? m.planner_shortcut_work() : m.planner_set_work_button()}</span>
          </button>
        </div>
      ) : (
        <>
          <div className="trip-actions">
            <button type="button" className="btn btn-quiet" disabled={locating} onClick={locate}>
              {locating ? m.planner_locating() : m.place_route_use_location_button()}
            </button>
            <button type="button" className="btn btn-quiet" aria-expanded={picking} onClick={() => setPicking(!picking)}>
              {picking ? m.planner_close() : m.planner_pick()}
            </button>
            {shortcuts.home && (
              <button
                type="button"
                className="btn btn-quiet trip-shortcut"
                aria-label={m.planner_use_home_aria({ name: shortcuts.home.name })}
                onClick={() => change(shortcuts.home!)}
              >
                <Icon name="home" size={20} />
                <span>{m.planner_shortcut_home()}</span>
              </button>
            )}
            {shortcuts.work && (
              <button
                type="button"
                className="btn btn-quiet trip-shortcut"
                aria-label={m.planner_use_work_aria({ name: shortcuts.work.name })}
                onClick={() => change(shortcuts.work!)}
              >
                <Icon name="place" size={20} />
                <span>{m.planner_shortcut_work()}</span>
              </button>
            )}
          </div>
          {picking && <PinMap center={other} pick={(point) => change(pin(point, m.planner_pin()))} />}
          {saved.length > 0 && (
            <details className="trip-why">
              <summary>{m.planner_saved()}</summary>
              {saved.map((p) => (
                <button type="button" className="trip-option" key={p.id} onClick={() => change(p)}>
                  {p.name} {p.area}
                </button>
              ))}
            </details>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  );
}
