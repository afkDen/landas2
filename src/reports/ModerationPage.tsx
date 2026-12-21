import { useCallback, useEffect, useId, useState } from 'react';
import { Link } from 'react-router';
import { m } from '../i18n';
import { reportsChanged } from '../modes/store';
import { MapCard } from '../map/MapCard';
import { useStreetNames } from '../places/walk-times';
import { Icon } from '../ui/Icon';
import { Page, PageGrid } from '../ui/Page';
import { LoadingRows } from '../ui/States';
import { hazardUi } from './hazards';
import type { FlagReason } from './rules';
import './report.css';

type Band = 'new' | 'known' | 'trusted';
type QueuePhoto = { id: string; hazard: string; alias: string; band: Band; width?: number; height?: number };
type QueueReport = {
  id: string; hazard: string; lasting: boolean; held: boolean; lon: number; lat: number; yes: number; no: number;
  alias: string; band: Band;
};
type PairSide = { id: string; alias: string; band: Band; confirmed: boolean; held: boolean; yes: number; photo: boolean };
type Pair = { hazard: string; lasting: boolean; apart: number; a: PairSide; b: PairSide };
type Flagged = {
  id: string; hazard: string; url: string; width: number | null; height: number | null; hidden: boolean; people: number;
  reasons: FlagReason[];
};
type Queue = { photos: QueuePhoto[]; reports: QueueReport[]; pairs: Pair[]; flagged: Flagged[] };

const BAND: Record<Band, () => string> = {
  new: m.console_mod_band_new,
  known: m.console_mod_band_known,
  trusted: m.console_mod_band_trusted,
};
const NO_REPORTS: QueueReport[] = [];
const request: RequestInit = { credentials: 'same-origin', cache: 'no-store', redirect: 'error' };

async function decide(path: string, body: unknown): Promise<boolean> {
  const res = await fetch(path, {
    ...request, method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }).catch(() => null);
  if (res?.ok) reportsChanged();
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
            <button type="button" className="r2-btn r2-btn-secondary" disabled={busy} onClick={() => void act('reject')}>
              {m.console_mod_reject_photo()}
            </button>
            <button type="button" className="r2-link" disabled={busy} onClick={() => setAsking(false)}>
              {m.console_mod_keep()}
            </button>
          </div>
        </div>
      ) : (
        <div className="rp-row">
          <button type="button" className="r2-btn r2-btn-secondary" disabled={busy || blocked || !checked} onClick={() => void act('approve')}>
            {m.console_mod_approve()}
          </button>
          <button type="button" className="r2-link" disabled={busy} onClick={() => setAsking(true)}>
            {m.console_mod_reject_photo()}
          </button>
        </div>
      )}
      {failed && <p role="alert">{m.console_mod_failed()}</p>}
    </li>
  );
}

/** What people nearby answered, as a sentence. */
function answers(yes: number, no: number): string {
  if (!yes && !no) return m.console_mod_answers_none();
  return [yes > 0 && m.console_mod_answers_yes({ count: yes }), no > 0 && m.console_mod_answers_no({ count: no })].filter(Boolean).join(' ');
}

function ReportReview({ report, street, map, showMap, done }: {
  report: QueueReport;
  /** The street it is on or beside; null where none has a name, undefined while looking. */
  street: string | null | undefined;
  /** Its place on the map is open. One at a time: each map is a real one. */
  map: boolean;
  showMap: (on: boolean) => void;
  done: () => void;
}) {
  const mapId = useId();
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
      <div className="rp-mod-place">
        <p role="status">
          <Icon name="place" />
          {street ? m.console_mod_near({ street }) : street === null ? m.console_mod_near_unnamed() : m.console_mod_near_finding()}
        </p>
        <button type="button" className="r2-link" aria-expanded={map} aria-controls={map ? mapId : undefined} onClick={() => showMap(!map)}>
          {map ? m.console_mod_map_hide() : m.console_mod_map_show()}
        </button>
      </div>
      {map && <div id={mapId} className="rp-mod-map"><MapCard lon={report.lon} lat={report.lat} linkText={m.share_report_open_map()} /></div>}
      <p>{report.held ? m.console_mod_held() : m.console_mod_lasting()}</p>
      <p className="rp-mod-facts">{answers(report.yes, report.no)}</p>
      <p className="rp-mod-facts">{m.console_mod_reporter({ alias: report.alias })}</p>
      <p className="rp-mod-facts">{BAND[report.band]()}</p>
      {asking ? (
        <div className="rp-note" role="alert">
          <p>{m.console_mod_reject_report_ask()}</p>
          <div className="rp-row">
            <button type="button" className="r2-btn r2-btn-secondary" disabled={busy} onClick={() => void act('reject')}>
              {m.console_mod_reject()}
            </button>
            <button type="button" className="r2-link" disabled={busy} onClick={() => setAsking(false)}>
              {m.console_mod_keep()}
            </button>
          </div>
        </div>
      ) : (
        <div className="rp-row">
          <button type="button" className="r2-btn r2-btn-secondary" disabled={busy} onClick={() => void act('verify')}>
            {report.held ? m.console_mod_release() : m.console_mod_verify()}
          </button>
          <button type="button" className="r2-link" disabled={busy} onClick={() => setAsking(true)}>
            {m.console_mod_reject()}
          </button>
        </div>
      )}
      {failed && <p role="alert">{m.console_mod_failed()}</p>}
    </li>
  );
}

