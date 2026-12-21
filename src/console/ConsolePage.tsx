import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link, NavLink, Route, Routes, useLocation, useSearchParams } from 'react-router';
import { getMe, type Me } from '../account/api';
import { m } from '../i18n';
import { Notice, Page, Rows, Section } from '../ui/Page';
import { ErrorState, LoadingRows } from '../ui/States';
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
  if (me === undefined)
    return (
      <Page title={m.route_console()}>
        <LoadingRows count={4} label={m.app_loading()} />
      </Page>
    );
  if (has(me, 'lgu_officer', 'admin')) return <OfficerConsole moderator={has(me, 'moderator', 'admin')} admin={has(me, 'admin')} />;
  return <PublicConsole signedIn={!!me} moderator={has(me, 'moderator')} failed={failed} />;
}

function PublicConsole({ signedIn, moderator, failed }: { signedIn: boolean; moderator: boolean; failed: boolean }) {
  const [attempt, setAttempt] = useState(0);
  return (
    <Page title={m.route_console()} lead={m.atlas_civic_console_intro()}>
      <Coverage
        key={attempt}
        retry={() => setAttempt(attempt + 1)}
        aside={
          <Section title={m.console_public_title()} id="console-staff">
            {failed ? <ErrorState title={m.console_load_failed()} /> : (
              <p className="r2-sub">{moderator ? m.console_public_reviewer() : signedIn ? m.console_public_staff_only() : m.console_public_body()}</p>
            )}
            <Rows rows={[
              ...(moderator ? [{ key: 'review', icon: 'report', title: m.console_nav_review(), to: '/moderation' }] : []),
              ...(signedIn ? [] : [{ key: 'signin', icon: 'you', title: m.route_signin(), to: '/signin?next=/console' }]),
              { key: 'map', icon: 'map', title: m.atlas_civic_open(), to: '/' },
            ]} />
          </Section>
        }
      />
    </Page>
  );
}

function OfficerConsole({ moderator, admin }: { moderator: boolean; admin: boolean }) {
  const [params, setParams] = useSearchParams();
  const [list, setList] = useState<AreaList | null | undefined>();
  const [loaded, setLoaded] = useState<{ key: string; view: AreaView | null } | null>(null);
  const [tick, setTick] = useState(0);
  const pickId = useId();

  const [asks, setAsks] = useState(0);
  const loadAreas = () => {
    setList(undefined);
    setAsks((n) => n + 1);
  };
  useEffect(() => {
    let live = true;
    getAreas().then(
      (v) => live && setList(v),
      () => live && setList(null),
    );
    return () => {
      live = false;
    };
  }, [asks]);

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
  // After a change (a repair planned) the list stays on screen until the new one is here.
  const same = loaded?.key === key || (loaded?.view && loaded.key.startsWith(`${code}|${category}|`));
  const view = same ? loaded.view : undefined;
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

  // On a phone the tab row is wider than the screen: keep the open tab in sight.
  const tabs = useRef<HTMLElement>(null);
  const { pathname } = useLocation();
  useEffect(() => {
    const row = tabs.current;
    const on = row?.querySelector<HTMLElement>('[aria-current="page"]');
    if (row && on) row.scrollLeft = on.offsetLeft - (row.clientWidth - on.offsetWidth) / 2;
  }, [pathname, admin, moderator]);

  return (
    <section className="r2-page console" aria-labelledby="console-title">
      <div className="r2-page-inner">
        <header className="r2-page-head">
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

        <nav ref={tabs} className="console-tabs" aria-label={m.console_nav_label()}>
          <NavLink end to={here('/console')}>{m.console_nav_overview()}</NavLink>
          <NavLink to={here('/console/barriers')}>{m.console_nav_barriers()}</NavLink>
          <NavLink to={here('/console/exports')}>{m.console_nav_exports()}</NavLink>
          {moderator && <Link to="/moderation">{m.console_nav_review()}</Link>}
          {admin && <NavLink to={here('/console/admin')}>{m.console_nav_admin()}</NavLink>}
        </nav>

        {list === undefined ? (
          <LoadingRows count={4} label={m.app_loading()} />
        ) : list === null ? (
          <ErrorState title={m.console_load_failed()} onRetry={loadAreas} retryLabel={m.console_retry_button()} />
        ) : !code ? (
          <Notice title={m.console_no_area()} />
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
              <Route path="exports" element={<Exports view={view} retry={reload} />} />
              {admin && <Route path="admin" element={<AdminPanel />} />}
              <Route path="*" element={<Notice title={m.app_error_not_found_api()} />} />
            </Routes>
          </>
        )}
      </div>
    </section>
  );
}
