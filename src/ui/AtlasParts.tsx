import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { m } from '../i18n/paraglide/messages.js';
import { Icon } from './Icon';
import './AtlasParts.css';

type Content = {
  title: string;
  children: ReactNode;
  footer?: ReactNode;
};

// When a task replaces the focused row, return focus to the new heading.
function useTaskHeading(title: string) {
  const heading = useRef<HTMLHeadingElement>(null);
  const previous = useRef(title);
  useLayoutEffect(() => {
    const changed = previous.current !== title;
    previous.current = title;
    if (!changed || !heading.current?.getClientRects().length) return;
    heading.current.parentElement?.scrollTo(0, 0);
    if (document.activeElement === document.body) heading.current.focus({ preventScroll: true });
  }, [title]);
  return heading;
}

const heights = ['peek', 'half', 'full'] as const;
export type SheetHeight = (typeof heights)[number];

export type SheetProps = Content & {
  open: boolean;
  onClose: () => void;
  height: SheetHeight;
  onHeightChange: (height: SheetHeight) => void;
  expandLabel: string;
  shrinkLabel: string;
  closeLabel?: string;
};

export function Sheet({
  open,
  onClose,
  height,
  onHeightChange,
  expandLabel,
  shrinkLabel,
  closeLabel = m.app_icon_close_aria(),
  title,
  children,
  footer,
}: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const heading = useTaskHeading(title);
  const start = useRef<number | null>(null);
  const index = heights.indexOf(height);

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;
    const opener = document.activeElement;
    dialog.showModal();
    dialog.querySelector('.atlas-body')?.scrollTo(0, 0);
    return () => {
      dialog.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, [open]);

  function resize(direction: number) {
    const next = heights[index + direction];
    if (next) onHeightChange(next);
  }

  return (
    <dialog
      ref={ref}
      className="atlas-sheet"
      aria-labelledby={titleId}
      data-height={height}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="atlas-tools">
        <button type="button" className="btn btn-quiet atlas-close" onClick={onClose}>
          {closeLabel}
        </button>
        <div
          className="atlas-grip"
          aria-hidden="true"
          onPointerDown={(event) => {
            if (!event.isPrimary || event.button !== 0) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            start.current = event.clientY;
          }}
          onPointerUp={(event) => {
            if (!event.isPrimary || start.current === null) return;
            const travel = start.current - event.clientY;
            start.current = null;
            if (Math.abs(travel) >= 24) resize(Math.sign(travel));
          }}
          onPointerCancel={() => {
            start.current = null;
          }}
        />
        {[-1, 1].map((direction) => (
          <button
            key={direction}
            type="button"
            className="btn btn-icon-quiet atlas-resize"
            aria-label={direction === 1 ? expandLabel : shrinkLabel}
            aria-disabled={!heights[index + direction]}
            onClick={() => resize(direction)}
          >
            <Icon name="back" />
          </button>
        ))}
      </div>
      <div className="atlas-body" tabIndex={0} role="group" aria-labelledby={titleId}>
        <h2 ref={heading} tabIndex={-1} className="t-ask" id={titleId}>
          {title}
        </h2>
        {children}
      </div>
      {footer && <div className="atlas-foot">{footer}</div>}
    </dialog>
  );
}

export type TaskPanelProps = Content & { masthead?: ReactNode; onBack?: () => void };

export function TaskPanel({ masthead, title, children, footer, onBack }: TaskPanelProps) {
  const titleId = useId();
  const heading = useTaskHeading(title);
  return (
    <section className="atlas-panel" aria-labelledby={titleId}>
      {masthead && <div className="atlas-mast">{masthead}</div>}
      <div className="atlas-body" tabIndex={0} role="group" aria-labelledby={titleId}>
        {onBack && (
          <button type="button" className="btn btn-quiet" onClick={onBack}>
            <Icon name="back" />
            {m.place_back_button()}
          </button>
        )}
        <h1 ref={heading} tabIndex={-1} className="t-ask" id={titleId}>
          {title}
        </h1>
        {children}
      </div>
      {footer && <div className="atlas-foot">{footer}</div>}
    </section>
  );
}

export type TimetableRowProps = {
  icon: string;
  name: string;
  detail: string;
  time: string | number;
  unit: string;
  distance?: string;
  onClick?: () => void;
};

export function TimetableRow({ icon, name, detail, time, unit, distance, onClick }: TimetableRowProps) {
  const content = (
    <>
      <Icon name={icon} />
      <span className="atlas-place">
        <strong>{name}</strong>
        <span>{detail}</span>
      </span>
      <span className="atlas-time">
        <span>
          <strong>{time}</strong> {unit}
        </span>
        {distance && <span>{distance}</span>}
      </span>
    </>
  );
  return onClick ? (
    <button type="button" className="atlas-row" onClick={onClick}>
      {content}
    </button>
  ) : (
    <div className="atlas-row">{content}</div>
  );
}

export type NoticeProps = { tone?: 'caution' | 'blocked'; children: ReactNode };

export function Notice({ tone = 'caution', children }: NoticeProps) {
  return (
    <div className="atlas-notice" data-tone={tone}>
      <Icon name={tone === 'blocked' ? 'state-problem' : 'info'} />
      <div>{children}</div>
    </div>
  );
}
