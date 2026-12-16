import { useEffect, useRef } from 'react';
import { useDisplay } from '../app/display';
import { resolveArchives } from '../map/archives';
import { dataBaseUrl } from '../map/data-url';
import { m } from '../i18n';
import { formatDistance, formatWalkTime } from '../i18n/format';
import { RouteSketch } from '../places/WalkHere';
import '../places/places.css';
import { Turtle } from '../ui/Turtle';
import { Icon } from '../ui/Icon';
import { checkedBand, reasonText, type Places } from './trip';
import type { CheckId, Route, LngLat } from './types';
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

export function WalkDetail({
  route,
  from,
  to,
  inspect,
  onCard = [],
}: Required<Places> & { route: Route; inspect?: (at: LngLat) => void; onCard?: CheckId[] }) {
  const band = checkedBand(route);
  const cautions = new Set<string>();
  for (const part of [...route.steps, ...route.points]) {
    for (const issue of part.issues) {
      if (issue.caution && !onCard.includes(issue.check)) cautions.add(warnings[issue.check]?.() ?? m.atlas_trip_warning());
    }
  }
  const checked = { well: m.atlas_trip_checked, partly: m.app_icon_checked_partly_aria, not: m.map_legend_unknown };
  return (
    <>
      <RouteInset
        inspect={inspect}
        geometry={route.geometry}
        label={m.atlas_trip_sketch({ start: from.name, end: to.name })}
      />
      {(from.approx || to.approx) && <p>{m.atlas_trip_approx()}</p>}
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
  useEffect(() => {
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
  }, [geometry, resolved, highContrast, inspect]);
  return (
    <div>
      {inspect&&<p className="trip-map-help">{m.planner_inspect()}</p>}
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
