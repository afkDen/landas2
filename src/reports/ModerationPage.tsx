import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { m } from '../i18n';
import { Civic } from '../community/Civic';
import { Icon } from '../ui/Icon';
import { hazardUi } from './hazards';
import './report.css';

type Band = 'new' | 'known' | 'trusted';
type QueuePhoto = { id: string; hazard: string; alias: string; band: Band; width?: number; height?: number };
type QueueReport = {
  id: string; hazard: string; lasting: boolean; held: boolean; lon: number; lat: number; yes: number; no: number;
  alias: string; band: Band;
};
type Queue = { photos: QueuePhoto[]; reports: QueueReport[] };

const BAND: Record<Band, () => string> = {
  new: m.console_mod_band_new,
  known: m.console_mod_band_known,
  trusted: m.console_mod_band_trusted,
};
const request: RequestInit = { credentials: 'same-origin', cache: 'no-store', redirect: 'error' };

async function decide(path: string, body: unknown): Promise<boolean> {
  const res = await fetch(path, {
    ...request, method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }).catch(() => null);
  return !!res?.ok;
}

/**
 * Moderator review (AC14, AC15; THREAT_MODEL R4, R7). Pending photos are fetched through the signed-in proxy and
 * searched for faces again on this screen; approval stays blocked while a face is found. Reporters appear only as a
 * per-report alias with a trust band.
 */
function PhotoReview({ photo, done }: { photo: QueuePhoto; done: () => void }) {
  const [url, setUrl] = useState('');
  const [faces, setFaces] = useState<number | null | undefined>();
  const [checked, setChecked] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    let objectUrl = '';
    (async () => {
      // The face search code loads while the photo downloads, not after it.
      const [res, { detectFaces }, { stillVisible }] = await Promise.all([
        fetch('/api/moderation/photos/' + encodeURIComponent(photo.id), request),
        import('./photo/detect'),
        import('./photo/covered'),
      ]);
      if (!res.ok) throw new Error('read');
      const blob = await res.blob();
      objectUrl = URL.createObjectURL(blob);
      if (live) setUrl(objectUrl);
      const bitmap = await createImageBitmap(blob);
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      canvas.getContext('2d')!.drawImage(bitmap, 0, 0);
      bitmap.close();
      const found = await detectFaces(canvas);
      // A covered face still looks face-shaped to the detector; only faces that still show block approval.
      if (live) setFaces(found === null ? null : stillVisible(canvas, found).length);
    })().catch(() => live && setFaces(null));
    return () => {
      live = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [photo.id]);

  async function act(decision: 'approve' | 'reject') {
    setBusy(true);
    setFailed(false);
    const ok = await decide('/api/moderation/photos/' + encodeURIComponent(photo.id), decision === 'approve' ? { decision, checked: true } : { decision });
    setBusy(false);
    if (ok) done();
    else setFailed(true);
  }

  const blocked = faces === undefined || (typeof faces === 'number' && faces > 0);
  const title = hazardUi(photo.hazard)?.label() ?? photo.hazard;
  return (
    <li className="rp-mod-item" data-photo-id={photo.id}>
      <h3>{title}</h3>
      <p className="rp-mod-facts">{m.console_mod_reporter({ alias: photo.alias })}</p>
      <p className="rp-mod-facts">{BAND[photo.band]()}</p>
      {url ? (
        <img src={url} alt={m.console_mod_photo_alt()} width={photo.width} height={photo.height} />
      ) : (
        <p role="status">{m.app_loading()}</p>
      )}
      <p role="status" className={typeof faces === 'number' && faces > 0 ? 'rp-error' : undefined}>
        {faces === undefined
          ? m.console_mod_faces_looking()
          : faces === null
            ? m.console_mod_faces_failed()
            : faces > 0
              ? m.console_mod_faces_found({ count: faces })
              : m.console_mod_faces_none()}
      </p>
      <label className="rp-confirm">
        <input type="checkbox" checked={checked} disabled={blocked} onChange={(e) => setChecked(e.target.checked)} />
        <span>{m.console_mod_photo_confirm()}</span>
      </label>
      {asking ? (
        <div className="rp-note" role="alert">
          <p>{m.console_mod_reject_ask()}</p>
          <div className="rp-row">
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void act('reject')}>
              {m.console_mod_reject_photo()}
            </button>
            <button type="button" className="btn btn-quiet" disabled={busy} onClick={() => setAsking(false)}>
              {m.console_mod_keep()}
            </button>
          </div>
        </div>
      ) : (
        <div className="rp-row">
          <button type="button" className="btn btn-secondary" disabled={busy || blocked || !checked} onClick={() => void act('approve')}>
            {m.console_mod_approve()}
          </button>
          <button type="button" className="btn btn-quiet" disabled={busy} onClick={() => setAsking(true)}>
            {m.console_mod_reject_photo()}
          </button>
        </div>
      )}
      {failed && <p role="alert">{m.console_mod_failed()}</p>}
    </li>
  );
}

