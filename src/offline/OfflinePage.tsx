/**
 * Downloaded areas (SPEC AC12-AC13): what is saved on this phone, where it is, its size, whether it is ready, and
 * what works there without signal. One primary action: "Download an area". Dates and the self-test sit behind
 * "More info".
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Disclosure } from '../account/Disclosure';
import { useOnline } from '../app/offline/online';
import { m } from '../i18n';
import { formatLongDate } from '../i18n/format';
import { Icon } from '../ui/Icon';
import { Card, Col, Notice, Page, PageGrid, Rows, Section } from '../ui/Page';
import { EmptyArt } from '../ui/States';
import { checkArea, type CheckResult } from './check';
import { AREAS_CHANNEL, listAreas, OUTBOX_CHANNEL, type SavedArea } from './db';
import { keepAreaReports } from '../modes/store';
import { removeArea } from './download';
import { useLowData } from './low-data';
import { LowDataSwitch } from './LowDataSwitch';
import { listOutbox } from './outbox';
import { boxShape, frame, PictureMap } from './PictureMap';
import { resolveDataSource } from './source';
import { sizeWords } from './words';
import './offline.css';

const MONTH_MS = 30 * 24 * 3600 * 1000;

function useChannel(name: string, fn: () => void) {
  useEffect(() => {
    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel(name);
      bc.onmessage = fn;
    } catch {
      /* no BroadcastChannel */
    }
    return () => bc?.close();
  }, [name, fn]);
}

export function Component() {
  const online = useOnline();
  const lowData = useLowData();
  const [areas, setAreas] = useState<SavedArea[] | null>(null);
  const [waiting, setWaiting] = useState(0);
  const [latestVersion, setLatestVersion] = useState<number | null>(null);
  const [removing, setRemoving] = useState<SavedArea | null>(null);
  const supported = typeof navigator !== 'undefined' && !!navigator.storage?.getDirectory;

  const refresh = useCallback(() => {
    void listAreas().then(setAreas);
    void listOutbox().then((o) => setWaiting(o.length));
  }, []);
  useEffect(refresh, [refresh]);
  useChannel(AREAS_CHANNEL, refresh);
  useChannel(OUTBOX_CHANNEL, refresh);
  useEffect(() => {
    if (!online) return;
    void resolveDataSource().then((s) => setLatestVersion(s.dataVersion));
  }, [online]);

  const used = (areas ?? []).reduce((s, a) => s + a.bytes, 0);

  const shapes = useMemo(() => (areas ?? []).map((a) => boxShape(a.bbox)), [areas]);
  const spots = useMemo(
    () => (areas ?? []).map((a) => ({ id: a.id, name: a.name, lon: (a.bbox[0] + a.bbox[2]) / 2, lat: (a.bbox[1] + a.bbox[3]) / 2 })),
    [areas],
  );
  const some = !!areas?.length;
  const download = supported ? (
    <Link className="r2-btn r2-btn-primary" to="/offline/new">
      <Icon name="download" weight="bold" />
      {m.offline_download_button()}
    </Link>
  ) : (
    <Notice tone="warn" title={m.offline_storage_unsupported()} />
  );

  return (
    <Page
      title={m.offline_title()}
      lead={m.atlas_needs_offline()}
      back={{ to: '/saved', label: m.shell_saved_title() }}
      actions={some && supported ? download : undefined}
    >
      {!online && <Notice icon="download" title={m.offline_no_signal_note()} />}
      {areas && !some && (
        <section className="r2-hero r2-decal" aria-labelledby="off-empty">
          <div>
            <h2 id="off-empty" className="t-brand r2-hero-title">{m.share_offline_hero()}</h2>
            <p>{m.offline_empty_body()}</p>
            <div className="r2-actions">{download}</div>
          </div>
          <EmptyArt object="download" turtle="explaining" size={150} />
        </section>
      )}
      <PageGrid>
        <Col>
          {some && (
            <Section title={m.shell_saved_offline()} id="off-areas">
              <ul className="off-list" aria-labelledby="off-areas">
                {areas.map((a) => (
                  <AreaRow
                    key={a.id}
                    area={a}
                    online={online}
                    update={latestVersion !== null && a.dataVersion !== null && latestVersion > a.dataVersion}
                    onRemove={() => setRemoving(a)}
                  />
                ))}
              </ul>
              {!supported && download}
              <p className="off-quiet">{m.offline_space_used({ size: sizeWords(used) })}</p>
            </Section>
          )}
          <Section title={m.share_offline_works()} id="off-works">
            <Rows rows={[
              { key: 'map', icon: 'layers', tone: 'ok', title: m.share_offline_map(), sub: m.share_offline_map_sub() },
              { key: 'way', icon: 'navigate', tone: 'ok', title: m.share_offline_way(), sub: m.share_offline_way_sub() },
              { key: 'find', icon: 'search', tone: 'ok', title: m.share_offline_find(), sub: m.share_offline_find_sub() },
              { key: 'pin', icon: 'report', tone: 'ok', title: m.share_offline_pin(), sub: m.share_offline_pin_sub() },
            ]} />
          </Section>
        </Col>
        <Col>
          {some && !lowData && (
            <PictureMap shapes={shapes} places={spots} view={frame(areas.map((a) => a.bbox))} label={m.share_offline_picture()} />
          )}
          <Section title={m.share_offline_data()} id="off-data">
            <Card>
              <LowDataSwitch />
            </Card>
          </Section>
          <Section title={m.share_offline_needs()} id="off-needs">
            <Rows rows={[
              { key: 'rain', icon: 'mode-rain', title: m.share_offline_rain(), sub: m.share_offline_rain_sub() },
              { key: 'hatid', icon: 'share', title: m.share_offline_hatid(), sub: m.share_offline_hatid_sub() },
            ]} />
            {waiting > 0 && (
              <Notice icon="report" title={m.offline_outbox_waiting({ count: waiting })} action={(
                <Link className="r2-link" to="/me/reports">{m.route_my_reports()}</Link>
              )} />
            )}
          </Section>
        </Col>
      </PageGrid>
      {removing && <RemoveDialog area={removing} onClose={() => setRemoving(null)} />}
    </Page>
  );
}

