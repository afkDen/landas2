import { useEffect, useMemo, useState } from 'react';
import { setDusk, useDisplay, type SkyChoice } from '../app/display';
import { sunPosition, type SkyPhase, type SunPosition } from '../modes/sun';

/** Manila, for the light before the map knows where it is looking. */
const FALLBACK = { lon: 120.9842, lat: 14.5995 };

/**
 * Time of day on the map (DIRECTION.md §6.6): the sun at the map's centre, re-read every minute. Dusk warms the light
 * map (tokens.css `data-sky="dusk"`); night comes from the night mode, which follows the same place (src/modes). The
 * override ("Day", "Night") lives in the display settings. Returns the sun and the phase the map is actually showing.
 */
export function useSky(center: { lon: number; lat: number } | null): { sun: SunPosition; phase: SkyPhase; choice: SkyChoice } {
  const display = useDisplay();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  // Round the place so a pan does not recompute the sun for every frame.
  const lon = Math.round((center?.lon ?? FALLBACK.lon) * 10) / 10;
  const lat = Math.round((center?.lat ?? FALLBACK.lat) * 10) / 10;
  const sun = useMemo(() => sunPosition(lon, lat, new Date(now)), [lon, lat, now]);
  const choice = display.sky ?? 'sun';
  useEffect(() => {
    setDusk(choice === 'sun' && sun.phase === 'dusk');
  }, [choice, sun.phase]);
  useEffect(() => () => setDusk(false), []);
  // What the map shows: the night theme, or the real sun when following it (lamps are lit after dark either way).
  const phase: SkyPhase = display.resolved === 'night' || (choice === 'sun' && sun.phase === 'night') ? 'night'
    : choice === 'day' ? 'day' : display.dusk ? 'dusk' : sun.phase === 'dusk' ? 'dusk' : 'day';
  return { sun, phase, choice };
}
