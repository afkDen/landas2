import { Link, Outlet } from 'react-router';
import { m } from '../i18n/paraglide/messages.js';

export function Layout() {
  return (
    <>
      <a className="skip-link" href="#main">
        {m.app_skip_to_content()}
      </a>
      <header>
        <Link to="/">{m.app_name()}</Link>
      </header>
      <main id="main" tabIndex={-1}>
        <Outlet />
      </main>
    </>
  );
}
