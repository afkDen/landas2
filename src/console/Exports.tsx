import { useState } from 'react';
import { m } from '../i18n';
import { Icon } from '../ui/Icon';
import { downloadExport, type AreaView } from './api';

/**
 * Evidence files for the area (AC21; THREAT_MODEL C6). Both formats carry the same facts and the same label at the
 * top and bottom; the server writes each download to the activity log with its file number.
 */
export function Exports({ view }: { view: AreaView | null | undefined }) {
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'failed'>('idle');
  if (view === undefined) return <p role="status">{m.app_loading()}</p>;
  if (view === null) return <p role="alert">{m.console_load_failed()}</p>;
  const get = async (kind: 'csv' | 'pdf') => {
    setState('busy');
    setState((await downloadExport(view.area.code, kind)) ? 'done' : 'failed');
  };
  return (
    <section className="console-block console-exports" aria-labelledby="exports-title">
      <h2 id="exports-title">{m.console_exports_title()}</h2>
      <p>{m.console_exports_intro({ area: view.area.name })}</p>
      <p className="console-label">
        <Icon name="info" />
        <span>{m.console_exports_label_note({ label: m.console_export_label() })}</span>
      </p>
      <div className="console-actions">
        <button type="button" className="btn btn-primary" disabled={state === 'busy'} onClick={() => get('pdf')}>
          <Icon name="download" />
          {m.console_exports_pdf_button()}
        </button>
        <button type="button" className="btn btn-secondary" disabled={state === 'busy'} onClick={() => get('csv')}>
          <Icon name="download" />
          {m.console_exports_csv_button()}
        </button>
      </div>
      <p role="status">{state === 'done' ? m.console_exports_done() : state === 'busy' ? m.console_exports_busy() : ''}</p>
      {state === 'failed' && <p role="alert">{m.console_exports_failed()}</p>}
      <details className="console-more" data-disclosure="more">
        <summary>{m.console_more_button()}</summary>
        <p>{m.console_exports_more_bp344()}</p>
        <p>{m.console_exports_more_inside()}</p>
        <p>{m.console_exports_more_limit()}</p>
      </details>
    </section>
  );
}
