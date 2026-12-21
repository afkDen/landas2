import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useOnline } from '../app/offline/online';
import { m } from '../i18n';
import { formatLongDate } from '../i18n/format';
import { Icon } from '../ui/Icon';
import { Notice, Rows } from '../ui/Page';
import { hazardUi } from './hazards';
import { ReportMessages } from './ReportMessages';

type Sent = {
  id: string;
  hazard: string;
  state: 'review' | 'live' | 'checking' | 'confirmed' | 'ended' | 'declined';
  joined: boolean;
  photo: 'none' | 'review' | 'shown' | 'declined';
  day: string;
  /** Its state changed since this list was last shown. */
  changed?: boolean;
};

/** States anyone can open the public page for (the report is on the map). */
const PUBLIC: ReadonlySet<Sent['state']> = new Set(['live', 'checking', 'confirmed']);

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
        const list = ((await res.json()) as { reports: Sent[] }).reports;
        setReports(list);
        // The markers stay on screen for this visit; the next visit shows only newer changes.
        if (list.some((r) => r.changed)) {
          void fetch('/api/me/reports/seen', {
            method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: '{}',
          }).catch(() => undefined);
        }
      })
      .catch(() => live && setReports('error'));
    return () => {
      live = false;
    };
  }, [online]);

  if (!online || reports === undefined) return null;
  return (
    <section className="r2-section" aria-labelledby="rp-sent-title">
      <h2 id="rp-sent-title" className="r2-section-title">{m.report_sent_title()}</h2>
      {reports === 'signed-out' ? (
        <Rows rows={[{ key: 'in', icon: 'you', title: m.route_signin(), sub: m.share_reports_signin(), to: '/signin?next=%2Fme%2Freports' }]} />
      ) : reports === 'error' ? (
        <Notice title={m.report_sent_error()} />
      ) : !reports.length ? (
        <p className="r2-card r2-card-pad r2-sub">{m.report_sent_empty()}</p>
      ) : (
        <ul className="r2-card rp-sent">
          {reports.map((r) => {
            const ui = hazardUi(r.hazard);
            const photo = PHOTO[r.photo];
            return (
              <li key={r.id + r.day + r.hazard}>
                <span className="lead"><Icon name={ui?.icon ?? 'report'} variant="tint" /></span>
                <div>
                  <strong className="rp-sent-name">
                    {PUBLIC.has(r.state) ? (
                      <Link to={'/report/' + encodeURIComponent(r.id)}>{ui?.label() ?? m.route_report()}</Link>
                    ) : (
                      (ui?.label() ?? m.route_report())
                    )}
                    {r.changed && <span className="rp-updated">{m.report_sent_updated()}</span>}
                  </strong>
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
      {Array.isArray(reports) && reports.length > 0 && <ReportMessages />}
    </section>
  );
}
