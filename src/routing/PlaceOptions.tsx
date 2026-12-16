import { useRef, useState, useEffect } from 'react';
import { Link } from 'react-router';
import { m } from '../i18n';
import type { SearchResult } from '../search/engine';
import type { PlaceHint } from '../places/links';
import { trip } from './trip';
import type { LngLat } from './types';
import { PinMap } from './PinMap';

const key = 'landas:plan:saved';
function savedPlaces(): SearchResult[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(saved)
      ? saved.filter(
          (p) =>
            p &&
            typeof p.name === 'string' &&
            typeof p.id === 'string' &&
            typeof p.area === 'string' &&
            Number.isFinite(p.lon) &&
            Number.isFinite(p.lat),
        )
      : [];
  } catch {
    return [];
  }
}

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
  useEffect(() => {
    const refresh = () => setSaved(savedPlaces());
    window.addEventListener('landas-saved', refresh);
    return () => window.removeEventListener('landas-saved', refresh);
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
  function toggle(p: SearchResult) {
    const current = savedPlaces().filter((v) => v.id !== p.id);
    const next = has ? current : [p, ...current];
    try {
      localStorage.setItem(key, JSON.stringify(next));
      window.dispatchEvent(new Event('landas-saved'));
      setError('');
    } catch {
      setError(m.planner_storage());
    }
  }
  return (
    <>
      {place ? (
        <button className="btn btn-quiet" onClick={() => toggle(place)}>
          {has ? m.planner_remove() : m.planner_save()}
        </button>
      ) : (
        <>
          <div className="trip-actions">
            <button className="btn btn-quiet" disabled={locating} onClick={locate}>
              {locating ? m.planner_locating() : m.place_route_use_location_button()}
            </button>
            <button className="btn btn-quiet" aria-expanded={picking} onClick={() => setPicking(!picking)}>
              {picking ? m.planner_close() : m.planner_pick()}
            </button>
          </div>
          {picking && <PinMap center={other} pick={(point) => change(pin(point, m.planner_pin()))} />}
          {saved.length > 0 && (
            <details className="trip-why">
              <summary>{m.planner_saved()}</summary>
              {saved.map((p) => (
                <button className="trip-option" key={p.id} onClick={() => change(p)}>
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
