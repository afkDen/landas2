import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Disclosure } from '../account/Disclosure';
import { saveFile } from '../account/download';
import { ApiError } from '../account/api';
import { m } from '../i18n';
import { Icon } from '../ui/Icon';
import { Turtle } from '../ui/Turtle';
import { DONE } from './agree';
import { countsOf, getMapathon, getResults, leftToCheck, nextTask, type Mapathon } from './api';
import { AreaSketch, type SketchLine } from './AreaSketch';
import { Civic, Path } from './Civic';
import { questionsFor } from './questions';
import { getCheck, saveDraft } from './queue';
import { streetsIn } from './streets';
import type { StreetTask } from './split';
import { useWaitingChecks } from './useChecks';
import '../account/account.css';
import './community.css';

type Load = { s: 'loading' } | { s: 'missing' } | { s: 'error' } | { s: 'ready'; mp: Mapathon };

/**
 * One mapathon (SPEC AC18). Volunteers see the area, how many streets still need a person and one action:
 * "Check a street". The organiser also sees the four numbers they act on, each explained, and the map-editor files.
 */
export function Component() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [load, setLoad] = useState<Load>({ s: 'loading' });
  const [streets, setStreets] = useState<StreetTask[] | null>(null);
  const [starting, setStarting] = useState(false);
  const { last } = useWaitingChecks();

  const fetchIt = useCallback(() => {
    getMapathon(id).then(
      (mp) => setLoad({ s: 'ready', mp }),
      (err) => setLoad({ s: err instanceof ApiError && err.status === 404 ? 'missing' : 'error' }),
    );
  }, [id]);
  useEffect(fetchIt, [fetchIt, last]);

  const mp = load.s === 'ready' ? load.mp : null;
  useEffect(() => {
    if (!mp) return;
    const c = new AbortController();
    streetsIn(mp.bbox, c.signal).then(setStreets, () => setStreets([]));
    return () => c.abort();
  }, [mp]);

  const lines = useMemo<SketchLine[]>(() => {
    if (!mp || !streets) return [];
    const byKey = new Map(streets.map((s) => [s.key, s]));
    return mp.tasks.flatMap((t) => {
      const s = byKey.get(t.key);
      if (!s) return [];
      return [{ key: t.key, line: s.line, state: t.mine ? 'mine' : DONE.has(t.status) ? 'done' : 'todo' } as SketchLine];
    });
  }, [mp, streets]);

  if (load.s === 'loading')
    return (
      <Civic title={m.community_title()} intro={m.community_mapathon_loading_streets()}>
        <p className="cm-busy" aria-live="polite">
          <span className="cm-spinner" aria-hidden="true" />
          {m.community_loading()}
        </p>
      </Civic>
    );
  if (load.s !== 'ready')
    return (
      <Civic
        title={m.community_title()}
        intro={load.s === 'missing' ? m.community_mapathon_missing() : m.community_error()}
        note={<Turtle state="empty" size={128} />}
      >
        {load.s === 'error' && (
          <button type="button" className="btn btn-secondary" onClick={fetchIt}>
            {m.community_retry_button()}
          </button>
        )}
        <Path to="/community" icon="back">
          {m.community_mapathon_back_link()}
        </Path>
      </Civic>
    );

  const { mp: data } = load;
  const counts = countsOf(data.tasks);
  const left = leftToCheck(counts);
  const next = nextTask(data.tasks);

  async function start() {
    if (!next) return;
    setStarting(true);
    // Keep the street on the phone first, so the checklist opens even if the signal drops on the way.
    const street = streets?.find((s) => s.key === next.key);
    try {
      if (street && !(await getCheck(next.id))) {
        await saveDraft({
          taskId: next.id, mapathonId: data.id, mapathonName: data.name, clientId: crypto.randomUUID(),
          street: { name: street.name, kind: street.kind, lengthM: street.lengthM, line: street.line, questions: questionsFor(street.kind) },
          answers: {}, step: -1, state: 'draft', updatedAt: Date.now(),
        });
      }
    } catch {
      /* no storage: the checklist loads the street itself */
    }
    navigate(`/audit/${next.id}?m=${data.id}`);
  }

  let action;
  if (data.ended) action = <p className="cm-lead">{m.community_mapathon_ended()}</p>;
  else if (!data.signedIn)
    action = (
      <>
        <p className="cm-quiet">{m.community_mapathon_signin_body()}</p>
        <Link className="btn btn-primary" to={`/signin?next=${encodeURIComponent(`/mapathon/${data.id}`)}`}>
          {m.community_mapathon_signin_button()}
        </Link>
      </>
    );
  else if (next)
    action = (
      <button type="button" className="btn btn-primary" onClick={start} disabled={starting}>
        <Icon name="navigate" />
        {m.community_mapathon_start_button()}
      </button>
    );
  else action = <p className="cm-lead">{left ? m.community_mapathon_all_mine() : m.community_mapathon_done()}</p>;

  return (
    <Civic
      className="community"
      title={data.name}
      intro={m.community_mapathon_intro()}
      note={
        <>
          <Turtle state={left ? 'explaining' : 'success'} size={128} />
          <p>{m.community_tip()}</p>
        </>
      }
    >
      <figure className="cm-figure">
        {streets ? (
          <AreaSketch bbox={data.bbox} lines={lines} label={m.community_mapathon_sketch_aria()} />
        ) : (
          <p className="cm-busy cm-sketch-wait">
            <span className="cm-spinner" aria-hidden="true" />
            {m.community_mapathon_loading_streets()}
          </p>
        )}
        <figcaption className="cm-key">
          <span><i className="cm-key-done" aria-hidden="true" />{m.community_mapathon_key_done()}</span>
          <span><i className="cm-key-todo" aria-hidden="true" />{m.community_mapathon_key_todo()}</span>
          {data.tasks.some((t) => t.mine) && <span><i className="cm-key-mine" aria-hidden="true" />{m.community_mapathon_key_yours()}</span>}
        </figcaption>
      </figure>

      <p className="cm-lead" aria-live="polite">
        {left > 0 ? m.community_mapathon_left({ count: left }) : m.community_mapathon_done()}
      </p>
      {action}

      <Disclosure label={m.community_mapathon_more_how()}>
        <p>{m.community_mapathon_more_body1()}</p>
        <p>{m.community_mapathon_more_body2()}</p>
        <p>{m.community_mapathon_more_body3()}</p>
      </Disclosure>

      {data.organiser && <Organiser mp={data} counts={counts} streets={streets} />}

      <Path to="/community" icon="back">
        {m.community_mapathon_back_link()}
      </Path>
    </Civic>
  );
}

