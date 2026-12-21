import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import { useOnline } from '../app/offline/online';
import { m } from '../i18n';
import { reportsChanged } from '../modes/store';
import { getPin } from '../offline/outbox';
import { MapCard } from '../map/MapCard';
import { Col, Page, PageGrid, Section } from '../ui/Page';
import { EmptyPage, ErrorState, LoadingRows } from '../ui/States';
import { HazardArt } from './HazardArt';
import { hazardUi } from './hazards';
import { FLAG_REASONS, PROXIMITY_M, distanceM, isHazard, type FlagReason, type PublicState } from './rules';
import { ReportSteps } from './ReportSteps';
import './report.css';

/**
 * One reported problem, read from the server (/report/:id; the map's marks link here). Says in plain words whether
 * people say it is still there, shows its photo once a person approved it, and lets someone near it answer "Still
 * there" or "Cleared" under the same rules as every vote (server/reports/votes.ts): the reporter, people far away
 * and brand-new accounts are thanked but not counted. A pin still saved on this phone opens its own page instead.
 */

type View = {
  id: string; hazard: string; lasting: boolean; state: PublicState; lon: number; lat: number; yours: boolean;
  photo: { id: string; url: string; width: number | null; height: number | null } | null;
};
type Loaded = View | { moved_to: string } | 'pin' | 'missing' | 'error';

const request: RequestInit = { credentials: 'same-origin', cache: 'no-store', redirect: 'error' };
/** The public place is snapped to a grid about 20 m wide, so allow that much before saying "too far". */
const NEAR_M = PROXIMITY_M + 25;

const STATE: Record<PublicState, (lasting: boolean) => string> = {
  reported: () => m.report_view_state_reported(),
  confirmed: (lasting) => (lasting ? m.report_view_state_checked() : m.report_view_state_still_there()),
  checking: () => m.report_view_state_checking(),
  ended: () => m.report_view_state_ended(),
};

export function Component() {
  const { id = '' } = useParams();
  return <Report key={id} id={id} />;
}

function Report({ id }: { id: string }) {
  const online = useOnline();
  const [loaded, setLoaded] = useState<Loaded>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    (async () => {
      // A pin saved on this phone keeps working under its old address (links from the walk screen).
      const pin = await getPin(id).catch(() => undefined);
      if (pin) return 'pin' as const;
      const res = await fetch('/api/reports/' + encodeURIComponent(id), request);
      if (res.status === 404) return 'missing' as const;
      if (!res.ok) return 'error' as const;
      return (await res.json()) as View | { moved_to: string };
    })()
      .catch(() => 'error' as const)
      .then((result) => live && setLoaded(result));
    return () => {
      live = false;
    };
  }, [id, attempt, online]);

  if (loaded === 'pin') return <Navigate replace to={'/report/pin/' + encodeURIComponent(id)} />;
  if (loaded && typeof loaded === 'object' && 'moved_to' in loaded) {
    return <Navigate replace to={'/report/' + encodeURIComponent(loaded.moved_to)} />;
  }
  const view = loaded && typeof loaded === 'object' ? loaded : null;
  const ui = view ? hazardUi(view.hazard) : undefined;
  const title = view ? (ui?.label() ?? m.route_report()) : loaded === 'missing' ? m.report_view_missing_title() : m.route_report();
  // The state is said once, beside the picture; the heading's line says what this page is for.
  const lead = view ? (view.state === 'ended' ? m.report_view_intro_ended() : m.report_view_intro()) : undefined;

  return (
    <Page title={title} lead={lead} back={{ to: view ? `/#17/${view.lat.toFixed(5)}/${view.lon.toFixed(5)}` : '/', label: m.report_done_map() }}>
      {loaded === undefined && <LoadingRows count={2} />}
      {loaded === 'missing' && (
        <div className="r2-card">
          <EmptyPage title={m.report_view_missing_title()} object="report" actions={
            <Link className="r2-btn r2-btn-primary" to="/">{m.report_done_map()}</Link>
          }>
            {m.report_view_missing()}
          </EmptyPage>
        </div>
      )}
      {loaded === 'error' && (
        <ErrorState title={online ? m.report_view_error() : m.queue_offline()} onRetry={() => setAttempt((n) => n + 1)} retryLabel={m.atlas_civic_retry()} />
      )}
      {view && (
        <PageGrid>
          <Col>
            <div className="r2-card rp-view-head">
              {isHazard(view.hazard) && <HazardArt hazard={view.hazard} />}
              <div>
                <p className="rp-lead">{STATE[view.state](view.lasting)}</p>
                {ui && <p className="r2-sub">{ui.hint()}</p>}
              </div>
            </div>
            {view.photo && <ReportPhoto photo={view.photo} />}
            {view.state !== 'ended' &&
              (view.yours ? <p className="rp-note">{m.report_view_yours()}</p> : <AskNearby view={view} />)}
            <details className="r2-card rp-more" data-disclosure="more">
              <summary>{m.report_view_more()}</summary>
              <p>{m.report_view_more_near()}</p>
              <p>{view.lasting ? m.report_view_more_lasting() : m.report_view_more_temporary()}</p>
              <p>{m.report_view_more_photo()}</p>
            </details>
          </Col>
          <Col>
            <Section title={m.share_report_where_title()} id="rp-where">
              <MapCard lon={view.lon} lat={view.lat} linkText={m.share_report_open_map()} />
            </Section>
            {view.state !== 'ended' && <ReportSteps />}
          </Col>
        </PageGrid>
      )}
    </Page>
  );
}

type Answer = 'idle' | 'locating' | 'sending' | 'thanks' | 'far' | 'nolocation' | 'signin' | 'failed';

