/**
 * Downloaded areas (DESIGN.md §11.9, SPEC AC12–AC13): what is saved on this phone, its size, whether it is ready,
 * remove it, and the low-data switch. One primary action: "Download an area". Dates and the self-test sit behind
 * "More info".
 */
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useDisplay } from '../app/display';
import { useOnline } from '../app/offline/online';
import { m } from '../i18n';
import { formatLongDate } from '../i18n/format';
import { Icon } from '../ui/Icon';
import { checkArea, type CheckResult } from './check';
import { AREAS_CHANNEL, listAreas, OUTBOX_CHANNEL, type SavedArea } from './db';
import { removeArea } from './download';
import { setLowData, useLowData } from './low-data';
import { listOutbox } from './outbox';
import { resolveDataSource } from './source';
import { sizeWords } from './words';
import turtleDark from '../ui/mascot/pawikan-rest-dark-128.webp';
import turtleLight from '../ui/mascot/pawikan-rest-light-128.webp';
import turtleNight from '../ui/mascot/pawikan-rest-lowglare-128.webp';
import './offline.css';

/** The resting turtle of empty states (DESIGN.md §15), per theme. */
const TURTLE = { light: turtleLight, dark: turtleDark, night: turtleNight } as const;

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
  const display = useDisplay();
  const [areas, setAreas] = useState<SavedArea[] | null>(null);
  const [waiting, setWaiting] = useState(0);
  const [latestVersion, setLatestVersion] = useState<number | null>(null);
  const [removing, setRemoving] = useState<SavedArea | null>(null);
  const supported = typeof navigator !== 'undefined' && !!navigator.storage?.getDirectory;
  const switchId = useId();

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

  return (
    <div className="off-page">
      <h1 className="off-title">{m.offline_title()}</h1>
      {!online && (
        <p className="off-chip">
          <Icon name="info" size={20} />
          {m.offline_no_signal_note()}
        </p>
      )}
      {waiting > 0 && <p className="off-note">{m.offline_outbox_waiting({ count: waiting })}</p>}

      {areas && areas.length === 0 && (
        <div className="off-empty">
          <img className="off-turtle" src={TURTLE[display.resolved]} alt="" width={80} height={80} />
          <p>{m.offline_empty_body()}</p>
        </div>
      )}
      {areas && areas.length > 0 && (
        <ul className="off-list" aria-label={m.offline_title()}>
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
      )}

      {supported ? (
        <Link className="btn btn-primary off-primary" to="/offline/new">
          <Icon name="download" />
          {m.offline_download_button()}
        </Link>
      ) : (
        <p className="off-note">{m.offline_storage_unsupported()}</p>
      )}
      {used > 0 && <p className="off-quiet">{m.offline_space_used({ size: sizeWords(used) })}</p>}

      <div className="off-switch-row">
        <div>
          <label htmlFor={switchId} className="off-switch-label">
            {m.offline_lowdata_label()}
          </label>
          <p className="off-quiet" id={`${switchId}-hint`}>
            {m.offline_lowdata_hint()}
          </p>
        </div>
        <button
          id={switchId}
          type="button"
          role="switch"
          aria-checked={lowData}
          aria-describedby={`${switchId}-hint`}
          className="off-switch"
          onClick={() => setLowData(!lowData)}
        >
          <span className="off-switch-knob" />
        </button>
      </div>

      {removing && <RemoveDialog area={removing} onClose={() => setRemoving(null)} />}
    </div>
  );
}

function AreaRow({ area, online, update, onRemove }: { area: SavedArea; online: boolean; update: boolean; onRemove: () => void }) {
  const [open, setOpen] = useState(false);
  const [check, setCheck] = useState<'running' | CheckResult | null>(null);
  const moreId = useId();
  const [old] = useState(() => Date.now() - area.savedAt > MONTH_MS);
  const ok = check && check !== 'running' && check.route && check.newWay && check.search !== false;

  return (
    <li className="off-row card">
      <div className="off-row-head">
        <div>
          <h2 className="off-row-name">{area.name}</h2>
          <p className="off-row-meta">
            <span>{sizeWords(area.bytes)}</span>
            <span className={update ? 'off-state off-state-update' : 'off-state'}>
              <Icon name={update ? 'download' : 'state-ok'} size={16} />
              {update ? m.offline_area_update_note() : m.offline_area_ready()}
            </span>
          </p>
        </div>
        <button type="button" className="btn btn-quiet" onClick={onRemove}>
          {m.offline_area_remove_button()}
        </button>
      </div>
      {old && <p className="off-note">{m.offline_area_old_body({ placeName: area.name })}</p>}
      {update && online && (
        <Link className="btn btn-secondary" to={`/offline/new?update=${encodeURIComponent(area.id)}`}>
          {m.offline_area_update_button()}
        </Link>
      )}
      <button type="button" className="off-more" aria-expanded={open} aria-controls={moreId} onClick={() => setOpen(!open)}>
        {m.offline_area_more_button()}
        <svg className="off-chev" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      <div id={moreId} hidden={!open} className="off-more-panel" data-disclosure="more">
        <p>{m.offline_area_more_saved({ date: formatLongDate(new Date(area.savedAt)) })}</p>
        <p>{m.offline_area_more_what()}</p>
        <button
          type="button"
          className="btn btn-secondary"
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
      </div>
    </li>
  );
}

function RemoveDialog({ area, onClose }: { area: SavedArea; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  return (
    <dialog ref={ref} className="off-dialog" aria-labelledby={titleId} onClose={onClose}>
      <h2 id={titleId}>{m.offline_area_remove_confirm_title({ placeName: area.name })}</h2>
      <p>{m.offline_area_remove_confirm_body()}</p>
      <div className="off-dialog-actions">
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await removeArea(area.id);
            ref.current?.close();
          }}
        >
          {m.offline_area_remove_confirm_button()}
        </button>
        <button type="button" className="btn btn-secondary" autoFocus onClick={() => ref.current?.close()}>
          {m.offline_area_remove_keep_button()}
        </button>
      </div>
    </dialog>
  );
}
