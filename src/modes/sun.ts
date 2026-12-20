/**
 * Sunrise and sunset for night mode (SPEC AC9), from the NOAA Global Monitoring Laboratory's "General Solar Position
 * Calculations" (fractional-year equation of time and declination, refraction-corrected zenith 90.833°). Accurate to
 * about a minute at Philippine latitudes, which is enough to switch a mode; checked against published Manila times in
 * sun.test.ts. Pure, no dependency, runs offline.
 *
 * The Philippines keeps one time zone with no daylight saving (UTC+8, Philippine Standard Time), so the local day is
 * found with a fixed offset.
 */

export const PH_OFFSET_MIN = 8 * 60;
const DEG = Math.PI / 180;
const ZENITH = 90.833 * DEG;
const DAY_MS = 86_400_000;

export interface SunTimes {
  sunrise: Date;
  sunset: Date;
}

function dayOfYear(y: number, m: number, d: number): number {
  return Math.round((Date.UTC(y, m, d) - Date.UTC(y, 0, 1)) / DAY_MS) + 1;
}

/** Equation of time (minutes) and declination (radians) for a day of the year at 12:00 UTC. */
function solar(y: number, doy: number): { eqTime: number; decl: number } {
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const g = ((2 * Math.PI) / (leap ? 366 : 365)) * (doy - 1);
  const eqTime = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g)
    - 0.040849 * Math.sin(2 * g));
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g)
    + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  return { eqTime, decl };
}

/** The local (UTC+8) calendar day that `at` falls on, as [year, monthIndex, day]. */
export function localDay(at: Date, offsetMin = PH_OFFSET_MIN): [number, number, number] {
  const local = new Date(at.getTime() + offsetMin * 60_000);
  return [local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()];
}

/**
 * Sunrise and sunset on the local day [y, m, d] at a place. Returns null where the sun does not rise or set that day
 * (never in the Philippines; kept honest for any other caller).
 */
export function sunTimesOn(y: number, m: number, d: number, lat: number, lon: number, offsetMin = PH_OFFSET_MIN): SunTimes | null {
  const { eqTime, decl } = solar(y, dayOfYear(y, m, d));
  const phi = lat * DEG;
  const cosHa = Math.cos(ZENITH) / (Math.cos(phi) * Math.cos(decl)) - Math.tan(phi) * Math.tan(decl);
  if (cosHa < -1 || cosHa > 1) return null;
  const ha = Math.acos(cosHa) / DEG;
  // Minutes after 00:00 UTC of the same calendar date; the local day starts offsetMin earlier in UTC.
  const riseMin = 720 - 4 * (lon + ha) - eqTime;
  const setMin = 720 - 4 * (lon - ha) - eqTime;
  const base = Date.UTC(y, m, d);
  // A place far east of Greenwich rises "yesterday" in UTC: keep both on the local day.
  const fix = (min: number) => {
    let t = base + min * 60_000;
    const localMin = (t - base) / 60_000 + offsetMin;
    if (localMin < 0) t += DAY_MS;
    else if (localMin >= 1440) t -= DAY_MS;
    return new Date(t);
  };
  return { sunrise: fix(riseMin), sunset: fix(setMin) };
}

export function sunTimes(at: Date, lat: number, lon: number, offsetMin = PH_OFFSET_MIN): SunTimes | null {
  const [y, m, d] = localDay(at, offsetMin);
  return sunTimesOn(y, m, d, lat, lon, offsetMin);
}

/** Night = before today's sunrise or from today's sunset on. */
export function isNight(at: Date, lat: number, lon: number): boolean {
  const s = sunTimes(at, lat, lon);
  if (!s) return false;
  return at < s.sunrise || at >= s.sunset;
}

/** When night mode next changes on its own: the next sunrise or sunset after `at`. */
export function nextSunChange(at: Date, lat: number, lon: number): Date {
  const today = sunTimes(at, lat, lon);
  if (today && at < today.sunrise) return today.sunrise;
  if (today && at < today.sunset) return today.sunset;
  const tomorrow = sunTimes(new Date(at.getTime() + DAY_MS), lat, lon);
  return tomorrow?.sunrise ?? new Date(at.getTime() + DAY_MS);
}

/** Day (sun above 6°), dusk or dawn (between -6° and 6°) and night (below -6°, past civil twilight). */
export type SkyPhase = 'day' | 'dusk' | 'night';

export interface SunPosition {
  /** Degrees above the horizon (negative below). */
  altitude: number;
  /** Degrees clockwise from north. */
  azimuth: number;
  phase: SkyPhase;
}

const RAD = Math.PI / 180;

/**
 * Where the sun stands at a place and time (NOAA simplified solar position; well under a degree, which is all a map's
 * light needs). Drives the map's time of day (DIRECTION.md §6.6).
 */
export function sunPosition(lon: number, lat: number, date: Date): SunPosition {
  const n = date.getTime() / DAY_MS + 2440587.5 - 2451545.0;
  const L = (280.46 + 0.9856474 * n) % 360;
  const g = ((357.528 + 0.9856003 * n) % 360) * RAD;
  const lambda = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const eps = (23.439 - 0.0000004 * n) * RAD;
  const dec = Math.asin(Math.sin(eps) * Math.sin(lambda));
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda));
  const gmst = (18.697374558 + 24.06570982441908 * n) % 24;
  const ha = (gmst * 15 + lon) * RAD - ra;
  const phi = lat * RAD;
  const alt = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(ha));
  const az = Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(phi) - Math.sin(phi) * Math.cos(ha));
  const altitude = alt / RAD;
  const azimuth = (az / RAD + 360) % 360;
  const phase: SkyPhase = altitude < -6 ? 'night' : altitude < 6 ? 'dusk' : 'day';
  return { altitude, azimuth, phase };
}

/** MapLibre root `light` for the sun: anchored to the map, from the sun's bearing, warmer and lower near the horizon. */
export function mapLight(sun: SunPosition) {
  if (sun.phase === 'night') return { anchor: 'map' as const, position: [1.2, 210, 40] as [number, number, number], color: '#9AA6D6', intensity: 0.25 };
  const polar = Math.max(15, Math.min(80, 90 - Math.max(sun.altitude, 10)));
  return {
    anchor: 'map' as const,
    position: [1.3, sun.azimuth, polar] as [number, number, number],
    color: sun.phase === 'dusk' ? '#FFD2A1' : '#FFFFFF',
    intensity: sun.phase === 'dusk' ? 0.45 : 0.35,
  };
}
