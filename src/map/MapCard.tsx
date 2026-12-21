import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useActiveProfile } from '../app/active-profile';
import { useDisplay } from '../app/display';
import { Icon } from '../ui/Icon';
import { type MapArchives, resolveArchives } from './archives';
import { assetBaseUrl, dataBaseUrl } from './data-url';
import { fitStateFor } from './fit';
import { loadMapView } from './load-view';
import { MapGuard } from './MapGuard';
import { useSky } from './sky';

const MapView = lazy(() => loadMapView().then((mod) => ({ default: mod.MapView })));

interface Props {
  lon: number;
  lat: number;
  /** The link under the picture, which opens the full map at the pin. */
  linkText: string;
  zoom?: number;
}

/**
 * A map card (SCREENS.md W1-PAGE): a still picture of the streets around one point with a pin, and a link that opens
 * the full map there. The map code and archives load after first paint; without them the card keeps only its link.
 */
export function MapCard({ lon, lat, linkText, zoom = 17 }: Props) {
  const display = useDisplay();
  const profile = useActiveProfile();
  const fitState = useMemo(() => fitStateFor(profile), [profile]);
  // The quiet defaults (layer-choice.ts): stations only, so the place pin stays the one thing to look at.
  const layers = useMemo(() => ({ fit: true, flood: false, stations: true, rest: false, transit: false }), []);
  const center = useMemo(() => ({ lon, lat, zoom }), [lon, lat, zoom]);
  const sky = useSky(center);
  const [archives, setArchives] = useState<MapArchives | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const c = new AbortController();
    const t = window.setTimeout(() => {
      void resolveArchives(dataBaseUrl(), undefined, c.signal).then(setArchives, () => setArchives(null));
    }, 0);
    return () => {
      clearTimeout(t);
      c.abort();
    };
  }, []);

  const broken = archives === null || failed;
  return (
    <figure className="r2-card r2-mapcard" data-state={broken ? 'off' : archives ? 'on' : 'wait'}>
      {!broken && (
        <div className="r2-mapcard-map">
          {archives && (
            <MapGuard onFail={() => setFailed(true)}>
              <Suspense fallback={null}>
                <MapView
                  theme={display.resolved}
                  highContrast={display.highContrast}
                  fitState={fitState}
                  layers={layers}
                  archives={archives}
                  assetBase={assetBaseUrl()}
                  onView={() => undefined}
                  onLoadError={() => setFailed(true)}
                  center={center}
                  still
                  sun={sky.sun}
                  dusk={display.dusk}
                />
              </Suspense>
            </MapGuard>
          )}
          <span className="r2-mapcard-pin" aria-hidden="true">
            <Icon name="place" />
          </span>
        </div>
      )}
      <figcaption>
        <Link className="r2-link" to={`/#18/${lat.toFixed(5)}/${lon.toFixed(5)}`}>
          <Icon name="place" size={20} weight="bold" />
          <span>{linkText}</span>
        </Link>
      </figcaption>
    </figure>
  );
}
