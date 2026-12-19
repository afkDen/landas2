/** Sends street checks waiting on this phone when a community page opens and when signal comes back. */
import { useCallback, useEffect, useState } from 'react';
import { flushChecks, hasWaiting, listChecks, type FlushResult } from './queue';

export function useWaitingChecks() {
  const [waiting, setWaiting] = useState(0);
  const [last, setLast] = useState<FlushResult | null>(null);

  const refresh = useCallback(async () => {
    try {
      setWaiting((await listChecks()).filter((c) => c.state === 'queued').length);
    } catch {
      setWaiting(0);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    const run = async () => {
      if (hasWaiting() && navigator.onLine) {
        const res = await flushChecks().catch(() => null);
        if (alive && res) setLast(res);
      }
      if (alive) await refresh();
    };
    void run();
    window.addEventListener('online', run);
    return () => {
      alive = false;
      window.removeEventListener('online', run);
    };
  }, [refresh]);

  return { waiting, last, refresh };
}
