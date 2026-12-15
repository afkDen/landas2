import { useId, useState } from 'react';
import { m } from '../i18n';
import { formatClock } from '../i18n/format';
import { Icon } from '../ui/Icon';
import type { ModeState, RainState } from './modes';
import { setMode, useModes } from './store';
import './modes.css';

type Panel = 'night' | 'rain' | 'flood';

function rainChip(r: RainState): string {
  if (r.source === 'manual') return m.mode_rain_chip_you();
  if (r.source === 'override') return m.mode_rain_chip_area();
  switch (r.age) {
    case 'just_now': return m.mode_rain_chip_just_now();
    case 'minutes': return m.mode_rain_chip_minutes();
    case 'hour': return m.mode_rain_chip_hour();
    default: return m.mode_rain_chip_old();
  }
}

/**
 * The active modes on the map (SPEC AC9, DESIGN §5 status row): one quiet chip per active mode, in plain words with
 * the age of its data ("Rain mode · updated a few minutes ago"). Nothing shows while no mode is on. Each chip opens a
 * More info panel with the why, the exact times, the switch off and the weather credit.
 */
export function ModeStatus({ hidePanel = false, onOpen }: { hidePanel?: boolean; onOpen?: () => void }) {
  const modes = useModes();
  const [open, setOpen] = useState<Panel | null>(null);
  const panelId = useId();
  const chips: Array<{ id: Panel; icon: string; text: string }> = [];
  if (modes.night.on) chips.push({ id: 'night', icon: 'mode-night', text: modes.night.source === 'manual' ? m.mode_night_chip_you() : m.mode_night_chip() });
  if (modes.rain.on) chips.push({ id: 'rain', icon: 'mode-rain', text: rainChip(modes.rain) });
  if (modes.floods.length) chips.push({ id: 'flood', icon: 'mode-flood', text: m.mode_flood_chip() });
  if (!chips.length) return null;
  const shown = hidePanel ? null : chips.some((c) => c.id === open) ? open : null;

  return (
    <div className="mode-status" data-testid="mode-status">
      <div className="mode-chips">
        {chips.map((c) => (
          <button
            key={c.id}
            type="button"
            className="chip chip-button mode-chip"
            data-mode={c.id}
            aria-expanded={shown === c.id}
            aria-controls={panelId}
            onClick={() => {
              setOpen((o) => (o === c.id ? null : c.id));
              onOpen?.();
            }}
          >
            <Icon name={c.icon} size={20} />
            <span>{c.text}</span>
            <Icon name="info" size={20} className="chip-more" />
          </button>
        ))}
      </div>
      {shown && <ModePanel id={panelId} panel={shown} modes={modes} onClose={() => setOpen(null)} />}
    </div>
  );
}

function ModePanel({ id, panel, modes, onClose }: { id: string; panel: Panel; modes: ModeState; onClose: () => void }) {
  const title = panel === 'night' ? m.mode_night_more_title() : panel === 'rain' ? m.mode_rain_more_title() : m.mode_flood_more_title();
  const { night, rain } = modes;
  return (
    <section id={id} className="card more-card mode-card" role="region" aria-label={title} data-disclosure="more">
      <div className="card-head">
        <h2>{title}</h2>
        <button type="button" className="btn-icon-quiet" aria-label={m.mode_more_close_aria()} onClick={onClose}>
          <Icon name="close" />
        </button>
      </div>
      {panel === 'night' && (
        <>
          <p>{m.mode_night_more_what()}</p>
          {night.source === 'manual' ? (
            <p>{m.mode_night_more_you()}</p>
          ) : (
            night.sunset && night.sunrise && <p>{m.mode_night_more_sun({ sunset: formatClock(night.sunset), sunrise: formatClock(night.sunrise) })}</p>
          )}
          <button type="button" className="btn btn-secondary" onClick={() => { setMode('night', false); onClose(); }}>
            {m.mode_night_turn_off()}
          </button>
        </>
      )}
      {panel === 'rain' && (
        <>
          <p>{m.mode_rain_more_what()}</p>
          {rain.source === 'manual' && <p>{m.mode_rain_more_you()}</p>}
          {rain.source === 'override' && rain.override && (
            <p>
              {rain.override.by === 'lgu'
                ? m.mode_rain_more_area_lgu({ time: formatClock(new Date(rain.override.until)) })
                : m.mode_rain_more_area_moderator({ time: formatClock(new Date(rain.override.until)) })}
            </p>
          )}
          {rain.source === 'weather' && rain.observedAt && <p>{m.mode_rain_more_weather({ time: formatClock(rain.observedAt) })}</p>}
          {rain.heavy && <p>{m.mode_rain_more_heavy()}</p>}
          <p>{m.mode_rain_more_flood_map()}</p>
          <p className="quiet">{m.mode_rain_more_privacy()}</p>
          {rain.source !== 'manual' && rain.observedAt && (
            <p className="quiet" data-scope="credits">
              <a href="https://open-meteo.com/" target="_blank" rel="noopener">{m.app_credit_weather()}</a>
            </p>
          )}
          <button type="button" className="btn btn-secondary" onClick={() => { setMode('rain', false); onClose(); }}>
            {m.mode_rain_turn_off()}
          </button>
        </>
      )}
      {panel === 'flood' && (
        <>
          <p>{m.mode_flood_more_body()}</p>
          <p>{m.mode_flood_more_map()}</p>
        </>
      )}
    </section>
  );
}

/** The walker's own switches, in the map layers card. */
export function ModeSwitches() {
  const modes = useModes();
  const titleId = useId();
  return (
    <div className="mode-switches" role="group" aria-labelledby={titleId}>
      <h3 id={titleId} className="mode-switches-title">{m.mode_switches_title()}</h3>
      <label className="toggle">
        <input type="checkbox" checked={modes.night.on} onChange={(e) => setMode('night', e.target.checked)} />
        <Icon name="mode-night" />
        <span>{m.mode_switch_night()}</span>
      </label>
      <label className="toggle">
        <input type="checkbox" checked={modes.rain.on} onChange={(e) => setMode('rain', e.target.checked)} />
        <Icon name="mode-rain" />
        <span>{m.mode_switch_rain()}</span>
      </label>
      <p className="quiet mode-switches-hint">{m.mode_switches_hint()}</p>
    </div>
  );
}
