import { useState } from 'react';
import { Link } from 'react-router';
import { m } from '../i18n';
import { readRecent } from '../search/recent';
import { Sheet, type SheetHeight } from '../ui/AtlasParts';
import { Icon } from '../ui/Icon';
import { Turtle } from '../ui/Turtle';

function YouMenu({ onClose }: { onClose: () => void }) {
  const [height, setHeight] = useState<SheetHeight>('full');
  const groups = [
    [m.atlas_home_walking(), [
      ['/plan', m.route_plan()], ['/profiles', m.atlas_home_needs()], ['/offline', m.offline_title()],
      ['/hatid/new', m.route_hatid_new()], ['/settings', m.route_settings()], ['/account', m.route_account()],
    ]],
    [m.atlas_home_help(), [
      ['/report/new', m.route_report_new()], ['/me/reports', m.route_my_reports()], ['/community', m.map_checked_more_help_link()],
    ]],
    [m.atlas_home_about(), [
      ['/about/coverage', m.route_about_coverage()], ['/about/data', m.route_about_data()],
      ['/privacy', m.route_privacy()], ['/safety', m.route_safety()],
    ]],
  ] as const;
  return (
    <Sheet open height={height} onHeightChange={setHeight} onClose={onClose} title={m.atlas_home_you()}
      expandLabel={m.atlas_home_expand()} shrinkLabel={m.atlas_home_shrink()}>
      <nav className="home-menu" aria-label={m.atlas_home_you()}>
        {groups.map(([title, links]) => (
          <section key={title}>
            <h3>{title}</h3>
            {links.map(([to, label]) => <Link key={to} to={to}>{label}<Icon name="back" /></Link>)}
          </section>
        ))}
      </nav>
    </Sheet>
  );
}

// The curve of the shore echoes the trail through the foothills.
function Shore() {
  return (
    <div className="home-shore">
      <p className="t-title">{m.atlas_home_pace()}</p>
      <svg aria-hidden="true" viewBox="0 0 480 210" fill="none">
        <circle cx="370" cy="69" r="40" fill="var(--luyang-soft)" />
        <path d="M0 119Q59 89 116 108T236 94L305 64Q328 56 348 74L380 90L445 52L480 65V210H0Z" fill="var(--shore-far)" />
        <path d="M0 124Q57 102 119 118T242 111Q304 80 360 99T480 82V210H0Z" fill="var(--shore-mid)" />
        <path d="M0 143Q77 111 185 141T358 144Q413 117 480 110V210H0Z" fill="var(--shore-near)" />
        <path d="M290 100Q365 103 300 114T281 132Q430 149 234 210H122Q407 144 274 135Q215 125 297 112T290 100Z" fill="var(--surface)" />
        <g stroke="var(--pawikan)" strokeLinecap="round" strokeWidth="2">
          <path d="M225 64q8-1 12 5 2-7 10-9m-53 18q6-1 9 4 3-6 8-6M37 156l-5-7m10 6 3-11m4 11 4-5m346 40-6-6m11 5 2-10m4 10 4-4" />
          <path d="M0 166q57-22 136-8m-136 24q65-23 141-16m152 42q95-52 187-57m-86 18q43-13 86-14" opacity=".45" />
        </g>
        <g fill="var(--pawikan)">
          <path d="M71 144q17-25 9-65 15 35-1 65Z"/>
          <path d="M81 82q-17-26-42-4 18-5 33 4-25-6-31 23 15-19 37-20-13 5-10 24l14-23q18 4 21 21 5-20-12-24l28 5q-10-17-33-8 7-13 28-14-27-10-33 12-3-23-24-20Z"/>
        </g>
      </svg>
      <Turtle size={125} />
    </div>
  );
}

export function HomePanel() {
  const [menu, setMenu] = useState(false);
  const [recent] = useState(readRecent);
  const shortcuts = [
    ['/plan', 'navigate', m.route_plan(), m.atlas_home_plan()],
    ['/profiles', 'profile-standard', m.atlas_home_needs(), m.atlas_home_profile()],
    ['/offline', 'download', m.offline_title(), m.atlas_home_download()],
  ] as const;
  return (
    <section className="home-panel" aria-labelledby="home-title">
      <div className="home-mast">
        <div className="home-brand"><Link to="/" aria-label={m.app_name()}>
          <img width="40" height="40" alt="" src="/icons/mark.svg" />
          {m.app_wordmark()}</Link><small>{m.app_tagline()}</small></div>
        <button type="button" className="btn home-you" onClick={() => setMenu(true)} aria-haspopup="dialog">
          <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M3 12h18M3 18h12"/></svg>
          {m.atlas_home_you()}
        </button>
      </div>
      {menu && <YouMenu onClose={() => setMenu(false)} />}
      <div className="home-ask">
        <h1 id="home-title" aria-label={m.map_search_button()}>
          <span>{m.map_search_button()}</span>
          <Link to="/search" className="btn btn-primary search-entry" aria-label={m.place_search_link() + ". " + m.map_search_button()} aria-keyshortcuts="/">
            <Icon name="search" />
            <span>{m.map_search_button()}</span>
            <span>{m.place_search_link()}</span>
            <kbd aria-hidden="true">/</kbd>
          </Link>
        </h1>
        <Link className="btn home-plan" to="/plan"><Icon name="navigate" />{m.route_plan()}</Link>
        {recent.length > 0 && (
          <nav className="home-recent" aria-label={m.search_recent_aria()}>
            {recent.slice(0, 3).map(place => (
              <Link key={place.id} to={'/place/' + encodeURIComponent(place.id)} state={{ place }}>
                <Icon name="place" /><span>{place.name}</span>
              </Link>
            ))}
          </nav>
        )}
      </div>
      <nav className="home-shortcuts" aria-label={m.route_plan()}>
        {shortcuts.map(([to, icon, label, hint]) => (
          <Link key={to} to={to}>
            <Icon name={icon} size={32} />
            <span>{label}<small>{hint}</small></span>
            <Icon name="back" />
          </Link>
        ))}
      </nav>
      <Shore />
    </section>
  );
}
