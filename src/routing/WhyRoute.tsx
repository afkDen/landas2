import { useEffect, useMemo, useRef } from 'react';
import { useOnline } from '../app/offline/online';
import { m } from '../i18n';
import { applyModes } from '../modes/modes';
import { Icon } from '../ui/Icon';
import { hasLimits } from './compare';
import { HabiStrip } from './HabiStrip';
import { routeReportWarnings } from './report-words';
import { StreetAnswer, StreetParts, type Target } from './Street';
import { reasonText } from './trip';
import type { CheckId, LngLat, Profile, Route } from './types';
import type { Plan } from './use-plan';

const CAUTIONS: Partial<Record<CheckId, () => string>> = {
  steps: m.map_street_why_steps_caution,
  crossing: m.map_street_why_crossing_caution,
  incline: m.map_street_why_incline_caution,
  surface: m.map_street_why_surface_caution,
  lit: m.map_street_why_lit_caution,
  road: m.map_street_why_road_caution,
};
const CHECKED = { well: m.atlas_trip_checked, partly: m.app_icon_checked_partly_aria, not: m.map_legend_unknown };

function cautionsOf(route: Route): string[] {
  const said = new Set<string>();
  for (const part of [...route.steps, ...route.points]) {
    for (const issue of part.issues) if (issue.caution) said.add(CAUTIONS[issue.check]?.() ?? m.atlas_trip_warning());
  }
  return [...said];
}

/** Everything behind "Why this route?": the reasons, what to watch for, the ground, and any one street on request. */
export function WhyRoute({ plan, route, profile, target, inspect, focus, back }: {
  plan: Plan;
  route: Route;
  profile: Profile;
  target?: Target;
  inspect: (next?: Target) => void;
  focus: (at: LngLat | null) => void;
  back: () => void;
}) {
  const online = useOnline();
  const title = useRef<HTMLHeadingElement>(null);
  const { modes, request } = plan;
  useEffect(() => {
    if (!target) title.current?.focus();
    // Only when the view opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Closures never reach here: the route already goes around them.
  const reported = useMemo(
    () => routeReportWarnings(route, modes.reports, applyModes(profile, modes, new Date())),
    [route, modes, profile],
  );
  const old = modes.reports.length > 0 && (!online || modes.reportsFreshness === 'old');
  const watch = cautionsOf(route);
  const approx = plan.from?.approx || plan.to?.approx;
  return (
    <>
      <div className="walk-sub-head">
        <button type="button" className="r2-back" onClick={back}>
          <Icon name="back" weight="bold" />
          {m.shell_back()}
        </button>
        <h2 ref={title} tabIndex={-1} className="r2-section-title">{m.atlas_trip_why()}</h2>
      </div>
      {target && request && (
        <StreetAnswer
          key={JSON.stringify(target)}
          target={target}
          route={route}
          request={request}
          avoid={(ref) => plan.avoid([...plan.avoids, ref])}
        />
      )}
      <div className="r2-card r2-card-pad">
        <ul className="walk-reasons">
          {[...new Set(route.reasons.map((r) => (r.key === 'route_why_fits' && !hasLimits(profile) ? m.walk_why_nothing() : reasonText(r))))].map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
        <p className="r2-sub">{CHECKED[route.checkedLevel]()}. {m.planner_tip()}</p>
        {approx && <p className="r2-sub">{m.atlas_trip_approx()}</p>}
      </div>
      {(watch.length > 0 || reported.length > 0) && (
        <section className="r2-section" aria-labelledby="walk-watch">
          <h3 className="r2-section-title" id="walk-watch">{m.walk_watch()}</h3>
          <div className="r2-card r2-card-pad">
            {reported.length > 0 && (
              <div className="walk-watch report" data-testid="route-reports">
                {reported.map((text) => (
                  <p key={text}><Icon name="report" />{text}</p>
                ))}
                {old && <p className="r2-sub">{m.route_reports_old()}</p>}
              </div>
            )}
            {watch.length > 0 && (
              <div className="walk-watch">
                {watch.map((text) => (
                  <p key={text}><Icon name="state-problem" />{text}</p>
                ))}
              </div>
            )}
            <p className="r2-sub">{m.route_reports_more()}</p>
          </div>
        </section>
      )}
      <div className="r2-card">
        <HabiStrip
          key={`${route.kind}-${route.distanceM}`}
          route={route}
          onFocusCell={focus}
          onInspectCell={inspect}
        />
      </div>
      <section className="r2-section">
        <p className="r2-sub">{m.planner_inspect()}</p>
        <StreetParts route={route} select={inspect} />
      </section>
    </>
  );
}
