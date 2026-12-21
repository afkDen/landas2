import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useLocation, useParams, useSearchParams } from 'react-router';
import { Disclosure } from '../account/Disclosure';
import { useDisplay } from '../app/display';
import { m } from '../i18n';
import { formatLongDate } from '../i18n/format';
import { useMapLayers } from '../map/layers';
import { Minutes } from '../map/Minutes';
import { useBack, useMapShell, useTitleFocus } from '../map/shell';
import { Surface } from '../map/Surface';
import { accessWords, isStopKind, stopIcon, stopLabel } from '../map/words';
import { isLowData } from '../offline/low-data';
import type { SearchResult } from '../search/engine';
import { kindIcon, kindLabel } from '../search/kinds';
import { Icon } from '../ui/Icon';
import { Rows, Section } from '../ui/Page';
import { EmptyState, LoadingRows } from '../ui/States';
import { distanceM, loadStations, loadStops, matchStation } from './data';
import { clearMarks, drawMarks } from './door-layers';
import { type PlaceHint, placeFromQuery, placeLink } from './links';
import { Directions, PlaceActions } from './PlaceActions';
import { nearestStations, stationDoor } from './station-facts';
import type { Known, StationsData } from './stations-types';
import { useWalkTimes } from './walk-times';
import './places.css';

interface Found {
  place: PlaceHint;
  covered?: boolean | null;
  extractDate?: string | null;
}

/** The closest station worth naming from a place. */
const STATION_NEAR_M = 1200;

/** One plain sentence about steps at the door, or at the stop. */
function stepFact(kind: string, step: Known): string {
  if (kind === 'toilets') return { yes: m.place_toilet_wheelchair_yes, no: m.place_toilet_wheelchair_no, unknown: m.place_toilet_wheelchair_unknown }[step]();
  if (isStopKind(kind)) return { yes: m.place_stop_step_free_yes, no: m.place_stop_step_free_no, unknown: m.place_stop_step_free_unknown }[step]();
  return { yes: m.place_entrance_step_free_yes, no: m.place_entrance_step_free_no, unknown: m.place_entrance_unknown }[step]();
}

/**
 * /place/:id — a place from search, the map or a shared link, over the map with its marker: what it is, whether you can
 * get in without steps, and Directions. A station of LRT-1, LRT-2 or MRT-3 opens its own page instead.
 */
