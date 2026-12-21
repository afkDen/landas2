import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { m } from '../i18n';
import { formatDistance } from '../i18n/format';
import { distanceM, loadStations } from '../places/data';
import type { SearchResult } from '../search/engine';
import { Notice, Rows } from '../ui/Page';
import { StreetAnswer, type Target } from './Street';
import { reasonText } from './trip';
import type { RouteResult } from './types';
import type { Plan } from './use-plan';

interface Words {
  title: string;
  reasons: string[];
  /** The walker's own limits play a part, so changing them could help. */
  limits: boolean;
}

/** Why there is no walk: what is missing or in the way, then how close the walker can get, then what they could change. */
function explain(result: RouteResult, place: string): Words {
  const only = (title: string): Words => ({ title, reasons: [], limits: false });
  switch (result.error) {
    case 'passage_unverified':
      return only(m.planner_unverified());
    case 'too_far':
      return only(m.atlas_trip_far());
    case 'no_data_at_start':
      return only(m.atlas_trip_start());
    case 'no_data_at_destination':
      return only(m.atlas_trip_end());
  }
  const no = result.unreachable;
  if (!no) return only(m.atlas_trip_near());
  const later = ['plan_no_route_closest', 'plan_no_route_try_hopeful', 'plan_no_route_change_limits'];
  // A gap in our map is not about the walker's needs, so it never says so.
  const gap = no.reasons.some((r) => r.key === 'plan_no_route_not_connected');
  const reasons = no.reasons.filter((r) => !later.includes(r.key)).map(reasonText);
  if (no.closest) {
    // Keep the number and its unit together when the sentence wraps.
    const distance = formatDistance(no.closest.distanceToDestinationM).replace(' ', '\u00a0');
    reasons.push(
      no.closest.street
        ? m.atlas_trip_closest_street({ street: no.closest.street, distance, place })
        : m.atlas_trip_closest({ distance, place }),
    );
  }
  for (const r of no.reasons) if (r.key !== 'plan_no_route_closest' && later.includes(r.key)) reasons.push(reasonText(r));
  return { title: gap ? m.walk_none_gap() : m.walk_none(), reasons: [...new Set(reasons)], limits: !gap };
}

/** Too far to walk: the station closest to the start, as a walk that is possible. */
function NearestStation({ from, go }: { from: SearchResult; go: (place: SearchResult) => void }) {
  const [near, setNear] = useState<SearchResult | null>(null);
  useEffect(() => {
    let live = true;
    loadStations().then(
      ({ stations }) => {
        const best = stations.reduce((a, b) => (distanceM(from, b) < distanceM(from, a) ? b : a));
        if (!live || distanceM(from, best) > 3000) return;
        const { id, name, city, lon, lat } = best;
        setNear({ id, name, area: city, kind: 'station', lon, lat, approx: false, fromDevice: false });
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [from]);
  if (!near) return null;
  return (
    <Rows
      rows={[{
        key: near.id, icon: 'station', tone: 'ok', title: m.walk_to({ place: near.name }), sub: m.walk_station_near(),
        onClick: () => go(near),
      }]}
    />
  );
}

export function NoRoute({ plan, target, inspect }: { plan: Plan; target?: Target; inspect: (next?: Target) => void }) {
  const { result, from, to, request, online } = plan;
  if (!result || !from || !to) return null;
  // Without signal, missing street data means the area was never saved here, not that nobody mapped it.
  if (!online && (result.error === 'no_data_at_start' || result.error === 'no_data_at_destination')) return <NotSaved />;
  const { title, reasons, limits } = explain(result, to.name);
  const blockers = result.unreachable?.blockers ?? [];
  return (
    <>
      <div role="alert">
        <Notice tone="warn" title={title}>
          {reasons.join(' ')}
        </Notice>
      </div>
      {blockers.length > 0 && (
        <Rows
          label={m.planner_not()}
          rows={blockers.map((b, i) => ({
            key: String(i), icon: 'state-problem', tone: 'warn', title: reasonText(b.reason),
            ...(b.segment && { sub: m.planner_not(), onClick: () => inspect({ at: b.at, segment: b.segment! }) }),
          }))}
        />
      )}
      {target && request && (
        <StreetAnswer key={JSON.stringify(target)} target={target} request={request} avoid={(ref) => plan.avoid([...plan.avoids, ref])} />
      )}
      {result.error === 'too_far' && <NearestStation from={from} go={(next) => plan.update({ from: plan.from, to: next })} />}
      {limits && (
        <Link className="r2-link walk-start" to="/profiles" state={{ fromPlan: true }}>
          {m.walk_other_needs()}
        </Link>
      )}
    </>
  );
}

/** No signal, and the streets around here were never saved on this phone. */
export function NotSaved() {
  return (
    <div role="alert">
      <Notice icon="download" title={m.walk_offline_title()} action={<Link className="r2-link" to="/offline">{m.walk_offline_link()}</Link>}>
        {m.walk_offline_body()}
      </Notice>
    </div>
  );
}
