import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { m } from '../i18n';
import { Path } from '../community/Civic';
import { db, OUTBOX_CHANNEL, type QueuedReport } from '../offline/db';
import { flushOutbox } from '../offline/outbox';

const pinTime = new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeStyle: 'short' });
const labels = new Map([
  ['blocked_sidewalk', m.app_icon_hazard_blocked_sidewalk_aria],
  ['broken_surface', m.app_icon_hazard_broken_surface_aria],
  ['no_curb_ramp', m.app_icon_hazard_no_curb_ramp_aria],
  ['flooding', m.app_icon_hazard_flooding_aria],
  ['construction', m.app_icon_hazard_construction_aria],
  ['light_out', m.app_icon_hazard_light_out_aria],
]);
export function Queue({ id }: { id?: string | undefined }) {
  const [items, setItems] = useState<QueuedReport[] | null>();
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  useEffect(() => {
    let live = true;
    const refresh = async () => {
      try {
        const rows = await (await db()).getAllFromIndex('outbox', 'createdAt');
        if (live) setItems(rows);
      } catch {
        if (live) setItems(null);
      }
    };
    void refresh();
    const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(OUTBOX_CHANNEL) : null;
    channel?.addEventListener('message', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      live = false;
      channel?.close();
      window.removeEventListener('focus', refresh);
    };
  }, [attempt]);
  async function send() {
    setBusy(true);
    setStatus('');
    try {
      const result = await flushOutbox();
      setStatus(
        result.needsSignIn
          ? m.offline_outbox_signin()
          : result.left
            ? m.atlas_civic_later()
            : result.sent
              ? m.offline_outbox_sent({ count: result.sent })
              : m.atlas_civic_unconfirmed(),
      );
    } catch {
      setStatus(m.atlas_civic_read_error());
    } finally {
      setAttempt((a) => a + 1);
      setBusy(false);
    }
  }
  if (items === undefined) return <p role="status">{m.app_loading()}</p>;
  if (!items)
    return (
      <>
        <p role="alert">{m.atlas_civic_read_error()}</p>
        <button type="button" className="btn btn-secondary" onClick={() => setAttempt((a) => a + 1)}>
          {m.atlas_civic_retry()}
        </button>
      </>
    );
  const rows = id ? items.filter((item) => item.id === id) : items;
  return (
    <>
      {rows.length > 0 ? (
        <>
          <h2>{m.atlas_civic_waiting()}</h2>
          <div>
            {rows.map((item) => {
              const label = labels.get(item.hazard)?.() ?? m.route_report();
              const date = pinTime.format(item.createdAt);
              return id ? (
                <div key={item.id}>
                  <h3>{label}</h3>
                  <p>{date}</p>
                </div>
              ) : (
                <Path
                  key={item.id}
                  icon={labels.has(item.hazard) ? 'hazard-' + item.hazard.replaceAll('_', '-') : 'report'}
                  to={'/report/' + encodeURIComponent(item.id)}
                  detail={date}
                >
                  {label}
                </Path>
              );
            })}
          </div>
          <button className="btn btn-secondary" disabled={busy} onClick={() => void send()} type="button">
            {busy ? m.atlas_civic_sending() : m.atlas_civic_send()}
          </button>
        </>
      ) : (
        <p>{id ? m.atlas_civic_gone() : m.atlas_civic_empty()}</p>
      )}
      <div role="status">
        {status}
        {status === m.offline_outbox_signin() && (
          <Link className="btn btn-quiet" to="/signin">
            {m.route_signin()}
          </Link>
        )}
      </div>
    </>
  );
}
