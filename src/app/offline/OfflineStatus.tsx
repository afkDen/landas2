import { useEffect, useState } from 'react';
import { m } from '../../i18n';
import { whenQuiet } from '../quiet';
import './status.css';

const SHOW_MS = 6000;

// Startup and reconnect only retry pins already approved for the current account.
export function OfflineStatus() {
  const [sent, setSent] = useState(0);

  useEffect(() => {
    let alive = true;
    let timer = 0;
    const flush = async () => {
      if (!navigator.onLine) return;
      const { flushOutbox } = await import('../../offline/outbox');
      if (!alive || !navigator.onLine) return;
      const res = await flushOutbox().catch(() => null);
      if (!alive) return;
      // A reconnect event alone fires before IndexedDB has received the result.
      window.dispatchEvent(new CustomEvent('landas-outbox-settled', { detail: res?.needsSignIn }));
      if (!res?.sent) return;
      setSent(res.sent);
      clearTimeout(timer);
      timer = window.setTimeout(() => alive && setSent(0), SHOW_MS);
    };
    // Street checks answered without signal (src/community/queue.ts); the database opens only when some wait.
    // The flag is WAITING_KEY in src/community/queue-db.ts, read here so app start loads nothing when none wait.
    const flushChecks = async () => {
      let waiting = false;
      try {
        waiting = localStorage.getItem('landas:checks:waiting') === '1';
      } catch {
        /* storage blocked: the community pages still send */
      }
      if (!navigator.onLine || !waiting) return;
      const { flushChecks: send } = await import('../../community/queue');
      await send().catch(() => null);
    };
    const start = whenQuiet(() => {
      void flush();
      void flushChecks();
    });
    window.addEventListener('online', flush);
    window.addEventListener('online', flushChecks);
    return () => {
      alive = false;
      start();
      clearTimeout(timer);
      window.removeEventListener('online', flush);
      window.removeEventListener('online', flushChecks);
    };
  }, []);

  return (
    <div className="off-toast-wrap" role="status" aria-live="polite">
      {sent > 0 && <p className="off-toast">{m.offline_outbox_sent({ count: sent })}</p>}
    </div>
  );
}
