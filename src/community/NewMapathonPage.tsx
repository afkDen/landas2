import type { Map as MapLibreMap } from 'maplibre-gl';
import { Suspense, lazy, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useActiveProfile } from '../app/active-profile';
import { useDisplay } from '../app/display';
import { ApiError, getMe } from '../account/api';
import { m } from '../i18n';
import { MapGuard } from '../map/MapGuard';
import { resolveArchives, type MapArchives } from '../map/archives';
import { assetBaseUrl, dataBaseUrl } from '../map/data-url';
import { fitStateFor } from '../map/fit';
import { Icon } from '../ui/Icon';
import { Turtle } from '../ui/Turtle';
import { createMapathon } from './api';
import { AreaSketch } from './AreaSketch';
import { Civic, Path } from './Civic';
import { AreaTooBigError, MAX_SPAN_DEG, type BBox, type StreetTask } from './split';
import { streetsIn } from './streets';
import './community.css';

const MapView = lazy(() => import('../map/MapView').then((mod) => ({ default: mod.MapView })));

/** Below this zoom the box would be wider than a mapathon may be. */
const MIN_ZOOM = 14.5;

type Stage =
  | { s: 'map'; error?: 'big' | 'none' | 'failed' }
  | { s: 'finding' }
  | { s: 'confirm'; bbox: BBox; streets: StreetTask[]; error?: 'name' | 'failed' | 'not_allowed' | 'signin' };

const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Start a mapathon (SPEC AC18), for organisers: a name, a last day and a box on the map. The streets inside are
 * found from the published street data and shown as a drawing before anything is saved. The whole page is an
 * organiser screen (data-scope="console").
 */
