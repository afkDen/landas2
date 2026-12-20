import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { m } from '../../i18n';
import { getRecentTrips, getShortcuts, savedPlaces, subscribeSavedPlaces } from '../../places/saved-places';
import { readRecent } from '../../search/recent';
import type { SearchResult } from '../../search/engine';
import { kindIcon, kindLabel } from '../../search/kinds';
import { Icon } from '../../ui/Icon';
import { Col, Page, PageGrid, Rows, Section, type RowProps } from '../../ui/Page';
import { EmptyArt } from '../../ui/States';

/**
 * Saved tab (shell placeholder until the Saved screen is rebuilt): what this phone keeps, read from the real stores:
 * Home and Work, saved places, recent walks, recent searches, and the way to maps for use without signal.
 */
function useSaved() {
  const read = () => ({ places: savedPlaces(), shortcuts: getShortcuts(), trips: getRecentTrips(), recent: readRecent() });
  const [state, setState] = useState(read);
  useEffect(() => subscribeSavedPlaces(() => setState(read())), []);
  return state;
}

const placeRow = (p: SearchResult, key: string, icon = kindIcon(p.kind)): RowProps & { key: string } => ({
  key, icon, tone: 'jade', title: p.name, sub: p.area || kindLabel(p.kind), to: `/place/${encodeURIComponent(p.id)}`, state: { place: p },
});

export function Component() {
  const { places, shortcuts, trips, recent } = useSaved();
  const anything = places.length > 0 || shortcuts.home || shortcuts.work;
  const shortcutRows = (['home', 'work'] as const).map((kind): RowProps & { key: string } => {
    const place = shortcuts[kind];
    const title = kind === 'home' ? m.shell_saved_home() : m.shell_saved_work();
    return place
      ? { ...placeRow(place, kind, kind === 'home' ? 'home' : 'place'), title, sub: place.name }
      : { key: kind, icon: kind === 'home' ? 'home' : 'place', title, sub: m.shell_saved_not_set() };
  });

  return (
    <Page title={m.shell_saved_title()} lead={m.shell_saved_lead()}>
      {!anything && (
        <section className="r2-hero r2-decal" aria-labelledby="saved-empty">
          <div>
            <h2 id="saved-empty" className="t-brand r2-hero-title">{m.shell_saved_empty_title()}</h2>
            <p>{m.shell_saved_empty_body()}</p>
            <div className="r2-actions">
              <Link className="r2-btn r2-btn-secondary" to="/search">
                <Icon name="search" weight="bold" />
                {m.shell_saved_empty_action()}
              </Link>
            </div>
          </div>
          <EmptyArt object="saved" turtle="explaining" size={150} />
        </section>
      )}
      <PageGrid>
        <Col>
          <Section title={m.shell_saved_places()} id="saved-places">
            <Rows rows={[...shortcutRows, ...places.map((p) => placeRow(p, p.id))]} />
          </Section>
          {trips.length > 0 && (
            <Section title={m.shell_saved_recent_trips()} id="saved-trips">
              <Rows rows={trips.map((t) => ({
                key: `${t.from.id}-${t.to.id}-${t.at}`, icon: 'navigate', title: t.to.name,
                sub: m.shell_saved_trip({ from: t.from.name, to: t.to.name }), to: '/plan',
              }))} />
            </Section>
          )}
        </Col>
        <Col>
          <Section title={m.shell_saved_offline()} id="saved-offline">
            <Rows rows={[{ key: 'offline', icon: 'download', tone: 'ok', title: m.offline_title(), sub: m.shell_sub_offline(), to: '/offline' }]} />
          </Section>
          <Section title={m.shell_saved_recent()} id="saved-recent">
            {recent.length > 0 ? (
              <Rows rows={recent.slice(0, 5).map((p) => ({ ...placeRow(p, `r-${p.id}`), tone: 'neutral' as const }))} />
            ) : (
              <Link className="r2-search" to="/search">
                <Icon name="search" weight="bold" />
                {m.shell_search_placeholder()}
              </Link>
            )}
          </Section>
        </Col>
      </PageGrid>
    </Page>
  );
}
