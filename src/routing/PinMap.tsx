import { useEffect, useRef, useState } from 'react';
import { useDisplay } from '../app/display';
import { m } from '../i18n';
import { resolveArchives } from '../map/archives';
import { dataBaseUrl } from '../map/data-url';
import type { LngLat } from './types';

export function PinMap({ center, pick }: { center?: LngLat; pick?: (point: LngLat) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const { resolved, highContrast } = useDisplay();
  const [point, setPoint] = useState<LngLat>();
  const [failed, fail] = useState(false);
  const editable = !!pick;
  const lon = center?.lon ?? 120.9842,
    lat = center?.lat ?? 14.5995;
  useEffect(() => {
    const ctrl = new AbortController();
    let dispose: (() => void) | undefined;
    async function show() {
      const [archives, { pinMap }] = await Promise.all([
        resolveArchives(dataBaseUrl(), undefined, ctrl.signal),
        import('./inset'),
      ]);
      if (ctrl.signal.aborted || !host.current) return;
      if (!archives) throw Error();
      dispose = pinMap(host.current, { lon, lat }, archives, resolved, highContrast, editable ? setPoint : undefined);
    }
    void show().catch(() => {
      if (!ctrl.signal.aborted) fail(true);
    });
    return () => {
      ctrl.abort();
      dispose?.();
    };
  }, [lon, lat, editable, resolved, highContrast]);
  if (failed) return <p role="alert">{m.map_load_error_body()}</p>;
  return (
    <div>
      {pick && <p>{m.planner_tap()}</p>}
      <div className="trip-inset trip-pin">
        <div ref={host} />
      </div>
      <a className="trip-credit" href="https://www.openstreetmap.org/copyright">
        {m.app_credit_osm()}
      </a>
      {pick && (
        <button className="btn btn-secondary" disabled={!point} onClick={() => point && pick(point)}>
          {m.planner_use()}
        </button>
      )}
    </div>
  );
}
