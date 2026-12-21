/**
 * Night, rain and flood modes (SPEC AC9): which modes are on, why, and how old the data behind them is, plus what they
 * change in routing. Pure functions; the browser store (store.ts) feeds them the clock, the map's position, the
 * /api/weather answer and the walker's own switches.
 *
 * - Night: on from local sunset to sunrise (sun.ts), or by the walker's switch. Routing then favours lit streets and
 *   open pass-throughs (objective map facts only: `lit=*`, `opening_hours`; never crowd "safety" scores).
 * - Rain: on from the weather reading for the walker's coarse cell, an active moderator/LGU override for the area, or
 *   the walker's switch. Routing then favours covered paths and avoids underpasses.
 * - Reported floods: excluded for every profile, whatever the modes, while they are active.
 * A walker's switch lasts until the next automatic change (night: next sunrise or sunset; rain: three hours).
 */
import { weekTime } from './opening-hours';
import { nextSunChange, sunTimes } from './sun';
import { reportAvoids, type KnownReport } from './reports';
import type { ReportedFlood, WeatherOverrideInfo, WeatherReport } from './weather-types';
import type { AvoidOverride, Profile, SegmentRef, LngLat } from '../routing/types';

/** Rizal Park, Manila: the clock's place until the map or the walker gives a better one. */
export const DEFAULT_PLACE = { lat: 14.5826, lon: 120.9787 };
export const MANUAL_RAIN_MS = 3 * 60 * 60_000;
/** Streets within this distance of a reported flood are closed (a report is a point; water covers a stretch). */
export const FLOOD_RADIUS_M = 40;
/** A rain reading older than this is not trusted to keep rain mode on by itself. */
export const WEATHER_TRUST_MS = 3 * 60 * 60_000;

/** A walker's switch: on or off until a time (epoch ms). */
export interface ManualChoice {
  on: boolean;
  until: number;
}

export interface ModeInputs {
  now: Date;
  place: { lat: number; lon: number };
  weather: WeatherReport | null;
  manual: { night: ManualChoice | null; rain: ManualChoice | null };
}

export type Age = 'just_now' | 'minutes' | 'hour' | 'old';

export interface NightState {
  on: boolean;
  source: 'sun' | 'manual';
  sunrise: Date | null;
  sunset: Date | null;
  /** When it would next change on its own. */
  changesAt: Date;
}

export interface RainState {
  on: boolean;
  source: 'weather' | 'override' | 'manual' | 'none';
  heavy: boolean;
  /** When the weather reading is from (null for none). */
  observedAt: Date | null;
  age: Age | null;
  override: WeatherOverrideInfo | null;
}

/** How current the reports are: fresh from the server, or the last known ones (offline, or the server is busy). */
export type ReportsFreshness = 'fresh' | 'old' | 'none';

export interface ModeState {
  night: NightState;
  rain: RainState;
  floods: ReportedFlood[];
  /** Live problems people reported near the place on screen and along planned walks (reports.ts). */
  reports: KnownReport[];
  reportsFreshness: ReportsFreshness;
  /** The reports along the walk on screen could not be read, and none are kept from before. */
  reportsMissing: boolean;
}

/** The plain age ladder of docs/VOICE.md §6.3, for a weather reading. */
export function ageOf(ms: number): Age {
  if (ms < 2 * 60_000) return 'just_now';
  if (ms < 20 * 60_000) return 'minutes';
  if (ms < 60 * 60_000) return 'hour';
  return 'old';
}

const live = (c: ManualChoice | null, now: number) => (c && c.until > now ? c : null);

export function resolveModes(i: ModeInputs): ModeState {
  const now = i.now.getTime();
  const sun = sunTimes(i.now, i.place.lat, i.place.lon);
  const sunNight = sun ? i.now < sun.sunrise || i.now >= sun.sunset : false;
  const nightChoice = live(i.manual.night, now);
  const night: NightState = {
    on: nightChoice ? nightChoice.on : sunNight,
    source: nightChoice ? 'manual' : 'sun',
    sunrise: sun?.sunrise ?? null,
    sunset: sun?.sunset ?? null,
    changesAt: nextSunChange(i.now, i.place.lat, i.place.lon),
  };

  const w = i.weather;
  const observedAt = w?.observedAt ? new Date(w.observedAt) : null;
  const age = observedAt ? ageOf(Math.max(0, now - observedAt.getTime())) : null;
  const rainChoice = live(i.manual.rain, now);
  let rain: RainState;
  if (rainChoice) {
    rain = { on: rainChoice.on, source: 'manual', heavy: false, observedAt, age, override: null };
  } else if (w?.source === 'override' && w.override && Date.parse(w.override.until) > now) {
    rain = { on: true, source: 'override', heavy: w.heavy, observedAt, age, override: w.override };
  } else if (w?.source === 'weather' && observedAt && now - observedAt.getTime() < WEATHER_TRUST_MS) {
    rain = { on: w.rain === true, source: 'weather', heavy: w.heavy, observedAt, age, override: null };
  } else {
    rain = { on: false, source: 'none', heavy: false, observedAt: null, age: null, override: null };
  }
  return { night, rain, floods: w?.floods ?? [], reports: [], reportsFreshness: 'none', reportsMissing: false };
}

/** The walker's profile as the router should see it under the active modes (the stored profile never changes). */
export function applyModes(profile: Profile, modes: ModeState, now: Date): Profile {
  const t = weekTime(now);
  const minute = Math.floor(t.minute / 15) * 15;
  return {
    ...profile,
    prefs: { ...profile.prefs, night: profile.prefs.night || modes.night.on, rain: modes.rain.on, hoursAt: { day: t.day, minute } },
  };
}

/** Reported floods as closures the router excludes for every profile. */
export function floodClosures(floods: ReportedFlood[]): AvoidOverride[] {
  return floods.map((f) => ({
    type: 'closure', cause: 'flood', x: Math.round(f.lon * 1e7), y: Math.round(f.lat * 1e7), radiusM: FLOOD_RADIUS_M,
  }));
}

/** Use the same access restrictions for a quick walk and a planned trip. */
export function routeConditions(profile: Profile, modes: ModeState, departure: Date, personal: SegmentRef[] = [], start?: LngLat) {
  const active = applyModes(profile, modes, departure);
  active.prefs.hoursAt = weekTime(departure);
  active.prefs.passage = { closedWays: [] };
  if (start && (modes.night.source === 'sun' || departure >= modes.night.changesAt)) {
    const sun = sunTimes(departure, start.lat, start.lon);
    if (sun) active.prefs.night = profile.prefs.night || departure < sun.sunrise || departure >= sun.sunset;
  }
  const avoid = [...floodClosures(modes.floods), ...reportAvoids(modes.reports ?? [], active)];
  for (const {way, seq} of personal) avoid.push({type:'segment',way,seq});
  return { profile: active, avoid };
}

/** A walker's switch, kept until the next automatic change. */
export function manualNight(on: boolean, state: ModeState): ManualChoice {
  return { on, until: state.night.changesAt.getTime() };
}
export function manualRain(on: boolean, now: Date): ManualChoice {
  return { on, until: now.getTime() + MANUAL_RAIN_MS };
}
