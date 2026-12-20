import { useEffect, useRef } from 'react';
import { Link, Outlet, useLocation } from 'react-router';
import { m, useLocale } from '../i18n';
import { Icon } from '../ui/Icon';
import { HatidStatus } from '../hatid/HatidStatus';
import { OfflineStatus } from './offline/OfflineStatus';
import { useOnline } from './offline/online';
import { isMapRoute, navShown, tabFor, type Tab } from './nav';

/** The four destinations (DIRECTION.md §2), each with its duotone tab icon. */
const TABS: Array<{ id: Tab; to: string; icon: string; label: () => string }> = [
  { id: 'map', to: '/', icon: 'map', label: () => m.shell_tab_map() },
  { id: 'saved', to: '/saved', icon: 'saved', label: () => m.shell_tab_saved() },
  { id: 'help', to: '/help', icon: 'help-out', label: () => m.shell_tab_help() },
  { id: 'you', to: '/you', icon: 'you', label: () => m.shell_tab_you() },
];

/**
 * After an in-app navigation, move focus to the new screen's title so a screen reader hears where it is and the
 * keyboard starts at the top. Skipped on the first load, and when the new screen already put focus somewhere
 * (search puts it in its field).
 */
function useRouteFocus(key: string) {
  // The key of the screen focus was last placed for; StrictMode runs effects twice, so compare keys, not a flag.
  const seen = useRef(key);
  useEffect(() => {
    if (seen.current === key) return;
    seen.current = key;
    const main = document.getElementById('main');
    if (!main) return;
    const active = document.activeElement;
    const settled = active && active !== document.body && main.contains(active) && active !== main;
    if (settled) return;
    const target = main.querySelector<HTMLElement>('h1') ?? main;
    if (target !== main && !target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
    target.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [key]);
}

export function Layout() {
  useLocale();
  const location = useLocation();
  const { pathname } = location;
  const online = useOnline();
  const active = tabFor(pathname);
  const home = isMapRoute(pathname);
  const shown = navShown(pathname);
  useRouteFocus(location.key);

  return (
    <div className="shell" data-nav={shown ? 'shown' : 'hidden'}>
      <a className="skip-link" href="#main">
        {m.app_skip_to_content()}
      </a>
      {!online && (
        <p className="shell-offline" role="status">
          <Icon name="download" weight="bold" />
          {m.shell_offline_line()}
        </p>
      )}
      <HatidStatus />
      <main id="main" tabIndex={-1} className={home ? 'app-main app-main-home' : 'app-main app-main-wide'}>
        <Outlet />
      </main>
      <nav className="app-nav" aria-label={m.app_nav_label()}>
        <Link className="app-nav-mark" to="/" aria-label={m.shell_home_link()} tabIndex={-1}>
          <img src="/icons/mark.svg" alt="" width="44" height="44" />
        </Link>
        {TABS.map((t) => (
          <Link key={t.id} className="app-nav-tab" to={t.to} aria-current={active === t.id ? 'page' : undefined}>
            <span className="pill" aria-hidden="true">
              <Icon name={t.icon} variant="duo" />
            </span>
            {t.label()}
          </Link>
        ))}
      </nav>
      <OfflineStatus />
    </div>
  );
}
