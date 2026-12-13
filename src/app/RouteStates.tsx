import { m } from '../i18n/paraglide/messages.js';

export function LoadingFallback() {
  return <p role="status">{m.app_loading()}</p>;
}

export function NotFoundPage() {
  return (
    <>
      <h1>{m.app_not_found_title()}</h1>
      <p>{m.app_not_found_body()}</p>
    </>
  );
}

export function ErrorPage() {
  return (
    <main>
      <h1>{m.app_error_title()}</h1>
      <p>{m.app_error_body()}</p>
    </main>
  );
}