function AreaRow({ area, online, update, onRemove }: {
  area: SavedArea;
  online: boolean;
  update: boolean;
  onRemove: () => void;
}) {
  const [check, setCheck] = useState<'running' | CheckResult | null>(null);
  const [old] = useState(() => Date.now() - area.savedAt > MONTH_MS);
  const ok = check && check !== 'running' && check.route && check.newWay && check.search !== false;

  return (
    <li className="r2-card off-area">
      <div className="off-area-head">
        <span className="off-area-tile" data-update={update || undefined} aria-hidden="true">
          <Icon name={update ? 'download' : 'state-ok'} variant="tint" />
        </span>
        <div>
          <h3>{area.name}</h3>
          <p>
            {update ? m.offline_area_update_note() : m.offline_area_ready()}
            <span aria-hidden="true"> · </span>
            <span>{sizeWords(area.bytes)}</span>
          </p>
        </div>
        <div className="r2-actions">
          {update && online && (
            <Link className="r2-btn r2-btn-secondary" to={`/offline/new?update=${encodeURIComponent(area.id)}`}>
              {m.offline_area_update_button()}
            </Link>
          )}
          <button type="button" className="r2-btn r2-btn-tonal" onClick={onRemove}>
            {m.offline_area_remove_button()}
          </button>
        </div>
      </div>
      {old && <p className="off-old">{m.offline_area_old_body({ placeName: area.name })}</p>}
      <Disclosure label={m.offline_area_more_button()}>
        <p>{m.offline_area_more_saved({ date: formatLongDate(new Date(area.savedAt)) })}</p>
        <p>{m.offline_area_more_what()}</p>
        <button
          type="button"
          className="r2-btn r2-btn-secondary"
          disabled={check === 'running'}
          onClick={() => {
            setCheck('running');
            void checkArea(area).then(setCheck, () => setCheck({ route: false, newWay: false, search: false }));
          }}
        >
          {m.offline_area_more_test_button()}
        </button>
        <p
          role="status"
          className="off-check"
          data-route={check && check !== 'running' ? String(check.route) : undefined}
          data-new-way={check && check !== 'running' ? String(check.newWay) : undefined}
          data-search={check && check !== 'running' ? String(check.search) : undefined}
        >
          {check === 'running' && m.offline_area_more_test_running()}
          {check && check !== 'running' && (
            <>
              <Icon name={ok ? 'state-ok' : 'state-problem'} size={20} />
              {ok ? m.offline_area_more_test_ok() : m.offline_area_more_test_failed()}
            </>
          )}
        </p>
      </Disclosure>
    </li>
  );
}

function RemoveDialog({ area, onClose }: { area: SavedArea; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  return (
    <dialog ref={ref} className="off-dialog" aria-labelledby={titleId} onClose={onClose}>
      <h2 id={titleId}>{m.offline_area_remove_confirm_title({ placeName: area.name })}</h2>
      <p>{m.offline_area_remove_confirm_body()}</p>
      {failed && <p role="alert">{m.atlas_needs_remove_error()}</p>}
      <div className="off-dialog-actions">
        <button type="button" className="r2-btn r2-btn-secondary" onClick={() => ref.current?.close()}>
          {m.offline_area_remove_keep_button()}
        </button>
        <button
          type="button"
          className="r2-btn r2-btn-primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setFailed(false);
            try {
              await removeArea(area.id);
              // Its reported problems may go too, unless another saved area covers the same streets.
              await keepAreaReports(area.bbox, 'release');
              for (const other of await listAreas()) await keepAreaReports(other.bbox, 'mark');
              ref.current?.close();
            } catch {
              setFailed(true);
              setBusy(false);
            }
          }}
        >
          {m.offline_area_remove_confirm_button()}
        </button>
      </div>
    </dialog>
  );
}
