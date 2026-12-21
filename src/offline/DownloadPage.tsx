/**
 * Download an area (DESIGN.md §11.9, SPEC AC13): pick your city, a barangay or a box on the map, see the size, then
 * download. The size is worked out from the real data before anything big is fetched ("Makati: about 6.6 MB").
 * One primary action at a time: none while choosing from a list, "Use this area" on the map, "Download" once the
 * size is shown.
 */
import type { Map as MapLibreMap } from 'maplibre-gl';
import { Suspense, lazy, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useActiveProfile } from '../app/active-profile';
import { useDisplay } from '../app/display';
import { useOnline } from '../app/offline/online';
import { m } from '../i18n';
import { loadMapView } from '../map/load-view';
import { MapGuard } from '../map/MapGuard';
import { resolveArchives, type MapArchives } from '../map/archives';
import { assetBaseUrl, dataBaseUrl } from '../map/data-url';
import { fitStateFor } from '../map/fit';
import { getSearch } from '../search/client';
import type { SearchResult } from '../search/engine';
import { Icon } from '../ui/Icon';
import { Notice, Page, PageGrid, Rows, Section } from '../ui/Page';
import { ErrorState, LoadingRows } from '../ui/States';
import { keepAreaReports } from '../modes/store';
import { listAreas } from './db';
import { downloadArea, NoSpaceError, NoStorageError, type Progress } from './download';
import { AreaTooBigError, planArea, type AreaChoice, type AreaPlan } from './plan';
import { useLowData } from './low-data';
import { boxShape, frame, PictureMap } from './PictureMap';
import type { BBox } from './pmtiles-plan';
import { resolveDataSource } from './source';
import { progressWords, sizeWords } from './words';
import './offline.css';

const MapView = lazy(() => loadMapView().then((mod) => ({ default: mod.MapView })));

type Way = 'city' | 'barangay' | 'map';
const WAYS: readonly Way[] = ['city', 'barangay', 'map'];
type Stage =
  | { s: 'choose' }
  | { s: 'checking'; choice: AreaChoice }
  | { s: 'confirm'; plan: AreaPlan }
  | { s: 'downloading'; plan: AreaPlan; progress: Progress }
  | { s: 'done'; name: string }
  | { s: 'error'; kind: 'big' | 'space' | 'failed' | 'signal' | 'storage'; choice?: AreaChoice };

interface PackEntry {
  id: string;
  name: string;
  kind: 'region' | 'city';
  bbox: BBox;
}

/** About 1.3 km around a barangay's centre: most barangays fit, and the size is shown before anything is fetched. */
const BARANGAY_HALF = 0.012;
const MIN_MAP_ZOOM = 11;

const slug = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

