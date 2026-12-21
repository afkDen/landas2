import { useState } from 'react';
import { Disclosure } from '../account/Disclosure';
import { m } from '../i18n';
import { Icon } from '../ui/Icon';
import { Col, Notice, PageGrid, Rows, Section } from '../ui/Page';
import { ErrorState, LoadingRows } from '../ui/States';
import { downloadExport, type AreaView } from './api';

/**
 * Evidence files for the area (AC21; THREAT_MODEL C6). Both formats carry the same facts and the same label at the
 * top and bottom; the server writes each download to the activity log with its file number.
 */
export function Exports({ view, retry }: { view: AreaView | null | undefined; retry: () => void }) {
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'failed'>('idle');
  if (view === undefined) return <LoadingRows count={2} label={m.app_loading()} />;
  if (view === null) return <ErrorState title={m.console_load_failed()} onRetry={retry} retryLabel={m.console_retry_button()} />;
  const get = async (kind: 'csv' | 'pdf') => {
    setState('busy');
    setState((await downloadExport(view.area.code, kind)) ? 'done' : 'failed');
  };
  const file = ({ kind, title, body, button }: { kind: 'pdf' | 'csv'; title: string; body: string; button: string }) => (
    <div key={kind} className="r2-card r2-card-pad console-file">
      <div>
        <h3>{title}</h3>
        <p className="r2-sub">{body}</p>
      </div>
      <button type="button" className={kind === 'pdf' ? 'r2-btn r2-btn-primary' : 'r2-btn r2-btn-secondary'} disabled={state === 'busy'} onClick={() => void get(kind)}>
        <Icon name="download" />
        {button}
      </button>
    </div>
  );
  const files = [
    file({ kind: 'pdf', title: m.console_exports_pdf_title(), body: m.console_exports_pdf_body(), button: m.console_exports_pdf_button() }),
    file({ kind: 'csv', title: m.console_exports_csv_title(), body: m.console_exports_csv_body(), button: m.console_exports_csv_button() }),
  ];
  return (
    <PageGrid>
      <Col>
        <section className="r2-section" aria-labelledby="exports-title">
          <h2 className="r2-section-title" id="exports-title">{m.console_exports_title()}</h2>
          <p>{m.console_exports_intro({ area: view.area.name })}</p>
          {files}
          <p role="status">{state === 'done' ? m.console_exports_done() : state === 'busy' ? m.console_exports_busy() : ''}</p>
          {state === 'failed' && <ErrorState title={m.console_exports_failed()} />}
        </section>
      </Col>
      <Col>
        <Section title={m.console_exports_inside()} id="exports-inside">
          <Rows rows={[
            { key: 'barriers', icon: 'report-confirmed', title: m.console_exports_inside_barriers() },
            { key: 'repairs', icon: 'state-ok', title: m.console_exports_inside_repairs() },
            { key: 'areas', icon: 'map', title: m.console_exports_inside_areas() },
            { key: 'private', icon: 'you', title: m.console_exports_inside_private() },
          ]} />
          <Notice title={m.console_exports_label_note({ label: m.console_export_label() })} />
          <Disclosure label={m.console_more_button()}>
            <p>{m.console_exports_more_bp344()}</p>
            <p>{m.console_exports_more_inside()}</p>
            <p>{m.console_exports_more_limit()}</p>
          </Disclosure>
        </Section>
      </Col>
    </PageGrid>
  );
}
