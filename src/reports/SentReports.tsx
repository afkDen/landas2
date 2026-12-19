import { useEffect, useState } from 'react';
import { useOnline } from '../app/offline/online';
import { m } from '../i18n';
import { formatLongDate } from '../i18n/format';
import { Icon } from '../ui/Icon';
import { hazardUi } from './hazards';

type Sent = {
  id: string;
  hazard: string;
  state: 'review' | 'live' | 'checking' | 'confirmed' | 'ended' | 'declined';
  joined: boolean;
  photo: 'none' | 'review' | 'shown' | 'declined';
  day: string;
};

const STATE: Record<Sent['state'], () => string> = {
  review: m.report_state_review,
  live: m.report_state_live,
  checking: m.report_state_checking,
  confirmed: m.report_state_confirmed,
  ended: m.report_state_ended,
  declined: m.report_state_declined,
};
const PHOTO: Record<Sent['photo'], (() => string) | null> = {
  none: null,
  review: m.report_photo_state_review,
  shown: m.report_photo_state_shown,
  declined: m.report_photo_state_declined,
};

/** Reports this account sent, in plain states. Only shown when signed in; only the reporter sees them. */
export function SentReports() {
  const online = useOnline();
  const [reports, setReports] = useState<Sent[] | 'signed-out' | 'error'>();
  useEffect(() => {
    if (!online) return;
    let live = true;
    fetch('/api/me/reports', { credentials: 'same-origin', cache: 'no-store' })
      .then(async (res) => {
        if (!live) return;
        if (res.status === 401 || res.status === 403) return setReports('signed-out');
        if (!res.ok) return setReports('error');
        setReports(((await res.json()) as { reports: Sent[] }).reports);
      })
      .catch(() => live && setReports('error'));
    return () => {
      live = false;
    };
  }, [online]);

  if (!online || reports === undefined || reports === 'signed-out') return null;
  return (
    <section aria-labelledby="rp-sent-title">
      <h2 id="rp-sent-title">{m.report_sent_title()}</h2>
      {reports === 'error' ? (
        <p>{m.report_sent_error()}</p>
      ) : !reports.length ? (
        <p>{m.report_sent_empty()}</p>
      ) : (
        <ul className="rp-sent">
          {reports.map((r) => {
            const ui = hazardUi(r.hazard);
            const photo = PHOTO[r.photo];
            return (
              <li key={r.id + r.day + r.hazard}>
                <Icon name={ui?.icon ?? 'report'} />
                <div>
                  <strong>{ui?.label() ?? m.route_report()}</strong>
                  <p>{STATE[r.state]()}</p>
                  {r.joined && <p>{m.report_state_joined()}</p>}
                  {photo && <p>{photo()}</p>}
                </div>
                <details data-disclosure="more">
                  <summary>{m.report_sent_more()}</summary>
                  <p>{formatLongDate(new Date(Date.parse(r.day) + 43_200_000))}</p>
                </details>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
