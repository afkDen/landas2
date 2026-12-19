import { Link, Outlet, useLocation } from 'react-router';
import { m, useLocale } from '../i18n';
import { Icon } from '../ui/Icon';
import { HatidStatus } from '../hatid/HatidStatus';
import { OfflineStatus } from './offline/OfflineStatus';

export function Layout() {
  useLocale();
  const { pathname } = useLocation();
  const home = pathname === '/';
  const wide =
    /^\/(account|signin|settings|search|profiles|community|plan|go|hatid|h|console|audit|mapathon|offline|about|safety|privacy|place|station|report|me\/reports)(\/|$)/.test(
      pathname,
    );
  return (
    <>
      <a className="skip-link" href="#main">
        {m.app_skip_to_content()}
      </a>
      {!home && (
        <header className="app-header">
          <nav aria-label={m.app_nav_label()}>
            <Link className="app-brand" to="/">
              <img width="40" height="40" src="/icons/mark.svg" alt="" />
              <span>
                {m.app_wordmark()}
                <small>{m.app_tagline()}</small>
              </span>
            </Link>
            <Link to="/">
              <Icon name="back" />
              {m.route_home()}
            </Link>
            {pathname !== '/settings' && (
              <Link to="/settings">
                <Icon name="settings" />
                <span>{m.route_settings()}</span>
              </Link>
            )}
          </nav>
        </header>
      )}
      <HatidStatus />
      <main
        id="main"
        tabIndex={-1}
        className={home ? 'app-main app-main-home' : wide ? 'app-main app-main-wide' : 'app-main'}
      >
        <Outlet />
      </main>
      <OfflineStatus />
    </>
  );
}
