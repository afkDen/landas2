import { useState } from 'react';
import { m } from '../i18n';
import { formatDistance } from '../i18n/format';
import { Rows } from '../ui/Page';
import type { Leg } from './legs';

const FIRST = 5;

export function legName(leg: Leg): string {
  if (leg.kind === 'crossing') return leg.signal ? m.walk_leg_crossing_signal() : m.atlas_trip_crossing();
  if (leg.kind === 'steps') return m.atlas_trip_stairs();
  if (leg.kind === 'elevator') return m.walk_leg_elevator();
  if (leg.name) return leg.name;
  if (leg.steep) return m.walk_leg_steep();
  return leg.path === 'sidewalk' ? m.walk_leg_sidewalk() : leg.path === 'road' ? m.walk_leg_road() : m.walk_leg_path();
}

/** What to do there in words too, so the list works without its icons. */
function legLine(leg: Leg): string {
  const distance = formatDistance(leg.lengthM);
  if (leg.turn === 'left') return m.walk_leg_left({ distance });
  if (leg.turn === 'right') return m.walk_leg_right({ distance });
  return leg.kind === 'path' && leg.fromM > 0 ? m.walk_leg_on({ distance }) : distance;
}

const legIcon = (leg: Leg) =>
  leg.kind === 'crossing' ? (leg.signal ? 'crossing-signal' : 'crossing') : leg.kind === 'steps' || leg.kind === 'elevator' ? leg.kind : leg.turn ? `turn-${leg.turn}` : 'straight';

/** The walk street by street. The first few parts show; the rest open in place. */
export function LegList({ title, id, legs, first = FIRST }: { title: string; id: string; legs: Leg[]; first?: number }) {
  const [all, setAll] = useState(false);
  if (!legs.length) return null;
  // Hiding a single last part would save nothing.
  const shown = all || legs.length <= first + 1 ? legs : legs.slice(0, first);
  return (
    <section className="r2-section" aria-labelledby={id}>
      <h2 className="r2-section-title" id={id}>{title}</h2>
      <Rows
        label={title}
        rows={shown.map((leg, i) => ({
          key: `${i}-${leg.fromM}`,
          icon: legIcon(leg),
          title: legName(leg),
          sub: legLine(leg),
        }))}
      />
      {shown.length < legs.length && (
        <button type="button" className="r2-link walk-start" onClick={() => setAll(true)}>
          {m.walk_all_parts()}
        </button>
      )}
    </section>
  );
}
