import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router';
import { m } from '../i18n';
import { Component as Coverage } from './CoveragePage';
import { Component as Data } from './DataPage';
import { Component as Privacy } from './PrivacyPage';
import { Component as Safety } from './SafetyPage';

const pages = [
  ['about/coverage', Coverage, m.route_about_coverage, m.atlas_info_known],
  ['about/data', Data, m.route_about_data, m.atlas_info_sources],
  ['privacy', Privacy, m.route_privacy, m.atlas_info_local],
  ['safety', Safety, m.route_safety, m.trust_safety_aid],
] as const;

export const documents = pages.map(([path, Page, title, summary]) => ({
  path,
  head: renderToStaticMarkup(
    <>
      <title>{title() + ' | ' + m.app_wordmark()}</title>
      <meta name="description" content={summary()} />
    </>,
  ),
  body: renderToStaticMarkup(
    <StaticRouter location={'/' + path}>
      <main className="app-main app-main-wide">
        <Page />
        <a href="/">{m.route_home()}</a>
      </main>
    </StaticRouter>,
  ),
}));
