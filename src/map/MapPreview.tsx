import type { Ref } from 'react';
import { m } from '../i18n';

/**
 * The whole country, drawn in the theme's land and water colours from one small outline (public/map/, built by
 * scripts/build-map-preview.mjs from our own basemap), framed like the map's first view. On a first visit it stands in
 * for the map until the walker reaches for it: touching, scrolling or tabbing into it loads the real map, which then
 * draws over it at the same place.
 */
export function MapPreview({ interactive, ref }: { interactive: boolean; ref?: Ref<HTMLDivElement> }) {
  return (
    <div
      ref={ref}
      className="map-canvas map-preview"
      data-testid="map-preview"
      role={interactive ? 'application' : undefined}
      aria-label={interactive ? m.map_canvas_aria() : undefined}
      aria-hidden={interactive ? undefined : true}
      tabIndex={interactive ? 0 : undefined}
    >
      <div className="map-preview-land" />
    </div>
  );
}
