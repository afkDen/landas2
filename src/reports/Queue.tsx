import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useOnline } from '../app/offline/online';
import { m } from '../i18n';
import { formatDateTime } from '../i18n/format';
import { announce, db, OUTBOX_CHANNEL, type QueuedReport } from '../offline/db';
import { listOutbox, publishOutbox, sendWhenOnline } from '../offline/outbox';
import { Icon } from '../ui/Icon';
import { EmptyState, ErrorState, LoadingRows } from '../ui/States';
import { hazardUi } from './hazards';
import { isHazard, sendDeadline } from './rules';

// Same send deadlines as the server (src/reports/rules.ts). A pin without a problem yet keeps the longest one.
function deadline(pin: QueuedReport) {
  return isHazard(pin.hazard) ? sendDeadline(pin.hazard, pin.createdAt) : pin.createdAt + 30 * 86_400_000;
}

// Recheck at the button press, even if a sleeping tab missed its expiry timer.
function canSendNow(pin: QueuedReport) {
  return Date.now() < deadline(pin);
}

type Feedback = 'signin' | 'retry' | 'remove';
type Props = { id?: string };

export function Queue({ id }: Props) {
  return <SavedPins key={id ?? ''} id={id} />;
}

function SavedPins({ id }: Props) {
  const online = useOnline();
  const [items, setItems] = useState<QueuedReport[] | null>();
  const [checkedAt, setCheckedAt] = useState(0);
  const [attempt, refresh] = useState(0);
  const [busy, setBusy] = useState<string>();
  const [confirm, setConfirm] = useState<string>();
  const [problem, setProblem] = useState<{ id: string; kind: Feedback }>();
  const [retryNeedsLogin, setRetryNeedsLogin] = useState(false);
  const [notice, setNotice] = useState('');
  const inFlight = useRef(false);

  useEffect(() => {
    let live = true;
    let version = 0;
    let timer: number | undefined;
    async function read() {
      const seq = ++version;
      try {
        const pins = await listOutbox();
        if (!live || version !== seq) return;
        const rows = id === undefined ? pins : pins.filter((pin) => pin.id === id);
        setItems(rows);
        const now = Date.now();
        setCheckedAt(now);
        let next = now + 60_000;
        for (const row of rows) {
          const end = deadline(row);
          if (end > now) next = Math.min(next, end);
        }
        clearTimeout(timer);
        timer = window.setTimeout(read, next - now + 1);
      } catch {
        if (live && seq === version) setItems(null);
      }
    }
    void read();
    let channel: BroadcastChannel | undefined;
    try {
      channel = new BroadcastChannel(OUTBOX_CHANNEL);
      channel.onmessage = read;
    } catch {
      /* Focus and same-page updates also refresh the list. */
    }
    function settled(event: Event) {
      setRetryNeedsLogin((event as CustomEvent<boolean>).detail === true);
      void read();
    }
    window.addEventListener('landas-outbox-settled', settled);
    window.addEventListener('focus', read);
    return () => {
      live = false;
      clearTimeout(timer);
      channel?.close();
      window.removeEventListener('landas-outbox-settled', settled);
      window.removeEventListener('focus', read);
    };
  }, [attempt, id, online]);

  async function act(pin: QueuedReport, action: 'send' | 'discard') {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(pin.id);
    setProblem(undefined);
    setRetryNeedsLogin(false);
    setNotice('');
    try {
      if (action === 'discard') {
        await (await db()).delete('outbox', pin.id);
        announce(OUTBOX_CHANNEL, { type: 'removed' });
        setItems((current) => current?.filter((row) => row.id !== pin.id) ?? current);
        setNotice(m.queue_removed());
      } else if (!navigator.onLine) {
        if (!(await sendWhenOnline(pin.id))) throw new Error('save');
      } else if (canSendNow(pin)) {
        // Only the pin whose button was pressed. Other tabs may have added drafts.
        const result = await publishOutbox([pin.id]);
        if (result.sent === 1) {
          setItems((current) => current?.filter((row) => row.id !== pin.id) ?? current);
          setNotice(m.queue_sent());
        } else setProblem({ id: pin.id, kind: result.needsSignIn ? 'signin' : 'retry' });
      }
    } catch {
      setProblem({ id: pin.id, kind: action === 'discard' ? 'remove' : 'retry' });
    } finally {
      setConfirm(undefined);
      refresh((n) => n + 1);
      setBusy(undefined);
      inFlight.current = false;
    }
  }

  if (items === undefined) return <LoadingRows count={2} />;
  if (!items) return <ErrorState title={m.atlas_civic_read_error()} onRetry={() => refresh((n) => n + 1)} />;
  return (
    <div className="r2-section">
      <div role="status" className="rp-notice">{notice}</div>
      {!items.length && !notice && (
        <div className="r2-card">
          {id ? (
            <EmptyState headingLevel={2} title={m.atlas_civic_gone()} object="report" />
          ) : (
            <EmptyState headingLevel={2} title={m.atlas_civic_empty()} object="report">{m.share_reports_none_body()}</EmptyState>
          )}
        </div>
      )}
      {items.length > 0 && (
        <>
          <h2 className="r2-section-title">{m.atlas_civic_waiting()}</h2>
          {!online && <p role="status" className="rp-note">{m.share_report_later_note()}</p>}
          {items.map((pin) => {
            const kind = hazardUi(pin.hazard);
            const label = kind?.label() ?? m.report_pinned_label();
            const expired = deadline(pin) <= checkedAt;
            const issue = problem?.id === pin.id ? problem.kind : undefined;
            const signin = issue === 'signin' || pin.sendLater === 'signin' || (pin.publisher && retryNeedsLogin);
            const asking = confirm === pin.id;
            const sending = busy === pin.id && !asking;
            const key = pin.id;
            return (
              <section className="r2-card saved-pin" key={pin.id} aria-labelledby={key}>
                <h3 id={key}>
                  <span className="lead"><Icon name={kind?.icon ?? 'report'} variant="tint" /></span>
                  {id ? label : <Link to={'/report/pin/' + encodeURIComponent(pin.id)}>{label}</Link>}
                </h3>
                <p className="r2-sub">
                  {expired
                    ? m.queue_expired()
                    : pin.sendLater === 'waiting'
                      ? m.share_report_waiting()
                      : pin.publisher
                      ? m.queue_approved()
                      : !pin.hazard
                        ? m.report_unfinished()
                        : m.queue_draft()}
                </p>
                <details data-disclosure="">
                  <summary>{m.queue_more()}</summary>
                  <p>{formatDateTime(pin.createdAt)}</p>
                  <p>{m.queue_time()}</p>
                </details>
                {issue === 'remove' && <p role="alert">{m.queue_error()}</p>}
                {online && !expired && signin && (
                  <div role="alert">
                    <p>{pin.publisher ? m.queue_account() : m.offline_outbox_signin()}</p>
                    <Link className="r2-btn r2-btn-secondary" to="/signin?next=%2Fme%2Freports">
                      {m.route_signin()}
                    </Link>
                  </div>
                )}
                {online && !expired && !signin && issue === 'retry' && (
                  <p role="alert">{pin.publisher ? m.atlas_civic_later() : m.queue_failed()}</p>
                )}
                {asking ? (
                  <div className="pin-confirm">
                    <p role="alert">{m.queue_confirm()}</p>
                    {pin.publisher && <p>{m.queue_warning()}</p>}
                    <div className="pin-actions">
                      <button
                        type="button"
                        className="r2-btn r2-btn-secondary"
                        disabled={!!busy}
                        onClick={() => setConfirm(undefined)}
                      >
                        {m.queue_keep()}
                      </button>
                      <button
                        type="button"
                        className="r2-link"
                        disabled={!!busy}
                        onClick={() => void act(pin, 'discard')}
                      >
                        {m.queue_remove()}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="pin-actions">
                    {!expired && !pin.publisher && (!pin.hazard || !id) && (
                      <Link
                        className={!pin.hazard ? 'r2-btn r2-btn-secondary' : 'r2-link'}
                        to={'/report/pin/' + encodeURIComponent(pin.id)}
                      >
                        {!pin.hazard ? m.report_finish_button() : m.queue_review()}
                      </Link>
                    )}
                    {!expired && !!pin.hazard && (
                      <button
                        type="button"
                        className={id ? 'r2-btn r2-btn-primary' : 'r2-btn r2-btn-secondary'}
                        disabled={!!busy || (!online && (!!pin.publisher || pin.sendLater === 'waiting'))}
                        onClick={() => void act(pin, 'send')}
                      >
                        {sending
                          ? m.atlas_civic_sending()
                          : pin.publisher
                            ? m.queue_retry()
                            : m.atlas_civic_send()}
                      </button>
                    )}
                    <button
                      type="button"
                      className="r2-link"
                      disabled={!!busy}
                      onClick={() => setConfirm(pin.id)}
                    >
                      {m.queue_remove()}
                    </button>
                  </div>
                )}
              </section>
            );
          })}
        </>
      )}
    </div>
  );
}
