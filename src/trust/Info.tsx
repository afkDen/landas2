import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { m } from '../i18n';
import { Icon } from '../ui/Icon';
import { Rows, Section } from '../ui/Page';
import { Turtle } from '../ui/Turtle';
import './info.css';

type Name = 'coverage' | 'safety' | 'privacy' | 'data';

/**
 * An about page: the short version in the first view on the left, what goes with it (a map, what you can do) and the
 * other about pages on the right. Longer answers open in place. Also written to a static page at build time
 * (render.tsx), so the first paragraph under the title is the page's description.
 */
export function Info({ name, title, intro, tip, children, side }: {
  name: Name;
  title: string;
  intro: string;
  tip: string;
  children: ReactNode;
  side?: ReactNode;
}) {
  const pages: Array<{ key: Name; icon: string; title: string; sub: string; to: string }> = [
    { key: 'coverage', icon: 'checked-partly', title: m.route_about_coverage(), sub: m.shell_sub_coverage(), to: '/about/coverage' },
    { key: 'safety', icon: 'state-ok', title: m.route_safety(), sub: m.shell_sub_safety(), to: '/safety' },
    { key: 'privacy', icon: 'info', title: m.route_privacy(), sub: m.shell_sub_privacy(), to: '/privacy' },
    { key: 'data', icon: 'layers', title: m.route_about_data(), sub: m.shell_sub_data(), to: '/about/data' },
  ];
  return (
    <article className="r2-page info" aria-labelledby="page-title">
      <div className="r2-page-inner">
        <header className="r2-page-head">
          <div>
            <Link className="r2-back" to="/you">
              <Icon name="back" weight="bold" />
              {m.shell_you_title()}
            </Link>
            <h1 id="page-title">{title}</h1>
            <p>{intro}</p>
          </div>
        </header>
        <div className="r2-grid r2-grid-2">
          <div className="r2-col">{children}</div>
          <div className="r2-col">
            {side}
            <Section title={m.share_trust_others()} id="info-others">
              <Rows rows={pages.filter((p) => p.key !== name)} />
            </Section>
            <div className="info-tip">
              <Turtle state="explaining" size={88} moving={false} />
              <p>{tip}</p>
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}

/** A longer answer that opens in place, with a line that says enough on its own. */
export function Topic({ title, sub, icon, children }: { title: string; sub?: string; icon?: string; children: ReactNode }) {
  return (
    <details data-disclosure="more">
      <summary>
        {icon && (
          <span className="info-tile" aria-hidden="true">
            <Icon name={icon} variant="tint" />
          </span>
        )}
        <span className="info-topic">
          <b>{title}</b>
          {sub && <span>{sub}</span>}
        </span>
      </summary>
      <div>{children}</div>
    </details>
  );
}

export function Topics({ children }: { children: ReactNode }) {
  return <div className="r2-card info-topics">{children}</div>;
}