export function Component() {
  const navigate = useNavigate();
  const display = useDisplay();
  const profile = useActiveProfile();
  const fitState = useMemo(() => fitStateFor(profile), [profile]);
  const layers = useMemo(() => ({ fit: false, flood: false }), []);
  const ids = { name: useId(), end: useId() };
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [archives, setArchives] = useState<MapArchives | null | undefined>(undefined);
  const [mapFailed, setMapFailed] = useState(false);
  const [zoom, setZoom] = useState(0);
  const [name, setName] = useState('');
  const [end, setEnd] = useState(() => isoDay(new Date(Date.now() + 14 * 86_400_000)));
  const [stage, setStage] = useState<Stage>({ s: 'map' });
  const [saving, setSaving] = useState(false);
  const [[today, latest]] = useState(() => [isoDay(new Date()), isoDay(new Date(Date.now() + 89 * 86_400_000))]);
  const mapRef = useRef<MapLibreMap | null>(null);
  const frameRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    getMe().then(
      (me) => setAllowed(!!me && me.roles.some((r) => r.role === 'organiser' || r.role === 'admin')),
      () => setAllowed(false),
    );
    const c = new AbortController();
    void resolveArchives(dataBaseUrl(), undefined, c.signal).then(setArchives, () => setArchives(null));
    return () => c.abort();
  }, []);

  const onMap = useCallback((map: MapLibreMap | null) => {
    mapRef.current = map;
    if (map && !window.location.hash) map.once('load', () => map.jumpTo({ center: [120.9842, 14.5895], zoom: 15.5 }));
  }, []);

  async function useArea() {
    const map = mapRef.current;
    const frame = frameRef.current;
    if (!map || !frame) return;
    const box = frame.getBoundingClientRect();
    const host = map.getContainer().getBoundingClientRect();
    const sw = map.unproject([box.left - host.left, box.bottom - host.top]);
    const ne = map.unproject([box.right - host.left, box.top - host.top]);
    const r = (n: number) => Math.round(n * 1e5) / 1e5;
    let bbox: BBox = [r(sw.lng), r(sw.lat), r(ne.lng), r(ne.lat)];
    // Keep it inside the largest allowed box, around the same centre.
    const cx = (bbox[0] + bbox[2]) / 2, cy = (bbox[1] + bbox[3]) / 2;
    const hw = Math.min((bbox[2] - bbox[0]) / 2, MAX_SPAN_DEG / 2 - 1e-5), hh = Math.min((bbox[3] - bbox[1]) / 2, MAX_SPAN_DEG / 2 - 1e-5);
    bbox = [r(cx - hw), r(cy - hh), r(cx + hw), r(cy + hh)];
    setStage({ s: 'finding' });
    try {
      const streets = await streetsIn(bbox);
      setStage(streets.length ? { s: 'confirm', bbox, streets } : { s: 'map', error: 'none' });
    } catch (err) {
      setStage({ s: 'map', error: err instanceof AreaTooBigError ? 'big' : 'failed' });
    }
  }

  async function start() {
    if (stage.s !== 'confirm') return;
    const clean = name.normalize('NFC').replace(/\s+/g, ' ').trim();
    if (clean.length < 3) return setStage({ ...stage, error: 'name' });
    setSaving(true);
    try {
      // The end of the chosen day in the Philippines (UTC+8).
      const ends = new Date(`${end}T23:59:59+08:00`);
      const { id } = await createMapathon({ name: clean, bbox: stage.bbox, ends_at: ends.toISOString(), tasks: stage.streets.map((s) => s.key) });
      navigate(`/mapathon/${id}`);
    } catch (err) {
      const code = err instanceof ApiError ? err.status : 0;
      setStage({ ...stage, error: code === 401 ? 'signin' : code === 403 ? 'not_allowed' : 'failed' });
      setSaving(false);
    }
  }

  const zoomedIn = zoom >= MIN_ZOOM;

  return (
    <div data-scope="console">
      <Civic
        className="community"
        title={m.console_mapathon_new_title()}
        intro={m.console_mapathon_new_intro()}
        note={
          <>
            <Turtle state="explaining" size={128} />
            <p>{m.console_mapathon_new_note()}</p>
          </>
        }
      >
        {allowed === false && (
          <p className="cm-notice">
            <Icon name="info" />
            <span>{m.console_mapathon_new_not_allowed()}</span>
          </p>
        )}

        <div className="cm-field">
          <label htmlFor={ids.name}>{m.console_mapathon_new_name_label()}</label>
          <small id={`${ids.name}-hint`}>{m.console_mapathon_new_name_hint()}</small>
          <input
            id={ids.name}
            name="mapathon-name"
            className="civic-input"
            value={name}
            maxLength={80}
            autoComplete="off"
            aria-describedby={`${ids.name}-hint${stage.s === 'confirm' && stage.error === 'name' ? ` ${ids.name}-error` : ''}`}
            aria-invalid={stage.s === 'confirm' && stage.error === 'name'}
            onChange={(e) => setName(e.target.value)}
          />
          {stage.s === 'confirm' && stage.error === 'name' && (
            <p id={`${ids.name}-error`} className="cm-field-error">
              <Icon name="state-problem" size={20} />
              {m.console_mapathon_new_no_name()}
            </p>
          )}
        </div>
        <div className="cm-field">
          <label htmlFor={ids.end}>{m.console_mapathon_new_end_label()}</label>
          <small id={`${ids.end}-hint`}>{m.console_mapathon_new_end_hint()}</small>
          <input
            id={ids.end}
            name="last-day"
            type="date"
            className="civic-input"
            value={end}
            min={today}
            max={latest}
            aria-describedby={`${ids.end}-hint`}
            onChange={(e) => e.target.value && setEnd(e.target.value)}
          />
        </div>

        {stage.s !== 'confirm' ? (
          <div className="cm-pick">
            <p className="cm-quiet" aria-live="polite">
              {stage.s === 'map' && stage.error === 'big'
                ? m.console_mapathon_new_too_big()
                : stage.s === 'map' && stage.error === 'none'
                  ? m.console_mapathon_new_none()
                  : stage.s === 'map' && stage.error === 'failed'
                    ? m.console_mapathon_new_failed()
                    : zoomedIn
                      ? m.console_mapathon_new_map_hint()
                      : m.console_mapathon_new_zoom_hint()}
            </p>
            {archives === null || mapFailed ? (
              <p className="cm-notice">{m.console_mapathon_new_map_error()}</p>
            ) : (
              <div className="cm-map">
                {archives === undefined ? (
                  <p className="cm-busy">{m.console_mapathon_new_map_loading()}</p>
                ) : (
                  <MapGuard onFail={() => setMapFailed(true)}>
                    <Suspense fallback={<p className="cm-busy">{m.console_mapathon_new_map_loading()}</p>}>
                      <MapView
                        theme={display.resolved}
                        highContrast={display.highContrast}
                        fitState={fitState}
                        layers={layers}
                        archives={archives}
                        assetBase={assetBaseUrl()}
                        onView={(v) => setZoom(v.zoom)}
                        onLoadError={() => setMapFailed(true)}
                        onMap={onMap}
                      />
                    </Suspense>
                  </MapGuard>
                )}
                <div ref={frameRef} className={zoomedIn ? 'cm-frame' : 'cm-frame cm-frame-off'} aria-hidden="true" />
              </div>
            )}
            <button type="button" className="btn btn-primary" disabled={!zoomedIn || stage.s === 'finding' || allowed === false} onClick={useArea}>
              {stage.s === 'finding' ? m.console_mapathon_new_finding() : m.console_mapathon_new_use_button()}
            </button>
          </div>
        ) : (
          <div className="cm-confirm">
            <figure className="cm-figure">
              <AreaSketch
                bbox={stage.bbox}
                lines={stage.streets.map((s) => ({ key: s.key, line: s.line, state: 'todo' }))}
                label={m.community_mapathon_sketch_aria()}
              />
            </figure>
            <p className="cm-lead">{m.console_mapathon_new_found({ count: stage.streets.length })}</p>
            {stage.error && stage.error !== 'name' && (
              <p className="cm-notice" role="alert">
                <Icon name="state-problem" />
                <span>
                  {stage.error === 'not_allowed'
                    ? m.console_mapathon_new_not_allowed()
                    : stage.error === 'signin'
                      ? m.console_mapathon_new_signin()
                      : m.console_mapathon_new_failed()}
                </span>
              </p>
            )}
            <button type="button" className="btn btn-primary" onClick={start} disabled={saving}>
              {m.console_mapathon_new_start_button()}
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => setStage({ s: 'map' })}>
              {m.console_mapathon_new_again_button()}
            </button>
          </div>
        )}
        <Path to="/community" icon="back">
          {m.community_mapathon_back_link()}
        </Path>
      </Civic>
    </div>
  );
}
