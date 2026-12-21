import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { m } from '../i18n';
import { formatDistance } from '../i18n/format';
import { toggleSavedPlace } from '../places/saved-places';
import { useSaved } from '../places/use-saved';
import type { SearchResult } from '../search/engine';
import { useWide } from '../ui/media';
import { Rows, type RowProps } from '../ui/Page';
import { Panel } from '../ui/Panel';
import { Sheet } from '../ui/Sheet';
import { Turtle } from '../ui/Turtle';

/** Under this, "about 10 m" would sound odd: the walk had only just begun. */
const TELL_FROM_M = 50;

/** The end of a walk: you are here, what you can leave behind for others or keep for yourself, and one way out. */
export function Arrived({ to, leftM, distanceM, pins, hatidStopped, finish, children }: {
  to: SearchResult;
  /** Metres still to go when the way ends short of the place, else 0. */
  leftM: number;
  distanceM: number;
  /** Problems pinned on the way, still to be finished. */
  pins: string[];
  hatidStopped: boolean;
  /** `home` unless a link already leads somewhere. */
  finish: (home: boolean) => void;
  /** The questions about problems others reported here. */
  children: ReactNode;
}) {
  const wide = useWide();
  const navigate = useNavigate();
  const { places, shortcuts } = useSaved();
  const saved = [shortcuts.home, shortcuts.work, ...places].some((p) => p?.id === to.id);
  // Offered only for a place that was not kept before; once offered, the row stays so a tap can be undone.
  const [offerSave] = useState(!saved);
  const heading = leftM ? m.guide_path_ends() : m.guide_arrived();
  // The walking controls are gone, and with them the keyboard's place: it goes on from the title.
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!document.activeElement || document.activeElement === document.body) title.current?.focus({ preventScroll: true });
  }, []);
  const leave = (path: string, state?: unknown) => {
    finish(false);
    void navigate(path, { state });
  };
  const rows: Array<RowProps & { key: string }> = [
    pins.length > 0
      ? {
          key: 'pins', icon: 'report', tone: 'jade', title: m.report_finish_title_button({ count: pins.length }),
          sub: m.report_arrived_pins({ count: pins.length }), onClick: () => leave('/report/' + encodeURIComponent(pins[0]!)),
        }
      : {
          key: 'report', icon: 'report', title: m.walk_arrived_problem(), sub: m.walk_arrived_problem_sub(),
          // In memory, never in the address: where someone walked stays on the phone.
          onClick: () => leave('/report/new', { draft: { at: { lon: to.lon, lat: to.lat } } }),
        },
    ...(offerSave
      ? [{
          key: 'save', icon: saved ? 'saved' : 'save', tone: saved ? 'jade' as const : 'neutral' as const, title: saved ? m.walk_arrived_saved({ place: to.name }) : m.walk_arrived_save({ place: to.name }),
          sub: saved ? m.walk_arrived_saved_sub() : m.walk_arrived_save_sub(), onClick: () => void toggleSavedPlace(to),
        }]
      : []),
  ];
  const body = (
    <>
      <div className="guide-arrived">
        <Turtle size={112} state="success" />
        <div>
          <div role="status"><h1 ref={title} tabIndex={-1} className="r2-title">{heading}</h1></div>
          <p>{leftM ? m.walk_arrived_left({ place: to.name, distance: formatDistance(leftM) }) : to.name}</p>
        </div>
      </div>
      <p>{distanceM >= TELL_FROM_M ? m.walk_arrived_done({ distance: formatDistance(distanceM) }) : m.walk_arrived_done_short()}</p>
      {hatidStopped && <p role="status">{m.guide_hatid_stopped()}</p>}
      {children}
      <Rows rows={rows} label={m.walk_arrived_next()} />
    </>
  );
  const foot = <button type="button" className="r2-btn r2-btn-primary" onClick={() => finish(true)}>{m.guide_finish()}</button>;
  return wide
    ? <Panel label={heading} foot={foot}>{body}</Panel>
    : <Sheet label={heading} foot={foot}>{body}</Sheet>;
}
