import { savedName } from '../app/active-profile';
import { useState } from 'react';
import { Link } from 'react-router';
import { useDisplay } from '../app/display';
import { fitStateFor } from './fit';
import { m } from '../i18n';
import { formatLongDate } from '../i18n/format';
import { ModeStatus, rainLabel } from '../modes/ModeStatus';
import { useModes } from '../modes/store';
import type { Profile } from '../routing/types';
import { Sheet, type SheetHeight } from '../ui/AtlasParts';
import { Icon } from '../ui/Icon';
import { Turtle } from '../ui/Turtle';
import type { CoverageArea, CoverageIndex } from './coverage';
import { LampDots, Legend } from './Legend';
import './MapStatus.css';

type MapStatusProps = {
  area: CoverageArea | null;
  coverage: CoverageIndex | null;
  zoomedOut: boolean;
  profile: Profile;
  floodLegend: boolean;
  reportedLegend: boolean;
  /** Reported problems on the map: which marks show, and whether they may be out of date. */
  reportsLegend?: { confirmed: boolean; open: boolean; old: boolean };
};

const profiles = {
  wheelchair: ['profile-wheelchair', m.profile_base_wheelchair_name],
  cane_senior: ['profile-cane', m.profile_base_cane_senior_name],
  blind_low_vision: ['profile-low-vision', m.profile_base_blind_low_vision_name],
  ligtas_night: ['profile-ligtas-night', m.profile_base_ligtas_night_name],
  standard: ['profile-standard', m.profile_base_standard_name],
} as const;

export function MapStatus({ area, coverage, zoomedOut, profile, floodLegend, reportedLegend, reportsLegend }: MapStatusProps) {
  const [open, setOpen] = useState(false);
  const [height, setHeight] = useState<SheetHeight>('half');
  const { night, rain } = useModes();
  const { resolved } = useDisplay();
  const fit = fitStateFor(profile);
  const [, baseName] = profiles[profile.base];
  const name = savedName(profile) ?? baseName();
  const badge = area ? {
    well: m.map_checked_badge_well,
    partly: m.map_checked_badge_partly,
    not: m.map_checked_badge_not,
  }[area.level]({ placeName: area.name }) : zoomedOut ? m.atlas_status_zoom() : m.atlas_status_area();
  // Lamps are on the map at night, in Night mode and for a profile that prefers lit streets (style.ts LAMP_LAYER).
  const lamps = resolved === 'night' || night.on || profile.prefs.night;
  const lampNote = lamps && !zoomedOut;
  const checkIcon = area?.level === 'well' ? 'state-ok' : area?.level === 'partly' ? 'checked-partly' : 'state-unknown';
  // Quiet by default (DIRECTION §0.1): the chip shows only what changes the walk now (a reported flood, rain, night and
  // its lamp dots). The profile and the area's checked level are in the sheet; all of it is one tap away here.
  const acting = reportedLegend || rain.on || night.on;

  return (
    <>
      <button type="button" className={acting ? 'atlas-status' : 'atlas-status atlas-status-quiet'} data-testid="map-status" aria-haspopup="dialog"
        aria-expanded={open} onClick={() => { setHeight('half'); setOpen(true); }}>
        <span className="sr">{[m.atlas_status_title(), name, reportedLegend && m.mode_flood_chip(),
          rain.on && rainLabel(rain), night.on && m.atlas_status_night(), badge, lampNote && m.atlas_status_lamps()]
          .filter(Boolean).join(', ')}</span>
        {acting && <span className="status-items" aria-hidden="true">
          {reportedLegend && <span className="status-flood"><Icon name="mode-flood" size={20} />
            <span>{m.atlas_status_flood()}</span></span>}
          {rain.on && <span className="status-rain"><Icon name="mode-rain" size={20} />
            <span>{m.atlas_status_rain()}</span></span>}
          {night.on && <span className="status-night"><Icon name="mode-night" size={20} />
            <span>{m.atlas_status_dark()}</span></span>}
          {lampNote && <span className="status-lamps"><LampDots /><span>{m.atlas_status_lamps()}</span></span>}
        </span>}
        <Icon name={acting ? 'info' : 'more-info'} size={acting ? 20 : 24} />
      </button>
      <Sheet title={m.atlas_status_title()} open={open} onClose={() => setOpen(false)} height={height}
        onHeightChange={setHeight} expandLabel={m.atlas_status_expand()} shrinkLabel={m.atlas_status_shrink()}>
        {open && <div className="status-content">
          <div className="status-needs">
            <Turtle size={44} moving={false} />
            <div><strong>{name}</strong><Link to="/profiles">{m.atlas_status_needs()}</Link></div>
          </div>
          <ModeStatus nightProfile={profile.prefs.night} />
          <section>
            <h3><Icon name={checkIcon} />{badge}</h3>
            <p>{area ? m.map_checked_more_how() : zoomedOut ? m.map_checked_zoom_hint() : m.atlas_status_missing()}</p>
            {area && coverage?.extractDate && <details data-disclosure="more">
              <summary>{m.place_more_button()}</summary>
              <p>{m.map_checked_more_updated({ date: formatLongDate(new Date(`${coverage.extractDate}T00:00:00+08:00`)) })}</p>
              <Link to="/about/coverage">{m.map_checked_more_about_link()}</Link>
            </details>}
          </section>
          {reportsLegend?.old && <p className="status-reports-old" role="status">{m.map_reports_old()}</p>}
          <Legend flood={floodLegend} reported={reportedLegend} reports={reportsLegend}
            likely={fit.fitInclineMatters || fit.fitMinWidth >= 0 || fit.fitSurfaceMatters}
            lamps={lamps} />
        </div>}
      </Sheet>
    </>
  );
}
