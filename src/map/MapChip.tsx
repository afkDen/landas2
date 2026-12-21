import { m } from '../i18n';
import type { ModeState } from '../modes/modes';
import { Icon } from '../ui/Icon';

/**
 * One chip over the map, only while something changes the walk right now: flooding people reported, rain, or the
 * night map. It says the most important one and opens the map options, where each is explained and can be changed.
 */
export function MapChip({ modes, night, lamps, expanded, onOpen }: {
  modes: ModeState;
  /** The map is showing its night colours. */
  night: boolean;
  /** Lamp dots show on lit streets. */
  lamps: boolean;
  expanded: boolean;
  onOpen: () => void;
}) {
  const now = [
    modes.floods.length > 0 && { icon: 'mode-flood', text: m.find_chip_flood() },
    modes.rain.on && { icon: 'mode-rain', text: m.find_chip_rain() },
    night && { icon: 'mode-night', text: lamps ? m.find_chip_night() : m.find_chip_night_plain() },
  ].filter((x) => x !== false);
  const [first, ...rest] = now;
  if (!first) return null;
  return (
    <button type="button" className="r2-mapchip find-chip" data-testid="map-status" aria-haspopup="true" aria-expanded={expanded} onClick={onOpen}>
      <Icon name={first.icon} weight="bold" />
      <span>{first.text}</span>
      {rest.map((x) => (
        <span key={x.icon} className="find-chip-also">
          <Icon name={x.icon} weight="bold" />
          <span className="sr">{x.text}</span>
        </span>
      ))}
    </button>
  );
}
