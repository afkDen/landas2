import { lazy, Suspense, useId, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { m } from '../i18n';
import { hazardUi } from '../reports/hazards';
import { Icon } from '../ui/Icon';
import type { AreaView, Barrier, Stage } from './api';

const ConsoleMap = lazy(() => import('./ConsoleMap').then((mod) => ({ default: mod.ConsoleMap })));

export const hazardName = (id: string) => hazardUi(id)?.label() ?? id;
export const monthYear = (iso: string) =>
  new Date(iso).toLocaleDateString('en-PH', { month: 'long', year: 'numeric', timeZone: 'Asia/Manila' });

export function count(barriers: readonly Barrier[], ...stages: Stage[]) {
  return barriers.filter((b) => stages.includes(b.stage)).length;
}

/**
 * The officer's first screen: the few numbers they act on, each in a sentence, then where people meet problems on a
 * map and in a list (the list is the map's non-visual twin). Areas held back for privacy are counted, never shown.
 */
export function Overview({
  view,
  category,
  categories,
  minPeople,
  onCategory,
  retry,
}: {
  view: AreaView | null | undefined;
  category: string;
  categories: string[];
  minPeople: number;
  onCategory: (c: string) => void;
  retry: () => void;
}) {
  const [params] = useSearchParams();
  const [selected, setSelected] = useState<string | null>(null);
  const kindId = useId();
  const mapNote = useId();
  if (view === undefined) return <p role="status">{m.app_loading()}</p>;
  if (view === null)
    return (
      <div role="alert" className="console-fail">
        <p>{m.console_load_failed()}</p>
        <button type="button" className="btn btn-secondary" onClick={retry}>
          {m.console_retry_button()}
        </button>
      </div>
    );
  const b = view.barriers;
  const barriersLink = `/console/barriers?${params.toString()}`;
  const tally: { n: number; text: string; stage: string }[] = [
    { n: count(b, 'open'), text: m.console_tally_open(), stage: 'open' },
    { n: count(b, 'scheduled', 'still_there'), text: m.console_tally_planned(), stage: 'planned' },
    { n: count(b, 'checking'), text: m.console_tally_checking(), stage: 'checking' },
    { n: count(b, 'resolved'), text: m.console_tally_fixed(), stage: 'fixed' },
  ];

  return (
    <div className="console-overview">
      <section aria-labelledby="tally-title" className="console-block">
        <h2 id="tally-title">{m.console_tally_title({ area: view.area.name })}</h2>
        <ul className="console-tally">
          {tally.map((t) => (
            <li key={t.stage} data-stage={t.stage}>
              <strong className="console-num">{t.n}</strong>
              <span>{t.text}</span>
            </li>
          ))}
        </ul>
        <p>
          <Link className="btn btn-primary" to={barriersLink}>
            {m.console_tally_button()}
          </Link>
        </p>
      </section>

      <section aria-labelledby="heat-title" className="console-block console-heat">
        <div className="console-heat-head">
          <h2 id="heat-title">{m.console_heat_title()}</h2>
          <div className="console-pick">
            <label htmlFor={kindId}>{m.console_heat_kind_label()}</label>
            <select id={kindId} value={category} onChange={(e) => onCategory(e.target.value)}>
              <option value="all">{m.console_heat_kind_all()}</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {hazardName(c)}
                </option>
              ))}
            </select>
          </div>
        </div>
        <p id={mapNote}>{m.console_heat_intro({ since: monthYear(view.since) })}</p>

        {!view.area.mapped ? (
          <p className="console-empty">{m.console_heat_no_boundary()}</p>
        ) : (
          <div className="console-heat-body">
            <div className="console-map-wrap">
              <Suspense fallback={<div className="console-map" />}>
                <ConsoleMap cells={view.cells} box={view.area.box} outline={view.area.outline} selected={selected} onSelect={setSelected} describedBy={mapNote} />
              </Suspense>
              <ol className="console-key" aria-label={m.console_key_label()}>
                <li data-level="1">{m.console_key_some()}</li>
                <li data-level="2">{m.console_key_many()}</li>
                <li data-level="3">{m.console_key_most()}</li>
              </ol>
            </div>
            <div className="console-cells">
              {view.cells.length === 0 ? (
                <p className="console-empty">{m.console_heat_none({ min: minPeople })}</p>
              ) : (
                <ul>
                  {view.cells.map((c) => (
                    <li key={c.id}>
                      <button
                        type="button"
                        className="console-cell"
                        aria-pressed={selected === c.id}
                        data-level={c.level}
                        onClick={() => setSelected(selected === c.id ? null : c.id)}
                      >
                        <Icon name={hazardUi(c.top)?.icon ?? 'report'} />
                        <span>
                          <strong>{c.place ? m.console_cell_near({ place: c.place }) : m.console_cell_here()}</strong>
                          <span>{m.console_cell_people({ people: c.people, problem: hazardName(c.top) })}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {view.hidden > 0 && <p className="console-hidden">{m.console_heat_hidden({ count: view.hidden })}</p>}
              <details className="console-more" data-disclosure="more">
                <summary>{m.console_more_button()}</summary>
                <p>{m.console_heat_more_rule({ min: minPeople })}</p>
                <p>{m.console_heat_more_round()}</p>
                <p>{m.console_heat_more_day()}</p>
              </details>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
