import { useEffect, useMemo, useRef } from 'react';
import { Link } from 'react-router';
import { Disclosure } from '../account/Disclosure';
import { useDisplay } from '../app/display';
import { m } from '../i18n';
import { Icon } from '../ui/Icon';
import { type RowProps, Rows, Section } from '../ui/Page';
import { type Nearby, type StreetPick, closeBy, describe } from './inspect';
import { clearPick, drawPick, withStreet } from './inspect-map';
import { useMapLayers } from './layers';
import { useMapShell, useOpenCard } from './shell';
import { Surface } from './Surface';
import { useStreets } from './use-streets';
import { away } from './words';

/** Rows for things on the street: what it is, where it is, and the card it opens. */
export function useStreetRows(list: Nearby[]): Array<RowProps & { key: string }> {
  const { map } = useMapShell();
  const open = useOpenCard();
  return useMemo(() => list.map(({ pick, distanceM, direction }) => {
    const full = map ? withStreet(map, pick) : pick;
    const d = describe(full);
    const where = away(distanceM, direction);
    return {
      key: `${pick.at.lon.toFixed(6)},${pick.at.lat.toFixed(6)},${d.title}`,
      icon: d.icon,
      title: d.title,
      sub: full.street ? m.find_away_on({ street: full.street, away: where }) : where,
      onClick: () => open({ kind: 'street', pick: full }),
    };
  }), [list, map, open]);
}

/** Report a problem at this very spot, already filled in. After the "#", so the place never reaches a server. */
function reportLink(pick: StreetPick, what: string, kind?: string): string {
  const q = new URLSearchParams({ lat: pick.at.lat.toFixed(6), lng: pick.at.lon.toFixed(6), ...(kind && { kind }), what });
  return `/report/new#${q}`;
}

/**
 * What we know about one street, crossing, curb or flight of steps (DIRECTION.md §6.5): its name, up to five plain
 * facts, one line for what nobody has checked, and a way to report a problem right there. "Close by" lists the nearest
 * things in words, so the keyboard and a screen reader can walk the street without the map.
 */
export function StreetCard({ pick, onClose }: { pick: StreetPick; onClose: () => void }) {
  const { map, frame } = useMapShell();
  const { resolved, highContrast } = useDisplay();
  const open = useOpenCard();
  const heading = useRef<HTMLHeadingElement>(null);
  const d = describe(pick);
  const streets = useStreets(map);
  const near = useMemo(() => (streets ? closeBy(streets, pick.at, { except: pick }) : []), [streets, pick]);
  const rows = useStreetRows(near);

  useMapLayers('find-pick', (live) => drawPick(live, pick, { theme: resolved, highContrast }), clearPick, [pick, resolved, highContrast]);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    // A tap is already in view; a row may lead to something past the edge, and a shared history entry anywhere.
    if (!map) return frame([pick.at], 18);
    const box = map.getCanvas().getBoundingClientRect();
    const p = map.project([pick.at.lon, pick.at.lat]);
    const seen = p.x > 48 && p.y > 72 && p.x < box.width - 48 && p.y < box.height - 48;
    if (!seen || map.getZoom() < 16) frame([pick.at], Math.max(map.getZoom(), 17.5));
  }, [pick, map, frame]);

  const kind = pick.street && pick.street !== d.title ? m.find_on_street({ kind: d.kind, street: pick.street }) : d.kind;
  const speed = Number(pick.props.maxspeed);
  return (
    <Surface id={`street-${pick.at.lon},${pick.at.lat}`} label={d.title} back={onClose} foot={
      <Link className="r2-btn r2-btn-secondary find-foot" to={reportLink(pick, d.title, d.hazard)}>
        <Icon name="report" weight="bold" />
        {m.find_report_problem()}
      </Link>
    }>
      <div className="find-card" data-testid="street-card">
        <header>
          <p className="find-eyebrow">{kind}</p>
          <h1 className="r2-title" ref={heading} tabIndex={-1}>{d.title}</h1>
        </header>
        <div className="r2-card">
          <ul className="r2-rows find-facts">
            {d.facts.map((f) => (
              <li key={f.text} className={f.warn ? 'warn' : undefined}>
                <Icon name={f.icon} />
                <span>{f.text}</span>
              </li>
            ))}
            {d.unknown.length > 0 && (
              <li className="unknown">
                <Icon name="state-unknown" />
                <span>{m.find_unknown_list({ things: d.unknown.join(', ') })}</span>
              </li>
            )}
          </ul>
        </div>
        <Disclosure label={m.place_more_button()}>
          {d.guessed.length > 0 && <p>{m.find_more_guess({ things: d.guessed.join(', ') })}</p>}
          {pick.props.may_be_steep === 'yes' && !d.facts.some((f) => f.icon === 'ramp') && <p>{m.find_more_steep()}</p>}
          {speed > 0 && <p>{m.find_more_speed({ speed })}</p>}
          <p>{m.map_checked_more_how()} <Link to="/about/coverage">{m.shell_area_how()}</Link></p>
        </Disclosure>
        {rows.length > 0 && (
          <Section title={m.find_close_by()} id="street-near" end={
            <button type="button" className="r2-link" onClick={() => open({ kind: 'near' })}>{m.find_close_by_more()}</button>
          }>
            <Rows rows={rows} />
          </Section>
        )}
      </div>
    </Surface>
  );
}
