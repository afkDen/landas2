/**
 * App-wide offline helpers, mounted once by the layout:
 * - sends reports saved without signal when the app opens and whenever the phone is back online;
 * - says so in one quiet line ("Your report was sent.", docs/VOICE.md §8.3), then the line goes away.
 * The outbox code loads after the first paint, so it never slows the first screen.
 */
import { useEffect, useState } from 'react';
import { m } from '../../i18n';
import './status.css';

const SHOW_MS = 6000;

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
      if (!alive || !res?.sent) return;
      setSent(res.sent);
      clearTimeout(timer);
      timer = window.setTimeout(() => alive && setSent(0), SHOW_MS);
    };
    const start = window.setTimeout(() => void flush(), 1500);
    window.addEventListener('online', flush);
    // A report pinned while online is sent straight away by the page that queued it.
    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel('landas-offline-outbox');
      bc.onmessage = (e: MessageEvent<{ type?: string }>) => {
        if (e.data?.type === 'queued') void flush();
      };
    } catch {
      /* no BroadcastChannel */
    }
    return () => {
      alive = false;
      clearTimeout(start);
      clearTimeout(timer);
      window.removeEventListener('online', flush);
      bc?.close();
    };
  }, []);

  return (
    <div className="off-toast-wrap" role="status" aria-live="polite">
      {sent > 0 && <p className="off-toast">{m.offline_outbox_sent({ count: sent })}</p>}
    </div>
  );
}
