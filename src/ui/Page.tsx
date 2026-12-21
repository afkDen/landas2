import { useEffect, type ReactNode } from 'react';
import { Link } from 'react-router';
import { m } from '../i18n';
import { Icon } from './Icon';

/**
 * Page layout primitives for screens without a map (DIRECTION.md §3): a content grid up to 1200 px with grouped cards
 * of rows, never a thin column on an empty field. Styles: src/app/shell.css (layout) and src/styles/base.css (cards).
 */
export function Page({ title, lead, titleId, back, actions, children, labelledBy }: {
  title: string;
  lead?: ReactNode;
  titleId?: string;
  /** A Back link for pages one step below a tab. */
  back?: { to: string; label?: string };
  actions?: ReactNode;
  children: ReactNode;
  labelledBy?: string;
}) {
  const id = titleId ?? 'page-title';
  // A screen reader's list of tabs and the browser's history tell these pages apart by name.
  useEffect(() => {
    const before = document.title;
    document.title = `${title} | ${m.app_wordmark()}`;
    return () => {
      document.title = before;
    };
  }, [title]);
  return (
    <section className="r2-page" aria-labelledby={labelledBy ?? id}>
      <div className="r2-page-inner">
        <header className="r2-page-head">
          <div>
            {back && (
              <Link className="r2-back" to={back.to}>
                <Icon name="back" weight="bold" />
                {back.label ?? m.shell_back()}
              </Link>
            )}
            <h1 id={id}>{title}</h1>
            {lead && <p>{lead}</p>}
          </div>
          {actions}
        </header>
        {children}
      </div>
    </section>
  );
}

/** Two columns on the desktop (7/5) or three equal ones; one column on the phone and at twice-as-large text. */
export function PageGrid({ cols = 2, children }: { cols?: 2 | 3; children: ReactNode }) {
  return <div className={`r2-grid r2-grid-${cols}`}>{children}</div>;
}

export function Col({ children }: { children: ReactNode }) {
  return <div className="r2-col">{children}</div>;
}

/** A group: a 20 px title over a card (DIRECTION §3, "grouping, not rules"). */
export function Section({ title, id, children, end }: { title: string; id?: string; children: ReactNode; end?: ReactNode }) {
  return (
    <section className="r2-section r2-cq" aria-labelledby={id}>
      <div className="r2-section-head">
        <h2 className="r2-section-title" id={id}>{title}</h2>
        {end}
      </div>
      {children}
    </section>
  );
}

export function Card({ children, pad }: { children: ReactNode; pad?: boolean }) {
  return <div className={pad ? 'r2-card r2-card-pad' : 'r2-card'}>{children}</div>;
}

export type Tone = 'neutral' | 'ok' | 'warn' | 'jade';

export interface RowProps {
  icon?: string;
  tone?: Tone;
  title: ReactNode;
  sub?: ReactNode;
  end?: ReactNode;
  /** A link inside the app; shows a chevron. */
  to?: string;
  state?: unknown;
  onClick?: () => void;
}

function RowInner({ icon, tone = 'neutral', title, sub, end, chevron }: RowProps & { chevron?: boolean }) {
  return (
    <>
      {icon && (
        <span className={tone === 'neutral' ? 'lead' : `lead ${tone}`} aria-hidden="true">
          <Icon name={icon} variant="tint" />
        </span>
      )}
      <span className="text">
        <b>{title}</b>
        {sub && <span>{sub}</span>}
      </span>
      {end ?? (chevron ? <Icon name="chevron-right" className="chev" /> : <span />)}
    </>
  );
}

/** A 64 px row: tile, title, one supporting line, trailing value or chevron. A link, a button or plain text. */
export function Row(props: RowProps) {
  if (props.to) return <Link className="r2-row" to={props.to} state={props.state}><RowInner {...props} chevron /></Link>;
  if (props.onClick) return <button type="button" className="r2-row" onClick={props.onClick}><RowInner {...props} chevron /></button>;
  return <div className="r2-row"><RowInner {...props} /></div>;
}

/** A card of rows, as a list for screen readers. */
export function Rows({ rows, label }: { rows: Array<RowProps & { key: string }>; label?: string }) {
  return (
    <div className="r2-card">
      <ul className="r2-rows" aria-label={label}>
        {rows.map(({ key, ...row }) => <li key={key}><Row {...row} /></li>)}
      </ul>
    </div>
  );
}

/** Inset notice: neutral, caution (amber) or problem; icon, bold sentence, one supporting line, optional action. */
export function Notice({ tone = 'neutral', icon, title, children, action }: {
  tone?: 'neutral' | 'warn' | 'problem';
  icon?: string;
  title: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
}) {
  const glyph = icon ?? (tone === 'problem' ? 'state-problem' : tone === 'warn' ? 'state-unknown' : 'info');
  return (
    <div className={tone === 'neutral' ? 'r2-notice' : `r2-notice ${tone}`}>
      <Icon name={glyph} weight="bold" />
      <div>
        <b>{title}</b>
        {children && <p>{children}</p>}
        {action}
      </div>
    </div>
  );
}

/** Focused task (sign in, recovery, first run): a centred card on the canvas. */
export function FocusCard({ children, labelledBy }: { children: ReactNode; labelledBy?: string }) {
  return (
    <section className="r2-focus" aria-labelledby={labelledBy}>
      <div className="r2-focus-card">{children}</div>
    </section>
  );
}
