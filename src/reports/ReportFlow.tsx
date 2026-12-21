import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useOnline } from '../app/offline/online';
import { m } from '../i18n';
import type { QueuedReport } from '../offline/db';
import { getPin, listOutbox, publishOutbox, sendWhenOnline, updatePin } from '../offline/outbox';
import { Icon } from '../ui/Icon';
import { HAZARD_UI, hazardUi } from './hazards';
import type { Box } from './photo/boxes';
import { isHazard, sendDeadline } from './rules';

export type Step = 'kind' | 'photo' | 'check' | 'send' | 'later' | 'done';
type Photo = { canvas: HTMLCanvasElement; faces: Box[] | null };
type Sent = { photo: 'none' | 'review' | 'failed' };

// The photo tools (canvas work and the face search) load only when a walker adds a photo.
const photoTools = () => Promise.all([import('./photo/scrub'), import('./photo/detect'), import('./photo/PhotoCheck')]);
type PhotoCheckType = Awaited<ReturnType<typeof photoTools>>[2]['PhotoCheck'];

/**
 * Finishing a pin (AC14): what is in the way, an optional photo with the required cover check, then send.
 * Each answer is saved on the phone at once, so leaving half-way loses nothing.
 */
export function ReportFlow({ pin: initial, onStep, onSent, onExpired }: {
  pin: QueuedReport;
  /** The step on screen, so the page around it can make room and name itself. */
  onStep?: (step: Step) => void;
  onSent?: () => void;
  onExpired?: () => void;
}) {
  const online = useOnline();
  const [pin, setPin] = useState(initial);
  const [step, setStep] = useState<Step>(() =>
    !isHazard(initial.hazard) ? 'kind' : initial.sendLater === 'waiting' && !navigator.onLine ? 'later' : 'send');
  const [photo, setPhoto] = useState<Photo>();
  const [Check, setCheck] = useState<PhotoCheckType>();
  const [busy, setBusy] = useState<'' | 'reading' | 'sending'>('');
  const [problem, setProblem] = useState('');
  const [signin, setSignin] = useState(initial.sendLater === 'signin');
  const [sent, setSent] = useState<Sent>();
  const [next, setNext] = useState<QueuedReport>();
  const file = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);
  // The clock moves while the page is open (a pin can pass its sending deadline here), so read it again on return and
  // every half minute.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const timer = window.setInterval(tick, 30_000);
    window.addEventListener('focus', tick);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', tick);
    };
  }, []);

  // Move focus to the new step's heading so a screen reader hears where it is (never on first load).
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    // A new step starts at its top, with the page's title in sight.
    heading.current?.focus({ preventScroll: true });
    heading.current?.closest('.r2-sheet-body, .r2-panel-body')?.scrollTo(0, 0);
  }, [step]);
  useEffect(() => onStep?.(step), [step, onStep]);

  const preview = useMemo(() => (pin.photo ? URL.createObjectURL(pin.photo) : ''), [pin.photo]);
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  async function save(patch: { hazard?: string; photo?: Blob | null }) {
    const updated = await updatePin(pin.id, patch).catch(() => null);
    if (!updated) throw new Error('save');
    setPin(updated);
    return updated;
  }

  async function choose(hazard: string) {
    setProblem('');
    try {
      await save({ hazard });
      setStep(pin.photo ? 'send' : 'photo');
    } catch {
      setProblem(m.atlas_needs_pin_error());
    }
  }

  async function picked(chosen: File | undefined) {
    if (!chosen) return;
    setBusy('reading');
    setProblem('');
    try {
      const [scrub, detect, view] = await photoTools();
      const canvas = await scrub.loadPhoto(chosen);
      const faces = await detect.detectFaces(canvas);
      setCheck(() => view.PhotoCheck);
      setPhoto({ canvas, faces });
      setStep('check');
    } catch (error) {
      const kind = (error as { kind?: string }).kind;
      setProblem(kind === 'small' ? m.report_photo_error_small() : m.report_photo_error_unreadable());
    } finally {
      setBusy('');
      if (file.current) file.current.value = '';
    }
  }

  async function finished(photoState: Sent['photo']) {
    setProblem('');
    setSent({ photo: photoState });
    const rest = (await listOutbox()).filter((p) => p.id !== pin.id && !p.publisher);
    setNext(rest.find((p) => !p.hazard) ?? rest[0]);
    setStep('done');
    onSent?.();
  }

  // A send that failed here goes out by itself when the signal returns (OfflineStatus). Say so instead of keeping the
  // old error and a button that has nothing left to send. The photo's result is not known here, so nothing is said of it.
  const resent = useEffectEvent(async () => {
    if (busy || (step !== 'send' && step !== 'later')) return;
    const left = await getPin(pin.id).catch(() => pin);
    if (!left) return finished('none');
    // Send was pressed without signal and it could not go out: back to the Send step, saying why.
    if (step === 'later') {
      setPin(left);
      if (left.sendLater === 'signin') setSignin(true);
      else setProblem(m.report_send_failed());
      setStep('send');
    }
  });
  useEffect(() => {
    const settled = () => void resent();
    window.addEventListener('landas-outbox-settled', settled);
    return () => window.removeEventListener('landas-outbox-settled', settled);
  }, []);

  async function send() {
    setBusy('sending');
    setProblem('');
    setSignin(false);
    try {
      if (!online) {
        const waiting = await sendWhenOnline(pin.id);
        if (!waiting) throw new Error('save');
        setPin(waiting);
        setStep('later');
        return;
      }
      const result = await publishOutbox([pin.id]);
      if (result.sent === 1) {
        await finished(!pin.photo ? 'none' : result.photoFailed ? 'failed' : 'review');
      } else if (result.needsSignIn) setSignin(true);
      else setProblem(online ? m.report_send_failed() : m.queue_failed());
    } catch {
      setProblem(online ? m.report_send_failed() : m.queue_failed());
    } finally {
      setBusy('');
    }
  }

  const kind = hazardUi(pin.hazard);
  const tooOld = isHazard(pin.hazard) && sendDeadline(pin.hazard, pin.createdAt) <= now;
  const stepNo = step === 'kind' ? 1 : step === 'send' ? 3 : 2;
  // Too old to send: hand over to the saved-pin view, which explains why and offers to discard it.
  const expiredNow = tooOld && step === 'send' && !busy;
  useEffect(() => {
    if (expiredNow) onExpired?.();
  }, [expiredNow, onExpired]);

  if (step === 'later')
    return (
      <div className="rp-flow rp-done">
        <h2 ref={heading} tabIndex={-1} className="rp-step-title">
          {m.share_report_later_title()}
        </h2>
        <p role="status">{m.share_report_later_body()}</p>
        <div className="rp-foot">
          <Link className="r2-btn r2-btn-primary" to="/">
            {m.report_done_map()}
          </Link>
        </div>
      </div>
    );

  if (step === 'done' && sent)
    return (
      <div className="rp-flow rp-done">
        <h2 ref={heading} tabIndex={-1} className="rp-step-title">
          {m.report_done_next_title()}
        </h2>
        <p>{m.report_done_body()}</p>
        {sent.photo === 'review' && <p>{m.report_done_photo()}</p>}
        {sent.photo === 'failed' && <p className="rp-note">{m.report_done_photo_failed()}</p>}
        <div className="rp-foot">
          {next ? (
            <Link className="r2-btn r2-btn-primary" to={'/report/pin/' + encodeURIComponent(next.id)}>
              {m.report_done_next()}
            </Link>
          ) : (
            <Link className="r2-btn r2-btn-primary" to="/">
              {m.report_done_map()}
            </Link>
          )}
        </div>
      </div>
    );

  return (
    <div className="rp-flow">
      <p className="rp-progress">{m.report_step({ step: stepNo, total: 3 })}</p>

      {step === 'kind' && (
        <fieldset className="rp-kinds">
          <legend>
            <h2 ref={heading} tabIndex={-1} className="rp-step-title">
              {m.offline_pin_legend()}
            </h2>
          </legend>
          {pin.fromWalk && <p className="rp-hint">{m.report_kind_walk()}</p>}
          {HAZARD_UI.map((h) => {
            const old = sendDeadline(h.id, pin.createdAt) <= now;
            return (
              <button
                key={h.id}
                type="button"
                className="rp-kind"
                aria-pressed={pin.hazard === h.id}
                disabled={old}
                onClick={() => void choose(h.id)}
              >
                <span className="lead"><Icon name={h.icon} variant="tint" /></span>
                <span>
                  <strong>{h.label()}</strong>
                  <small>{old ? m.report_kind_too_old() : h.hint()}</small>
                </span>
              </button>
            );
          })}
        </fieldset>
      )}

      {step === 'photo' && (
        <section className="rp-section" aria-labelledby="rp-photo-title">
          <h2 id="rp-photo-title" ref={heading} tabIndex={-1} className="rp-step-title">
            {m.report_photo_title()}
          </h2>
          <p>{m.report_photo_body()}</p>
          <input
            ref={file}
            className="rp-file"
            type="file"
            accept="image/*"
            capture="environment"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(event) => void picked(event.target.files?.[0])}
          />
          <div className="rp-foot">
            <button
              type="button"
              className="r2-btn r2-btn-primary"
              disabled={!!busy}
              onPointerEnter={() => void photoTools()}
              onFocus={() => void photoTools()}
              onClick={() => file.current?.click()}
            >
              <Icon name="camera" />
              {busy === 'reading' ? m.report_photo_reading() : m.report_photo_add()}
            </button>
            <button type="button" className="r2-link" disabled={!!busy} onClick={() => setStep('send')}>
              {m.report_photo_skip()}
            </button>
          </div>
          {busy === 'reading' && (
            <p role="status" className="rp-hint">
              {m.report_check_looking()}
            </p>
          )}
        </section>
      )}

      {step === 'check' && photo && Check && (
        <section className="rp-section" aria-labelledby="rp-check-title">
          <h2 id="rp-check-title" ref={heading} tabIndex={-1} className="rp-step-title">
            {m.report_check_title()}
          </h2>
          <Check
            photo={photo.canvas}
            faces={photo.faces}
            onUse={async (blob) => {
              await save({ photo: blob });
              setPhoto(undefined);
              setStep('send');
            }}
            onDrop={() => {
              setPhoto(undefined);
              setStep('send');
            }}
          />
        </section>
      )}

      {step === 'send' && kind && (
        <section className="rp-section" aria-labelledby="rp-send-title">
          <h2 id="rp-send-title" ref={heading} tabIndex={-1} className="rp-step-title">
            {m.report_send_title()}
          </h2>
          <div className="rp-summary">
            <Icon name={kind.icon} size={32} />
            <div>
              <p className="rp-lead">{kind.label()}</p>
              <p>{m.report_send_where()}</p>
            </div>
            <button type="button" className="r2-link" onClick={() => setStep('kind')} disabled={!!busy}>
              {m.report_send_change()}
            </button>
          </div>
          {preview ? (
            <figure className="rp-thumb">
              <img src={preview} alt={m.report_send_photo_alt()} width={320} height={224} />
              <button
                type="button"
                className="r2-link"
                disabled={!!busy}
                onClick={() => void save({ photo: null }).catch(() => setProblem(m.atlas_needs_pin_error()))}
              >
                {m.report_send_photo_remove()}
              </button>
            </figure>
          ) : (
            <button type="button" className="r2-btn r2-btn-secondary" disabled={!!busy} onClick={() => setStep('photo')}>
              <Icon name="camera" />
              {m.report_photo_add()}
            </button>
          )}
          <details className="rp-more" data-disclosure="more">
            <summary>{m.report_send_more()}</summary>
            <p>{m.report_send_more_public()}</p>
            <p>{m.report_send_more_photo()}</p>
            <p>{m.queue_time()}</p>
          </details>
          {tooOld && <p className="rp-note" role="alert">{m.queue_expired()}</p>}
          {!online && <p className="rp-note" role="status">{m.share_report_later_note()}</p>}
          {signin && (
            <div className="rp-note" role="alert">
              <p>{m.share_report_later_signin()}</p>
              <Link className="r2-btn r2-btn-secondary" to={'/signin?next=' + encodeURIComponent('/report/pin/' + pin.id)}>
                {m.route_signin()}
              </Link>
            </div>
          )}
          <div className="rp-foot">
            <button
              type="button"
              className="r2-btn r2-btn-primary"
              disabled={tooOld || !!busy}
              onClick={() => void send()}
            >
              {busy === 'sending' ? m.atlas_civic_sending() : m.report_send_button()}
            </button>
          </div>
        </section>
      )}

      {problem && (
        <p className="rp-error" role="alert">
          {problem}
        </p>
      )}
    </div>
  );
}
