import { useCallback, useId, useRef, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { savedName, useActiveProfile } from '../app/active-profile';
import { useDisplay } from '../app/display';
import { readyAlerts } from '../guidance/ready';
import { m } from '../i18n';
import { formatClock, formatDayMonth, formatDistance, formatWalkTime } from '../i18n/format';
import { WalkModeNote } from '../modes/WalkModeNote';
import { recordRecentTrip } from '../places/saved-places';
import { profileIcon } from '../profiles/icons';
import { Icon } from '../ui/Icon';
import { useWide } from '../ui/media';
import { Panel } from '../ui/Panel';
import { Sheet, type SheetRest } from '../ui/Sheet';
import { ErrorState, LoadingRows } from '../ui/States';
import { LegList } from './LegList';
import { legs } from './legs';
import { NoRoute, NotSaved } from './NoRoute';
import { PlanMap } from './PlanMap';
import { RouteChoices } from './RouteChoices';
import { StopEditor } from './StopEditor';
import type { Target } from './Street';
import { WhyRoute } from './WhyRoute';
import { nameFor } from './compare';
import { stillLeftM } from './still-left';
import { message, pin, trip, type Places } from './trip';
import type { LngLat, Profile } from './types';
import { usePlan, type Plan } from './use-plan';
import './walk.css';

type View = 'plan' | 'why' | keyof Places;

export function Component() {
  const profile = useActiveProfile();
  // Planning starts from a place: without one, the map's search opens.
  if (!trip.places.to) return <Navigate to="/?find=1" replace />;
  return <Planner key={profile.id} profile={profile} />;
}

/** Plan a walk (W3-PLAN): the ways on the map, and beside or over it one choice and one button, Start walking. */
function Planner({ profile }: { profile: Profile }) {
  const wide = useWide();
  const { doubleText } = useDisplay();
  const navigate = useNavigate();
  const plan = usePlan(profile);
  const [wanted, setView] = useState<View>('plan');
  const [rest, setRest] = useState<SheetRest>('half');
  const [target, setTarget] = useState<Target>();
  const [focus, setFocus] = useState<LngLat | null>(null);
  const [picking, setPicking] = useState(false);
  const [spot, setSpot] = useState<LngLat>();
  const [noMap, setNoMap] = useState(false);
  const why = useRef<HTMLButtonElement>(null);
  const { from, to, end, route } = plan;
  // The explanation belongs to a way on screen: while a new search runs the plan shows instead.
  const view: View = wanted === 'why' && !route ? 'plan' : wanted;
  const editing = view === 'from' || view === 'to' ? view : null;

  const show = useCallback((next: View) => {
    setView(next);
    setRest(next === 'plan' || next === 'why' ? 'half' : 'full');
    setTarget(undefined);
    setFocus(null);
    setPicking(false);
  }, []);
  /** Choosing on the map uses the big one: the sheet steps down so the pin in its middle is in view. */
  const pick = (on: boolean) => {
    setPicking(on);
    setSpot(undefined);
    setNoMap(false);
    setRest(on ? 'half' : 'full');
  };
  const inspect = useCallback((next?: Target) => {
    setTarget(next);
    setFocus(next?.at ?? null);
  }, []);

  const keepWalk = () => {
    if (!from || !end || !route || !plan.request) return false;
    trip.walk = { from, to: end, profile, route, avoid: plan.request.avoid };
    recordRecentTrip(from, end);
    return true;
  };
  const start = () => {
    if (!keepWalk()) return;
    // The browser lets sound play only when it is asked for inside a tap, and this is the last one before the walk.
    readyAlerts().unlock();
    void navigate('/go');
  };
  const share = () => {
    if (keepWalk()) void navigate('/hatid/new');
  };

  const left = route && end ? stillLeftM(route, end) : 0;
  const title = m.walk_to({ place: to?.name ?? '' });
  // Text twice as large on a phone: the stops and needs would push the walking time out of the sheet.
  const timeFirst = doubleText && !wide;
  const outcome = (
    <>
      <Outcome plan={plan} profile={profile} target={target} inspect={inspect} />
      {left > 0 && end && <p className="r2-sub">{m.planner_path_ends({ place: end.name, distance: formatDistance(left) })}</p>}
    </>
  );
  const body = editing ? (
    <StopEditor key={editing} side={editing} plan={plan} done={() => show('plan')} picking={picking} setPicking={pick} spot={spot} noMap={noMap} />
  ) : view === 'why' && route ? (
    <WhyRoute
      key={route.kind}
      plan={plan}
      route={route}
      profile={profile}
      target={target}
      inspect={inspect}
      focus={setFocus}
      back={() => {
        show('plan');
        requestAnimationFrame(() => why.current?.focus());
      }}
    />
  ) : (
    <>
      {timeFirst && outcome}
      <Stops plan={plan} edit={show} />
      <Conditions plan={plan} profile={profile} />
      {!timeFirst && outcome}
      <WalkModeNote modes={plan.modes} />
      {route && (
        <>
          <button ref={why} type="button" className="r2-link walk-start" onClick={() => show('why')}>
            {m.atlas_trip_why()}
          </button>
          {plan.stepFree && to && <p className="r2-sub">{m.planner_entrance({ name: to.name })}</p>}
          <LegList key={route.kind} id="walk-way" title={m.atlas_trip_streets()} legs={legs(route)} />
        </>
      )}
    </>
  );
  const foot = editing ? null : <PlanFoot plan={plan} start={start} share={share} choose={show} />;
  const back = (float: boolean) => (
    <Link className={float ? 'r2-back r2-back-float walk-back' : 'r2-back'} to="/">
      <Icon name="back" weight="bold" />
      {m.shell_back()}
    </Link>
  );

  return (
    <div className="map-shell walk-shell plan" data-view={view} data-picking={picking || undefined}>
      {/* Inside a detail the sheet has its own Back, one step up. */}
      {!wide && view === 'plan' && back(true)}
      {wide ? (
        <Panel label={title} foot={foot}>
          <div className="walk-head">
            {view === 'plan' && back(false)}
            <h1 id="plan-title" className={view === 'plan' ? 'r2-title' : 'sr'}>{title}</h1>
          </div>
          {body}
        </Panel>
      ) : (
        <Sheet label={title} foot={foot} rest={rest} onRest={setRest}>
          <h1 id="plan-title" className="sr">{title}</h1>
          {body}
        </Sheet>
      )}
      <div className="map-shell-map">
        <PlanMap
          plan={plan}
          profile={profile}
          focus={focus}
          spot={picking && editing ? { from: plan[editing] ?? (editing === 'from' ? to : from), change: setSpot, fail: () => setNoMap(true) } : undefined}
          inspect={(at) => {
            if (editing) return;
            setView('why');
            inspect({ at });
          }}
        />
      </div>
    </div>
  );
}

/** From and To as one card; tapping either changes it, the button beside them swaps them. */
function Stops({ plan, edit }: { plan: Plan; edit: (side: keyof Places) => void }) {
  const { from, to, here } = plan;
  const row = (side: keyof Places, label: string, name: string, empty = false) => (
    <button type="button" className="walk-stop" data-side={side} data-empty={empty || undefined} onClick={() => edit(side)}>
      <small>{label}</small>
      <b>{name}</b>
      <span className="sr">{m.atlas_trip_change()}</span>
    </button>
  );
  const start = row('from', m.atlas_trip_from(), from?.name ?? (here.state === 'finding' ? m.planner_locating() : m.walk_from_empty()), !from);
  const finish = row('to', m.atlas_trip_to(), to?.name ?? '');
  return (
    <div className="r2-card walk-stops">
      <div>
        {start}
        {finish}
      </div>
      {from && to && (
        <button type="button" className="walk-swap" aria-label={m.atlas_trip_swap()} onClick={() => plan.update({ from: to, to: from })}>
          <Icon name="swap" />
        </button>
      )}
    </div>
  );
}

function leaveWords(departure: string): string {
  const date = new Date(departure + '+08:00');
  if (!Number.isFinite(date.getTime())) return m.planner_later();
  const time = formatClock(date);
  const today = formatDayMonth(date) === formatDayMonth(new Date());
  return m.walk_leave_at({ time: today ? time : `${formatDayMonth(date)}, ${time}` });
}

/** Whose needs this walk follows and when it starts, each one tap from changing. */
function Conditions({ plan, profile }: { plan: Plan; profile: Profile }) {
  const { departure } = plan;
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <>
      <div className="walk-chips">
        <Link className="r2-chip is-on" to="/profiles" state={{ fromPlan: true }}>
          <Icon name={profileIcon(profile.base)} />
          <span className="sr">{m.atlas_trip_profile()}</span>
          <span>{savedName(profile) ?? message(profile.nameKey)}</span>
        </Link>
        <button type="button" className="r2-chip" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}>
          <span>{departure ? leaveWords(departure) : m.planner_now()}</span>
          <Icon name="chevron-right" className="walk-caret" />
        </button>
      </div>
      {open && (
        <div className="r2-card r2-card-pad walk-leave" id={id}>
          <label>
            {m.planner_time()}
            <input type="datetime-local" value={departure} onChange={(e) => plan.leave(e.target.value)} />
          </label>
          <p className="r2-sub">{m.planner_laterNote()}</p>
        </div>
      )}
      {plan.avoids.length > 0 && (
        <p className="walk-avoid">
          {m.planner_avoiding()}
          <button type="button" className="r2-link" onClick={() => plan.avoid([])}>{m.planner_undo()}</button>
        </p>
      )}
      {plan.storageFailed && <p role="alert">{m.planner_storage()}</p>}
    </>
  );
}

