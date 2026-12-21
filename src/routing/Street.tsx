import { useEffect, useRef, useState } from 'react';
import { m } from '../i18n';
import { formatDistance, formatLongDate } from '../i18n/format';
import type { Router } from './client';
import { reasonText } from './trip';
import type { AvoidOverride, LngLat, Profile, Route, SegmentRef, WhyNot } from './types';

export type Target = { at: LngLat; segment?: SegmentRef };
export type Request = { router: Router; profile: Profile; avoid: AvoidOverride[] };

/** What we know about one part of a street for this walker, and a way to stay off it. */
export function StreetAnswer({ route, target, request, avoid }: {
  route?: Route;
  target: Target;
  request: Request;
  avoid: (ref: SegmentRef) => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const [answer, setAnswer] = useState<WhyNot | null>();
  useEffect(() => {
    panel.current?.focus();
    const { router, profile, avoid } = request;
    let live = true;
    const { at, segment } = target;
    const job = segment ? router.whyNot({ ...segment, at }, profile, avoid) : router.inspect(at, profile, avoid);
    void job.then(
      (result) => {
        if (live) setAnswer(result);
      },
      () => {
        if (live) setAnswer(null);
      },
    );
    return () => {
      live = false;
    };
  }, [request, target]);
  const ex = answer?.explanation;
  const onWalk = route?.steps.some((s) => s.segment.way === ex?.segment.way && s.segment.seq === ex?.segment.seq);
  const stamp = String(ex?.extractDate ?? '');
  const date = new Date(stamp.slice(0, 4) + '-' + stamp.slice(4, 6) + '-' + stamp.slice(6, 8) + 'T00:00:00+08:00');
  return (
    <div ref={panel} tabIndex={-1} className="r2-card r2-card-pad walk-street" role="status" data-disclosure="more">
      {!answer || !ex ? (
        <p>{answer === null ? m.planner_unknown() : m.app_loading()}</p>
      ) : (
        <>
          <h3 className="r2-section-title">
            {ex.name || m.atlas_trip_path()} &middot; {formatDistance(ex.lengthM)}
          </h3>
          <strong>{onWalk ? m.planner_fits() : m.planner_not()}</strong>
          {[
            ...new Set([
              ...(onWalk ? [] : answer.reasons.map(reasonText)),
              ...ex.details.map((d) => reasonText(d.reason)),
            ]),
          ].map((t) => (
            <p key={t}>{t}</p>
          ))}
          {Number.isFinite(date.getTime()) && <p className="r2-sub">{m.place_more_checked_body({ date: formatLongDate(date) })}</p>}
          <p className="r2-sub">{m.planner_reports()}</p>
          {!ex.excluded && (
            <button type="button" className="r2-btn r2-btn-secondary" onClick={() => avoid(ex.segment)}>
              {m.planner_avoid()}
            </button>
          )}
        </>
      )}
    </div>
  );
}

/** Every part of the walk as a list, for choosing one without the map. */
export function StreetParts({ route, select }: { route: Route; select: (next: Target) => void }) {
  return (
    <details className="walk-parts">
      <summary>{m.planner_street()}</summary>
      <ol>
        {route.steps.map((s, i) => (
          <li key={i}>
            <button
              type="button"
              className="r2-row"
              onClick={() => {
                const [lon, lat] = route.geometry[s.startIndex]!;
                select({ at: { lon, lat }, segment: s.segment });
              }}
            >
              <span className="text">
                <b>{s.name || m.atlas_trip_path()}</b>
                <span>{formatDistance(s.lengthM)}</span>
              </span>
              <span className="sr">{m.planner_number({ number: i + 1 })}</span>
            </button>
          </li>
        ))}
      </ol>
    </details>
  );
}