type Exported = { s: 'idle' } | { s: 'busy' } | { s: 'error' } | { s: 'done'; fixes: number; places: number };

/** The organiser's part: numbers they act on, a link to share, and the map-editor files (SPEC AC19). */
function Organiser({ mp, counts, streets }: { mp: Mapathon; counts: ReturnType<typeof countsOf>; streets: StreetTask[] | null }) {
  const [copied, setCopied] = useState(false);
  const [exported, setExported] = useState<Exported>({ s: 'idle' });

  const rows = [
    { n: counts.agreed + counts.resolved, label: m.console_mapathon_done_label(), help: m.console_mapathon_done_help() },
    { n: counts.one, label: m.console_mapathon_one_label(), help: m.console_mapathon_one_help() },
    { n: counts.disputed, label: m.console_mapathon_disputed_label(), help: m.console_mapathon_disputed_help() },
    { n: counts.open, label: m.console_mapathon_open_label(), help: m.console_mapathon_open_help() },
  ];

  async function download(which: 'fixes' | 'places') {
    setExported({ s: 'busy' });
    try {
      const [{ buildExport, toNdjson }, results] = await Promise.all([import('./export'), getResults(mp.id)]);
      const files = buildExport(mp.name, streets ?? (await streetsIn(mp.bbox)), results.tasks);
      setExported({ s: 'done', fixes: files.tagFix.length, places: files.review.length });
      const list = which === 'fixes' ? files.tagFix : files.review;
      if (!list.length) return;
      const slug = mp.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'mapathon';
      saveFile(`${slug}-${which === 'fixes' ? 'suggested-fixes' : 'places-to-look-at'}.geojson`, toNdjson(list), 'application/geo+json');
    } catch {
      setExported({ s: 'error' });
    }
  }

  return (
    <section className="cm-organiser" data-scope="console" aria-labelledby="cm-org-title">
      <h2 id="cm-org-title">{m.console_mapathon_title()}</h2>
      <p className="cm-quiet">{m.console_mapathon_counts_body()}</p>
      <dl className="cm-counts">
        {rows.map((r) => (
          <div key={r.label}>
            <dt>{r.label}</dt>
            <dd>
              <span className="cm-num">{r.n}</span>
              <small>{r.help}</small>
            </dd>
          </div>
        ))}
      </dl>
      <button
        type="button"
        className="btn btn-secondary"
        onClick={() => {
          void navigator.clipboard?.writeText(location.href).then(() => setCopied(true), () => setCopied(false));
        }}
      >
        <Icon name="share" />
        {m.console_mapathon_share_button()}
      </button>
      <p role="status" className="cm-status">{copied ? m.console_mapathon_share_done() : ''}</p>

      <h3>{m.console_mapathon_export_title()}</h3>
      <p>{m.console_mapathon_export_body()}</p>
      <p className="cm-quiet">{m.console_mapathon_export_never()}</p>
      <div className="cm-export">
        <div>
          <button type="button" className="btn btn-secondary" onClick={() => download('fixes')} disabled={exported.s === 'busy'}>
            <Icon name="download" />
            {m.console_mapathon_export_fixes_button()}
          </button>
          <small>{m.console_mapathon_export_fixes_help()}</small>
        </div>
        <div>
          <button type="button" className="btn btn-secondary" onClick={() => download('places')} disabled={exported.s === 'busy'}>
            <Icon name="download" />
            {m.console_mapathon_export_places_button()}
          </button>
          <small>{m.console_mapathon_export_places_help()}</small>
        </div>
      </div>
      <p role="status" className="cm-status">
        {exported.s === 'busy'
          ? m.console_mapathon_export_busy()
          : exported.s === 'error'
            ? m.console_mapathon_export_error()
            : exported.s === 'done'
              ? exported.fixes + exported.places
                ? m.console_mapathon_export_counts({ fixes: exported.fixes, places: exported.places })
                : m.console_mapathon_export_none()
              : ''}
      </p>
      <Disclosure label={m.console_mapathon_export_more()}>
        <p>{m.console_mapathon_export_more_body()}</p>
      </Disclosure>
    </section>
  );
}
