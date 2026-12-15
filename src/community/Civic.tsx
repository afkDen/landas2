import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Icon } from '../ui/Icon';
import './civic.css';

export function Civic({
  title,
  intro,
  children,
  note,
  className = '',
}: {
  title: string;
  intro: string;
  children: ReactNode;
  note?: ReactNode;
  className?: string;
}) {
  return (
    <section className={`folio civic ${className}`}>
      <header className="folio-heading">
        <h1>{title}</h1>
        <p>{intro}</p>
      </header>
      <div className="folio-body civic-sheet">{children}</div>
      {note && <aside className="folio-note folio-tip">{note}</aside>}
    </section>
  );
}

export function Path({
  to,
  icon,
  children,
  detail,
}: {
  to: string;
  icon: string;
  children: ReactNode;
  detail?: string;
}) {
  return (
    <Link className="civic-path" to={to}>
      <Icon name={icon} />
      <span>
        {children}
        {detail && <small>{detail}</small>}
      </span>
    </Link>
  );
}
