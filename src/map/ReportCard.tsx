import { useEffect, useRef } from 'react';
import { Link } from 'react-router';
import { m } from '../i18n';
import { applyModes, type ModeState } from '../modes/modes';
import { effectFor, type KnownReport } from '../modes/reports';
import { hazardUi } from '../reports/hazards';
import type { Profile } from '../routing/types';
import { Icon } from '../ui/Icon';

export interface ReportPick {
  id: string;
  /** The street name drawn nearest the mark, when the map has one. */
  street?: string;
}

const EFFECT = {
  closed: m.map_report_effect_closed,
  avoid: m.map_report_effect_avoid,
  warn: m.map_report_effect_warn,
  none: m.map_report_effect_none,
} as const;

/** Whether people say it is still there, in one plain line (no counts, no times). */
export function reportStanding(r: Pick<KnownReport, 'lasting' | 'confirmed'>): string {
  if (r.lasting) return r.confirmed ? m.map_report_lasting_confirmed() : m.map_report_lasting_waiting();
  return r.confirmed ? m.map_report_still_there() : m.map_report_not_confirmed();
}

/**
 * The short summary of one reported problem (tap a mark, or pick it from "Describe the map"): what, roughly where,
 * whether people say it is still there, what it means for this walker's routes, and a way to the full report.
 * Closes itself when the report leaves the map (cleared or expired).
 */
export function ReportCard({ id, pick, modes, profile, online, onClose }: {
  id: string;
  pick: ReportPick;
  modes: ModeState;
  profile: Profile;
  online: boolean;
  onClose: () => void;
}) {
  const report = modes.reports.find((r) => r.id === pick.id);
  const heading = useRef<HTMLHeadingElement>(null);
  const gone = !report;
  useEffect(() => {
    if (gone) onClose();
  }, [gone, onClose]);
  useEffect(() => {
    heading.current?.focus();
  }, [pick.id]);
  if (!report) return null;
  const ui = hazardUi(report.hazard);
  const effect = effectFor(report, applyModes(profile, modes, new Date()));
  const old = !online || modes.reportsFreshness === 'old';
  return (
    <section
      id={id}
      className="card report-card"
      role="region"
      aria-labelledby={`${id}-t`}
      data-testid="report-card"
      data-confirmed={report.confirmed ? 'true' : 'false'}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <div className="card-head">
        <span className="report-card-mark" data-confirmed={report.confirmed ? 'true' : 'false'} aria-hidden="true">
          <Icon name={ui?.icon ?? 'report'} size={20} />
        </span>
        <h2 id={`${id}-t`} ref={heading} tabIndex={-1}>{ui?.label() ?? m.map_legend_report_open()}</h2>
        <button type="button" className="btn-icon-quiet" aria-label={m.map_report_close_aria()} onClick={onClose}>
          <Icon name="close" />
        </button>
      </div>
      <p className="report-card-where">
        <Icon name="place" size={20} />
        {pick.street ? m.map_report_where_named({ street: pick.street }) : m.map_report_where()}
      </p>
      <p className="report-card-standing">
        <Icon name={report.confirmed ? 'report-confirmed' : 'report-open'} size={20} />
        {reportStanding(report)}
      </p>
      <p className="report-card-effect">{EFFECT[effect]()}</p>
      {old && (
        <p className="report-card-old" role="status">
          {m.map_report_old()}
        </p>
      )}
      <div className="report-card-actions">
        <Link className="btn btn-secondary" to={'/report/' + encodeURIComponent(report.id)}>
          {m.map_report_open_link()}
        </Link>
        <details data-disclosure="more">
          <summary>{m.place_more_button()}</summary>
          <p>{ui?.hint()}</p>
          <p>{m.map_report_more()}</p>
        </details>
      </div>
    </section>
  );
}
