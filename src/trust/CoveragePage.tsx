import { useEffect, useMemo, useState } from 'react';
import { m } from '../i18n';
import { formatPercent } from '../i18n/format';
import { flatArchives, resolveArchives } from '../map/archives';
import { loadOutlines, outlinesUrl, parseCoverage, type CoverageOutlines } from '../map/coverage';
import { dataBaseUrl } from '../map/data-url';
import { PictureMap } from '../offline/PictureMap';
import { useLowData } from '../offline/low-data';
import { Icon } from '../ui/Icon';
import { useWide } from '../ui/media';
import { Rows, Section } from '../ui/Page';
import { Info, Topic, Topics } from './Info';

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
  return {
    extractDate,
    areas: areas
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((a) => {
        const row = byId.get(a.id);
        const value = (name: string) => row?.[index(name)];
        const share = (name: string) => {
          const n = value(name);
          return typeof n === 'number' && n >= 0 && n <= 1 ? formatPercent(n) : m.trust_coverage_more_unknown();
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

type Areas = Awaited<ReturnType<typeof readAreas>>;
type Area = Areas['areas'][number];
/** Metro Manila, where most of the checked areas are: what the map shows before a city is chosen. */
const METRO: [number, number, number, number] = [120.93, 14.44, 121.15, 14.79];

function useOutlines(on: boolean): CoverageOutlines | null {
  const [outlines, setOutlines] = useState<CoverageOutlines | null>(null);
  useEffect(() => {
    if (!on) return;
    let live = true;
    void resolveArchives(dataBaseUrl())
      .then((a) => loadOutlines(outlinesUrl((a ?? flatArchives(dataBaseUrl())).coverage)))
      .then((o) => live && setOutlines(o), () => undefined);
    return () => {
      live = false;
    };
  }, [on]);
  return outlines;
}

/** Every city's outline, filled where the streets are partly or well checked, with the one being read about on top. */
function CoverageMap({ areas, chosen }: { areas: Area[]; chosen: Area | undefined }) {
  const outlines = useOutlines(true);
  const shapes = useMemo(() => {
    if (!outlines) return [];
    const of = (a: Area, tone: 'partly' | 'not' | 'chosen') => {
      const parts = outlines.get(a.id);
      if (!parts) return [];
      const coordinates = parts.map((rings) => rings.map((ring) => {
        const line: Array<[number, number]> = [];
        for (let i = 0; i < ring.length; i += 2) line.push([ring[i]!, ring[i + 1]!]);
        return line;
      }));
      return [{ type: 'Feature' as const, properties: { tone }, geometry: { type: 'MultiPolygon' as const, coordinates } }];
    };
    return [
      ...areas.flatMap((a) => of(a, a.level === 'not' ? 'not' : 'partly')),
      ...(chosen ? of(chosen, 'chosen') : []),
    ];
  }, [outlines, areas, chosen]);
  return (
    <PictureMap
      shapes={shapes}
      view={chosen?.bbox ?? METRO}
      label={m.share_trust_map()}
      caption={(
        <>
          <ul className="info-key">
            <li><span className="info-swatch" data-level="partly" />{m.share_trust_partly()}</li>
            <li><span className="info-swatch" />{m.share_trust_not()}</li>
            {chosen && <li><span className="info-swatch" data-level="chosen" />{chosen.name}</li>}
          </ul>
          <p>{m.share_trust_map_note()}</p>
        </>
      )}
    />
  );
}

function Lookup({ data, query, setQuery, retry }: {
  data: Areas | null | undefined;
  query: string;
  setQuery: (query: string) => void;
  retry: () => void;
}) {
  const [limit, setLimit] = useState(6);
  if (data === undefined)
    return <p role="status">{import.meta.env.SSR ? m.trust_coverage_more_static() : m.app_loading()}</p>;
  if (!data)
    return (
      <>
        <p role="alert">{m.atlas_civic_missing_data()}</p>
        <button type="button" className="r2-btn r2-btn-secondary" onClick={retry}>
          {m.atlas_civic_retry()}
        </button>
      </>
    );
  const matches = matching(data, query);
  const badge = { well: m.map_checked_badge_well, partly: m.map_checked_badge_partly, not: m.map_checked_badge_not };
  const best = data.areas.filter((a) => a.level !== 'not').sort((a, b) => b.checked - a.checked).slice(0, 8);
  const source = data.extractDate ? m.atlas_civic_source({ date: data.extractDate }) : m.atlas_info_more_nodate();
  return (
    <>
      <div className="info-ask">
        <label htmlFor="area">{m.share_trust_ask()}</label>
        <p id="area-help">{m.share_trust_ask_sub()}</p>
        <Icon name="search" />
        <input
          id="area"
          type="search"
          aria-describedby="area-help"
          autoComplete="off"
          name="area"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setLimit(6);
          }}
        />
      </div>
      <p role="status">{query.trim() ? (matches.length ? m.atlas_info_found() : m.atlas_civic_no_match()) : ''}</p>
      {!query.trim() && best.length > 0 && (
        <>
          <h2>{m.share_trust_try()}</h2>
          <div className="info-picks">
            {best.map((a) => (
              <button key={a.id} type="button" className="r2-chip" onClick={() => setQuery(a.name)}>
                <span>{a.name}</span>
              </button>
            ))}
          </div>
        </>
      )}
      {matches.length > 0 && (
        <ul className="info-found">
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
                <p>{source}</p>
                <p>{m.trust_coverage_more_meaning()}</p>
                <p>{m.trust_coverage_more_how()}</p>
                <p>{m.trust_coverage_more_groups()}</p>
              </Topic>
            </li>
          ))}
        </ul>
      )}
      {matches.length > limit && (
        <button className="r2-btn r2-btn-secondary" type="button" onClick={() => setLimit(limit + 6)}>
          {m.atlas_civic_more()}
        </button>
      )}
    </>
  );
}

