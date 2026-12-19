import { useCallback, useEffect, useId, useState, type FormEvent } from 'react';
import { ApiError } from '../account/api';
import { confirmItsYou } from '../account/passkey';
import { m } from '../i18n';
import { HAZARDS } from '../reports/rules';
import { changeGrant, findAreas, getAudit, getGrants, type AdminArea, type AuditEntry, type Grant } from './api';
import { hazardName } from './Overview';

type Part = 'roles' | 'areas' | 'kinds' | 'log';
const PARTS: { id: Part; label: () => string }[] = [
  { id: 'roles', label: m.console_admin_roles },
  { id: 'areas', label: m.console_admin_areas },
  { id: 'kinds', label: m.console_admin_kinds },
  { id: 'log', label: m.console_admin_log },
];
const ROLE: Record<string, () => string> = {
  lgu_officer: m.console_role_officer,
  moderator: m.console_role_moderator,
  venue_manager: m.console_role_venue,
  organiser: m.console_role_organiser,
  admin: m.console_role_admin,
};
const LOG_ROLE: Record<string, () => string> = { ...ROLE, system: m.console_log_system };
const roleName = (r: string) => (ROLE[r] ?? m.console_role_other)();

/** Admin tools (AC25; THREAT_MODEL C7, C8): staff roles by area, areas, the fixed problem kinds, the activity log. */
export function AdminPanel() {
  const [part, setPart] = useState<Part>('roles');
  return (
    <div className="console-admin">
      <section className="console-block" aria-labelledby="admin-title">
        <h2 id="admin-title">{m.console_admin_title()}</h2>
        <div className="console-tabs" role="group" aria-label={m.console_admin_title()}>
          {PARTS.map((p) => (
            <button key={p.id} type="button" aria-pressed={part === p.id} onClick={() => setPart(p.id)}>
              {p.label()}
            </button>
          ))}
        </div>
      </section>
      {part === 'roles' && <Roles />}
      {part === 'areas' && <Areas />}
      {part === 'kinds' && <Kinds />}
      {part === 'log' && <Log />}
    </div>
  );
}

/** Runs a change that needs a fresh screen-lock check, asking for one when the server says so. */
async function withConfirm<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (err) {
    if (!(err instanceof ApiError) || err.code !== 'confirm_needed') throw err;
    await confirmItsYou();
    return run();
  }
}

