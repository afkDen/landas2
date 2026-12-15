import { m } from '../i18n/paraglide/messages.js';
import { Turtle } from '../ui/Turtle';

export function LoadingFallback() {
  return (
    <p className="route-state" role="status">
      {m.app_loading()}
    </p>
  );
}

export function NotFoundPage() {
  return (
    <section className="route-state">
      <Turtle state="empty" size={140} />
      <h1>{m.app_not_found_title()}</h1>
      <p>{m.app_not_found_body()}</p>
      <a className="btn btn-primary" href="/">
        {m.app_map_link()}
      </a>
    </section>
  );
}

export function ErrorPage() {
  return (
    <main className="route-state">
      <Turtle state="thinking" size={140} />
      <h1>{m.app_error_title()}</h1>
      <p>{m.app_error_body()}</p>
      <button type="button" className="btn btn-primary" onClick={() => location.reload()}>
        {m.app_reload_button()}
      </button>
      <a className="btn btn-quiet" href="/">
        {m.app_map_link()}
      </a>
    </main>
  );
}
