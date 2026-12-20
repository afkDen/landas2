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
    <section className="route-state" aria-labelledby="nf-title">
      <Turtle state="empty" size={140} />
      <h1 id="nf-title">{m.app_not_found_title()}</h1>
      <p>{m.app_not_found_body()}</p>
      <div className="r2-actions">
        <a className="r2-btn r2-btn-primary" href="/">
          {m.app_map_link()}
        </a>
      </div>
    </section>
  );
}

/** Outside the shell (the route itself failed), so it brings its own main landmark. */
export function ErrorPage() {
  return (
    <main className="route-state">
      <Turtle state="thinking" size={140} />
      <h1>{m.app_error_title()}</h1>
      <p>{m.app_error_body()}</p>
      <div className="r2-actions">
        <button type="button" className="r2-btn r2-btn-primary" onClick={() => location.reload()}>
          {m.app_reload_button()}
        </button>
        <a className="r2-btn r2-btn-secondary" href="/">
          {m.app_map_link()}
        </a>
      </div>
    </main>
  );
}