function Roles() {
  const [grants, setGrants] = useState<Grant[] | null | undefined>();
  const [handle, setHandle] = useState('');
  const [role, setRole] = useState('lgu_officer');
  const [area, setArea] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [removing, setRemoving] = useState<Grant | null>(null);
  const ids = { handle: useId(), role: useId(), area: useId() };
  const load = useCallback(() => {
    getGrants().then(
      (v) => setGrants(v.grants),
      () => setGrants(null),
    );
  }, []);
  useEffect(load, [load]);

  const send = async (method: 'POST' | 'DELETE', body: { handle: string; role: string; psgcCode: string | null }) => {
    setMessage(null);
    try {
      await withConfirm(() => changeGrant(method, body));
      setMessage({ ok: true, text: method === 'POST' ? m.console_roles_given() : m.console_roles_removed() });
      load();
    } catch (err) {
      setMessage({ ok: false, text: err instanceof ApiError ? err.detail : m.console_save_failed() });
    }
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void send('POST', { handle: handle.trim(), role, psgcCode: role === 'admin' ? null : area.trim() });
  };

  return (
    <section className="console-block" aria-labelledby="roles-title">
      <h3 id="roles-title">{m.console_admin_roles()}</h3>
      <p>{m.console_roles_intro()}</p>
      {grants === undefined && <p role="status">{m.app_loading()}</p>}
      {grants === null && <p role="alert">{m.console_load_failed()}</p>}
      {grants && (
        <ul className="console-rows">
          {grants.map((g) => (
            <li key={`${g.handle}-${g.role}-${g.psgcCode}`} className="console-row console-row-plain">
              <div className="console-row-body">
                <h4>
                  {g.handle}
                  <span>{roleName(g.role)}</span>
                </h4>
                <p>{g.psgcCode === null ? m.console_roles_everywhere() : g.demo ? m.console_area_demo_option({ name: g.area ?? g.psgcCode }) : (g.area ?? g.psgcCode)}</p>
              </div>
              {removing === g ? (
                <div className="console-ask console-ask-inline" role="group" aria-label={m.console_roles_remove_ask({ handle: g.handle })}>
                  <p>{m.console_roles_remove_ask({ handle: g.handle })}</p>
                  <div className="console-actions">
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => {
                        setRemoving(null);
                        void send('DELETE', { handle: g.handle, role: g.role, psgcCode: g.psgcCode });
                      }}
                    >
                      {m.console_roles_remove_button()}
                    </button>
                    <button type="button" className="btn btn-quiet" onClick={() => setRemoving(null)}>
                      {m.console_roles_keep_button()}
                    </button>
                  </div>
                </div>
              ) : (
                <button type="button" className="btn btn-quiet" onClick={() => setRemoving(g)}>
                  {m.console_roles_remove_button()}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <form className="console-form" onSubmit={submit}>
        <h4>{m.console_roles_add_title()}</h4>
        <label htmlFor={ids.handle}>{m.console_roles_handle_label()}</label>
        <input id={ids.handle} name="handle" value={handle} onChange={(e) => setHandle(e.target.value)} required pattern="[a-z0-9_]{3,24}" autoComplete="off" spellCheck={false} />
        <label htmlFor={ids.role}>{m.console_roles_role_label()}</label>
        <select id={ids.role} name="role" value={role} onChange={(e) => setRole(e.target.value)}>
          {Object.keys(ROLE).map((r) => (
            <option key={r} value={r}>
              {roleName(r)}
            </option>
          ))}
        </select>
        {role !== 'admin' && (
          <>
            <label htmlFor={ids.area}>{m.console_roles_area_label()}</label>
            <input id={ids.area} name="area" autoComplete="off" value={area} onChange={(e) => setArea(e.target.value)} required inputMode="numeric" pattern="\d{10}" />
            <p className="console-hint">{m.console_roles_area_hint()}</p>
          </>
        )}
        <button type="submit" className="btn btn-secondary">
          {m.console_roles_give_button()}
        </button>
        <p role="status" className={message && !message.ok ? 'console-error' : undefined}>
          {message?.text ?? ''}
        </p>
      </form>
    </section>
  );
}

function Areas() {
  const [q, setQ] = useState('');
  const [areas, setAreas] = useState<AdminArea[] | null | undefined>();
  const id = useId();
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      findAreas(q).then(
        (v) => live && setAreas(v.areas),
        () => live && setAreas(null),
      );
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q]);
  return (
    <section className="console-block" aria-labelledby="areas-title">
      <h3 id="areas-title">{m.console_admin_areas()}</h3>
      <p>{m.console_areas_intro()}</p>
      <label htmlFor={id}>{m.console_areas_find_label()}</label>
      <input id={id} name="q" type="search" autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} />
      {areas === undefined && <p role="status">{m.app_loading()}</p>}
      {areas === null && <p role="alert">{m.console_load_failed()}</p>}
      {areas && areas.length === 0 && <p className="console-empty">{m.console_areas_none()}</p>}
      {areas && areas.length > 0 && (
        <table className="console-table">
          <thead>
            <tr>
              <th scope="col">{m.console_areas_col_name()}</th>
              <th scope="col">{m.console_areas_col_code()}</th>
              <th scope="col">{m.console_areas_col_map()}</th>
            </tr>
          </thead>
          <tbody>
            {areas.map((a) => (
              <tr key={a.code}>
                <th scope="row">
                  {a.demo ? m.console_area_demo_option({ name: a.name }) : a.name}
                  {a.parent && <small>{a.parent}</small>}
                </th>
                <td className="console-num">{a.code}</td>
                <td>{a.mapped ? m.console_areas_mapped() : m.console_areas_unmapped()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function Kinds() {
  return (
    <section className="console-block" aria-labelledby="kinds-title">
      <h3 id="kinds-title">{m.console_admin_kinds()}</h3>
      <p>{m.console_kinds_intro()}</p>
      <ul className="console-kinds">
        {HAZARDS.map((h) => (
          <li key={h}>{hazardName(h)}</li>
        ))}
      </ul>
      <details className="console-more" data-disclosure="more">
        <summary>{m.console_more_button()}</summary>
        <p>{m.console_kinds_more_fixed()}</p>
      </details>
    </section>
  );
}

const ACTION: [RegExp, () => string][] = [
  [/^console\.view$/, m.console_log_view],
  [/^console\.export\./, m.console_log_export],
  [/^console\.repair\.schedule$/, m.console_log_plan],
  [/^console\.repair\.done$/, m.console_log_done],
  [/^role\.grant$/, m.console_log_grant],
  [/^role\.revoke$/, m.console_log_revoke],
  [/^moderation\./, m.console_log_moderation],
  [/^weather\./, m.console_log_weather],
  [/^(facility|venue|station)\./, m.console_log_place],
  [/^photo\./, m.console_log_photo],
  [/^retention\./, m.console_log_cleanup],
  [/^me\./, m.console_log_account],
];
const when = (iso: string) =>
  new Date(iso).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila' });
const actionName = (a: string) => (ACTION.find(([re]) => re.test(a))?.[1] ?? m.console_log_other)();

function Log() {
  const [page, setPage] = useState<{ entries: AuditEntry[]; chainIntact: boolean } | null | undefined>();
  const [before, setBefore] = useState<string | undefined>();
  useEffect(() => {
    let live = true;
    getAudit(before).then(
      (v) => live && setPage(v),
      () => live && setPage(null),
    );
    return () => {
      live = false;
    };
  }, [before]);
  return (
    <section className="console-block" aria-labelledby="log-title">
      <h3 id="log-title">{m.console_admin_log()}</h3>
      <p>{m.console_log_intro()}</p>
      {page === undefined && <p role="status">{m.app_loading()}</p>}
      {page === null && <p role="alert">{m.console_load_failed()}</p>}
      {page && (
        <>
          <p className={page.chainIntact ? 'console-ok' : 'console-error'}>{page.chainIntact ? m.console_log_intact() : m.console_log_broken()}</p>
          <table className="console-table">
            <thead>
              <tr>
                <th scope="col">{m.console_log_col_what()}</th>
                <th scope="col">{m.console_log_col_who()}</th>
                <th scope="col">{m.console_log_col_when()}</th>
              </tr>
            </thead>
            <tbody>
              {page.entries.map((e) => (
                <tr key={e.id}>
                  <th scope="row">{actionName(e.action)}</th>
                  <td>{e.role ? (LOG_ROLE[e.role] ?? m.console_role_other)() : m.console_log_walker()}</td>
                  <td>{when(e.at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {page.entries.length === 50 && (
            <button type="button" className="btn btn-secondary" onClick={() => setBefore(page.entries.at(-1)!.id)}>
              {m.console_log_older_button()}
            </button>
          )}
        </>
      )}
    </section>
  );
}
