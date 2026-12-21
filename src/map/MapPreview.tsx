import type { Ref } from 'react';
import { m } from '../i18n';

/**
 * The whole country, drawn in the theme's land and water colours from one small outline (public/map/, built by
 * scripts/build-map-preview.mjs from our own basemap). In low-data mode it stands in for the map until the walker
 * reaches for it: touching, scrolling or tabbing into it loads the real map. It also shows when the map cannot load.
 */
export function MapPreview({ interactive, describedBy, ref }: { interactive: boolean; describedBy?: string; ref?: Ref<HTMLDivElement> }) {
  // WGS84 city centres projected into the same Mercator bounds as the outline.
  const northing = (lat: number) => Math.asinh(Math.tan(lat * Math.PI / 180));
  const cities = [
    [m.atlas_home_baguio(), 120.597, 16.402, 'right'],
    [m.atlas_home_manila(), 120.984, 14.599, 'left'],
    [m.atlas_home_cebu(), 123.885, 10.315, 'right'],
    [m.atlas_home_davao(), 125.612, 7.073, 'left'],
    [m.atlas_home_palawan(), 118.735, 9.74, 'right'],
  ] as const;
  return (
    <div
      ref={ref}
      className="map-canvas map-preview"
      data-testid="map-preview"
      role={interactive ? 'application' : undefined}
      aria-label={interactive ? m.map_canvas_aria() : undefined}
      aria-describedby={interactive ? describedBy : undefined}
      aria-hidden={interactive ? undefined : true}
      tabIndex={interactive ? 0 : undefined}
    >
      <div className="preview-frame" aria-hidden="true">
        <div className="preview-atlas">
          <div className="map-preview-land" />
          {cities.map(([name, lon, lat, side]) => (
            <span key={name} className="preview-city" data-side={side} style={{
              left: ((lon - 116.9) / 9.8) * 100 + '%',
              top: ((northing(21.2) - northing(lat)) / (northing(21.2) - northing(4.5))) * 100 + '%',
            }}><span>{name}</span></span>
          ))}
          <span className="preview-sea">{m.atlas_home_sea()}</span>
          <span className="preview-sulu">{m.atlas_home_sulu()}</span>
        </div>
      </div>
    </div>
  );
}
