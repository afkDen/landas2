import { useEffect, useMemo, useState } from 'react';
import { m } from '../i18n';
import {
  getRecentTrips,
  getShortcuts,
  savedPlaces,
  setShortcut,
  subscribeSavedPlaces,
  toggleSavedPlace,
  type ShortcutKind,
} from '../places/saved-places';
import { SearchBox } from '../search/SearchBox';
import type { SearchResult } from '../search/engine';
import { Icon } from '../ui/Icon';
import { Rows, type RowProps } from '../ui/Page';
import { pin, type Places } from './trip';
import type { LngLat } from './types';
import { isHere, type Plan } from './use-plan';

type RowData = RowProps & { key: string };

function readPlaces() {
  return { saved: savedPlaces(), shortcuts: getShortcuts(), recent: getRecentTrips() };
}

/** Change where the walk starts or ends: search, where you are, a spot on the map, or a place kept on this phone. */
export function StopEditor({ side, plan, done, picking, setPicking, spot, noMap }: {
  side: keyof Places;
  plan: Plan;
  done: () => void;
  /** Choosing on the map: the spot under its pin, or that no map can be had. */
  picking: boolean;
  setPicking: (on: boolean) => void;
  spot?: LngLat;
  noMap: boolean;
}) {
  const [kept, setKept] = useState(readPlaces);
  useEffect(() => subscribeSavedPlaces(() => setKept(readPlaces())), []);
  const [note, setNote] = useState('');
  const from = side === 'from';
  const place = from ? plan.from : plan.to;
  const other = from ? plan.to : plan.from;
  const near = useMemo<[number, number] | undefined>(() => other && [other.lon, other.lat], [other]);
  const locating = plan.here.state === 'finding';

  const change = (next: SearchResult) => {
    plan.update(from ? { from: next, to: plan.to } : { from: plan.from, to: next });
    done();
  };
  const startHere = async () => {
    setNote('');
    if (await plan.startHere()) done();
    else setNote(m.place_route_location_error());
  };

  const { saved, shortcuts, recent } = kept;
  const rows: RowData[] = [];
  if (from) {
    rows.push({
      key: 'here', icon: 'locate', tone: 'ok', onClick: () => void startHere(),
      title: locating ? m.planner_locating() : m.place_route_use_location_button(),
    });
  }
  rows.push({ key: 'map', icon: 'map', title: m.planner_pick(), onClick: () => setPicking(true) });

  const own: RowData[] = [];
  const seen = new Set<string>([place?.id ?? '', other?.id ?? '']);
  const add = (key: string, p: SearchResult | undefined, icon: string, title?: string) => {
    if (!p || seen.has(p.id) || isHere(p)) return;
    seen.add(p.id);
    own.push({ key, icon, title: title ?? p.name, sub: title ? p.name : p.area, onClick: () => change(p) });
  };
  add('home', shortcuts.home, 'home', m.planner_shortcut_home());
  add('work', shortcuts.work, 'place', m.planner_shortcut_work());
  for (const p of saved) add(`saved-${p.id}`, p, 'saved');
  for (const t of recent) add(`recent-${t[side].id}`, t[side], 'place');

  const keep = place && !isHere(place) ? place : undefined;
  const told = (ok: boolean) => setNote(ok ? '' : m.planner_storage());
  const toggle = (label: string, on: boolean, act: () => void) => (
    <button key={label} type="button" className={on ? 'r2-chip is-on' : 'r2-chip'} aria-pressed={on} onClick={act}>
      <span>{label}</span>
    </button>
  );
  const role = (kind: ShortcutKind, label: string, p: SearchResult) => {
    const on = shortcuts[kind]?.id === p.id;
    return toggle(label, on, () => told(setShortcut(kind, on ? null : p)));
  };
  const roles = keep && [role('home', m.planner_set_home_button(), keep), role('work', m.planner_set_work_button(), keep)];
  const keeping = keep && (
    <>
      {toggle(m.planner_save(), saved.some((p) => p.id === keep.id), () => told(toggleSavedPlace(keep)))}
      {roles}
    </>
  );

  return (
    <>
      <div className="walk-sub-head">
        <button type="button" className="r2-back" onClick={picking ? () => setPicking(false) : done}>
          <Icon name="back" weight="bold" />
          {m.shell_back()}
        </button>
        <h2 className="r2-section-title" id="walk-stop-title">{from ? m.walk_from_ask() : m.shell_home_title()}</h2>
      </div>
      {note && <p role="alert">{note}</p>}
      {picking ? (
        noMap ? <p role="alert">{m.map_load_error_body()}</p> : (
          <>
            <p>{m.planner_tap()}</p>
            <button type="button" className="r2-btn r2-btn-primary" disabled={!spot} onClick={() => spot && change(pin(spot, m.planner_pin()))}>
              {m.planner_use()}
            </button>
          </>
        )
      ) : (
        <div className="walk-stop-edit" role="group" aria-labelledby="walk-stop-title">
          <SearchBox near={near} onSelect={change} focusOnEntry />
          <Rows rows={rows} />
          {own.length > 0 && (
            <section className="r2-section" aria-labelledby="walk-own">
              <h3 className="r2-section-title" id="walk-own">{m.walk_your_places()}</h3>
              <Rows rows={own.slice(0, 8)} />
            </section>
          )}
          {keep && (
            <section className="r2-section" aria-labelledby="walk-keep">
              <h3 className="r2-section-title" id="walk-keep">{m.walk_keep({ place: keep.name })}</h3>
              <div className="r2-actions">
                {keeping}
              </div>
            </section>
          )}
        </div>
      )}
    </>
  );
}
