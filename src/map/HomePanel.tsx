import { useState } from 'react';
import { Link } from 'react-router';
import { savedName, useActiveProfile } from '../app/active-profile';
import { m } from '../i18n';
import { getShortcuts } from '../places/saved-places';
import { readRecent } from '../search/recent';
import type { CoverageArea } from './coverage';
import { kindIcon } from '../search/kinds';
import { Icon } from '../ui/Icon';
import { NeedsRow } from '../ui/NeedsRow';
import { Rows, Section } from '../ui/Page';

const AREA = {
  well: ['state-ok', m.map_checked_badge_well],
  partly: ['checked-partly', m.map_checked_badge_partly],
  not: ['state-unknown', m.map_checked_badge_not],
} as const;

/**
 * Map home's task surface (DIRECTION.md §2, SCREENS W2-HOME): the search field, recent places, your needs and the next
 * things you can do. The same body sits in the phone's sheet and the desktop panel. The map-home wave adds "Near you"
 * and walking times; this shell version only shows what the app already knows on this phone.
 */
export function HomePanel({ wide, area }: { wide: boolean; area: CoverageArea | null }) {
  const [recent] = useState(readRecent);
  const [shortcuts] = useState(getShortcuts);
  const profile = useActiveProfile();
  return (
    <>
      <h1 id="home-title" className={wide ? 'r2-title' : 'sr'}>{m.shell_home_title()}</h1>
      <Link to="/search" className="r2-search" aria-keyshortcuts="/">
        <Icon name="search" />
        <span>{m.shell_search_placeholder()}</span>
        {wide && <kbd aria-hidden="true">/</kbd>}
      </Link>
      {recent.length > 0 && !wide && (
        <nav className="r2-chips" aria-label={m.search_recent_aria()}>
          {recent.slice(0, 4).map((place) => (
            <Link key={place.id} className="r2-chip" to={'/place/' + encodeURIComponent(place.id)} state={{ place }}>
              <Icon name={kindIcon(place.kind)} />
              <span>{place.name}</span>
            </Link>
          ))}
        </nav>
      )}
      <NeedsRow profile={profile} name={savedName(profile)} />
      {recent.length > 0 && wide && (
        <Section title={m.shell_home_recent()} id="home-recent">
          <Rows label={m.search_recent_aria()} rows={recent.slice(0, 3).map((place) => ({
            key: place.id, icon: kindIcon(place.kind), tone: 'jade', title: place.name, sub: place.area,
            to: '/place/' + encodeURIComponent(place.id), state: { place },
          }))} />
        </Section>
      )}
      {wide && (
        <Section title={m.shell_saved_title()} id="home-saved">
          <Rows rows={(['home', 'work'] as const).map((kind) => {
            const place = shortcuts[kind];
            const title = kind === 'home' ? m.shell_saved_home() : m.shell_saved_work();
            return place
              ? { key: kind, icon: kind === 'home' ? 'home' : 'place', tone: 'jade' as const, title, sub: place.name, to: '/place/' + encodeURIComponent(place.id), state: { place } }
              : { key: kind, icon: kind === 'home' ? 'home' : 'place', title, sub: m.shell_saved_not_set(), to: '/saved' };
          })} />
        </Section>
      )}
      <Section title={m.shell_home_more()} id="home-more">
        <Rows rows={[
          { key: 'plan', icon: 'navigate', tone: 'ok', title: m.route_plan(), sub: m.shell_sub_plan(), to: '/plan' },
          { key: 'offline', icon: 'download', title: m.offline_title(), sub: m.shell_sub_offline(), to: '/offline' },
          { key: 'hatid', icon: 'share', title: m.route_hatid_new(), sub: m.shell_sub_hatid(), to: '/hatid/new' },
        ]} />
      </Section>
      {area && (
        <div className="r2-card r2-cq">
          <div className="r2-row">
            <span className="lead" aria-hidden="true"><Icon name={AREA[area.level][0]} variant="tint" /></span>
            <span className="text">
              <b>{AREA[area.level][1]({ placeName: area.name })}</b>
              <span>{m.shell_area_sub()}</span>
            </span>
            <Link className="r2-link" to="/about/coverage">{m.shell_area_how()}</Link>
          </div>
        </div>
      )}
    </>
  );
}