/** Cities whose name holds the words, the exact name first. */
function matching(data: Areas, query: string): Area[] {
  const term = fold(query.trim());
  if (!term) return [];
  return data.areas
    .filter((a) => a.match.includes(term))
    .sort((a, b) => Number(b.match === term) - Number(a.match === term));
}

export function Component() {
  const wide = useWide();
  const lowData = useLowData();
  const [attempt, retry] = useState(0);
  const [data, setData] = useState<Areas | null>();
  const [query, setQuery] = useState('');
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
  }, [attempt]);
  // One clear match is shown on the map; while a word still fits many towns the map stays where it is.
  const found = data ? matching(data, query) : [];
  const chosen = found.length === 1 || (found[0] && found[0].match === fold(query.trim())) ? found[0] : undefined;
  const map = data && !lowData && <CoverageMap areas={data.areas} chosen={chosen} />;
  return (
    <Info
      name="coverage"
      title={m.route_about_coverage()}
      intro={m.atlas_info_known()}
      tip={m.atlas_info_tip()}
      side={wide && map}
    >
      <div className="r2-card info-find" data-scope="coverage">
        <Lookup
          data={data}
          query={query}
          setQuery={setQuery}
          retry={() => {
            setData(undefined);
            retry(attempt + 1);
          }}
        />
      </div>
      {!wide && map}
      <Section title={m.share_trust_means()} id="info-means">
        <Rows rows={[
          { key: 'well', icon: 'state-ok', tone: 'jade', title: m.share_trust_well(), sub: m.share_trust_well_sub() },
          { key: 'partly', icon: 'checked-partly', tone: 'jade', title: m.share_trust_partly(), sub: m.share_trust_partly_sub() },
          { key: 'not', icon: 'state-unknown', title: m.share_trust_not(), sub: m.share_trust_not_sub() },
        ]} />
      </Section>
      <Topics>
        <Topic title={m.map_checked_more_about_link()}>
          <p>{m.atlas_info_more_measure()}</p>
          <p>{m.atlas_info_more_levels()}</p>
        </Topic>
        <Topic title={m.atlas_info_when()}>
          {data && <p>{data.extractDate ? m.atlas_civic_source({ date: data.extractDate }) : m.atlas_info_more_nodate()}</p>}
          <p>{m.atlas_info_more_date()}</p>
        </Topic>
        <Topic title={m.atlas_info_limits()}>
          <p>{m.atlas_info_more_likely()}</p>
        </Topic>
      </Topics>
    </Info>
  );
}