/** What the search came to: the ways, a wait, or what is in the way and what to do about it. */
function Outcome({ plan, profile, target, inspect }: {
  plan: Plan;
  profile: Profile;
  target?: Target;
  inspect: (next?: Target) => void;
}) {
  const { status, route, here } = plan;
  if (status === 'start') {
    return here.state === 'finding' ? <p role="status">{m.planner_locating()}</p>
      : here.state === 'off' ? <p role="alert">{m.place_route_location_error()}</p>
        : <p className="r2-sub">{m.walk_from_hint()}</p>;
  }
  if (status === 'same') return <p role="alert">{m.atlas_trip_same()}</p>;
  if (status === 'past') return <p role="alert">{m.planner_past()}</p>;
  if (status === 'finding') return <LoadingRows count={2} label={m.place_route_finding()} />;
  if (status === 'failed') return plan.online ? <ErrorState title={m.place_route_error()} /> : <NotSaved />;
  if (status === 'none') return <NoRoute plan={plan} target={target} inspect={inspect} />;
  return (
    <>
      <p className="sr" role="status">
        {route && m.walk_found({ name: message(nameFor(route, profile)), time: formatWalkTime(route.durationS / 60) })}
      </p>
      <RouteChoices plan={plan} profile={profile} />
    </>
  );
}

