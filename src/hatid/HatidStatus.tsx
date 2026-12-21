import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { m } from '../i18n';
import { formatClock } from '../i18n/format';
import { Icon } from '../ui/Icon';
import { useHatid } from './active';
import './hatid.css';

/**
 * The Hatid item in the status line, on every screen while a share is on (THREAT_MODEL H5: sharing is never
 * hidden), and the check-in that asks "Are you OK?" wherever the walker is. No turtle here: a check-in can be the
 * start of a worrying moment (DESIGN.md §15).
 */
export function HatidStatus() {
  const { share, status } = useHatid();
  const { pathname } = useLocation();

  // The sending code loads only while a share is on.
  useEffect(() => {
    if (!share) return;
    let alive = true;
    void import('./share').then((mod) => alive && mod.startPublisher());
    return () => {
      alive = false;
    };
  }, [share]);

  if (!share) return null;
  const onSharePage = pathname === '/hatid/new';
  return (
    <>
      {!onSharePage && (
        // A landmark of its own, so screen-reader users can find it; the visible words are the link's name (WCAG
        // 2.5.3), with the gloss shown, and the hint added for screen readers only.
        <aside className="hatid-bar">
          <Link className="hatid-line" data-paused={status.paused || undefined} to="/hatid/new">
            <span className="hatid-line-mark" aria-hidden="true" />
            <span>{status.paused ? m.hatid_chip_paused() : m.hatid_chip_text()}</span>
            <span className="sr"> {m.hatid_chip_aria()}</span>
          </Link>
        </aside>
      )}
      {status.ask && <CheckIn kind={status.ask} deadlineAt={share.deadlineAt} tellAt={status.tellAt} told={status.told} />}
    </>
  );
}

function CheckIn({ kind, deadlineAt, tellAt, told }: { kind: 'stop' | 'overdue'; deadlineAt: number; tellAt: number | null; told: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const first = useRef<HTMLButtonElement>(null);
  // Move focus to the question once, so a screen reader hears it and the keyboard can answer at once.
  useEffect(() => {
    first.current?.focus();
  }, [kind]);

  async function answer(action: 'ok' | 'more' | 'tell') {
    setBusy(true);
    setError('');
    try {
      const { answerCheckin } = await import('./share');
      await answerCheckin(action);
    } catch {
      setError(m.hatid_start_error());
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="hatid-checkin" role="alertdialog" aria-modal="false" aria-labelledby="hatid-checkin-title" aria-describedby="hatid-checkin-when">
      <h2 id="hatid-checkin-title">
        {kind === 'stop'
          ? m.hatid_checkin_stop_title()
          : m.hatid_checkin_overdue_title({ time: formatClock(new Date(deadlineAt)) })}
      </h2>
      <p id="hatid-checkin-when">
        {told ? m.hatid_checkin_told() : tellAt ? m.hatid_checkin_tell({ time: formatClock(new Date(tellAt)) }) : null}
      </p>
      <div className="hatid-checkin-actions">
        <button ref={first} type="button" className="r2-btn r2-btn-primary" disabled={busy} onClick={() => void answer('ok')}>
          <Icon name="state-ok" />
          {m.hatid_checkin_ok_button()}
        </button>
        <button type="button" className="r2-btn r2-btn-secondary" disabled={busy} onClick={() => void answer('more')}>
          {m.hatid_checkin_more_button()}
        </button>
        {!told && (
          <button type="button" className="r2-btn r2-btn-secondary" disabled={busy} onClick={() => void answer('tell')}>
            {m.hatid_checkin_tell_button()}
          </button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
