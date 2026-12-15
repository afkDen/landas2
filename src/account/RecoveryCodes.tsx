import { AccountNote } from './AccountNote';
import { useEffect, useRef, useState } from 'react';
import { m } from '../i18n/paraglide/messages.js';
import { saveFile } from './download';

/** A code on two fixed lines (four groups, then the rest), so it never wraps in a different place on each phone. */
function CodeLines({ code }: { code: string }) {
  const groups = code.split(' ');
  return (
    <>
      <span className="code-line">{groups.slice(0, 4).join(' ')}</span>{' '}
      <span className="code-line">{groups.slice(4).join(' ')}</span>
    </>
  );
}

/** Shown once, right after the codes are made. One primary action: "I saved my codes". */
export function RecoveryCodes({ codes, onDone, note }: { codes: string[]; onDone: () => void; note?: string }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => heading.current?.focus(), []);
  const text = [m.settings_codes_file_heading(), '', ...codes].join('\n');

  return (
    <section className="folio" aria-labelledby="codes-title">
      <header className="folio-heading">
        <h1 id="codes-title" className="acct-title" tabIndex={-1} ref={heading}>
          {m.settings_codes_title()}
        </h1>
        <p className="acct-body">{m.settings_codes_body()}</p>
      </header>
      <div className="folio-body acct-card">
        {note ? <p className="acct-body">{note}</p> : null}
        <ol className="codes" aria-label={m.settings_codes_list_label()} data-testid="recovery-codes">
          {codes.map((c) => (
            <li key={c} className="code" translate="no">
              <CodeLines code={c} />
            </li>
          ))}
        </ol>
        <p className="acct-hint">{m.settings_codes_hint()}</p>
        <div className="acct-row">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(text);
                setCopied(true);
              } catch {
                saveFile('landas-recovery-codes.txt', text);
              }
            }}
          >
            {m.settings_codes_copy_button()}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => saveFile('landas-recovery-codes.txt', text)}
          >
            {m.settings_codes_save_button()}
          </button>
        </div>
        <p role="status" className="acct-status">
          {copied ? m.settings_codes_copied() : ''}
        </p>
        <div className="acct-actions">
          <button type="button" className="btn btn-primary" onClick={onDone}>
            {m.settings_codes_done_button()}
          </button>
        </div>
      </div>
      <AccountNote codes />
    </section>
  );
}
