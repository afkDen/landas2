import { m } from '../i18n';

/** The lamp mark as the map draws it (lamp.ts): round lamps spaced along a street, ringed in high contrast. */
export function LampDots({ street = false }: { street?: boolean }) {
  return (
    <svg className={street ? 'swatch sw-lamps' : 'sw-lamps'} viewBox="0 0 40 14" aria-hidden="true" focusable="false">
      {street && <line className="sw-lamp-street" x1="1" y1="7" x2="39" y2="7" />}
      {[7, 20, 33].map((cx) => (
        <g key={cx}>
          <circle className="sw-lamp-glow" cx={cx} cy="7" r="6" />
          <circle className="sw-lamp" cx={cx} cy="7" r="3.4" />
          <circle className="sw-lamp-core" cx={cx} cy="7" r="1.6" />
        </g>
      ))}
    </svg>
  );
}

/** The reported-problem mark as the map draws it: a luyang triangle, filled once others confirm it. */
export function ReportMark({ confirmed }: { confirmed: boolean }) {
  return (
    <svg className="swatch" viewBox="0 0 40 14" aria-hidden="true" focusable="false">
      <path className={confirmed ? 'sw-report-confirmed' : 'sw-report-open'} d="M20 1.5 27 12.5H13Z" />
    </svg>
  );
}

export function Legend({ flood, reported, likely, lamps, reports = { confirmed: false, open: false } }: {
  flood: boolean;
  reported: boolean;
  likely: boolean;
  lamps: boolean;
  /** Which reported-problem marks the map is showing. */
  reports?: { confirmed: boolean; open: boolean };
}) {
  return (
    <section className="status-key">
      <h3>{m.map_legend_title()}</h3>
      <ul>
        <li>
          <svg className="swatch" viewBox="0 0 40 14" aria-hidden="true" focusable="false">
            <line className="sw-fits" x1="2" y1="7" x2="38" y2="7" />
          </svg>
          <span>{m.atlas_status_fits()}</span>
        </li>
        {likely && (
          <li>
            <svg className="swatch" viewBox="0 0 40 14" aria-hidden="true">
              <line className="sw-likely" x1="2" y1="7" x2="38" y2="7" />
            </svg>
            <span>{m.atlas_status_likely()}</span>
          </li>
        )}
        <li>
          <svg className="swatch" viewBox="0 0 40 14" aria-hidden="true" focusable="false">
            <line className="sw-blocked-core" x1="1" y1="7" x2="39" y2="7" />
            <line className="sw-blocked-bars" x1="1" y1="7" x2="39" y2="7" />
          </svg>
          <span>{m.map_legend_blocked()}</span>
        </li>
        <li>
          <svg className="swatch" viewBox="0 0 40 14" aria-hidden="true" focusable="false">
            <line className="sw-unknown" x1="3" y1="7" x2="37" y2="7" />
            <line className="sw-unknown-core" x1="3" y1="7" x2="37" y2="7" />
          </svg>
          <span>{m.atlas_status_unknown()}</span>
        </li>
        {lamps && (
          <li>
            <LampDots street />
            <span>{m.atlas_status_lit()}</span>
          </li>
        )}
        {flood && (
          <li>
            <svg className="swatch" viewBox="0 0 40 14" aria-hidden="true" focusable="false">
              <path className="sw-flood" d="M2 4q4.5-3 9 0t9 0 9 0 9 0M2 10q4.5-3 9 0t9 0 9 0 9 0" />
            </svg>
            <span>{m.atlas_status_estimate()}</span>
          </li>
        )}
        {reported && (
          <li>
            <svg className="swatch" viewBox="0 0 40 14" aria-hidden="true" focusable="false">
              <circle className="sw-reported-flood" cx="20" cy="7" r="5.5" />
            </svg>
            <span>{m.map_legend_reported_flood()}</span>
          </li>
        )}
        {reports.confirmed && (
          <li>
            <ReportMark confirmed />
            <span>{m.map_legend_report_confirmed()}</span>
          </li>
        )}
        {reports.open && (
          <li>
            <ReportMark confirmed={false} />
            <span>{m.map_legend_report_open()}</span>
          </li>
        )}
      </ul>
    </section>
  );
}