export function Component() {
  const online = useOnline();
  const lowData = useLowData();
  const [params] = useSearchParams();
  const [way, setWay] = useState<Way>('city');
  const [stage, setStage] = useState<Stage>({ s: 'choose' });
  const ctrl = useRef<AbortController | null>(null);
  const statusRef = useRef<HTMLDivElement>(null);
  const groupId = useId();

  const start = useCallback((choice: AreaChoice) => {
    ctrl.current?.abort();
    const c = new AbortController();
    ctrl.current = c;
    setStage({ s: 'checking', choice });
    planArea(choice, { signal: c.signal }).then(
      (plan) => !c.signal.aborted && setStage({ s: 'confirm', plan }),
      (err) => {
        if (c.signal.aborted) return;
        if (err instanceof AreaTooBigError) setStage({ s: 'error', kind: 'big', choice });
        else setStage({ s: 'error', kind: navigator.onLine ? 'failed' : 'signal', choice });
      },
    );
  }, []);

  // "Update" on the downloaded-areas screen opens this screen with the area to download again.
  const updateId = params.get('update');
  useEffect(() => {
    if (!updateId) return;
    void listAreas().then((areas) => {
      const a = areas.find((x) => x.id === updateId);
      if (a) start({ id: a.id, name: a.name, kind: a.kind, bbox: a.bbox });
    });
  }, [updateId, start]);

  useEffect(() => () => ctrl.current?.abort(), []);
  useEffect(() => {
    if (stage.s !== 'choose') statusRef.current?.focus();
  }, [stage.s]);

  const download = (plan: AreaPlan) => {
    const c = new AbortController();
    ctrl.current = c;
    setStage({ s: 'downloading', plan, progress: { done: 0, total: plan.bytes } });
    downloadArea(plan, {
      signal: c.signal,
      onProgress: (progress) => setStage({ s: 'downloading', plan, progress }),
    }).then(
      () => {
        // The problems people reported in the area go with it, so the map and routes still know them offline.
        void keepAreaReports(plan.choice.bbox);
        setStage({ s: 'done', name: plan.choice.name });
      },
      (err) => {
        if (c.signal.aborted) {
          setStage({ s: 'confirm', plan });
          return;
        }
        const kind =
          err instanceof NoSpaceError
            ? 'space'
            : err instanceof NoStorageError
              ? 'storage'
              : navigator.onLine
                ? 'failed'
                : 'signal';
        setStage({ s: 'error', kind, choice: plan.choice });
      },
    );
  };

  const back = () => {
    ctrl.current?.abort();
    setStage({ s: 'choose' });
  };

  const chosen = stage.s === 'checking' ? stage.choice
    : stage.s === 'confirm' || stage.s === 'downloading' ? stage.plan.choice
      : stage.s === 'error' ? stage.choice : undefined;

  const picture = !!chosen && !lowData;
  // Beside the list while choosing; under the size once the area's map takes the side.
  const gets = (
    <>
        <Section title={m.share_offline_get()} id="off-get">
          <Rows rows={[
            { key: 'map', icon: 'layers', tone: 'ok', title: m.share_offline_map(), sub: m.share_offline_map_sub() },
            { key: 'way', icon: 'navigate', tone: 'ok', title: m.share_offline_way(), sub: m.share_offline_way_sub() },
            { key: 'find', icon: 'search', tone: 'ok', title: m.share_offline_find(), sub: m.share_offline_find_sub() },
          ]} />
        </Section>
        <p className="off-quiet">{m.share_offline_wifi()}</p>
    </>
  );
  return (
    <Page title={m.offline_new_title()} lead={m.atlas_needs_area()} back={{ to: '/offline', label: m.offline_title() }}>
      <PageGrid>
      <div className="r2-col off-new">
        {stage.s === 'choose' && (
          <>
            {!online && <Notice tone="warn" title={m.offline_confirm_no_signal()} />}
            <fieldset className="off-ways">
              <legend className="sr">{m.offline_new_choose_label()}</legend>
              {WAYS.map((w) => (
                <label key={w} className="off-way">
                  <input type="radio" name={groupId} value={w} checked={way === w} onChange={() => setWay(w)} />
                  <span>
                    {{ city: m.offline_new_city_tab, barangay: m.offline_new_barangay_tab, map: m.offline_new_map_tab }[
                      w
                    ]()}
                  </span>
                </label>
              ))}
            </fieldset>
            {way === 'city' && <CityList onChoose={start} />}
            {way === 'barangay' && <BarangaySearch onChoose={start} />}
            {way === 'map' && <MapBox onChoose={start} />}
          </>
        )}

        {stage.s !== 'choose' && (
          <div className="r2-card off-confirm" tabIndex={-1} ref={statusRef} aria-live="polite">
            {stage.s === 'checking' && (
              <p className="off-busy">
                <span className="off-spinner" aria-hidden="true" />
                {m.offline_confirm_checking({ placeName: stage.choice.name })}
              </p>
            )}
            {stage.s === 'confirm' && (
              <>
                <h2 className="off-size">
                  {m.offline_confirm_size({ placeName: stage.plan.choice.name, size: sizeWords(stage.plan.bytes) })}
                </h2>
                <div className="off-actions">
                  <button type="button" className="r2-btn r2-btn-primary" onClick={() => download(stage.plan)}>
                    <Icon name="download" />
                    {m.offline_confirm_button()}
                  </button>
                  <button type="button" className="r2-btn r2-btn-tonal" onClick={back}>
                    {m.offline_confirm_other_button()}
                  </button>
                </div>
              </>
            )}
            {stage.s === 'downloading' && (
              <>
                <p className="off-size">
                  {m.offline_progress({
                    placeName: stage.plan.choice.name,
                    ...progressWords(stage.progress.done, stage.progress.total),
                  })}
                </p>
                <progress
                  className="off-progress"
                  max={stage.progress.total}
                  value={stage.progress.done}
                  aria-hidden="true"
                />
                <div className="off-actions">
                  <button type="button" className="r2-btn r2-btn-secondary" onClick={() => ctrl.current?.abort()}>
                    {m.offline_progress_cancel_button()}
                  </button>
                </div>
              </>
            )}
            {stage.s === 'done' && (
              <>
                <p className="off-size">
                  <Icon name="state-ok" />
                  {m.offline_done({ placeName: stage.name })}
                </p>
                <div className="off-actions">
                  <Link className="r2-btn r2-btn-primary" to="/offline">
                    {m.offline_done_button()}
                  </Link>
                </div>
              </>
            )}
            {stage.s === 'error' && (
              <>
                <p className="off-size">
                  {{
                    big: m.offline_confirm_too_big,
                    space: m.offline_confirm_space,
                    failed: m.offline_confirm_failed,
                    signal: m.offline_confirm_no_signal,
                    storage: m.offline_storage_unsupported,
                  }[stage.kind]()}
                </p>
                <div className="off-actions">
                  {stage.kind === 'space' ? (
                    <Link className="r2-btn r2-btn-primary" to="/offline">
                      {m.offline_confirm_space_button()}
                    </Link>
                  ) : (stage.kind === 'failed' || stage.kind === 'signal') && stage.choice ? (
                    <button type="button" className="r2-btn r2-btn-primary" onClick={() => start(stage.choice!)}>
                      {m.offline_confirm_retry_button()}
                    </button>
                  ) : null}
                  <button type="button" className="r2-btn r2-btn-tonal" onClick={back}>
                    {m.offline_confirm_other_button()}
                  </button>
                </div>
              </>
            )}
          </div>
        )}
        {picture && gets}
      </div>
      <div className="r2-col off-side">
        {picture && (
          <PictureMap key={chosen.id} shapes={[boxShape(chosen.bbox)]} view={frame([chosen.bbox])} label={m.share_offline_choice({ place: chosen.name })} />
        )}
        {!picture && gets}
      </div>
      </PageGrid>
    </Page>
  );
}

