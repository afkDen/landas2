import type { ReactNode } from 'react';
import { m } from '../i18n';
import { Icon } from './Icon';
import { Notice } from './Page';
import { Turtle } from './Turtle';
import type { TurtleState } from './Turtle';

/**
 * Shared empty, loading, error and offline states (DIRECTION.md §5). Plain words, one action, never a code. The turtle
 * appears only in empty states and brand moments, never in errors that may be worrying.
 */

/** The turtle with the empty state's one duotone object beside it (manifest.json `emptyStates`). */
export function EmptyArt({ object, turtle = 'empty', size }: { object?: string; turtle?: TurtleState; size: number }) {
  if (!object) return <Turtle state={turtle} size={size} moving={false} />;
  return (
    <span className="r2-empty-pair">
      <Turtle state={turtle} size={size} moving={false} />
      <Icon name={object} variant="duo" className="r2-empty-obj" />
    </span>
  );
}

/** Inside a card: the turtle (and the state's object) beside a bold line, one sentence and one action link. */
export function EmptyState({ title, children, action, turtle = 'empty', object, headingLevel = 3 }: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  turtle?: TurtleState;
  /** saved, report, download, check-street or mapathon */
  object?: string;
  headingLevel?: 2 | 3;
}) {
  const H = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <div className="r2-empty">
      <EmptyArt object={object} turtle={turtle} size={88} />
      <div>
        <H>{title}</H>
        {children && <p className="r2-sub">{children}</p>}
        {action}
      </div>
    </div>
  );
}

/** A whole page with nothing in it yet: brand moment, Fraunces title, the turtle, one or two actions. */
export function EmptyPage({ title, children, actions, turtle = 'empty', object }: {
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
  turtle?: TurtleState;
  object?: string;
}) {
  return (
    <div className="r2-empty-hero">
      <EmptyArt object={object} turtle={turtle} size={140} />
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {actions && <div className="r2-actions">{actions}</div>}
    </div>
  );
}

/** Skeleton rows the size of the real rows, announced once as loading. */
export function LoadingRows({ count = 3, label }: { count?: number; label?: string }) {
  return (
    <div className="r2-card" role="status" aria-label={label ?? m.shell_loading_rows()}>
      {Array.from({ length: count }, (_, i) => (
        <div className="r2-skel" key={i} aria-hidden="true">
          <i />
          <div><b /><span /></div>
        </div>
      ))}
    </div>
  );
}

/** What happened and what to do, with one action ("Try again"). */
export function ErrorState({ title, children, onRetry, retryLabel }: {
  title: string;
  children?: ReactNode;
  onRetry?: () => void;
  retryLabel?: string;
}) {
  return (
    <div role="alert">
      <Notice tone="problem" title={title} action={onRetry && (
        <button type="button" className="r2-link" onClick={onRetry}>{retryLabel ?? m.shell_error_retry()}</button>
      )}>
        {children}
      </Notice>
    </div>
  );
}

/** The offline line: what still works without signal. */
export function OfflineNote({ children }: { children?: ReactNode }) {
  return (
    <Notice tone="neutral" icon="download" title={m.shell_offline_line()}>
      {children}
    </Notice>
  );
}
