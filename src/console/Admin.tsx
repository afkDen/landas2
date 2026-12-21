import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type RefObject } from 'react';
import { ApiError } from '../account/api';
import { confirmItsYou } from '../account/passkey';
import { Disclosure } from '../account/Disclosure';
import { m } from '../i18n';
import { formatDateTime } from '../i18n/format';
import { hazardUi } from '../reports/hazards';
import { HAZARDS } from '../reports/rules';
import { PageGrid, Rows } from '../ui/Page';
import { ErrorState, LoadingRows } from '../ui/States';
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
    <div className="r2-section console-admin">
      <h2 className="r2-section-title" id="admin-title">{m.console_admin_title()}</h2>
      <div className="console-filter" role="group" aria-label={m.console_admin_title()}>
        {PARTS.map((p) => (
          <button key={p.id} type="button" className={part === p.id ? 'r2-chip is-on' : 'r2-chip'} aria-pressed={part === p.id} onClick={() => setPart(p.id)}>
            {p.label()}
          </button>
        ))}
      </div>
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
  const [area, setArea] = useState<AdminArea | null>(null);
  const [noArea, setNoArea] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [removing, setRemoving] = useState<Grant | null>(null);
  const ids = { handle: useId(), role: useId() };
  const areaField = useRef<HTMLInputElement>(null);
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
    const everywhere = role === 'admin';
    if (!everywhere && !area) {
      setNoArea(true);
      areaField.current?.focus();
      return;
    }
    void send('POST', { handle: handle.trim(), role, psgcCode: everywhere ? null : area!.code });
  };

  return (
    <PageGrid>
      <section className="r2-section" aria-labelledby="roles-title">
      <h3 id="roles-title">{m.console_admin_roles()}</h3>
      <p className="r2-sub">{m.console_roles_intro()}</p>
      {grants === undefined && <LoadingRows count={3} label={m.app_loading()} />}
      {grants === null && <ErrorState title={m.console_load_failed()} />}
      {grants && (
        <ul className="r2-card console-rows">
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
                      className="r2-btn r2-btn-secondary"
                      onClick={() => {
                        setRemoving(null);
                        void send('DELETE', { handle: g.handle, role: g.role, psgcCode: g.psgcCode });
                      }}
                    >
                      {m.console_roles_remove_button()}
                    </button>
                    <button type="button" className="r2-btn r2-btn-tonal" onClick={() => setRemoving(null)}>
                      {m.console_roles_keep_button()}
                    </button>
                  </div>
                </div>
              ) : (
                <button type="button" className="r2-btn r2-btn-tonal" onClick={() => setRemoving(g)}>
                  {m.console_roles_remove_button()}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      </section>
      <form className="r2-card r2-card-pad console-form" onSubmit={submit}>
        <h3>{m.console_roles_add_title()}</h3>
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
          <AreaPicker area={area} field={areaField} missing={noArea} onPick={(a) => {
            setArea(a);
            setNoArea(false);
          }} />
        )}
        <button type="submit" className="r2-btn r2-btn-secondary">
          {m.console_roles_give_button()}
        </button>
        <p role="status" className={message && !message.ok ? 'console-error' : undefined}>
          {message?.text ?? ''}
        </p>
      </form>
    </PageGrid>
  );
}

/** The areas whose name matches, as the reader types: undefined while loading, null when they cannot be read. */
function useAreaSearch(q: string) {
  const [areas, setAreas] = useState<AdminArea[] | null | undefined>();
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
  return areas;
}

const areaName = (a: AdminArea) => (a.demo ? m.console_area_demo_option({ name: a.name }) : a.name);

