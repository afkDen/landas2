import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Disclosure } from '../account/Disclosure';
import { saveFile } from '../account/download';
import { ApiError } from '../account/api';
import { m } from '../i18n';
import { formatDayMonth } from '../i18n/format';
import { MapTask } from '../reports/MapTask';
import { Icon } from '../ui/Icon';
import { Notice, Page, Rows, Section } from '../ui/Page';
import { EmptyPage, ErrorState, LoadingRows } from '../ui/States';
import { DONE } from './agree';
import { countsOf, getMapathon, getResults, leftToCheck, nextTask, type Mapathon, type TaskRow } from './api';
import { HowRows, StartedStreets } from './Mapathons';
import { questionsFor } from './questions';
import { getCheck, saveDraft } from './queue';
import { streetsIn } from './streets';
import { StreetsKey, StreetsMap, type StreetLine } from './StreetsMap';
import type { StreetTask } from './split';
import { useWaitingChecks } from './useChecks';
import './community.css';

type Load = { s: 'loading' } | { s: 'missing' } | { s: 'error' } | { s: 'ready'; mp: Mapathon };
type Todo = { task: TaskRow; street: StreetTask };

/** How many streets the list shows before "Show all streets". */
const SHOWN = 5;

/**
 * One mapathon (SPEC AC18): its streets on the map, how far along it is in words, and one action, "Check a street".
 * A volunteer can take the next street or pick one on the map or in the list. The organiser also sees the four numbers
 * they act on, each explained, and the map-editor files.
 */