function CityList({ onChoose }: { onChoose: (c: AreaChoice) => void }) {
  const [packs, setPacks] = useState<PackEntry[] | null | 'error'>(null);
  const [filter, setFilter] = useState('');
  const [attempt, setTry] = useState(0);
  const id = useId();
  useEffect(() => {
    let alive = true;
    void resolveDataSource()
      .then(async (src) => {
        const res = await fetch(`${src.folder}/packs/index.json`);
        if (!res.ok) throw new Error('no list');
        const j = (await res.json()) as { packs?: PackEntry[] };
        return (j.packs ?? [])
          .slice()
          .sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'region' ? 1 : -1));
      })
      .then(
        (p) => alive && setPacks(p),
        () => alive && setPacks('error'),
      );
    return () => {
      alive = false;
    };
  }, [attempt]);
  const shown = useMemo(() => {
    if (!Array.isArray(packs)) return [];
    const q = slug(filter);
    return q ? packs.filter((p) => slug(p.name).includes(q)) : packs;
  }, [packs, filter]);

  if (packs === 'error') return <ErrorState title={m.offline_new_cities_error()} onRetry={() => setTry(attempt + 1)} />;
  return (
    <div className="off-choose">
      <label className="off-label" htmlFor={id}>
        {m.offline_new_city_filter_label()}
      </label>
      <input
        id={id}
        className="off-input"
        type="search"
        autoComplete="off"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
      />
      {packs === null ? (
        <LoadingRows />
      ) : shown.length === 0 ? (
        <p className="off-quiet">{m.offline_new_city_none()}</p>
      ) : (
        <ul className="r2-card r2-rows off-pick" aria-label={m.offline_new_city_tab()}>
          {shown.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                className="r2-row off-pick-item"
                onClick={() => onChoose({ id: p.id, name: p.name, kind: p.kind, bbox: p.bbox })}
              >
                <span className="lead" aria-hidden="true"><Icon name="place" variant="tint" /></span>
                <span className="text"><b>{p.name}</b>{p.kind === 'region' && <span>{m.search_kind_region()}</span>}</span>
                <Icon name="chevron-right" className="chev" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function BarangaySearch({ onChoose }: { onChoose: (c: AreaChoice) => void }) {
  const [q, setQ] = useState('');
  const [found, setFound] = useState<{ query: string; results: SearchResult[] } | null>(null);
  const id = useId();
  const query = q.trim();
  const results = query.length >= 2 && found?.query === query ? found.results : null;
  useEffect(() => {
    if (query.length < 2) return;
    let alive = true;
    const t = setTimeout(() => {
      void getSearch()
        .search(query, { limit: 20 })
        .then((r) => {
          if (!alive || r.stale) return;
          setFound({ query, results: r.results.filter((x) => x.kind === 'barangay' && !x.approx).slice(0, 8) });
        })
        .catch(() => alive && setFound({ query, results: [] }));
    }, 250);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [query]);
  return (
    <div className="off-choose">
      <label className="off-label" htmlFor={id}>
        {m.offline_new_barangay_label()}
      </label>
      <p className="off-quiet" id={`${id}-hint`}>
        {m.offline_new_barangay_hint()}
      </p>
      <input
        id={id}
        className="off-input"
        type="search"
        autoComplete="off"
        aria-describedby={`${id}-hint`}
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      {results && results.length === 0 && <p className="off-quiet">{m.offline_new_barangay_none()}</p>}
      {results && results.length > 0 && (
        <ul className="r2-card r2-rows off-pick" aria-label={m.offline_new_barangay_tab()}>
          {results.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                className="r2-row off-pick-item"
                onClick={() =>
                  onChoose({
                    id: `brgy-${slug(`${r.name} ${r.area}`)}`,
                    name: m.offline_new_barangay_area({ placeName: r.name }),
                    kind: 'barangay',
                    bbox: [r.lon - BARANGAY_HALF, r.lat - BARANGAY_HALF, r.lon + BARANGAY_HALF, r.lat + BARANGAY_HALF],
                  })
                }
              >
                <span className="lead" aria-hidden="true"><Icon name="place" variant="tint" /></span>
                <span className="text"><b>{r.name}</b><span>{r.area}</span></span>
                <Icon name="chevron-right" className="chev" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function MapBox({ onChoose }: { onChoose: (c: AreaChoice) => void }) {
  const display = useDisplay();
  const profile = useActiveProfile();
  const fitState = useMemo(() => fitStateFor(profile), [profile]);
  const [archives, setArchives] = useState<MapArchives | null | undefined>(undefined);
  const [zoom, setZoom] = useState(0);
  const [failed, setFailed] = useState(false);
  const mapRef = useRef<MapLibreMap | null>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const layers = useMemo(() => ({ fit: false, flood: false }), []);

  useEffect(() => {
    const c = new AbortController();
    void resolveArchives(dataBaseUrl(), undefined, c.signal).then(
      (a) => setArchives(a),
      () => undefined,
    );
    return () => c.abort();
  }, []);

  const onMap = useCallback((map: MapLibreMap | null) => {
    mapRef.current = map;
    if (map && !window.location.hash) map.once('load', () => map.jumpTo({ center: [120.9842, 14.5995], zoom: 13 }));
  }, []);

  const use = () => {
    const map = mapRef.current;
    const frame = frameRef.current;
    if (!map || !frame) return;
    const box = frame.getBoundingClientRect();
    const host = map.getContainer().getBoundingClientRect();
    const sw = map.unproject([box.left - host.left, box.bottom - host.top]);
    const ne = map.unproject([box.right - host.left, box.top - host.top]);
    const r = (n: number) => Math.round(n * 1e4) / 1e4;
    const bbox: BBox = [r(sw.lng), r(sw.lat), r(ne.lng), r(ne.lat)];
    onChoose({
      id: `box-${bbox.join('_').replace(/[.-]/g, '')}`,
      name: m.offline_new_map_area_name(),
      kind: 'box',
      bbox,
    });
  };

  if (archives === null || failed) return <p className="off-quiet">{m.offline_new_map_error()}</p>;
  const zoomedIn = zoom >= MIN_MAP_ZOOM;
  return (
    <div className="off-choose">
      <p className="off-quiet">{zoomedIn ? m.offline_new_map_hint() : m.offline_new_map_zoom_hint()}</p>
      <div className="off-map">
        {archives === undefined ? (
          <p className="off-busy">{m.offline_new_map_loading()}</p>
        ) : (
          <MapGuard onFail={() => setFailed(true)}>
            <Suspense fallback={<p className="off-busy">{m.offline_new_map_loading()}</p>}>
              <MapView
                theme={display.resolved}
                highContrast={display.highContrast}
                fitState={fitState}
                layers={layers}
                archives={archives}
                assetBase={assetBaseUrl()}
                onView={(v) => setZoom(v.zoom)}
                onLoadError={() => setFailed(true)}
                onMap={onMap}
              />
            </Suspense>
          </MapGuard>
        )}
        <div ref={frameRef} className={zoomedIn ? 'off-frame' : 'off-frame off-frame-off'} aria-hidden="true" />
      </div>
      <button type="button" className="r2-btn r2-btn-primary" disabled={!zoomedIn} onClick={use}>
        {m.offline_new_map_button()}
      </button>
    </div>
  );
}
