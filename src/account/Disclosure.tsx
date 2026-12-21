import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import './disclosure.css';

/**
 * The "More info" / "Why?" control from DESIGN.md §12.1: a full-width text button that opens a region in place,
 * closed by default, never a modal. `data-disclosure` lets the banned-terms scan apply the right scope.
 */
export function Disclosure({ label, kind = 'more', children }: { label: string; kind?: 'more' | 'why'; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="disclosure">
      <button
        type="button"
        className="disclosure-button"
        aria-expanded={open}
        aria-controls={id}
        id={`${id}-button`}
        onClick={() => setOpen((v) => !v)}
      >
        <span>{label}</span>
        <svg className="disclosure-chevron" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false">
          <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <div id={id} role="region" aria-labelledby={`${id}-button`} className="disclosure-panel" data-disclosure={kind} hidden={!open}>
        {children}
      </div>
    </div>
  );
}
