/**
 * The sun at a place and time (NOAA simplified solar position; accurate to well under a degree, which is all a map's
 * light needs). Pure and dependency-free so it can move to src/modes/ unchanged; src/modes already computes sunset for
 * night routing and should share this one source (DIRECTION.md "Map", time of day).
 */
export type SkyPhase = 'day' | 'dusk' | 'night';

export interface Sun {
  /** Degrees above the horizon (negative below). */
  altitude: number;
  /** Degrees clockwise from north. */
  azimuth: number;
  phase: SkyPhase;
}

const rad = Math.PI / 180;

export function sunAt(lon: number, lat: number, date: Date): Sun {
  const jd = date.getTime() / 86400000 + 2440587.5;
  const n = jd - 2451545.0;
  const L = (280.46 + 0.9856474 * n) % 360;
  const g = ((357.528 + 0.9856003 * n) % 360) * rad;
  const lambda = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
  const eps = (23.439 - 0.0000004 * n) * rad;
  const dec = Math.asin(Math.sin(eps) * Math.sin(lambda));
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda));
  const gmst = (18.697374558 + 24.06570982441908 * n) % 24;
  const ha = ((gmst * 15 + lon) * rad) - ra;
  const phi = lat * rad;
  const alt = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(ha));
  const az = Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(phi) - Math.sin(phi) * Math.cos(ha));
  const altitude = alt / rad;
  const azimuth = ((az / rad) + 360) % 360;
  // Civil twilight (-6°) to a low sun (+6°) reads as dusk or dawn; below -6° is night.
  const phase: SkyPhase = altitude < -6 ? 'night' : altitude < 6 ? 'dusk' : 'day';
  return { altitude, azimuth, phase };
}

/** MapLibre root `light` for the sun: anchored to the map, from the sun's bearing, warmer and lower near the horizon. */
export function mapLight(sun: Sun) {
  const polar = Math.max(15, Math.min(80, 90 - Math.max(sun.altitude, 10)));
  if (sun.phase === 'night') return { anchor: 'map' as const, position: [1.2, 210, 40] as [number, number, number], color: '#9AA6D6', intensity: 0.25 };
  return {
    anchor: 'map' as const,
    position: [1.3, sun.azimuth, polar] as [number, number, number],
    color: sun.phase === 'dusk' ? '#FFD2A1' : '#FFFFFF',
    intensity: sun.phase === 'dusk' ? 0.45 : 0.35,
  };
}
