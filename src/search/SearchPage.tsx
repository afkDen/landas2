import { useCallback } from 'react';
import { useNavigate, useNavigationType } from 'react-router';
import { m } from '../i18n/paraglide/messages.js';
import type { LngLat, SearchResult } from './engine';
import { Turtle } from '../ui/Turtle';
import { rememberRecent } from './recent';
import { SearchBox } from './SearchBox';

/** Until the map hands over its view, nearby means central Metro Manila (Tier 1, most walkers). */
const DEFAULT_NEAR: LngLat = [120.9842, 14.5995];

/** /search: one heading, one field. Picking a place opens it (the place screen shows it on the map). */
export function Component() {
  const navigate = useNavigate();
  // The map link and slash shortcut push a route. Direct visits and history traversal use POP.
  const fromSearchAction = useNavigationType() === 'PUSH';
  const onSelect = useCallback(
    (place: SearchResult) => {
      rememberRecent(place);
      navigate(`/place/${encodeURIComponent(place.id)}`, { state: { place } });
    },
    [navigate],
  );
  return (
    <section className="folio srch-page" aria-labelledby="search-title">
      <header className="folio-heading">
        <h1 id="search-title">{m.search_title()}</h1>
      </header>
      <div className="folio-body">
        <SearchBox onSelect={onSelect} near={DEFAULT_NEAR} focusOnEntry={fromSearchAction} />
      </div>
      <aside className="folio-note folio-tip">
        <Turtle state="thinking" size={140} />
        <p>{m.search_tip()}</p>
      </aside>
    </section>
  );
}
