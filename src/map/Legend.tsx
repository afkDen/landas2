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

/** What the marks on the map mean: only the ones that can show with the current switches and needs. */
export function Legend({ streets, flood, reported, likely, lamps, reports = { confirmed: false, open: false } }: {
  /** Street details are switched on. */
  streets: boolean;
  flood: boolean;
  reported: boolean;
  likely: boolean;
  lamps: boolean;
  /** Which reported-problem marks the map is showing. */
  reports?: { confirmed: boolean; open: boolean };
}) {
  return (
      <ul className="status-key">
        {streets && (
          <>
            <li>
              <svg className="swatch" viewBox="0 0 40 14" aria-hidden="true" focusable="false">
                <line className="sw-walk-edge" x1="0" y1="7" x2="40" y2="7" />
                <line className="sw-walk" x1="0" y1="7" x2="40" y2="7" />
              </svg>
              <span>{m.find_key_sidewalk()}</span>
            </li>
            <li>
              <svg className="swatch" viewBox="0 0 40 14" aria-hidden="true" focusable="false">
                <rect className="sw-zebra-ground" width="40" height="14" rx="3" />
                <path className="sw-zebra" d="M6 2v10M13 2v10M20 2v10M27 2v10M34 2v10" />
              </svg>
              <span>{m.find_key_zebra()}</span>
            </li>
            <li>
              <svg className="swatch" viewBox="0 0 40 14" aria-hidden="true" focusable="false">
                <rect className="sw-asphalt" width="40" height="14" rx="3" />
                <path className="sw-plain" d="M3 3h34M3 11h34" />
              </svg>
              <span>{m.find_key_plain()}</span>
            </li>
            <li>
              <svg className="swatch" viewBox="0 0 40 14" aria-hidden="true" focusable="false">
                <rect className="sw-walk-ground" x="1" y="1" width="38" height="12" rx="2" />
                <path className="sw-steps" d="M7 1v12M14 1v12M21 1v12M28 1v12M35 1v12" />
              </svg>
              <span>{m.find_key_steps()}</span>
            </li>
            <li>
              <svg className="swatch" viewBox="0 0 40 14" aria-hidden="true" focusable="false">
                <rect className="sw-asphalt" width="40" height="14" rx="3" />
                <path className="sw-oneway" d="M9 7h20M24 3l5 4-5 4" />
              </svg>
              <span>{m.find_key_oneway()}</span>
            </li>
          </>
        )}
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
  );
}
