import { useCallback, useEffect, useState } from 'react';
import { useQuiet } from '../app/quiet';
import type { MapArchives } from './archives';
import {
  COVERAGE_MIN_ZOOM, type CoverageArea, type CoverageIndex, type CoverageOutlines, areaAt, loadCoverage, loadOutlines, needsOutlines, outlinesUrl,
} from './coverage';

type Spot = { lon: number; lat: number; zoom: number };

/**
 * Which city or town the map shows, and how well its streets are checked. The coverage file loads only once the map has
 * drawn and the view is close enough to name a town. Boxes overlap at every city border (Pasig's box holds Cubao), so where more than one
 * holds the map's centre the outlines decide; they load only then, once, and until they come no name is given rather
 * than a neighbour's for a moment.
 */
export function useArea(archives: MapArchives | null | undefined, view: Spot | null) {
  const [coverage, setCoverage] = useState<CoverageIndex | null>(null);
  /** undefined until loaded, null when they cannot be had (the smallest box then names the place). */
  const [outlines, setOutlines] = useState<CoverageOutlines | null | undefined>(undefined);
  const quiet = useQuiet();
  const close = quiet && !!view && view.zoom >= COVERAGE_MIN_ZOOM;
  useEffect(() => {
    if (!archives || !close) return;
    let live = true;
    loadCoverage(archives.coverage).then((c) => live && setCoverage(c), () => undefined);
    return () => {
      live = false;
    };
  }, [archives, close]);
  const wantOutlines = !!(coverage && close && needsOutlines(coverage, view.lon, view.lat));
  useEffect(() => {
    if (!archives || !wantOutlines || outlines !== undefined) return;
    let live = true;
    loadOutlines(outlinesUrl(archives.coverage)).then(
      (o) => live && setOutlines(o),
      () => live && setOutlines(null),
    );
    return () => {
      live = false;
    };
  }, [archives, wantOutlines, outlines]);

  /** The area at any spot, for the spoken line after a keyboard move. */
  const areaOf = useCallback(
    (at: Spot): CoverageArea | null => {
      if (!coverage || at.zoom < COVERAGE_MIN_ZOOM) return null;
      if (needsOutlines(coverage, at.lon, at.lat) && outlines === undefined) return null;
      return areaAt(coverage, at.lon, at.lat, outlines);
    },
    [coverage, outlines],
  );
  return { area: view ? areaOf(view) : null, areaOf };
}
