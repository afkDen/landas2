import { useEffect, useRef } from 'react';
import { Link } from 'react-router';
import { Disclosure } from '../account/Disclosure';
import { m } from '../i18n';
import { applyModes } from '../modes/modes';
import { effectFor } from '../modes/reports';
import { hazardUi } from '../reports/hazards';
import { Icon } from '../ui/Icon';
import { type ReportPick, useMapShell } from './shell';
import { Surface } from './Surface';
import { reportStanding } from './words';

export type { ReportPick };

const EFFECT = {
  closed: m.map_report_effect_closed,
  avoid: m.map_report_effect_avoid,
  warn: m.map_report_effect_warn,
  none: m.map_report_effect_none,
} as const;

/**
 * One reported problem (tap its mark, or pick it from a list): what, roughly where, whether people say it is still
 * there, and what it means for this walker's routes. Closes itself when the report leaves the map.
 */
export function ReportCard({ pick, onClose }: { pick: ReportPick; onClose: () => void }) {
  const { modes, profile, online, frame } = useMapShell();
  const report = modes.reports.find((r) => r.id === pick.id);
  const heading = useRef<HTMLHeadingElement>(null);
  const gone = !report;
  const { lon, lat } = report ?? {};
  useEffect(() => {
    if (gone) onClose();
  }, [gone, onClose]);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    if (lon !== undefined && lat !== undefined) frame([{ lon, lat }], 17.5);
  }, [pick.id, lon, lat, frame]);
  if (!report) return null;
  const ui = hazardUi(report.hazard);
  const effect = effectFor(report, applyModes(profile, modes, new Date()));
  const title = ui?.label() ?? m.map_legend_report_open();
  return (
    <Surface id={`report-${pick.id}`} label={title} back={onClose} foot={
      <Link className="r2-btn r2-btn-secondary find-foot" to={'/report/' + encodeURIComponent(report.id)}>{m.map_report_open_link()}</Link>
    }>
      <div className="find-card" data-testid="report-card" data-confirmed={report.confirmed ? 'true' : 'false'}>
        <header className="find-head">
          <span className="report-card-mark" data-confirmed={report.confirmed ? 'true' : 'false'} aria-hidden="true">
            <Icon name={ui?.icon ?? 'report'} />
          </span>
          <div>
            <p className="find-eyebrow">{pick.street ? m.map_report_where_named({ street: pick.street }) : m.map_report_where()}</p>
            <h1 className="r2-title" ref={heading} tabIndex={-1}>{title}</h1>
          </div>
        </header>
        <div className={report.confirmed ? 'r2-notice warn' : 'r2-notice'}>
          <Icon name={report.confirmed ? 'report-confirmed' : 'report-open'} weight="bold" />
          <div>
            <b>{reportStanding(report)}</b>
            <p>{EFFECT[effect]()}</p>
          </div>
        </div>
        {(!online || modes.reportsFreshness === 'old') && <p className="r2-sub" role="status">{m.map_report_old()}</p>}
        <Disclosure label={m.place_more_button()}>
          <p>{ui?.hint()}</p>
          <p>{m.map_report_more()}</p>
        </Disclosure>
      </div>
    </Surface>
  );
}