export function Component() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [load, setLoad] = useState<Load>({ s: 'loading' });
  const [streets, setStreets] = useState<StreetTask[] | null>(null);
  const [noStreets, setNoStreets] = useState(false);
  const [asks, setAsks] = useState(0);
  const [starting, setStarting] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [all, setAll] = useState(false);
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
    let live = true;
    streetsIn(mp.bbox).then((s) => live && setStreets(s), () => live && setNoStreets(true));
    return () => {
      live = false;
    };
  }, [mp, asks]);

  const byKey = useMemo(() => new Map((streets ?? []).map((s) => [s.key, s])), [streets]);
  const lines = useMemo<StreetLine[]>(() => (mp?.tasks ?? []).flatMap((t) => {
    const s = byKey.get(t.key);
    return s ? [{ key: t.key, line: s.line, state: t.mine ? 'mine' as const : DONE.has(t.status) ? 'done' as const : 'todo' as const }] : [];
  }), [mp, byKey]);
  // Streets waiting for a second person come first, so pairs finish; named streets before walkways with no name.
  const todo = useMemo<Todo[]>(() => (mp?.tasks ?? []).flatMap((task) => {
    const street = byKey.get(task.key);
    return street && !task.mine && (task.status === 'one' || task.status === 'open') ? [{ task, street }] : [];
  }).sort((a, b) =>
    Number(b.task.status === 'one') - Number(a.task.status === 'one')
    || Number(!!b.street.name) - Number(!!a.street.name)
    || (a.street.name ?? '').localeCompare(b.street.name ?? '')), [mp, byKey]);

  if (load.s === 'loading')
    return (
      <Page title={m.civic_mapathons()} back={{ to: '/community', label: m.community_mapathon_back_link() }}>
        <LoadingRows count={3} label={m.community_loading()} />
      </Page>
    );
  if (load.s !== 'ready')
    return (
      <Page title={m.civic_mapathons()} back={{ to: '/community', label: m.community_mapathon_back_link() }}>
        {load.s === 'error' ? (
          <>
            <ErrorState title={m.community_error()} onRetry={fetchIt} />
            <StartedStreets />
          </>
        ) : (
          <EmptyPage title={m.community_mapathon_missing()} object="mapathon" actions={
            <Link className="r2-btn r2-btn-primary" to="/community">{m.console_new_see()}</Link>
          } />
        )}
      </Page>
    );

  const { mp: data } = load;
  const counts = countsOf(data.tasks);
  const left = leftToCheck(counts);
  const next = nextTask(data.tasks);
  const open = !data.ended && data.signedIn && !!next;
  const choice = todo.find((t) => t.task.key === picked);
  const target = choice?.task ?? todo[0]?.task ?? next;

  async function start() {
    if (!target) return;
    setStarting(true);
    // Keep the street on the phone first, so the checklist opens even if the signal drops on the way.
    const street = byKey.get(target.key);
    try {
      if (street && !(await getCheck(target.id))) {
        await saveDraft({
          taskId: target.id, mapathonId: data.id, mapathonName: data.name, clientId: crypto.randomUUID(),
          street: { name: street.name, kind: street.kind, lengthM: street.lengthM, line: street.line, questions: questionsFor(street.kind) },
          answers: {}, step: -1, state: 'draft', updatedAt: Date.now(),
        });
      }
    } catch {
      /* no storage: the checklist loads the street itself */
    }
    void navigate(`/audit/${target.id}?m=${data.id}`);
  }

  const foot = open ? (
    <button type="button" className="r2-btn r2-btn-primary" onClick={() => void start()} disabled={starting}>
      <Icon name="navigate" />
      {choice ? m.civic_check_this() : m.community_mapathon_start_button()}
    </button>
  ) : !data.ended && !data.signedIn && left > 0 ? (
    <Link className="r2-btn r2-btn-primary" to={`/signin?next=${encodeURIComponent(`/mapathon/${data.id}`)}`}>{m.community_mapathon_signin_button()}</Link>
  ) : undefined;
  const pick = (key: string) => {
    if (todo.some((t) => t.task.key === key)) setPicked((old) => (old === key ? null : key));
  };

  return (
    <MapTask
      label={data.name}
      back={{ to: '/community', label: m.community_mapathon_back_link() }}
      className="cm-mapathon"
      foot={foot}
      map={<StreetsMap lines={lines} current={choice?.street.line} area={data.bbox} pickable={open} onPick={pick} label={m.community_mapathon_sketch_aria()} />}
    >
      <header className="cm-head">
        <h1>{data.name}</h1>
        {data.tasks.length > 0 && (
          <div className="cm-far">
            <p aria-live="polite">{left > 0 ? m.civic_progress({ done: counts.total - left, total: counts.total }) : m.community_mapathon_done()}</p>
            <progress className="cm-bar" max={counts.total} value={counts.total - left} aria-hidden="true" />
          </div>
        )}
        {data.endsAt && !data.ended && <p className="r2-sub">{m.civic_until({ date: formatDayMonth(new Date(data.endsAt)) })}</p>}
        {streets ? <StreetsKey mine={data.tasks.some((t) => t.mine)} /> : !noStreets && <p className="r2-sub" role="status">{m.community_mapathon_loading_streets()}</p>}
      </header>
      {!streets && noStreets && (
        <ErrorState title={m.civic_streets_failed()} onRetry={() => {
          setNoStreets(false);
          setAsks(asks + 1);
        }} />
      )}
      {data.ended && <Notice title={m.community_mapathon_ended()} />}
      {!data.ended && !data.signedIn && left > 0 && <Notice icon="you" title={m.community_mapathon_signin_body()} />}
      {!data.ended && data.signedIn && !next && left > 0 && <Notice icon="state-ok" title={m.community_mapathon_all_mine()} />}

      {open && todo.length > 0 && (
        <Section title={m.civic_pick_title()} id="cm-pick">
          <p className="r2-sub cm-under">{m.civic_pick_hint()}</p>
          <div className="r2-card">
            <ul className="r2-rows">
              {todo.filter((t, i) => all || i < SHOWN || t.task.key === picked).map(({ task, street }) => {
                const meters = Math.max(10, Math.round(street.lengthM / 10) * 10);
                return (
                  <li key={task.key}>
                    <button type="button" className="r2-row cm-street" aria-pressed={picked === task.key} onClick={() => pick(task.key)}>
                      <span className="text">
                        <b>{street.name ?? m.community_audit_unnamed()}</b>
                        <span>{task.status === 'one' ? m.civic_street_one({ meters }) : m.civic_street_two({ meters })}</span>
                      </span>
                      <Icon name={picked === task.key ? 'state-ok' : 'place'} variant="tint" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
          {!all && todo.length > SHOWN && (
            <div><button type="button" className="r2-btn r2-btn-tonal" onClick={() => setAll(true)}>{m.civic_pick_more()}</button></div>
          )}
        </Section>
      )}

      {data.organiser && <Organiser mp={data} counts={counts} streets={streets} />}

      {!data.ended && left > 0 && (
        <Section title={m.civic_bring_title()} id="cm-bring">
          <Rows rows={[
            { key: 'phone', icon: 'water', tone: 'jade', title: m.civic_bring_phone(), sub: m.civic_bring_phone_body() },
            { key: 'day', icon: 'sun', tone: 'jade', title: m.civic_bring_day(), sub: m.civic_bring_day_body() },
          ]} />
        </Section>
      )}
      <Section title={m.civic_how_title()} id="cm-how">
        <HowRows />
        <Disclosure label={m.place_more_button()}>
          <p>{m.community_mapathon_more_body2()}</p>
          <p>{m.community_mapathon_more_body3()}</p>
        </Disclosure>
      </Section>
    </MapTask>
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
    <section className="r2-section cm-organiser" data-scope="console" aria-labelledby="cm-org-title">
      <h2 className="r2-section-title" id="cm-org-title">{m.console_mapathon_title()}</h2>
      <p className="r2-sub cm-under">{m.console_mapathon_counts_body()}</p>
      <dl className="r2-card cm-counts">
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
        className="r2-btn r2-btn-secondary"
        onClick={() => {
          void navigator.clipboard?.writeText(location.href).then(() => setCopied(true), () => setCopied(false));
        }}
      >
        <Icon name="share" />
        {m.console_mapathon_share_button()}
      </button>
      <p role="status" className="r2-sub">{copied ? m.console_mapathon_share_done() : ''}</p>

      <h3>{m.console_mapathon_export_title()}</h3>
      <p className="r2-sub">{m.console_mapathon_export_body()} {m.console_mapathon_export_never()}</p>
      <div className="r2-card cm-export">
        <div>
          <button type="button" className="r2-btn r2-btn-secondary" onClick={() => download('fixes')} disabled={exported.s === 'busy'}>
            <Icon name="download" />
            {m.console_mapathon_export_fixes_button()}
          </button>
          <small>{m.console_mapathon_export_fixes_help()}</small>
        </div>
        <div>
          <button type="button" className="r2-btn r2-btn-secondary" onClick={() => download('places')} disabled={exported.s === 'busy'}>
            <Icon name="download" />
            {m.console_mapathon_export_places_button()}
          </button>
          <small>{m.console_mapathon_export_places_help()}</small>
        </div>
      </div>
      <p role="status" className="r2-sub">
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
