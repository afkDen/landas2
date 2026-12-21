import { useMemo, useRef, type KeyboardEvent } from 'react';
import { m } from '../i18n';
import { formatDistance, formatWalkTime } from '../i18n/format';
import { applyModes } from '../modes/modes';
import { Icon } from '../ui/Icon';
import { differences, headlineFor, nameFor, type Difference } from './compare';
import { routeReportWarnings } from './report-words';
import { message, reasonText } from './trip';
import type { Plan } from './use-plan';
import type { Profile } from './types';

const DIFFERENCE: Record<Difference, () => string> = {
  stairs: m.walk_diff_stairs,
  busy_roads: m.walk_diff_busy_roads,
  crossings: m.walk_diff_crossings,
  lights: m.walk_diff_lights,
  cover: m.walk_diff_cover,
  shortest: m.walk_diff_shortest,
  turns: m.walk_diff_turns,
};

const NEXT: Record<string, number> = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };

/** The ways on offer as one choice: name, time, what sets it apart, and on the chosen one what to watch for. */
export function RouteChoices({ plan, profile }: { plan: Plan; profile: Profile }) {
  const list = useRef<HTMLDivElement>(null);
  const { routes, index, select, modes } = plan;
  const apart = useMemo(() => differences(routes, profile), [routes, profile]);
  const onKeyDown = (event: KeyboardEvent) => {
    const step = NEXT[event.key];
    if (!step) return;
    event.preventDefault();
    const next = (index + step + routes.length) % routes.length;
    select(next);
    list.current?.querySelectorAll<HTMLElement>('[role=radio]')[next]?.focus();
  };
  return (
    <div ref={list} className="walk-choices" role="radiogroup" aria-label={m.walk_ways()} onKeyDown={onKeyDown}>
      {routes.map((route, i) => {
        const on = i === index;
        const reported = on ? routeReportWarnings(route, modes.reports, applyModes(profile, modes, new Date()))[0] : undefined;
        const difference = apart[i] ?? null;
        const headline = headlineFor(route, difference, profile);
        const why = [
          difference && DIFFERENCE[difference](),
          headline && reasonText(headline),
          route.via && m.route_card_via({ street: route.via }),
        ].filter(Boolean);
        const caution = on ? route.cautions[0] : undefined;
        return (
          <button
            key={route.kind}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            className="r2-route"
            onClick={() => select(i)}
          >
            <b>{message(nameFor(route, profile))}</b>
            <span className="time">
              {formatWalkTime(route.durationS / 60)}
              <small>{formatDistance(route.distanceM)}</small>
            </span>
            {why.length > 0 && <span className="why">{why.join(' · ')}</span>}
            {caution && (
              <span className="caution"><Icon name="state-problem" />{reasonText(caution)}</span>
            )}
            {reported && (
              <span className="caution report"><Icon name="report" />{reported}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
