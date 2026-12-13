import { m } from '../i18n/paraglide/messages.js';

/** Neutral stand-in for a screen that a feature task has not built yet. */
export function Placeholder({ title }: { title: string }) {
  return (
    <>
      <h1>{title}</h1>
      <p>{m.app_placeholder_note()}</p>
    </>
  );
}
