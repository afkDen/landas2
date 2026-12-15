import { useEffect, useState } from 'react';
import { Civic, Path } from '../community/Civic';
import { m } from '../i18n';
import { flatArchives, resolveArchives } from '../map/archives';
import { dataBaseUrl } from '../map/data-url';
import { parseCoverage, type CoverageArea } from '../map/coverage';

type Index = { date: string; areas: (CoverageArea & { region?: string | undefined })[] };
const batch = 12;
async function readIndex(signal: AbortSignal): Promise<Index> {
  const base = dataBaseUrl();
  const archives = (await resolveArchives(base, undefined, signal)) ?? flatArchives(base);
  const response = await fetch(archives.coverage, { signal });
  if (!response.ok) throw new Error();
  const raw = (await response.json()) as { cities: { columns: string[]; rows: unknown[][] } };
  const index = parseCoverage(raw);
  if (!index.areas.length) throw new Error();
  // Keep the region alongside the map parser's fields to distinguish towns with the same name.
  const { columns, rows } = raw.cities;
  const id = columns.indexOf('id'),
    region = columns.indexOf('region');
  const regions = new Map(rows.map((row) => [String(row[id]), String(row[region] ?? '')]));
  const areas = index.areas.map((area) => ({ ...area, region: regions.get(area.id) }));
  return { date: index.extractDate, areas: areas.sort((a, b) => a.name.localeCompare(b.name)) };
}
function Coverage({ retry }: { retry: () => void }) {
  const [index, setIndex] = useState<Index | null>();
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(batch);
  useEffect(() => {
    const ctrl = new AbortController();
    readIndex(ctrl.signal).then(
      (data) => {
        if (!ctrl.signal.aborted) setIndex(data);
      },
      () => {
        if (!ctrl.signal.aborted) setIndex(null);
      },
    );
    return () => ctrl.abort();
  }, []);
  if (index === undefined) return <p role="status">{m.app_loading()}</p>;
  if (!index)
    return (
      <>
        <p role="alert">{m.atlas_civic_missing_data()}</p>
        <button className="btn btn-secondary" type="button" onClick={retry}>
          {m.atlas_civic_retry()}
        </button>
      </>
    );
  const matches = index.areas.filter((a) => a.name.toLowerCase().includes(query.trim().toLowerCase()));
  const levels = { well: m.atlas_civic_well(), partly: m.atlas_civic_partly(), not: m.atlas_civic_few() };
  return (
    <>
      <label>
        {m.atlas_civic_find()}
        <input
          type="search"
          className="civic-input"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setLimit(batch);
          }}
        />
      </label>
      <p role="status">
        {matches.length ? m.atlas_civic_results({ count: matches.length }) : m.atlas_civic_no_match()}
      </p>
      {matches.length > 0 && (
        <table>
          <thead>
            <tr>
              <th scope="col">{m.atlas_civic_area()}</th>
              <th scope="col">{m.atlas_civic_level()}</th>
            </tr>
          </thead>
          <tbody>
            {matches.slice(0, limit).map((a) => (
              <tr key={a.id}>
                <th scope="row">
                  {a.name}
                  <small>{a.region}</small>
                </th>
                <td>{levels[a.level]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {matches.length > limit && (
        <button type="button" className="btn btn-secondary" onClick={() => setLimit(limit + batch)}>
          {m.atlas_civic_more()}
        </button>
      )}
      <details>
        <summary>{m.place_more_button()}</summary>
        <p>{m.map_checked_more_how()}</p>
        {index.date && <p>{m.atlas_civic_source({ date: index.date })}</p>}
      </details>
    </>
  );
}
export function Component() {
  const [attempt, setAttempt] = useState(0);
  return (
    <Civic
      className="civic-console"
      title={m.route_console()}
      intro={m.atlas_civic_console_intro()}
      note={
        <div>
          <p>{m.atlas_civic_limited()}</p>
          <Path to="/signin" icon="profile-standard">
            {m.route_signin()}
          </Path>
          <Path to="/" icon="layers">
            {m.atlas_civic_open()}
          </Path>
        </div>
      }
    >
      <h2>{m.atlas_civic_overview()}</h2>
      <p>{m.atlas_civic_coverage_note()}</p>
      <Coverage key={attempt} retry={() => setAttempt(attempt + 1)} />
    </Civic>
  );
}
