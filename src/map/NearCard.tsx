import { useEffect, useMemo, useRef, useState } from 'react';
import { useDisplay } from '../app/display';
import { m } from '../i18n';
import { DEFAULT_PLACE } from '../modes/modes';
import { distanceM, loadStations, loadStops } from '../places/data';
import { spokenFor } from '../profiles/spoken';
import { hazardUi } from '../reports/hazards';
import { Notice, type RowProps, Rows, Section } from '../ui/Page';
import { LoadingRows } from '../ui/States';
import { compassDirection, nearbyStops } from './a11y/around';
import { type StopData, useAroundMe } from './around-me';
import { closeBy } from './inspect';
import { useMapShell, useOpenCard } from './shell';
import { useStreetRows } from './StreetCard';
import { Surface } from './Surface';
import { useStreets } from './use-streets';
import { accessWords, away, stopIcon, stopLabel } from './words';

const REPORTS_NEAR_M = 600;
type Row = RowProps & { key: string };

/**
 * The map in words: crossings, curbs and steps, reported problems, stops and places to rest around the middle of the
 * map, nearest first. Everything a tap on the map can open is reachable from here with the keyboard.
 */
export function NearCard({ onClose }: { onClose: () => void }) {
  const { map, view, area, modes, profile, frame } = useMapShell();
  const { voice } = spokenFor(useDisplay(), profile.base);
  const open = useOpenCard();
  const [data, setData] = useState<StopData | null>(null);
  const center = useMemo(() => (view ? { lon: view.lon, lat: view.lat } : DEFAULT_PLACE), [view]);
  const say = useAroundMe(data, center, voice);

  useEffect(() => {
    let live = true;
    void Promise.all([loadStops(), loadStations().catch(() => null)]).then(([stops, stations]) => live && setData({ stops, stations }));
    return () => {
      live = false;
    };
  }, []);

  // Opened from farther out: come down to the street, where sidewalks and crossings are.
  const zoomed = useRef(false);
  useEffect(() => {
    if (!map || !view || zoomed.current) return;
    zoomed.current = true;
    if (view.zoom < 17) frame([view], 17.5);
  }, [map, view, frame]);

  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);

  const streets = useStreets(map);
  const list = useMemo(() => (streets ? closeBy(streets, center, { limit: 6 }) : []), [streets, center]);
  const streetRows = useStreetRows(list);

  const reports: Row[] = useMemo(() => modes.reports
    .map((r) => ({ r, d: distanceM(center, r) }))
    .filter((x) => x.d <= REPORTS_NEAR_M)
    .sort((a, b) => a.d - b.d)
    .slice(0, 4)
    .map(({ r, d }) => ({
      key: r.id, icon: hazardUi(r.hazard)?.icon ?? 'report', tone: 'warn', title: hazardUi(r.hazard)?.label() ?? m.map_legend_report_open(),
      sub: away(d, compassDirection(center, r)), onClick: () => open({ kind: 'report', pick: { id: r.id } }),
    })), [modes.reports, center, open]);

  const stops: Row[] = useMemo(() => (data ? nearbyStops(center, data.stops, data.stations, 300, 6) : []).map((s) => {
    const station = s.type === 'station' ? data?.stations?.stations.find((x) => x.id === s.id) : undefined;
    const where = away(s.distanceM, s.direction);
    const what = station ? accessWords(station) : s.name ? stopLabel(s.kind) : '';
    return {
      key: `${s.type}:${s.id}`, icon: stopIcon(s.kind), tone: station ? undefined : 'jade', title: s.name || stopLabel(s.kind),
      sub: what ? m.find_away_on({ street: what, away: where }) : where, to: s.href, state: s.placeHint ? { place: s.placeHint } : undefined,
    };
  }), [data, center]);

  return (
    <Surface id="near" label={m.find_look_title()} back={onClose}>
      <header>
        {area && <p className="find-eyebrow">{area.name}</p>}
        <h1 className="r2-title" ref={heading} tabIndex={-1}>{m.find_look_title()}</h1>
        <p className="r2-sub">{m.find_tap_hint()}</p>
      </header>
      <Section title={m.find_streets_title()} id="near-street">
        {streets === undefined ? <LoadingRows count={3} label={m.find_streets_loading()} />
          : streets === null ? (
            <Notice title={m.find_zoom_title()} icon="layer-street-details" action={
              <button type="button" className="r2-link" onClick={() => frame([center], 17.5)}>{m.find_zoom_button()}</button>
            } />
          ) : streetRows.length ? <Rows rows={streetRows} /> : <Notice title={m.find_streets_none()} />}
      </Section>
      {reports.length > 0 && (
        <Section title={m.map_twin_reports_title()} id="near-reports"><Rows rows={reports} /></Section>
      )}
      <Section title={m.find_stops_title()} id="near-stops">
        {!data ? <LoadingRows count={2} /> : stops.length ? <Rows rows={stops} /> : <Notice title={m.find_stops_none()} />}
      </Section>
      <div className="r2-card">
        <label className="r2-row find-switch">
          <span className="text"><b>{m.find_say_title()}</b><span>{m.find_say_sub()}</span></span>
          <input type="checkbox" role="switch" checked={say.on} onChange={say.toggle} />
        </label>
      </div>
      {say.text && <p className="r2-sub" role="status" data-testid="around-callout">{say.text}</p>}
    </Surface>
  );
}
