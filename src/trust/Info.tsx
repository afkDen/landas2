import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Turtle } from '../ui/Turtle';
import './info.css';

type Props = { title: string; intro: string; tip: string; to: string; link: string; children: ReactNode };

export function Info({ title, intro, tip, to, link, children }: Props) {
  return (
    <article className="folio atlas-info">
      <header className="folio-heading">
        <h1>{title}</h1>
        <p>{intro}</p>
      </header>
      <div className="folio-body">
        {children}
        <Link className="info-next" to={to}>
          {link}
          <span aria-hidden="true">→</span>
        </Link>
      </div>
      <aside className="folio-note folio-tip">
        <Turtle state="explaining" size={112} />
        <p>{tip}</p>
      </aside>
    </article>
  );
}

export function Topic({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details data-disclosure="more">
      <summary>{title}</summary>
      <div>{children}</div>
    </details>
  );
}
