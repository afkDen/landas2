import { m } from '../i18n';
import { Icon } from '../ui/Icon';
import type { ModeState } from './modes';
import './modes.css';

/**
 * One line on the plan screen when a mode changes which ways the walker is offered: reported flooding first, then rain,
 * then night. Nothing shows while the modes change nothing. During a walk the prompts already say what is ahead.
 */
export function WalkModeNote({ modes }: { modes: ModeState }) {
  const [icon, text] = modes.floods.length ? ['mode-flood', m.walk_mode_flood()]
    : modes.rain.on ? ['mode-rain', m.walk_mode_rain()]
      : modes.night.on ? ['mode-night', m.walk_mode_night()] : [];
  if (!icon) return null;
  return (
    <p className="walk-mode">
      <Icon name={icon} />
      {text}
    </p>
  );
}
