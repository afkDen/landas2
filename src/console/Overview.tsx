import { lazy, Suspense, useId, useState } from 'react';
import { Link } from 'react-router';
import { Disclosure } from '../account/Disclosure';
import { m } from '../i18n';
import { formatMonthYear } from '../i18n/format';
import { hazardUi } from '../reports/hazards';
import { Icon } from '../ui/Icon';
import { Notice } from '../ui/Page';
import { ErrorState, LoadingRows } from '../ui/States';
import type { AreaView, Barrier, Stage } from './api';
import type { Group } from './marks';

const ConsoleMap = lazy(() => import('./ConsoleMap').then((mod) => ({ default: mod.ConsoleMap })));

export const hazardName = (id: string) => hazardUi(id)?.label() ?? id;
function count(barriers: readonly Barrier[], ...stages: Stage[]) {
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
  const [selected, setSelected] = useState<string | null>(null);
  const [mapOff, setMapOff] = useState(false);
  const kindId = useId();
  const mapNote = useId();
  if (view === undefined) return <LoadingRows count={4} label={m.app_loading()} />;
  if (view === null) return <ErrorState title={m.console_load_failed()} onRetry={retry} retryLabel={m.console_retry_button()} />;
  const b = view.barriers;
  const link = (show?: string) => {
    const next = new URLSearchParams({ area: view.area.code });
    if (show) next.set('show', show);
    return `/console/barriers?${next.toString()}`;
  };
  const tally: { n: number; text: string; stage: Group }[] = [
    { n: count(b, 'open'), text: m.console_tally_open(), stage: 'open' },
    { n: count(b, 'scheduled', 'still_there'), text: m.console_tally_planned(), stage: 'planned' },
    { n: count(b, 'checking'), text: m.console_tally_checking(), stage: 'checking' },
    { n: count(b, 'resolved'), text: m.console_tally_fixed(), stage: 'fixed' },
  ];

  return (
    <>
      <section aria-labelledby="tally-title" className="r2-section">
        <div className="r2-section-head">
          <h2 className="r2-section-title" id="tally-title">{m.console_tally_title({ area: view.area.name })}</h2>
          <Link className="r2-btn r2-btn-primary" to={link()}>{m.console_tally_button()}</Link>
        </div>
        <ul className="console-tally">
          {tally.map((t) => (
            <li key={t.stage}>
              <Link className="r2-card" to={link(t.stage)}>
                <strong className="console-num">{t.n}</strong>
                <span>{t.text}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="heat-title" className="r2-section">
        <div className="r2-section-head console-heat-head">
          <div>
            <h2 className="r2-section-title" id="heat-title">{m.console_heat_title()}</h2>
            <p className="r2-sub" id={mapNote}>{m.console_heat_intro({ since: formatMonthYear(new Date(view.since)) })}</p>
          </div>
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

        {!view.area.mapped ? (
          <Notice title={m.console_heat_no_boundary()} />
        ) : (
          <div className="r2-card console-split" data-off={mapOff || undefined}>
            <div className="console-side">
              {view.cells.length === 0 ? (
                <p className="console-empty">{m.console_heat_none({ min: minPeople })}</p>
              ) : (
                <ul className="r2-rows">
                  {view.cells.map((c) => {
                    const what = (
                      <>
                        <span className="lead" data-level={c.level}><Icon name={hazardUi(c.top)?.icon ?? 'report'} /></span>
                        <span className="text">
                          <b>{c.place ? m.console_cell_near({ place: c.place }) : m.console_cell_here()}</b>
                          <span>{m.console_cell_people({ people: c.people, problem: hazardName(c.top) })}</span>
                        </span>
                      </>
                    );
                    return (
                      <li key={c.id}>
                        {/* With no map to move, the row is only something to read. */}
                        {mapOff ? <div className="r2-row console-cell">{what}</div> : (
                          <button
                            type="button"
                            className="r2-row console-cell"
                            aria-pressed={selected === c.id}
                            onClick={() => setSelected(selected === c.id ? null : c.id)}
                          >
                            {what}
                            <Icon name={selected === c.id ? 'state-ok' : 'place'} variant="tint" />
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
              <div className="console-side-end">
                {view.hidden > 0 && <p className="r2-sub">{m.console_heat_hidden({ count: view.hidden })}</p>}
                <Disclosure label={m.console_more_button()}>
                  <p>{m.console_heat_more_rule({ min: minPeople })}</p>
                  <p>{m.console_heat_more_round()}</p>
                  <p>{m.console_heat_more_day()}</p>
                </Disclosure>
              </div>
            </div>
            <div className="console-map-wrap">
              <Suspense fallback={<div className="console-map" />}>
                <ConsoleMap cells={view.cells} box={view.area.box} outline={view.area.outline} selected={selected} onSelect={setSelected} onOff={() => setMapOff(true)} describedBy={mapNote} />
              </Suspense>
              {!mapOff && (
                <ol className="console-key" aria-label={m.console_key_label()}>
                  <li data-level="1">{m.console_key_some()}</li>
                  <li data-level="2">{m.console_key_many()}</li>
                  <li data-level="3">{m.console_key_most()}</li>
                </ol>
              )}
            </div>
          </div>
        )}
      </section>
    </>
  );
}