function ReportReview({ report, done }: { report: QueueReport; done: () => void }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [asking, setAsking] = useState(false);
  async function act(decision: 'verify' | 'reject') {
    setBusy(true);
    setFailed(false);
    const ok = await decide('/api/moderation/reports/' + encodeURIComponent(report.id), { decision });
    setBusy(false);
    if (ok) done();
    else setFailed(true);
  }
  const ui = hazardUi(report.hazard);
  return (
    <li className="rp-mod-item">
      <h3 className="rp-mod-title">
        <Icon name={ui?.icon ?? 'report'} /> {ui?.label() ?? report.hazard}
      </h3>
      <p>{report.held ? m.console_mod_held() : m.console_mod_lasting()}</p>
      <p className="rp-mod-facts">{m.console_mod_reporter({ alias: report.alias })}</p>
      <p className="rp-mod-facts">{BAND[report.band]()}</p>
      <p className="rp-mod-facts">{m.console_mod_votes({ yes: String(report.yes), no: String(report.no) })}</p>
      <p className="rp-mod-facts">{m.console_mod_place({ lat: report.lat.toFixed(5), lon: report.lon.toFixed(5) })}</p>
      {asking ? (
        <div className="rp-note" role="alert">
          <p>{m.console_mod_reject_report_ask()}</p>
          <div className="rp-row">
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void act('reject')}>
              {m.console_mod_reject()}
            </button>
            <button type="button" className="btn btn-quiet" disabled={busy} onClick={() => setAsking(false)}>
              {m.console_mod_keep()}
            </button>
          </div>
        </div>
      ) : (
        <div className="rp-row">
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void act('verify')}>
            {report.held ? m.console_mod_release() : m.console_mod_verify()}
          </button>
          <button type="button" className="btn btn-quiet" disabled={busy} onClick={() => setAsking(true)}>
            {m.console_mod_reject()}
          </button>
        </div>
      )}
      {failed && <p role="alert">{m.console_mod_failed()}</p>}
    </li>
  );
}

export function Component() {
  const [queue, setQueue] = useState<Queue | 'signin' | 'denied' | 'error'>();
  const load = useCallback(() => {
    fetch('/api/moderation/queue', request)
      .then(async (res) => {
        if (res.status === 401) return setQueue('signin');
        if (res.status === 403) return setQueue('denied');
        if (!res.ok) return setQueue('error');
        setQueue((await res.json()) as Queue);
      })
      .catch(() => setQueue('error'));
  }, []);
  useEffect(load, [load]);

  const drop = (kind: 'photos' | 'reports', id: string) =>
    setQueue((q) => (q && typeof q === 'object' ? { ...q, [kind]: (q[kind] as { id: string }[]).filter((x) => x.id !== id) } : q));

  return (
    <div data-scope="console">
      <Civic title={m.console_mod_title()} intro={m.console_mod_intro()}>
        {queue === undefined && <p role="status">{m.app_loading()}</p>}
        {queue === 'signin' && (
          <>
            <p>{m.console_mod_signin()}</p>
            <Link className="btn btn-primary" to="/signin?next=%2Fmoderation">
              {m.route_signin()}
            </Link>
          </>
        )}
        {queue === 'denied' && <p>{m.console_mod_denied()}</p>}
        {queue === 'error' && (
          <div className="rp-note" role="alert">
            <p>{m.console_mod_failed()}</p>
            <button type="button" className="btn btn-secondary" onClick={load}>
              {m.console_mod_retry()}
            </button>
          </div>
        )}
        {queue && typeof queue === 'object' && (
          <>
            <section aria-labelledby="mod-photos">
              <h2 id="mod-photos">{m.console_mod_photos()}</h2>
              {queue.photos.length ? (
                <ul className="rp-sent">
                  {queue.photos.map((p) => (
                    <PhotoReview key={p.id} photo={p} done={() => drop('photos', p.id)} />
                  ))}
                </ul>
              ) : (
                <p>{m.console_mod_photos_empty()}</p>
              )}
            </section>
            <section aria-labelledby="mod-reports">
              <h2 id="mod-reports">{m.console_mod_reports()}</h2>
              {queue.reports.length ? (
                <ul className="rp-sent">
                  {queue.reports.map((r) => (
                    <ReportReview key={r.id} report={r} done={() => drop('reports', r.id)} />
                  ))}
                </ul>
              ) : (
                <p>{m.console_mod_reports_empty()}</p>
              )}
            </section>
          </>
        )}
      </Civic>
    </div>
  );
}
