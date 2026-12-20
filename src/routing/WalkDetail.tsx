import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useActiveProfile } from '../app/active-profile';
import { useDisplay } from '../app/display';
import { useOnline } from '../app/offline/online';
import { applyModes } from '../modes/modes';
import { useModes } from '../modes/store';
import { m } from '../i18n';
import { formatDistance, formatWalkTime } from '../i18n/format';
import { resolveArchives } from '../map/archives';
import { dataBaseUrl } from '../map/data-url';
import { useLowData } from '../offline/low-data';
import { RouteSketch } from '../places/WalkHere';
import '../places/places.css';
import { Icon } from '../ui/Icon';
import { Turtle } from '../ui/Turtle';
import { buildHabiStrip, type HabiCell } from './habi';
import { checkedBand, reasonText, type Places } from './trip';
import { routeReportWarnings } from './report-words';
import type { CheckId, LngLat, Profile, Route, SegmentRef } from './types';
import './trip.css';

export function Measures({ route }: { route: Route }) {
  return (
    <span className="trip-measures">
      <strong>{formatWalkTime(route.durationS / 60)}</strong> {formatDistance(route.distanceM)}
    </span>
  );
}

const warnings: Partial<Record<CheckId, () => string>> = {
  steps: m.map_street_why_steps_caution,
  crossing: m.map_street_why_crossing_caution,
  incline: m.map_street_why_incline_caution,
  surface: m.map_street_why_surface_caution,
  lit: m.map_street_why_lit_caution,
  road: m.map_street_why_road_caution,
};

function habiHazard(cell: HabiCell): 'steps' | 'steep' | 'rough' | null {
  if (cell.steepness === 'steps') return 'steps';
  if (cell.steepness === 'steep') return 'steep';
  if (cell.surface === 'rough') return 'rough';
  return null;
}

function habiDetail(cell: HabiCell): string {
  const parts: string[] = [];
  if (cell.steepness === 'steps') parts.push(m.planner_habi_steps());
  else if (cell.steepness === 'steep') parts.push(m.planner_habi_steep());
  if (cell.surface === 'rough') parts.push(m.planner_habi_rough());
  if (parts.length > 0) return parts.join(' ');
  if (cell.steepness === 'flat' && cell.surface === 'smooth') return m.planner_habi_flat();
  if (cell.steepness === 'flat') return `${m.map_street_why_incline_ok()} ${m.map_street_why_surface_unknown()}`;
  if (cell.surface === 'smooth') return `${m.map_street_why_surface_ok()} ${m.map_street_why_incline_unknown()}`;
  return m.planner_habi_unknown();
}

export function HabiStrip({
  route,
  onFocusCell,
  onInspectCell,
}: {
  route: Route;
  onFocusCell?: (at: LngLat | null) => void;
  onInspectCell?: (target: { at: LngLat; segment: SegmentRef }) => void;
}) {
  const cells = useMemo(() => buildHabiStrip(route), [route]);
  const [activeIdx, setActiveIdx] = useState(0);
  const trackRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const hintId = useId();
  const labelId = useId();

  if (cells.length === 0) return null;

  const safeIdx = Math.min(activeIdx, cells.length - 1);
  const activeCell = cells[safeIdx]!;
  const distance = formatDistance(activeCell.midM);
  const where = activeCell.street
    ? m.planner_habi_where({ distance, street: activeCell.street })
    : m.planner_habi_where_unnamed({ distance });
  const readout = `${where} ${habiDetail(activeCell)}`;

  const activate = (next: number) => {
    const clamped = Math.max(0, Math.min(cells.length - 1, next));
    setActiveIdx(clamped);
    const cell = cells[clamped];
    if (cell) onFocusCell?.(cell.at);
  };

  const pickFromClientX = (clientX: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(0.999999, (clientX - rect.left) / rect.width));
    activate(Math.floor(ratio * cells.length));
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowUp':
        event.preventDefault();
        activate(safeIdx + 1);
        return;
      case 'ArrowLeft':
      case 'ArrowDown':
        event.preventDefault();
        activate(safeIdx - 1);
        return;
      case 'Home':
        event.preventDefault();
        activate(0);
        return;
      case 'End':
        event.preventDefault();
        activate(cells.length - 1);
        return;
      case 'PageUp':
        event.preventDefault();
        activate(safeIdx + Math.max(1, Math.round(cells.length / 5)));
        return;
      case 'PageDown':
        event.preventDefault();
        activate(safeIdx - Math.max(1, Math.round(cells.length / 5)));
        return;
    }
  };

  return (
    <div className="habi" role="group" aria-labelledby={labelId}>
      <div className="habi-head">
        <span id={labelId} className="habi-label">
          {m.planner_habi_label()}
        </span>
        <span id={hintId} className="habi-hint">
          {m.planner_habi_hint()}
        </span>
      </div>
      <div
        ref={trackRef}
        className="habi-track"
        role="slider"
        tabIndex={0}
        aria-labelledby={labelId}
        aria-describedby={hintId}
        aria-valuemin={0}
        aria-valuemax={cells.length - 1}
        aria-valuenow={safeIdx}
        aria-valuetext={readout}
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button > 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          dragging.current = true;
          pickFromClientX(event.clientX);
        }}
        onPointerMove={(event) => {
          if (!dragging.current) return;
          pickFromClientX(event.clientX);
        }}
        onPointerUp={() => {
          dragging.current = false;
        }}
        onPointerCancel={() => {
          dragging.current = false;
        }}
        onKeyDown={onKeyDown}
      >
        {cells.map((cell, i) => {
          const hazard = habiHazard(cell);
          return (
            <span
              key={cell.index}
              className="habi-cell"
              data-known={cell.known ? 'true' : 'false'}
              data-hazard={hazard ?? undefined}
              data-active={i === safeIdx ? 'true' : undefined}
            />
          );
        })}
      </div>
      <div className="habi-foot">
        <p className="habi-readout" aria-live="off">
          {readout}
        </p>
        {onInspectCell && (
          <button
            type="button"
            className="btn btn-quiet habi-inspect"
            onClick={() => {
              onFocusCell?.(activeCell.at);
              onInspectCell({ at: activeCell.at, segment: activeCell.segment });
            }}
          >
            {m.planner_habi_inspect()}
          </button>
        )}
      </div>
    </div>
  );
}

