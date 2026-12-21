import { Fragment, type ReactNode, useEffect, useRef } from 'react';
import { Link } from 'react-router';
import { Disclosure } from '../account/Disclosure';
import { type SkyChoice, setDisplay, useDisplay } from '../app/display';
import { m } from '../i18n';
import type { ModeState } from '../modes/modes';
import { ModeStatus } from '../modes/ModeStatus';
import type { Profile } from '../routing/types';
import { Icon } from '../ui/Icon';
import type { FitState } from './fit';
import type { LayerChoice, useLayerChoice } from './layer-choice';
import { Legend } from './Legend';

const SKY: Array<[SkyChoice, () => string]> = [['sun', m.shell_time_sun], ['day', m.shell_time_day], ['night', m.shell_time_night]];

const Pin = ({ kind, icon }: { kind: string; icon: string }) => (
  <span className={`layer-key layer-key-${kind}`} aria-hidden="true"><Icon name={icon} weight="bold" /></span>
);

/**
 * Map options, one tap away behind the layers button: what shows on the map, rain and night, the light, and what the
 * marks mean. A card beside the button on the desktop, a sheet over the home sheet on the phone. Not modal: the map
 * stays in view and answers each switch.
 */
export function MapOptions({ id, choice, sky, modes, profile, night, lamps, fitState, online, onClose }: {
  id: string;
  choice: ReturnType<typeof useLayerChoice>;
  sky: SkyChoice;
  modes: ModeState;
  profile: Profile;
  night: boolean;
  lamps: boolean;
  fitState: FitState;
  online: boolean;
  onClose: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const display = useDisplay();
  useEffect(() => heading.current?.focus(), []);
  const { layers, set, restFromProfile } = choice;
  const rows: Array<{ key: keyof LayerChoice; on: boolean; label: string; mark: ReactNode; note?: string }> = [
    { key: 'fit', on: layers.fit, label: m.map_layer_fit_label(), mark: <Icon name="layer-street-details" /> },
    { key: 'stations', on: layers.stations, label: m.map_layer_stations_label(), mark: <Pin kind="station" icon="station" /> },
    { key: 'stops', on: layers.transit, label: m.map_layer_stops_label(), mark: <Pin kind="transit" icon="jeepney" /> },
    { key: 'rest', on: layers.rest, label: m.place_layer_rest_label(), mark: <Pin kind="rest" icon="bench" />, note: restFromProfile ? m.map_layer_rest_profile_note() : undefined },
    { key: 'flood', on: layers.flood, label: m.map_layer_flood_label(), mark: <Icon name="layer-flood-areas" /> },
  ];
  return (
    <section id={id} className="layers-card" aria-labelledby={`${id}-t`} onKeyDown={(e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      onClose();
    }}>
      <div className="card-head">
        <h2 id={`${id}-t`} ref={heading} tabIndex={-1}>{m.find_layers_title()}</h2>
        <button type="button" className="btn-icon-quiet" aria-label={m.find_layers_close()} onClick={onClose}><Icon name="close" /></button>
      </div>
      <fieldset className="layers-group">
        <legend>{m.find_layers_show()}</legend>
        {rows.map((r) => (
          <Fragment key={r.key}>
            <label className="toggle">
              <input type="checkbox" checked={r.on} aria-describedby={r.note && `${id}-${r.key}`} onChange={(e) => set({ [r.key]: e.target.checked })} />
              {r.mark}
              <span>{r.label}</span>
            </label>
            {r.note && <p id={`${id}-${r.key}`} className="r2-sub layers-note">{r.note}</p>}
          </Fragment>
        ))}
      </fieldset>
      <fieldset className="layers-group">
        <legend>{m.shell_time_title()}</legend>
        <div className="layers-sky">
          {SKY.map(([value, label]) => (
            <label key={value}>
              <input type="radio" name={`${id}-sky`} value={value} checked={sky === value} onChange={() => setDisplay({ sky: value })} />
              <span>{label()}</span>
            </label>
          ))}
        </div>
        {display.theme !== 'auto' && sky === 'sun' && !night && modes.night.on && <p className="r2-sub">{m.find_light_picked()}</p>}
      </fieldset>
      <div className="layers-group status-content">
        <h3>{m.find_layers_now()}</h3>
        <ModeStatus nightProfile={profile.prefs.night} />
      </div>
      <Disclosure label={m.find_layers_marks()}>
        {modes.reports.length > 0 && (!online || modes.reportsFreshness === 'old') && (
          <p className="status-reports-old" role="status">{m.map_reports_old()}</p>
        )}
        <Legend
          streets={layers.fit}
          flood={layers.flood || modes.rain.on}
          reported={modes.floods.length > 0}
          reports={{ confirmed: modes.reports.some((r) => r.confirmed), open: modes.reports.some((r) => !r.confirmed) }}
          likely={fitState.fitInclineMatters || fitState.fitMinWidth >= 0 || fitState.fitSurfaceMatters}
          lamps={lamps}
        />
      </Disclosure>
      <Link to="/offline" className="r2-link layers-offline"><Icon name="download" />{m.offline_title()}</Link>
    </section>
  );
}
