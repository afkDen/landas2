import { useEffect, useState } from 'react';
import { m } from '../i18n';
import { flatArchives, resolveArchives } from '../map/archives';
import { parseCoverage } from '../map/coverage';
import { dataBaseUrl } from '../map/data-url';
import { Info, Topic } from './Info';

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

async function readAreas(signal: AbortSignal) {
  const base = dataBaseUrl();
  const archives = (await resolveArchives(base, undefined, signal)) ?? flatArchives(base);
  const res = await fetch(archives.coverage, { signal });
  if (!res.ok) throw new Error();
  const raw = (await res.json()) as { cities: { columns: string[]; rows: unknown[][] } };
  const { areas, extractDate } = parseCoverage(raw);
  if (!areas.length) throw new Error();
  // Region distinguishes namesakes. Keep the map's own checks and labels.
  const { columns, rows } = raw.cities;
  const index = (name: string) => columns.indexOf(name);
  const byId = new Map(rows.map((row) => [String(row[index('id')]), row]));
  const percent = new Intl.NumberFormat('en-PH', { style: 'percent' });
  return {
    extractDate,
    areas: areas
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((a) => {
        const row = byId.get(a.id);
        const value = (name: string) => row?.[index(name)];
        const share = (name: string) => {
          const n = value(name);
          return typeof n === 'number' && n >= 0 && n <= 1 ? percent.format(n) : m.trust_coverage_more_unknown();
        };
        return {
          ...a,
          region: String(value('region') ?? ''),
          match: fold(a.name),
          details: [
            [
              m.trust_coverage_more_tier(),
              [1, 2, 3].includes(Number(value('tier'))) ? String(a.tier) : m.trust_coverage_more_unknown(),
            ],
            [m.trust_coverage_more_checked(), share('checked')],
            [m.trust_coverage_more_sidewalk(), share('sidewalk')],
            [m.trust_coverage_more_crossing(), share('crossing_known')],
            [m.trust_coverage_more_lit(), share('lit')],
          ] as const,
        };
      }),
  };
}

function Lookup({ retry }: { retry: () => void }) {
  const [data, setData] = useState<Awaited<ReturnType<typeof readAreas>> | null>();
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(6);
  useEffect(() => {
    const ctrl = new AbortController();
    readAreas(ctrl.signal).then(
      (result) => {
        if (!ctrl.signal.aborted) setData(result);
      },
      () => {
        if (!ctrl.signal.aborted) setData(null);
      },
    );
    return () => ctrl.abort();
  }, []);
  if (data === undefined)
    return <p role="status">{import.meta.env.SSR ? m.trust_coverage_more_static() : m.app_loading()}</p>;
  if (!data)
    return (
      <>
        <p role="alert">{m.atlas_civic_missing_data()}</p>
        <button type="button" className="btn btn-secondary" onClick={retry}>
          {m.atlas_civic_retry()}
        </button>
      </>
    );
  const term = fold(query.trim());
  const matches = term ? data.areas.filter((a) => a.match.includes(term)) : [];
  const badge = { well: m.map_checked_badge_well, partly: m.map_checked_badge_partly, not: m.map_checked_badge_not };
  return (
    <>
      <label>
        {m.atlas_civic_find()}
        <input
          type="search"
          autoComplete="off"
          name="area"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setLimit(6);
          }}
        />
      </label>
      <p role="status">
        {term && !matches.length
          ? m.atlas_civic_no_match()
          : matches.length
            ? m.atlas_info_found()
            : m.atlas_info_find()}
      </p>
      {matches.length > 0 && (
        <ul>
          {matches.slice(0, limit).map((a) => (
            <li key={a.id}>
              <strong>{badge[a.level]({ placeName: a.name })}</strong>
              <small>{a.region}</small>
              <Topic title={m.trust_coverage_more_area({ place: a.name })}>
                <dl>
                  {a.details.map(([label, value]) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                </dl>
                <p>
                  {data.extractDate ? m.atlas_civic_source({ date: data.extractDate }) : m.atlas_info_more_nodate()}
                </p>
                <p>{m.trust_coverage_more_meaning()}</p>
                <p>{m.trust_coverage_more_how()}</p>
                <p>{m.trust_coverage_more_groups()}</p>
              </Topic>
            </li>
          ))}
        </ul>
      )}
      {matches.length > limit && (
        <button className="btn btn-secondary" type="button" onClick={() => setLimit(limit + 6)}>
          {m.atlas_civic_more()}
        </button>
      )}
      <Topic title={m.atlas_info_when()}>
        {data.extractDate ? (
          <p>{m.atlas_civic_source({ date: data.extractDate })}</p>
        ) : (
          <p>{m.atlas_info_more_nodate()}</p>
        )}
        <p>{m.atlas_info_more_date()}</p>
      </Topic>
    </>
  );
}

export function Component() {
  const [attempt, retry] = useState(0);
  return (
    <Info
      title={m.route_about_coverage()}
      intro={m.atlas_info_known()}
      tip={m.atlas_info_tip()}
      to="/about/data"
      link={m.route_about_data()}
    >
      <div className="info-search" data-scope="coverage">
        <Lookup key={attempt} retry={() => retry(attempt + 1)} />
      </div>
      <Topic title={m.map_checked_more_about_link()}>
        <p>{m.atlas_info_more_measure()}</p>
        <p>{m.atlas_info_more_levels()}</p>
      </Topic>
      <Topic title={m.atlas_info_limits()}>
        <p>{m.atlas_info_more_likely()}</p>
      </Topic>
    </Info>
  );
}
