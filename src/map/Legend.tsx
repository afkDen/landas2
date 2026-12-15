import { m } from '../i18n';

/**
 * The plain legend (DESIGN.md §3): each state as a line sample drawn the way the map draws it (solid, barred,
 * hollow) plus its words, so nothing depends on colour alone.
 */
export function Legend({ flood, reported = false }: { flood: boolean; reported?: boolean }) {
  return (
    <div className="legend">
      <h2 className="legend-title">{m.map_legend_title()}</h2>
      <ul>
        <li>
          <svg className="swatch" viewBox="0 0 40 14" aria-hidden="true" focusable="false">
            <line className="sw-fits" x1="2" y1="7" x2="38" y2="7" />
          </svg>
          <span>{m.map_legend_fits()}</span>
        </li>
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
          <span>{m.map_legend_unknown()}</span>
        </li>
        {flood && (
          <li>
            <svg className="swatch" viewBox="0 0 40 14" aria-hidden="true" focusable="false">
              <path className="sw-flood" d="M2 4q4.5-3 9 0t9 0 9 0 9 0M2 10q4.5-3 9 0t9 0 9 0 9 0" />
            </svg>
            <span>{m.map_legend_flood()}</span>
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
    </div>
  );
}
