import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { m } from '../../i18n';
import { AREAS_CHANNEL, listAreas, type SavedArea } from '../../offline/db';
import { useLowData } from '../../offline/low-data';
import { frame, PictureMap, type PicturePlace } from '../../offline/PictureMap';
import { sizeWords } from '../../offline/words';
import { getRecentTrips, getShortcuts, savedPlaces, subscribeSavedPlaces } from '../../places/saved-places';
import { useWalkTimes } from '../../places/walk-times';
import { trip } from '../../routing/trip';
import type { SearchResult } from '../../search/engine';
import { kindIcon, kindLabel } from '../../search/kinds';
import { readRecent } from '../../search/recent';
import { Icon } from '../../ui/Icon';
import { Card, Col, Page, PageGrid, Rows, Section, type RowProps } from '../../ui/Page';
import { EmptyArt, EmptyState } from '../../ui/States';
import './hubs.css';

type KeyedRow = RowProps & { key: string };
const FIND = '/?find=1';

function useSaved() {
  const read = () => ({ places: savedPlaces(), shortcuts: getShortcuts(), trips: getRecentTrips(), recent: readRecent() });
  const [state, setState] = useState(read);
  useEffect(() => subscribeSavedPlaces(() => setState(read())), []);
  return state;
}

function useAreas(): SavedArea[] | null {
  const [areas, setAreas] = useState<SavedArea[] | null>(null);
  useEffect(() => {
    const read = () => void listAreas().then(setAreas, () => setAreas([]));
    read();
    if (typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel(AREAS_CHANNEL);
    channel.onmessage = read;
    return () => channel.close();
  }, []);
  return areas;
}

/**
 * Saved tab: everything this phone keeps for the walker. The places come first, on a map and as rows with the walking
 * time from where they are; then walks to repeat, and the maps that work without signal.
 */
export function Component() {
  const { places, shortcuts, trips, recent } = useSaved();
  const areas = useAreas();
  const lowData = useLowData();
  const navigate = useNavigate();
  const { home, work } = shortcuts;

  const pins = useMemo<PicturePlace[]>(() => {
    const at = (p: SearchResult, name: string, kind?: PicturePlace['kind']): PicturePlace => ({ id: p.id, lon: p.lon, lat: p.lat, name, kind });
    const own = new Set([home?.id, work?.id]);
    return [
      ...(home ? [at(home, m.shell_saved_home(), 'home')] : []),
      ...(work ? [at(work, m.shell_saved_work(), 'work')] : []),
      ...places.filter((p) => !own.has(p.id)).map((p) => at(p, p.name)),
    ];
  }, [places, home, work]);
  const times = useWalkTimes(pins);
  const anything = pins.length > 0;

  const walk = (id: string) => {
    const min = times.get(id);
    return min === undefined ? undefined : (
      <span className="end">
        {m.share_saved_walk({ min })}
        <Icon name="chevron-right" className="chev" />
      </span>
    );
  };
  const placeRow = (p: SearchResult): KeyedRow => ({
    key: p.id, icon: kindIcon(p.kind), tone: 'jade', title: p.name, sub: p.area || kindLabel(p.kind),
    to: `/place/${encodeURIComponent(p.id)}`, state: { place: p }, end: walk(p.id),
  });
  const shortcutRows = (['home', 'work'] as const).map((kind): KeyedRow => {
    const place = shortcuts[kind];
    const title = kind === 'home' ? m.shell_saved_home() : m.shell_saved_work();
    return place
      ? { ...placeRow(place), key: kind, icon: kind === 'home' ? 'home' : 'place', title, sub: place.name }
      : {
          key: kind, icon: kind === 'home' ? 'home' : 'place', title, to: FIND,
          sub: kind === 'home' ? m.share_saved_home_unset() : m.share_saved_work_unset(),
        };
  });

  return (
    <Page title={m.shell_saved_title()} lead={m.shell_saved_lead()}>
      {!anything && (
        <section className="r2-hero r2-decal" aria-labelledby="saved-empty">
          <div>
            <h2 id="saved-empty" className="t-brand r2-hero-title">{m.shell_saved_empty_title()}</h2>
            <p>{m.shell_saved_empty_body()}</p>
            <div className="r2-actions">
              <Link className="r2-btn r2-btn-primary" to={FIND}>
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
          <Section
            title={m.shell_saved_places()}
            id="saved-places"
            end={anything ? <Link className="r2-link" to={FIND}>{m.share_saved_add()}</Link> : undefined}
          >
            <Rows rows={[...shortcutRows, ...places.filter((p) => p.id !== home?.id && p.id !== work?.id).map(placeRow)]} />
          </Section>
          {!anything && !trips.length && (
            <Section title={m.share_saved_keep()} id="saved-keep">
              <Rows rows={[
                { key: 'near', icon: 'place', tone: 'ok', title: m.share_saved_keep_places(), sub: m.share_saved_keep_places_sub() },
                { key: 'walks', icon: 'navigate', tone: 'ok', title: m.shell_saved_recent_trips(), sub: m.share_saved_keep_walks_sub() },
                { key: 'pins', icon: 'report', tone: 'ok', title: m.route_my_reports(), sub: m.shell_sub_my_reports(), to: '/me/reports' },
              ]} />
            </Section>
          )}
          {trips.length > 0 && (
            <Section title={m.shell_saved_recent_trips()} id="saved-trips">
              <Rows rows={trips.map((t) => ({
                key: `${t.from.id}-${t.to.id}-${t.at}`, icon: 'navigate', title: t.to.name,
                sub: m.share_saved_from({ from: t.from.name }),
                onClick: () => {
                  trip.places = { from: t.from, to: t.to };
                  void navigate('/plan');
                },
              }))} />
            </Section>
          )}
          {recent.length > 0 && (
            <Section title={m.shell_saved_recent()} id="saved-recent">
              <Rows rows={recent.map((p) => ({ ...placeRow(p), key: `r-${p.id}`, tone: 'neutral' as const, end: undefined }))} />
            </Section>
          )}
        </Col>
        <Col>
          {anything && !lowData && (
            <PictureMap
              places={pins}
              view={frame(pins.map((p) => [p.lon, p.lat, p.lon, p.lat]))}
              label={m.share_saved_map()}
            />
          )}
          <Section
            title={m.shell_saved_offline()}
            id="saved-offline"
            end={areas?.length ? <Link className="r2-link" to="/offline">{m.share_saved_manage()}</Link> : undefined}
          >
            {areas?.length ? (
              <Rows rows={areas.map((a) => ({ key: a.id, icon: 'download', tone: 'ok', title: a.name, sub: `${m.offline_area_ready()} · ${sizeWords(a.bytes)}`, to: '/offline' }))} />
            ) : (
              <Card>
                <EmptyState
                  object="download"
                  title={m.share_saved_offline_title()}
                  action={<Link className="r2-link" to="/offline">{m.share_saved_offline_action()}</Link>}
                >
                  {m.share_saved_offline_body()}
                </EmptyState>
              </Card>
            )}
          </Section>
          <p className="hub-note">
            <Icon name="info" size={20} />
            {m.share_saved_private()}
          </p>
        </Col>
      </PageGrid>
    </Page>
  );
}
