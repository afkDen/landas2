import { m } from '../i18n';
import { formatClock } from '../i18n/format';
import { Icon } from '../ui/Icon';
import type { RainState } from './modes';
import { setMode, useModes } from './store';
import './modes.css';

export function rainLabel(r: RainState): string {
  if (r.source === 'manual') return m.mode_rain_chip_you();
  if (r.source === 'override') return m.mode_rain_chip_area();
  switch (r.age) {
    case 'just_now': return m.mode_rain_chip_just_now();
    case 'minutes': return m.mode_rain_chip_minutes();
    case 'hour': return m.mode_rain_chip_hour();
    default: return m.mode_rain_chip_old();
  }
}

export function ModeStatus({ nightProfile }: { nightProfile: boolean }) {
  const { night, rain, floods } = useModes();
  return (
    <>
      {floods.length > 0 && (
        <section>
          <h3 className="status-flood"><Icon name="mode-flood" />{m.mode_flood_more_title()}</h3>
          <p>{m.mode_flood_more_body()}</p>
          <p>{m.mode_flood_more_map()}</p>
        </section>
      )}
      <section className="status-mode">
        <label>
          <Icon name="mode-rain" />
          {m.mode_switch_rain()}
          <input type="checkbox" checked={rain.on} onChange={(e) => setMode('rain', e.target.checked)} />
        </label>
        <p>{m.atlas_status_rain_effect()}</p>
        {rain.heavy && <p>{m.mode_rain_more_heavy()}</p>}
        {rain.override && <p>{rain.override.by === 'lgu'
          ? m.mode_rain_more_area_lgu({ time: formatClock(new Date(rain.override.until)) })
          : m.mode_rain_more_area_moderator({ time: formatClock(new Date(rain.override.until)) })}</p>}
        {rain.source === 'manual' && <p>{m.atlas_status_rain_reset()}</p>}
        {rain.source === 'weather' && rain.on && rain.observedAt && (
          <details data-disclosure="more">
            <summary>{rainLabel(rain)}</summary>
            <p>{m.mode_rain_more_weather({ time: formatClock(rain.observedAt) })}</p>
            <p>{m.mode_rain_more_privacy()}</p>
            <a data-scope="credits" href="https://open-meteo.com/" target="_blank" rel="noopener">{m.app_credit_weather()}</a>
          </details>
        )}
      </section>
      <section className="status-mode">
        <label>
          <Icon name="mode-night" className="status-night" />
          {m.mode_switch_night()}
          <input type="checkbox" checked={night.on} onChange={(e) => setMode('night', e.target.checked)} />
        </label>
        <p>{nightProfile && !night.on ? m.atlas_status_night_profile() : m.atlas_status_night_effect()}</p>
        {night.source === 'manual' ? <p>{night.on ? m.mode_night_more_you() : m.atlas_status_night_reset()}</p>
          : night.sunset && night.sunrise && (
            <details data-disclosure="more">
              <summary>{m.place_more_button()}</summary>
              <p>{m.mode_night_more_sun({ sunset: formatClock(night.sunset), sunrise: formatClock(night.sunrise) })}</p>
            </details>
          )}
      </section>
    </>
  );
}
