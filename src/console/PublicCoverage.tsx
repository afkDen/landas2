import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Disclosure } from '../account/Disclosure';
import { m } from '../i18n';
import { flatArchives, resolveArchives } from '../map/archives';
import { type CoverageArea, type CoverageOutlines, loadOutlines, outlinesUrl, parseCoverage } from '../map/coverage';
import { dataBaseUrl } from '../map/data-url';
import { PictureMap, type Shape } from '../offline/PictureMap';
import { Icon } from '../ui/Icon';
import { Col, PageGrid, Section } from '../ui/Page';
import { ErrorState, LoadingRows } from '../ui/States';

type City = CoverageArea & { region?: string | undefined };
type Index = { date: string; url: string; areas: City[] };
const batch = 8;
const ORDER = { well: 0, partly: 1, not: 2 } as const;
/** Metro Manila, where most of the checked areas are: what the map shows before a city is picked. */
const METRO: [number, number, number, number] = [120.93, 14.44, 121.15, 14.79];
const LEVEL = {
  well: { icon: 'state-ok', words: m.atlas_civic_well },
  partly: { icon: 'checked-partly', words: m.atlas_civic_partly },
  not: { icon: 'state-unknown', words: m.atlas_civic_few },
} as const;

/** Every city and town, the checked ones first: those are the ones with something to see. */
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
  return { date: index.extractDate, url: archives.coverage, areas: areas.sort((a, b) => ORDER[a.level] - ORDER[b.level] || a.name.localeCompare(b.name)) };
}

/** The outline of every city that is at least partly checked, with the picked one on top. */
function CitiesMap({ index, picked }: { index: Index; picked: City | undefined }) {
  const [outlines, setOutlines] = useState<CoverageOutlines | null>(null);
  useEffect(() => {
    let live = true;
    loadOutlines(outlinesUrl(index.url)).then((o) => live && setOutlines(o), () => undefined);
    return () => {
      live = false;
    };
  }, [index.url]);
  const shapes = useMemo(() => {
    const of = (a: City, tone: 'partly' | 'chosen'): Shape[] => {
      const parts = outlines?.get(a.id);
      if (!parts) return [];
      const coordinates = parts.map((rings) => rings.map((ring) => {
        const line: Array<[number, number]> = [];
        for (let i = 0; i < ring.length; i += 2) line.push([ring[i]!, ring[i + 1]!]);
        return line;
      }));
      return [{ type: 'Feature', properties: { tone }, geometry: { type: 'MultiPolygon', coordinates } }];
    };
    return [...index.areas.filter((a) => a.level !== 'not').flatMap((a) => of(a, 'partly')), ...(picked ? of(picked, 'chosen') : [])];
  }, [outlines, index, picked]);
  return (
    <PictureMap
      shapes={shapes}
      view={picked?.bbox ?? METRO}
      label={m.console_public_map()}
      caption={picked ? <p><b>{picked.name}</b><br />{LEVEL[picked.level].words()}</p> : <p>{m.console_public_key()}</p>}
    />
  );
}

/** Public street coverage by city or town: what anyone sees on the console page without an officer account. */
export function Coverage({ retry, aside }: { retry: () => void; aside: ReactNode }) {
  const [index, setIndex] = useState<Index | null>();
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(batch);
  const [picked, setPicked] = useState<string | null>(null);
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
  const matches = (index?.areas ?? []).filter((a) => a.name.toLowerCase().includes(query.trim().toLowerCase()));
  const map = useRef<HTMLDivElement>(null);
  const pick = (id: string) => {
    setPicked(picked === id ? null : id);
    map.current?.scrollIntoView({ block: 'nearest' });
  };
  return (
    <PageGrid>
      <Col>
        <Section title={m.atlas_civic_overview()} id="console-coverage">
          <p className="r2-sub">{m.atlas_civic_coverage_note()} {m.console_public_pick()}</p>
          {index === undefined ? <LoadingRows count={6} label={m.app_loading()} />
            : !index ? <ErrorState title={m.atlas_civic_missing_data()} onRetry={retry} retryLabel={m.atlas_civic_retry()} />
            : (
              <>
                <label className="console-search">
                  <span>{m.atlas_civic_find()}</span>
                  <input
                    type="search"
                    value={query}
                    autoComplete="off"
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setLimit(batch);
                    }}
                  />
                </label>
                <p role="status" className={matches.length ? 'sr' : undefined}>
                  {matches.length ? m.atlas_civic_results({ count: matches.length }) : m.atlas_civic_no_match()}
                </p>
                {matches.length > 0 && (
                  <div className="r2-card">
                    <ul className="r2-rows">
                      {matches.slice(0, limit).map((a) => (
                        <li key={a.id}>
                          <button type="button" className="r2-row console-cell" aria-pressed={picked === a.id} onClick={() => pick(a.id)}>
                            <span className="text"><b>{a.name}</b><span>{a.region}</span></span>
                            <span className="end"><Icon name={LEVEL[a.level].icon} />{LEVEL[a.level].words()}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {matches.length > limit && (
                  <div><button type="button" className="r2-btn r2-btn-tonal" onClick={() => setLimit(limit + batch)}>{m.atlas_civic_more()}</button></div>
                )}
                <Disclosure label={m.place_more_button()}>
                  <p>{m.map_checked_more_how()}</p>
                  {index.date && <p>{m.atlas_civic_source({ date: index.date })}</p>}
                </Disclosure>
              </>
            )}
        </Section>
      </Col>
      <Col>
        {index && <div ref={map} className="console-cities"><CitiesMap index={index} picked={index.areas.find((a) => a.id === picked)} /></div>}
        {aside}
      </Col>
    </PageGrid>
  );
}
