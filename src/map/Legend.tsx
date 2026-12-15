import { m } from '../i18n';

export function Legend({ flood, reported, likely, lamps }: {
  flood: boolean;
  reported: boolean;
  likely: boolean;
  lamps: boolean;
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
            <svg className="swatch" viewBox="0 0 40 14" aria-hidden="true">
              <line className="sw-lamp" x1="4" y1="7" x2="38" y2="7" />
            </svg>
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
      </ul>
    </section>
  );
}
