import { useEffect, useState } from 'react';
import { m } from '../../i18n';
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
    const start = window.setTimeout(() => void flush(), 0);
    window.addEventListener('online', flush);
    return () => {
      alive = false;
      clearTimeout(start);
      clearTimeout(timer);
      window.removeEventListener('online', flush);
    };
  }, []);

  return (
    <div className="off-toast-wrap" role="status" aria-live="polite">
      {sent > 0 && <p className="off-toast">{m.offline_outbox_sent({ count: sent })}</p>}
    </div>
  );
}