export function WalkDetail({
  route,
  from,
  to,
  inspect,
  onCard = [],
  hideMap = false,
  profile,
}: Required<Places> & {
  route: Route;
  inspect?: (at: LngLat) => void;
  onCard?: CheckId[];
  hideMap?: boolean;
  /** The walker's profile for this walk (the active one when not given). */
  profile?: Profile;
}) {
  const band = checkedBand(route);
  const activeProfile = useActiveProfile();
  const modes = useModes();
  const online = useOnline();
  const walker = profile ?? activeProfile;
  // Problems people reported on this way, in plain words (closures never reach here: the route goes around them).
  const reported = useMemo(
    () => routeReportWarnings(route, modes.reports, applyModes(walker, modes, new Date())),
    [route, modes, walker],
  );
  const reportsOld = modes.reports.length > 0 && (!online || modes.reportsFreshness === 'old');
  const cautions = new Set<string>();
  for (const part of [...route.steps, ...route.points]) {
    for (const issue of part.issues) {
      if (issue.caution && !onCard.includes(issue.check)) cautions.add(warnings[issue.check]?.() ?? m.atlas_trip_warning());
    }
  }
  const checked = { well: m.atlas_trip_checked, partly: m.app_icon_checked_partly_aria, not: m.map_legend_unknown };
  return (
    <>
      {!hideMap && (
        <RouteInset
          inspect={inspect}
          geometry={route.geometry}
          label={m.atlas_trip_sketch({ start: from.name, end: to.name })}
        />
      )}
      {(from.approx || to.approx) && <p>{m.atlas_trip_approx()}</p>}
      {reported.length > 0 && (
        <div className="trip-warning trip-reports" data-testid="route-reports">
          <Icon name="report" />
          <div>
            {reported.map((text) => (
              <p key={text}>{text}</p>
            ))}
            {reportsOld && <p className="trip-reports-old">{m.route_reports_old()}</p>}
          </div>
        </div>
      )}
      {cautions.size > 0 && (
        <div className="trip-warning">
          <Icon name="state-problem" />
          <div>
            {[...cautions].map((text) => (
              <p key={text}>{text}</p>
            ))}
          </div>
        </div>
      )}
      <details className="trip-why" data-disclosure="why">
        <summary>{m.atlas_trip_why()}</summary>
        <div className="trip-guide">
          <Turtle state="explaining" size={96} />
          <div>
            <strong>{checked[route.checkedLevel]()}</strong>
            <p>{m.planner_tip()}</p>
          </div>
        </div>
        {band.length > 0 && (
          <div className="trip-band" aria-hidden="true">
            {band.map((known, i) => (
              <span key={i} data-known={known} />
            ))}
          </div>
        )}
        {band.includes(false) && <p>{m.atlas_trip_strip()}</p>}
        {route.reasons.map(reasonText).map((text) => (
          <p key={text}>{text}</p>
        ))}
        <p>{m.route_reports_more()}</p>
      </details>
    </>
  );
}

function RouteInset({
  geometry,
  label,
  inspect,
}: {
  geometry: Route['geometry'];
  label: string;
  inspect?: (at: LngLat) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const { resolved, highContrast } = useDisplay();
  // Low-data mode keeps the drawn sketch and never fetches map tiles on its own.
  const lowData = useLowData();
  const live = !lowData;
  useEffect(() => {
    if (!live) return;
    const ctrl = new AbortController();
    let dispose: (() => void) | undefined;
    async function load() {
      const archives = await resolveArchives(dataBaseUrl(), undefined, ctrl.signal);
      if (!archives || ctrl.signal.aborted || geometry.length < 2) return;
      const { drawInset } = await import('./inset');
      if (!ctrl.signal.aborted && host.current)
        dispose = drawInset(host.current, geometry, archives, resolved, highContrast, inspect);
    }
    // The sketch stays visible when archives, the optional chunk or WebGL are unavailable.
    void load().catch(() => {});
    return () => {
      ctrl.abort();
      dispose?.();
    };
  }, [geometry, resolved, highContrast, inspect, live]);
  return (
    <div>
      {inspect && live && <p className="trip-map-help">{m.planner_inspect()}</p>}
      <div className="trip-inset" role="img" aria-label={label}>
        <RouteSketch geometry={geometry} label={label} />
        <div ref={host} aria-hidden="true" className="trip-map" data-interactive={!!inspect} />
      </div>
      <a
        className="trip-credit"
        href="https://www.openstreetmap.org/copyright"
        target="_blank"
        rel="noopener noreferrer"
      >
        {m.app_credit_osm()}
      </a>
    </div>
  );
}
