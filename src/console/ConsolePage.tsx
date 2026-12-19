import { useCallback, useEffect, useId, useState } from 'react';
import { Link, NavLink, Route, Routes, useSearchParams } from 'react-router';
import { getMe, type Me } from '../account/api';
import { Civic, Path } from '../community/Civic';
import { m } from '../i18n';
import { AdminPanel } from './Admin';
import { getArea, getAreas, type AreaList, type AreaView } from './api';
import { BarrierList } from './Barriers';
import { Exports } from './Exports';
import { Overview } from './Overview';
import { Coverage } from './PublicCoverage';
import './console.css';

const has = (me: Me | null, ...roles: string[]) => !!me?.roles.some((r) => roles.includes(r.role));

/**
 * The accessibility console (SPEC AC21). Anyone can look up public street coverage here. Officers of a local
 * government or its disability affairs office (an `lgu_officer` grant on an area) get their own area: where people
 * meet problems, confirmed barriers and their repairs, and evidence files. Report reviewers get a link to their queue;
 * admins also manage roles and read the activity log.
 */
export function Component() {
  const [me, setMe] = useState<Me | null | undefined>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    getMe().then(
      (v) => live && setMe(v),
      () => live && (setMe(null), setFailed(true)),
    );
    return () => {
      live = false;
    };
  }, []);
  if (me === undefined) return <p role="status" className="console-wait">{m.app_loading()}</p>;
  if (has(me, 'lgu_officer', 'admin')) return <OfficerConsole moderator={has(me, 'moderator', 'admin')} admin={has(me, 'admin')} />;
  return <PublicConsole signedIn={!!me} moderator={has(me, 'moderator')} failed={failed} />;
}

function PublicConsole({ signedIn, moderator, failed }: { signedIn: boolean; moderator: boolean; failed: boolean }) {
  const [attempt, setAttempt] = useState(0);
  return (
    <Civic
      className="civic-console"
      title={m.route_console()}
      intro={m.atlas_civic_console_intro()}
      note={
        <div>
          <p>{moderator ? m.console_public_reviewer() : signedIn ? m.console_public_staff_only() : m.atlas_civic_limited()}</p>
          {moderator && (
            <Path to="/moderation" icon="report">
              {m.console_nav_review()}
            </Path>
          )}
          {!signedIn && (
            <Path to="/signin?next=/console" icon="profile-standard">
              {m.route_signin()}
            </Path>
          )}
          <Path to="/" icon="layers">
            {m.atlas_civic_open()}
          </Path>
        </div>
      }
    >
      {failed && <p role="alert">{m.console_load_failed()}</p>}
      <h2>{m.atlas_civic_overview()}</h2>
      <p>{m.atlas_civic_coverage_note()}</p>
      <Coverage key={attempt} retry={() => setAttempt(attempt + 1)} />
    </Civic>
  );
}

function OfficerConsole({ moderator, admin }: { moderator: boolean; admin: boolean }) {
  const [params, setParams] = useSearchParams();
  const [list, setList] = useState<AreaList | null | undefined>();
  const [loaded, setLoaded] = useState<{ key: string; view: AreaView | null } | null>(null);
  const [tick, setTick] = useState(0);
  const pickId = useId();

  useEffect(() => {
    let live = true;
    getAreas().then(
      (v) => live && setList(v),
      () => live && setList(null),
    );
    return () => {
      live = false;
    };
  }, []);

  const areas = list?.areas ?? [];
  const asked = params.get('area');
  // The problem-kind filter lives in the address, so a view can be shared with a colleague or reopened.
  const category = list?.categories.includes(params.get('kind') ?? '') ? params.get('kind')! : 'all';
  const setCategory = (kind: string) => {
    const next = new URLSearchParams(params);
    if (kind === 'all') next.delete('kind');
    else next.set('kind', kind);
    setParams(next, { replace: true });
  };
  const code = areas.find((a) => a.code === asked)?.code ?? areas.find((a) => a.mapped)?.code ?? areas[0]?.code ?? null;

  const key = `${code}|${category}|${tick}`;
  const view = loaded?.key === key ? loaded.view : undefined;
  useEffect(() => {
    if (!code) return;
    let live = true;
    getArea(code, category).then(
      (v) => live && setLoaded({ key, view: v }),
      () => live && setLoaded({ key, view: null }),
    );
    return () => {
      live = false;
    };
  }, [code, category, key]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  const here = (path: string) => (code ? `${path}?area=${code}` : path);

  return (
    <section className="console" aria-labelledby="console-title">
      <header className="console-head">
        <div>
          <h1 id="console-title">{m.route_console()}</h1>
          <p>{m.console_intro()}</p>
        </div>
        {areas.length > 1 && (
          <div className="console-pick">
            <label htmlFor={pickId}>{m.console_area_label()}</label>
            <select id={pickId} value={code ?? ''} onChange={(e) => setParams({ area: e.target.value })}>
              {areas.map((a) => (
                <option key={a.code} value={a.code}>
                  {a.demo ? m.console_area_demo_option({ name: a.name }) : a.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </header>

      <nav className="console-rail" aria-label={m.console_nav_label()}>
        <NavLink end to={here('/console')}>{m.console_nav_overview()}</NavLink>
        <NavLink to={here('/console/barriers')}>{m.console_nav_barriers()}</NavLink>
        <NavLink to={here('/console/exports')}>{m.console_nav_exports()}</NavLink>
        {moderator && <Link to="/moderation">{m.console_nav_review()}</Link>}
        {admin && <NavLink to={here('/console/admin')}>{m.console_nav_admin()}</NavLink>}
      </nav>

      <div className="console-main">
        {list === undefined ? (
          <p role="status">{m.app_loading()}</p>
        ) : list === null ? (
          <p role="alert">{m.console_load_failed()}</p>
        ) : !code ? (
          <p>{m.console_no_area()}</p>
        ) : (
          <>
            {view?.area.demo && <p className="console-demo">{m.console_demo_note()}</p>}
            <Routes>
              <Route
                index
                element={
                  <Overview view={view} category={category} categories={list.categories} minPeople={list.minPeople} onCategory={setCategory} retry={reload} />
                }
              />
              <Route path="barriers" element={<BarrierList view={view} changed={reload} retry={reload} />} />
              <Route path="exports" element={<Exports view={view} />} />
              {admin && <Route path="admin" element={<AdminPanel />} />}
              <Route path="*" element={<p>{m.app_error_not_found_api()}</p>} />
            </Routes>
          </>
        )}
      </div>
    </section>
  );
}
