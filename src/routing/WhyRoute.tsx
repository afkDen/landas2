import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { useOnline } from '../app/offline/online';
import { m } from '../i18n';
import { applyModes } from '../modes/modes';
import { Icon } from '../ui/Icon';
import { HabiStrip } from './HabiStrip';
import { routeReportWarnings } from './report-words';
import { StreetAnswer, StreetParts, type Target } from './Street';
import type { LngLat, Profile, Route } from './types';
import type { Plan } from './use-plan';
import { whyGroups } from './why-groups';

/** One group of short lines under its own title; a group with nothing to say is left out. */
function Group({ id, title, icon, lines, children }: { id: string; title: string; icon: string; lines: string[]; children?: ReactNode }) {
  if (!lines.length && !children) return null;
  return (
    <section className="r2-section" aria-labelledby={id}>
      <h3 className="r2-section-title" id={id}>{title}</h3>
      <div className="r2-card r2-card-pad walk-why" data-group={id}>
        {children}
        {lines.length > 0 && (
          <ul>
            {lines.map((text) => <li key={text}><Icon name={icon} />{text}</li>)}
          </ul>
        )}
      </div>
    </section>
  );
}

/** Everything behind "Why this route?": the reasons in three short groups, the ground, and any one street on request. */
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
  const { good, watch, unknown } = useMemo(() => whyGroups(route, profile), [route, profile]);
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
      <Group id="walk-good" title={m.walk_why_good()} icon="state-ok" lines={good} />
      <Group id="walk-watch" title={m.walk_watch()} icon="state-problem" lines={approx ? [...watch, m.atlas_trip_approx()] : watch}>
        {reported.length > 0 && (
          <div data-testid="route-reports">
            <ul>
              {reported.map((text) => <li key={text}><Icon name="report" />{text}</li>)}
            </ul>
            <p className="r2-sub">{old ? m.route_reports_old() : m.route_reports_more()}</p>
          </div>
        )}
      </Group>
      <Group id="walk-unknown" title={m.walk_why_unchecked()} icon="state-unknown" lines={unknown} />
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
