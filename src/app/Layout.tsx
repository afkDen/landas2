import { Link, Outlet, useLocation } from 'react-router';
import { m } from '../i18n/paraglide/messages.js';
import { OfflineStatus } from './offline/OfflineStatus';

export function Layout() {
  // The map home is full-bleed and carries its own wordmark; every other screen gets the plain header.
  const home = useLocation().pathname === '/';
  return (
    <>
      <a className="skip-link" href="#main">
        {m.app_skip_to_content()}
      </a>
      {!home && (
        <header className="app-header">
          <Link to="/">{m.app_name()}</Link>
        </header>
      )}
      <main id="main" tabIndex={-1} className={home ? 'app-main app-main-home' : 'app-main'}>
        <Outlet />
      </main>
      <OfflineStatus />
    </>
  );
}
