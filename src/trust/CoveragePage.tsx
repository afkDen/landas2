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
  const id = columns.indexOf('id'),
    region = columns.indexOf('region');
  const regions = new Map(rows.map((row) => [String(row[id]), String(row[region] ?? '')]));
  return {
    extractDate,
    areas: areas
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((a) => ({ ...a, region: regions.get(a.id), match: fold(a.name) })),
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
  if (data === undefined) return <p role="status">{m.app_loading()}</p>;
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
