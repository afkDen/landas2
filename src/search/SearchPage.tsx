import { useCallback } from 'react';
import { useNavigate } from 'react-router';
import { m } from '../i18n/paraglide/messages.js';
import type { LngLat, SearchResult } from './engine';
import { rememberRecent } from './recent';
import { SearchBox } from './SearchBox';

/** Until the map hands over its view, nearby means central Metro Manila (Tier 1, most walkers). */
const DEFAULT_NEAR: LngLat = [120.9842, 14.5995];

/** /search: one heading, one field. Picking a place opens it (the place screen shows it on the map). */
export function Component() {
  const navigate = useNavigate();
  const onSelect = useCallback(
    (place: SearchResult) => {
      rememberRecent(place);
      navigate(`/place/${encodeURIComponent(place.id)}`, { state: { place } });
    },
    [navigate],
  );
  return (
    <section className="srch-page" aria-labelledby="search-title">
      <h1 id="search-title" className="srch-title">
        {m.search_title()}
      </h1>
      <SearchBox onSelect={onSelect} near={DEFAULT_NEAR} autoFocus />
    </section>
  );
}