export function Component() {
  const { id = '' } = useParams();
  const [query] = useSearchParams();
  const location = useLocation();
  const back = useBack();
  const { frame, profile } = useMapShell();
  const { resolved, highContrast } = useDisplay();
  const given = (location.state as { place?: PlaceHint } | null)?.place;
  const hint = useMemo(() => (given?.id === id ? given : placeFromQuery(id, query)), [given, id, query]);
  /** undefined while looking, null when nothing is known about this address. */
  const [found, setFound] = useState<Found | null | undefined>(undefined);
  const [stations, setStations] = useState<StationsData | null>(null);
  const [station, setStation] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void (async () => {
      const stops = /^[nwr]\d+$/.test(id) ? await loadStops() : null;
      const stop = stops?.byRef.get(id);
      const place: PlaceHint | undefined =
        hint ?? (stop && { id, name: stop.name, kind: stop.kind, lon: stop.lon, lat: stop.lat, stepFree: stop.stepFree });
      if (!live) return;
      if (!place) return setFound(null);
      const all = await loadStations().catch(() => null);
      if (!live) return;
      setStations(all);
      const match = all && place.kind === 'station' ? matchStation(all, place) : null;
      if (match) return setStation(match.id);
      setFound({ place, covered: stop?.covered ?? null, extractDate: stops?.extractDate ?? null });
    })();
    return () => {
      live = false;
    };
  }, [id, hint]);

  // What the walker tapped is known at once; the rest fills in.
  const place = found?.place ?? hint;
  const lon = place?.lon;
  const lat = place?.lat;
  const glyph = place ? (isStopKind(place.kind) ? stopIcon(place.kind) : kindIcon(place.kind)) : 'place';
  useEffect(() => {
    if (lon !== undefined && lat !== undefined && !station) frame([{ lon, lat }], 17);
  }, [lon, lat, frame, station]);
  useMapLayers('find-chosen', (map) => {
    if (lon !== undefined && lat !== undefined) drawMarks(map, { at: { lon, lat }, glyph: SPRITE.has(glyph) ? glyph : 'landmark' }, { theme: resolved, highContrast });
  }, clearMarks, [lon, lat, glyph, resolved, highContrast]);

  // The closest station, with the walk from here to its door.
  const near = useMemo(
    () => (stations && lon !== undefined && lat !== undefined ? nearestStations(stations.stations, { lon, lat }, 1, STATION_NEAR_M)[0] : undefined),
    [stations, lon, lat],
  );
  const avoidsSteps = !profile.limits.stairsAllowed.value;
  const doors = useMemo(() => {
    if (!near || isLowData() || lon === undefined || lat === undefined) return [];
    const door = stationDoor(near, avoidsSteps, { lon, lat });
    return [{ id: near.id, lon: door.lon, lat: door.lat }];
  }, [near, avoidsSteps, lon, lat]);
  const from = useMemo(() => (lon !== undefined && lat !== undefined ? { lon, lat } : null), [lon, lat]);
  const times = useWalkTimes(doors, from);

  useTitleFocus(!!place && !station, 'plc-title');

  if (station) return <Navigate to={`/station/${station}`} replace />;
  if (!place) {
    return (
      <Surface id="place-none" label={m.place_not_found_title()} back={back}>
        {found === undefined ? (
          <>
            <h1 className="r2-title">{m.place_loading()}</h1>
            <LoadingRows count={2} />
          </>
        ) : (
          <>
            <h1 className="sr">{m.place_not_found_title()}</h1>
            <EmptyState headingLevel={2} turtle="thinking" title={m.place_not_found_title()} action={<Link className="r2-link" to="/?find=1">{m.place_search_link()}</Link>}>
              {m.place_not_found_body()}
            </EmptyState>
          </>
        )}
      </Surface>
    );
  }

  const label = isStopKind(place.kind) ? stopLabel(place.kind) : kindLabel(place.kind);
  const title = place.name || label;
  const step: Known = place.stepFree === 'yes' || place.stepFree === 'no' ? place.stepFree : 'unknown';
  // A town or a street has no door to ask about.
  const hasDoor = !AREAS.has(place.kind);
  const to: SearchResult = {
    id: place.id, name: title, area: place.area ?? '', kind: place.kind, lon: place.lon, lat: place.lat,
    fromDevice: false, approx: 'approx' in place && place.approx === true,
  };

  return (
    <Surface id={`place-${id}`} label={title} back={back} foot={<Directions to={to} />}>
      <header>
        <p className="find-eyebrow">{[place.name ? label : '', place.area].filter(Boolean).join(' · ')}</p>
        <h1 className="r2-title" id="plc-title" tabIndex={-1}>{title}</h1>
      </header>
      <PlaceActions place={to} path={placeLink(to, step)} />
      {to.approx && <p className="r2-sub">{m.search_result_approx()}</p>}
      {hasDoor && (
        <div className={step === 'no' ? 'r2-notice problem' : 'r2-notice'} data-testid="place-entrance-state" data-step={step}>
          <Icon name={step === 'yes' ? 'state-ok' : step === 'no' ? 'state-problem' : 'state-unknown'} weight="bold" />
          <div>
            <b>{stepFact(place.kind, step)}</b>
            {step === 'unknown' && !isStopKind(place.kind) && <p>{m.find_place_unknown_body()}</p>}
            {found?.covered && <p>{m.place_covered_yes()}</p>}
          </div>
        </div>
      )}
      {near && (
        <Section title={m.find_place_near()} id="place-station">
          <Rows rows={[{
            key: near.id, icon: 'station', title: near.name,
            sub: m.find_place_station_line({ line: stations!.lines[near.line].name, fact: accessWords(near) }),
            end: <Minutes min={times.get(near.id)} metres={distanceM(place, near)} />, to: `/station/${encodeURIComponent(near.id)}`,
          }]} />
        </Section>
      )}
      <Disclosure label={m.place_more_button()}>
        <p>{m.place_more_source_body()}</p>
        {found?.extractDate && <p>{m.place_more_checked_body({ date: formatLongDate(new Date(`${found.extractDate}T00:00:00+08:00`)) })}</p>}
      </Disclosure>
    </Surface>
  );
}

const AREAS = new Set(['region', 'province', 'city', 'town', 'district', 'barangay', 'neighbourhood', 'island', 'street', 'pin']);
/** Place glyphs the map sprite has; the rest stand under the landmark mark. */
const SPRITE = new Set(['bench', 'shade', 'water', 'toilet', 'shelter', 'jeepney', 'bus', 'station']);
