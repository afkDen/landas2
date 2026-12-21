import { useEffect, useState } from 'react';
import { m } from '../i18n';
import { reportPushState, turnOffReportPush, turnOnReportPush, type ReportPushState } from './push';

/**
 * "Tell me when my reports change": an explicit, separate opt-in for one message when a report you sent changes.
 * Off until tapped; the browser's permission prompt appears only after that tap.
 */
export function ReportMessages() {
  const [state, setState] = useState<ReportPushState>('checking');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    reportPushState()
      .then((s) => live && setState(s))
      .catch(() => live && setState('off'));
    return () => {
      live = false;
    };
  }, []);

  // Nothing to offer on browsers that cannot show messages or where this server has none set up.
  if (state === 'checking' || state === 'unsupported' || state === 'unavailable') return null;

  async function change(on: boolean) {
    setBusy(true);
    setState(await (on ? turnOnReportPush() : turnOffReportPush()));
    setBusy(false);
  }

  return (
    <section className="r2-card r2-card-pad rp-messages" aria-labelledby="rp-messages-title">
      <h3 id="rp-messages-title">{m.report_push_heading()}</h3>
      <p role="status">
        {state === 'on'
          ? m.report_push_on()
          : state === 'refused'
            ? m.report_push_refused()
            : state === 'home-screen'
              ? m.report_push_home_screen()
              : state === 'failed'
                ? m.report_push_failed()
                : m.report_push_off()}
      </p>
      {state === 'on' ? (
        <button type="button" className="r2-link" disabled={busy} onClick={() => void change(false)}>
          {m.report_push_stop()}
        </button>
      ) : state !== 'refused' && state !== 'home-screen' ? (
        <button type="button" className="r2-btn r2-btn-secondary" disabled={busy} onClick={() => void change(true)}>
          {m.report_push_start()}
        </button>
      ) : null}
      <details className="rp-more" data-disclosure="more">
        <summary>{m.report_view_more()}</summary>
        <p>{m.report_push_more()}</p>
      </details>
    </section>
  );
}