function Side({ label, side }: { label: string; side: PairSide }) {
  return (
    <div className="rp-mod-side">
      <strong>{label}</strong>
      <p className="rp-mod-facts">{m.console_mod_reporter({ alias: side.alias })}</p>
      <p className="rp-mod-facts">{BAND[side.band]()}</p>
      <p className="rp-mod-facts">
        {side.held ? m.console_mod_held_short() : side.confirmed ? m.console_mod_pair_confirmed() : m.console_mod_pair_unconfirmed()}
      </p>
      <p className="rp-mod-facts">{answers(side.yes, 0)}</p>
      {side.photo && <p className="rp-mod-facts">{m.console_mod_pair_photo()}</p>}
    </div>
  );
}

const SIDES = ['a', 'b'] as const;

/** Two live reports of one kind close together: the moderator picks the one to keep and merges the other into it. */
function PairReview({ pair, done }: { pair: Pair; done: () => void }) {
  // Suggest keeping the report more people have confirmed; the moderator decides.
  const [keep, setKeep] = useState<'a' | 'b'>(pair.b.yes > pair.a.yes || (pair.b.confirmed && !pair.a.confirmed) ? 'b' : 'a');
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const ui = hazardUi(pair.hazard);
  const name = (k: 'a' | 'b') => (k === 'a' ? m.console_mod_pair_a() : m.console_mod_pair_b());
  const other = keep === 'a' ? 'b' : 'a';

  async function merge() {
    setBusy(true);
    setFailed(false);
    const ok = await decide('/api/moderation/reports/' + encodeURIComponent(pair[other].id) + '/merge', { into: pair[keep].id });
    setBusy(false);
    if (ok) done();
    else setFailed(true);
  }

  return (
    <li className="rp-mod-item" data-pair={pair.a.id + ' ' + pair.b.id}>
      <h3 className="rp-mod-title">
        <Icon name={ui?.icon ?? 'report'} /> {ui?.label() ?? pair.hazard}
      </h3>
      <p>{m.console_mod_pair_apart({ meters: String(pair.apart) })}</p>
      <div className="rp-mod-pair">
        <Side label={name('a')} side={pair.a} />
        <Side label={name('b')} side={pair.b} />
      </div>
      <fieldset className="rp-mod-keep">
        <legend>{m.console_mod_pair_keep_question()}</legend>
        {SIDES.map((k) => (
          <label key={k} className="rp-confirm">
            <input type="radio" name={'keep-' + pair.a.id} checked={keep === k} disabled={busy} onChange={() => setKeep(k)} />
            <span>{m.console_mod_pair_keep({ report: name(k) })}</span>
          </label>
        ))}
      </fieldset>
      {asking ? (
        <div className="rp-note" role="alert">
          <p>{m.console_mod_pair_ask({ from: name(other), into: name(keep) })}</p>
          <div className="rp-row">
            <button type="button" className="r2-btn r2-btn-secondary" disabled={busy} onClick={() => void merge()}>
              {m.console_mod_pair_merge()}
            </button>
            <button type="button" className="r2-link" disabled={busy} onClick={() => setAsking(false)}>
              {m.console_mod_pair_cancel()}
            </button>
          </div>
        </div>
      ) : (
        <div className="rp-row">
          <button type="button" className="r2-btn r2-btn-secondary" disabled={busy} onClick={() => setAsking(true)}>
            {m.console_mod_pair_merge()}
          </button>
        </div>
      )}
      <details className="rp-more" data-disclosure="more">
        <summary>{m.console_mod_pair_how()}</summary>
        <p>{m.console_mod_pair_how_body()}</p>
      </details>
      {failed && <p role="alert">{m.console_mod_failed()}</p>}
    </li>
  );
}

const FLAG_REASON: Record<FlagReason, () => string> = {
  person: m.console_mod_flag_person,
  private: m.console_mod_flag_private,
  unrelated: m.console_mod_flag_unrelated,
  offensive: m.console_mod_flag_offensive,
};