/** The screen's one main action, always in reach. */
function PlanFoot({ plan, start, share, choose }: { plan: Plan; start: () => void; share: () => void; choose: (side: keyof Places) => void }) {
  const { status, departure, here } = plan;
  const primary = (label: string, onClick: () => void, icon?: string) => (
    <button type="button" className="r2-btn r2-btn-primary" onClick={onClick}>
      {icon && <Icon name={icon} />}
      {label}
    </button>
  );
  if (status === 'routes' && !departure) {
    const go = primary(m.walk_start(), start, 'navigate');
    return (
      <>
        {go}
        <button type="button" className="r2-btn r2-btn-secondary walk-share" aria-label={m.walk_share()} onClick={share}>
          <Icon name="share" />
        </button>
      </>
    );
  }
  if (status === 'routes' || status === 'past') return primary(m.planner_now(), () => plan.leave(''));
  if (status === 'start') {
    // Refused once, the browser will not ask again: choosing a place is what works.
    return here.state === 'off' ? primary(m.walk_from_empty(), () => choose('from'))
      : primary(m.place_route_use_location_button(), () => void plan.startHere(), 'locate');
  }
  if (status === 'failed') return primary(m.place_route_try_again_button(), plan.retry);
  const closest = status === 'none' ? plan.result?.unreachable?.closest : null;
  if (closest) {
    return primary(
      closest.street ? m.planner_instead_street({ street: closest.street }) : m.planner_instead(),
      () => plan.update({ from: plan.from, to: pin(closest, closest.street ?? m.planner_closest()) }),
    );
  }
  if (status === 'none') return primary(m.walk_to_other(), () => choose('to'));
  // Still searching: hold the button's place so nothing jumps when the ways arrive.
  return status === 'finding' ? <span className="r2-btn r2-btn-primary walk-hold" aria-hidden="true" /> : null;
}
