import { useEffect, useRef } from 'react';
import { useDisplay } from '../app/display';
import { stillName } from '../app/theme';
import { m } from '../i18n';


/** Past this width the wide picture is used (index.html and map.css agree on it). */
const WIDE = '(min-width: 481px)';
const FADE_MS = 320;
/** Asks the browser to report when the picture is on the glass (Element Timing). */
const TIMED = { elementtiming: 'map' };

/**
 * The map's first view as a picture, right where the live map will draw it: same centre, same scale, so the map takes
 * over without a visible change. Decoration only: the map's own words and keys are beside it.
 */
export function MapStill({ gone, onShown, onGone }: { gone: boolean; onShown: () => void; onGone: () => void }) {
  const display = useDisplay();
  const image = useRef<HTMLImageElement>(null);
  // On the glass: the browser reports the moment it shows the picture (Element Timing). One that does not is given the
  // decode and two frames. A picture that cannot be had holds nothing up.
  useEffect(() => {
    let frame = 0;
    const soon = () => {
      frame = requestAnimationFrame(() => (frame = requestAnimationFrame(onShown)));
    };
    let shown: PerformanceObserver | null = null;
    if (PerformanceObserver.supportedEntryTypes.includes('element')) {
      shown = new PerformanceObserver(onShown);
      shown.observe({ type: 'element', buffered: true });
    }
    void image.current?.decode().then(shown ? undefined : soon, onShown);
    return () => {
      shown?.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [onShown]);
  useEffect(() => {
    if (!gone) return;
    const t = setTimeout(onGone, FADE_MS);
    return () => clearTimeout(t);
  }, [gone, onGone]);
  const file = stillName(display, display.resolved, display.dusk);
  return (
    <div className="map-canvas map-still" data-testid="map-still">
      <picture>
        <source media={WIDE} srcSet={`${file}-wide.avif`} />
        <img ref={image} src={`${file}.avif`} alt="" fetchPriority="high" {...TIMED} />
      </picture>
      {!gone && (
        <p className="map-still-credit">
          <a data-scope="credits" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">{m.app_credit_osm()}</a>
        </p>
      )}
    </div>
  );
}