/** A public photo people flagged: keep showing it, or take it down. */
function FlaggedReview({ photo, done }: { photo: Flagged; done: () => void }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function act(decision: 'keep' | 'remove') {
    setBusy(true);
    setFailed(false);
    const ok = await decide('/api/moderation/photos/' + encodeURIComponent(photo.id) + '/flags', { decision });
    setBusy(false);
    if (ok) done();
    else setFailed(true);
  }
  return (
    <li className="rp-mod-item" data-flagged-id={photo.id}>
      <h3>{hazardUi(photo.hazard)?.label() ?? photo.hazard}</h3>
      <img src={photo.url} alt={m.console_mod_photo_alt()} width={photo.width ?? undefined} height={photo.height ?? undefined} />
      <p>{photo.hidden ? m.console_mod_flag_hidden() : m.console_mod_flag_showing()}</p>
      <p className="rp-mod-facts">{m.console_mod_flag_people({ count: String(photo.people) })}</p>
      <ul className="rp-mod-reasons">
        {photo.reasons.map((r) => (
          <li key={r}>{FLAG_REASON[r]()}</li>
        ))}
      </ul>
      {asking ? (
        <div className="rp-note" role="alert">
          <p>{m.console_mod_flag_remove_ask()}</p>
          <div className="rp-row">
            <button type="button" className="r2-btn r2-btn-secondary" disabled={busy} onClick={() => void act('remove')}>
              {m.console_mod_flag_remove()}
            </button>
            <button type="button" className="r2-link" disabled={busy} onClick={() => setAsking(false)}>
              {m.console_mod_keep()}
            </button>
          </div>
        </div>
      ) : (
        <div className="rp-row">
          <button type="button" className="r2-btn r2-btn-secondary" disabled={busy} onClick={() => void act('keep')}>
            {m.console_mod_flag_keep()}
          </button>
          <button type="button" className="r2-link" disabled={busy} onClick={() => setAsking(true)}>
            {m.console_mod_flag_remove()}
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
  const streets = useStreetNames(queue && typeof queue === 'object' ? queue.reports : NO_REPORTS);
  const [mapOf, setMapOf] = useState<string | null>(null);

  const drop = (kind: 'photos' | 'reports' | 'flagged', id: string) =>
    setQueue((q) => (q && typeof q === 'object' ? { ...q, [kind]: (q[kind] as { id: string }[]).filter((x) => x.id !== id) } : q));
  // A merge changes which reports are left: read the queue again.
  const merged = () => load();

  return (
    <div data-scope="console">
      <Page title={m.console_mod_title()} lead={m.console_mod_intro()} back={{ to: '/console', label: m.console_mod_back() }}>
        {queue === undefined && <LoadingRows />}
        {queue === 'signin' && (
          <div className="r2-card r2-card-pad rp-mod-signin">
            <p>{m.console_mod_signin()}</p>
            <Link className="r2-btn r2-btn-primary" to="/signin?next=%2Fmoderation">
              {m.route_signin()}
            </Link>
          </div>
        )}
        {queue === 'denied' && <p>{m.console_mod_denied()}</p>}
        {queue === 'error' && (
          <div className="rp-note" role="alert">
            <p>{m.console_mod_failed()}</p>
            <button type="button" className="r2-btn r2-btn-secondary" onClick={load}>
              {m.console_mod_retry()}
            </button>
          </div>
        )}
        {queue && typeof queue === 'object' && (
          <PageGrid>
            <section className="r2-section" aria-labelledby="mod-photos">
              <h2 id="mod-photos" className="r2-section-title">{m.console_mod_photos()}</h2>
              {queue.photos.length ? (
                <ul className="r2-card rp-sent">
                  {queue.photos.map((p) => (
                    <PhotoReview key={p.id} photo={p} done={() => drop('photos', p.id)} />
                  ))}
                </ul>
              ) : (
                <p className="r2-card r2-card-pad r2-sub">{m.console_mod_photos_empty()}</p>
              )}
            </section>
            <section className="r2-section" aria-labelledby="mod-reports">
              <h2 id="mod-reports" className="r2-section-title">{m.console_mod_reports()}</h2>
              {queue.reports.length ? (
                <ul className="r2-card rp-sent">
                  {queue.reports.map((r) => (
                    <ReportReview
                      key={r.id}
                      report={r}
                      street={streets.get(r.id)}
                      map={mapOf === r.id}
                      showMap={(on) => setMapOf(on ? r.id : null)}
                      done={() => drop('reports', r.id)}
                    />
                  ))}
                </ul>
              ) : (
                <p className="r2-card r2-card-pad r2-sub">{m.console_mod_reports_empty()}</p>
              )}
            </section>
            <section className="r2-section" aria-labelledby="mod-pairs">
              <h2 id="mod-pairs" className="r2-section-title">{m.console_mod_pairs()}</h2>
              {queue.pairs.length ? (
                <ul className="r2-card rp-sent">
                  {queue.pairs.map((p) => (
                    <PairReview key={p.a.id + p.b.id} pair={p} done={merged} />
                  ))}
                </ul>
              ) : (
                <p className="r2-card r2-card-pad r2-sub">{m.console_mod_pairs_empty()}</p>
              )}
            </section>
            <section className="r2-section" aria-labelledby="mod-flagged">
              <h2 id="mod-flagged" className="r2-section-title">{m.console_mod_flagged()}</h2>
              {queue.flagged.length ? (
                <ul className="r2-card rp-sent">
                  {queue.flagged.map((f) => (
                    <FlaggedReview key={f.id} photo={f} done={() => drop('flagged', f.id)} />
                  ))}
                </ul>
              ) : (
                <p className="r2-card r2-card-pad r2-sub">{m.console_mod_flagged_empty()}</p>
              )}
            </section>
          </PageGrid>
        )}
      </Page>
    </div>
  );
}