/** "Is it still there?" for someone standing near it. Their position is checked here, then by the server. */
function AskNearby({ view }: { view: View }) {
  const online = useOnline();
  const [answer, setAnswer] = useState<Answer>('idle');
  const status = useRef<HTMLParagraphElement>(null);

  const send = useCallback(
    (value: 'yes' | 'no') => {
      setAnswer('locating');
      if (!('geolocation' in navigator)) return setAnswer('nolocation');
      navigator.geolocation.getCurrentPosition(
        async ({ coords }) => {
          const here = { lon: coords.longitude, lat: coords.latitude };
          if (distanceM(here, view) > NEAR_M) return setAnswer('far');
          setAnswer('sending');
          try {
            const res = await fetch('/api/reports/' + encodeURIComponent(view.id) + '/votes', {
              ...request,
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ answer: value, ...here }),
            });
            // Every counted or ignored answer gets the same thanks (the server never says which rule applied).
            if (res.ok) reportsChanged();
            setAnswer(res.ok ? 'thanks' : res.status === 401 || res.status === 403 ? 'signin' : 'failed');
          } catch {
            setAnswer('failed');
          }
        },
        () => setAnswer('nolocation'),
        // A fresh fix: the answer is about where the person stands now.
        { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 },
      );
    },
    [view],
  );

  // Move focus to the outcome, so a screen reader hears it and a keyboard user is not left on a gone button.
  useEffect(() => {
    if (answer === 'thanks') status.current?.focus();
  }, [answer]);

  if (answer === 'thanks')
    return (
      <section className="r2-card rp-ask" aria-labelledby="rp-ask-title">
        <h2 id="rp-ask-title">{m.report_view_ask_title()}</h2>
        <p ref={status} tabIndex={-1} role="status" className="rp-lead">
          {m.report_ask_thanks()}
        </p>
      </section>
    );

  const busy = answer === 'locating' || answer === 'sending';
  return (
    <section className="r2-card rp-ask" aria-labelledby="rp-ask-title">
      <h2 id="rp-ask-title">{m.report_view_ask_title()}</h2>
      <p className="rp-hint">{m.report_view_ask_hint()}</p>
      <div className="rp-answers">
        <button type="button" className="r2-btn r2-btn-secondary" disabled={busy || !online} onClick={() => send('yes')}>
          {m.report_view_still_there()}
        </button>
        <button type="button" className="r2-btn r2-btn-secondary" disabled={busy || !online} onClick={() => send('no')}>
          {m.report_view_cleared()}
        </button>
      </div>
      <div role="status" aria-live="polite">
        {busy && <p className="rp-hint">{answer === 'locating' ? m.report_view_locating() : m.atlas_civic_sending()}</p>}
        {!online && <p className="rp-hint">{m.queue_offline()}</p>}
      </div>
      {answer === 'far' && <p className="rp-note" role="alert">{m.report_view_far()}</p>}
      {answer === 'nolocation' && <p className="rp-note" role="alert">{m.report_view_no_location()}</p>}
      {answer === 'failed' && <p className="rp-note" role="alert">{m.report_ask_failed()}</p>}
      {answer === 'signin' && (
        <div className="rp-note" role="alert">
          <p>{m.report_view_signin()}</p>
          <Link className="r2-btn r2-btn-secondary" to={'/signin?next=' + encodeURIComponent('/report/' + view.id)}>
            {m.route_signin()}
          </Link>
        </div>
      )}
    </section>
  );
}

const REASON: Record<FlagReason, () => string> = {
  person: m.report_flag_person,
  private: m.report_flag_private,
  unrelated: m.report_flag_unrelated,
  offensive: m.report_flag_offensive,
};

/** The approved photo, and "Report this photo" for anyone who sees something wrong in it. */
function ReportPhoto({ photo }: { photo: NonNullable<View['photo']> }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<FlagReason>();
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');

  async function send() {
    if (!reason) return;
    setState('sending');
    const res = await fetch('/api/photos/' + encodeURIComponent(photo.id) + '/flags', {
      ...request,
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason }),
    }).catch(() => null);
    setState(res?.ok ? 'sent' : 'failed');
  }

  return (
    <figure className="r2-card rp-view-photo">
      <img src={photo.url} alt={m.report_view_photo_alt()} width={photo.width ?? undefined} height={photo.height ?? undefined} />
      <figcaption>
        {state === 'sent' ? (
          <p role="status">{m.report_flag_thanks()}</p>
        ) : !open ? (
          <button type="button" className="r2-link" onClick={() => setOpen(true)}>
            {m.report_flag_button()}
          </button>
        ) : (
          <form
            className="rp-flag"
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <fieldset>
              <legend className="rp-lead">{m.report_flag_question()}</legend>
              {FLAG_REASONS.map((r) => (
                <label key={r} className="rp-confirm">
                  <input type="radio" name="flag-reason" value={r} checked={reason === r} onChange={() => setReason(r)} />
                  <span>{REASON[r]()}</span>
                </label>
              ))}
            </fieldset>
            <div className="rp-row">
              <button type="submit" className="r2-btn r2-btn-secondary" disabled={!reason || state === 'sending'}>
                {state === 'sending' ? m.atlas_civic_sending() : m.report_flag_send()}
              </button>
              <button type="button" className="r2-link" onClick={() => setOpen(false)}>
                {m.report_flag_cancel()}
              </button>
            </div>
            {state === 'failed' && <p role="alert">{m.report_ask_failed()}</p>}
          </form>
        )}
      </figcaption>
    </figure>
  );
}