/** Where a role works, picked by name. Once picked, only that area shows, with a way to change it. */
function AreaPicker({ area, field, missing, onPick }: {
  area: AdminArea | null;
  field: RefObject<HTMLInputElement | null>;
  missing: boolean;
  onPick: (a: AdminArea | null) => void;
}) {
  const id = useId();
  const [q, setQ] = useState('');
  const areas = useAreaSearch(q);
  const change = useRef<HTMLButtonElement>(null);
  const moved = useRef(false);
  // Picking or changing swaps the control under the reader: keep the keyboard on it.
  useEffect(() => {
    if (moved.current) (area ? change.current : field.current)?.focus();
    moved.current = false;
  }, [area, field]);
  const pick = (a: AdminArea | null) => {
    moved.current = true;
    onPick(a);
  };
  if (area)
    return (
      <div className="console-chosen" role="group" aria-label={m.console_roles_area_label()}>
        <b className="console-form-name">{m.console_roles_area_label()}</b>
        <p><b>{areaName(area)}</b>{area.parent && <small>{area.parent}</small>}</p>
        <button ref={change} type="button" className="r2-btn r2-btn-tonal" onClick={() => pick(null)}>{m.console_roles_area_change()}</button>
      </div>
    );
  return (
    <>
      <label htmlFor={id}>{m.console_roles_area_label()}</label>
      <input
        ref={field}
        id={id}
        type="search"
        autoComplete="off"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
        aria-invalid={missing || undefined}
        aria-describedby={`${id}-hint`}
      />
      <p className="console-hint" id={`${id}-hint`}>{m.console_roles_area_hint()}</p>
      {missing && <p role="alert" className="console-error">{m.console_roles_area_pick()}</p>}
      <p role="status" className={areas?.length ? 'sr' : 'console-hint'}>
        {areas === undefined ? m.app_loading() : areas === null ? m.console_load_failed() : areas.length ? '' : m.console_areas_none()}
      </p>
      {areas && areas.length > 0 && (
        <div className="r2-card console-area-list">
          <ul className="r2-rows" aria-label={m.console_roles_area_list()}>
            {areas.map((a) => (
              <li key={a.code}>
                <button type="button" className="r2-row console-area" onClick={() => pick(a)}>
                  <span className="text"><b>{areaName(a)}</b>{a.parent && <span>{a.parent}</span>}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

function Areas() {
  const [q, setQ] = useState('');
  const areas = useAreaSearch(q);
  const id = useId();
  return (
    <section className="r2-section" aria-labelledby="areas-title">
      <h3 id="areas-title">{m.console_admin_areas()}</h3>
      <p>{m.console_areas_intro()}</p>
      <div className="console-form console-find">
        <label htmlFor={id}>{m.console_areas_find_label()}</label>
        <input id={id} name="q" type="search" autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {areas === undefined && <LoadingRows count={3} label={m.app_loading()} />}
      {areas === null && <ErrorState title={m.console_load_failed()} />}
      {areas && areas.length === 0 && <p className="console-empty">{m.console_areas_none()}</p>}
      {areas && areas.length > 0 && (
        <div className="r2-card console-table" role="group" aria-labelledby="areas-title" tabIndex={0}><table>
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
                  {areaName(a)}
                  {a.parent && <small>{a.parent}</small>}
                </th>
                <td className="console-num">{a.code}</td>
                <td>{a.mapped ? m.console_areas_mapped() : m.console_areas_unmapped()}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}
    </section>
  );
}

function Kinds() {
  return (
    <section className="r2-section" aria-labelledby="kinds-title">
      <h3 id="kinds-title">{m.console_admin_kinds()}</h3>
      <p>{m.console_kinds_intro()}</p>
      <Rows rows={HAZARDS.map((h) => ({ key: h, icon: hazardUi(h)?.icon ?? 'report', title: hazardName(h), sub: hazardUi(h)?.hint() }))} />
      <Disclosure label={m.console_more_button()}>
        <p>{m.console_kinds_more_fixed()}</p>
      </Disclosure>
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
    <section className="r2-section" aria-labelledby="log-title">
      <h3 id="log-title">{m.console_admin_log()}</h3>
      <p>{m.console_log_intro()}</p>
      {page === undefined && <LoadingRows count={3} label={m.app_loading()} />}
      {page === null && <ErrorState title={m.console_load_failed()} />}
      {page && (
        <>
          <p className={page.chainIntact ? 'console-ok' : 'console-error'}>{page.chainIntact ? m.console_log_intact() : m.console_log_broken()}</p>
          <div className="r2-card console-table" role="group" aria-labelledby="log-title" tabIndex={0}><table>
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
                  <td>{formatDateTime(new Date(e.at))}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
          {page.entries.length === 50 && (
            <button type="button" className="r2-btn r2-btn-secondary" onClick={() => setBefore(page.entries.at(-1)!.id)}>
              {m.console_log_older_button()}
            </button>
          )}
        </>
      )}
    </section>
  );
}
