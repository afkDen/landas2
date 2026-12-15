import { m } from '../i18n/paraglide/messages.js';
import { Turtle } from '../ui/Turtle';

export function AccountNote({ codes = false, busy = false }: { codes?: boolean; busy?: boolean }) {
  return (
    <aside className="folio-note">
      <Turtle state={busy ? 'thinking' : codes ? 'explaining' : 'idle'} size={140} />
      <div>
        <h2>{codes ? m.settings_account_safe() : m.settings_signin_note()}</h2>
        <p>{codes ? m.settings_account_safe_hint() : m.settings_signin_hint()}</p>
      </div>
    </aside>
  );
}
