/**
 * The modes as the app sees them: the clock, the place the map is showing, the /api/weather answer for that place's
 * coarse cell, and the walker's own switches (kept on this phone). `useModes()` re-renders when any of them change.
 *
 * Privacy: the browser only ever asks its own server (`/api/weather?cell=…`), with the 0.1° cell id (grid.ts), never a
 * position. The last answer per cell is kept for offline use and trusted for three hours at most (modes.ts).
 * Address parameters `?night=on|off` and `?rain=on|off` set a switch for one visit (evidence and support links).
 */
import { useSyncExternalStore } from 'react';
import { cellAt } from './grid';
import { DEFAULT_PLACE, type ManualChoice, type ModeState, manualNight, manualRain, resolveModes } from './modes';
import type { WeatherReport } from './weather-types';

const CHOICES_KEY = 'landas.modes.v1';
const WEATHER_KEY = 'landas.weather.v1';
/** Ask again after this long while the app is open (the server's own cache is 15 minutes). */
const REFRESH_MS = 10 * 60_000;
const TICK_MS = 60_000;

type Choices = { night: ManualChoice | null; rain: ManualChoice | null };

let place = DEFAULT_PLACE;
/** The weather is asked for only once a screen has said where the walker is looking (no guessing from the default). */
let placeKnown = false;
let choices: Choices = { night: null, rain: null };
let visit: Choices = { night: null, rain: null };
let weather: WeatherReport | null = null;
let fetchedAt = 0;
let inflight: string | null = null;
let state: ModeState | null = null;
const listeners = new Set<() => void>();
const sideEffects = new Set<(s: ModeState) => void>();

function read<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null;
  } catch {
    return null;
  }
}
function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: works for this visit */
  }
}

function fromAddress(): Choices {
  const q = new URLSearchParams(globalThis.location?.search ?? '');
  const far = Date.now() + 365 * 86_400_000;
  const pick = (v: string | null): ManualChoice | null => (v === 'on' ? { on: true, until: far } : v === 'off' ? { on: false, until: far } : null);
  return { night: pick(q.get('night')), rain: pick(q.get('rain')) };
}

function compute(): ModeState {
  const manual = { night: visit.night ?? choices.night, rain: visit.rain ?? choices.rain };
  // An answer for another cell does not describe this place (the walker moved the map far away).
  const here = weather && (!placeKnown || weather.cell === cellAt(place.lat, place.lon)?.id) ? weather : null;
  return resolveModes({ now: new Date(), place, weather: here, manual });
}

function changed() {
  const next = compute();
  if (state && JSON.stringify(next) === JSON.stringify(state)) return;
  state = next;
  sideEffects.forEach((f) => f(next));
  listeners.forEach((l) => l());
}

async function refreshWeather(force = false) {
  const cell = cellAt(place.lat, place.lon);
  if (!placeKnown || !cell || inflight === cell.id) return;
  if (!force && weather?.cell === cell.id && Date.now() - fetchedAt < REFRESH_MS) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  inflight = cell.id;
  try {
    const res = await fetch(`/api/weather?cell=${encodeURIComponent(cell.id)}`, { headers: { accept: 'application/json' } });
    if (!res.ok) return;
    const body = (await res.json()) as WeatherReport;
    if (body.cell !== cellAt(place.lat, place.lon)?.id) return; // the map moved on meanwhile
    weather = body;
    fetchedAt = Date.now();
    write(WEATHER_KEY, { report: body, fetchedAt });
    changed();
  } catch {
    /* offline or the server is busy: keep the last answer */
  } finally {
    inflight = null;
  }
}

let started = false;
function start() {
  if (started || typeof window === 'undefined') return;
  started = true;
  choices = { night: null, rain: null, ...(read<Choices>(CHOICES_KEY) ?? {}) };
  visit = fromAddress();
  const saved = read<{ report: WeatherReport; fetchedAt: number }>(WEATHER_KEY);
  if (saved?.report) {
    weather = saved.report;
    fetchedAt = saved.fetchedAt;
  }
  state = compute();
  window.setInterval(() => {
    changed();
    if (document.visibilityState === 'visible') void refreshWeather();
  }, TICK_MS);
  window.addEventListener('online', () => void refreshWeather(true));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      changed();
      void refreshWeather();
    }
  });
}

function subscribe(l: () => void) {
  start();
  listeners.add(l);
  return () => listeners.delete(l);
}

export function getModes(): ModeState {
  start();
  return (state ??= compute());
}

export function useModes(): ModeState {
  return useSyncExternalStore(subscribe, getModes, getModes);
}

/** The place the walker is looking at or standing in (the map calls this when it settles). Snapped to a cell before use. */
export function setModePlace(lat: number, lon: number) {
  start();
  const before = cellAt(place.lat, place.lon)?.id;
  const first = !placeKnown;
  place = { lat, lon };
  placeKnown = true;
  changed();
  if (first || cellAt(lat, lon)?.id !== before) void refreshWeather();
}

/** The walker's switch in the layers card or a More info panel. Lasts until the next automatic change. */
export function setMode(kind: 'night' | 'rain', on: boolean) {
  const s = getModes();
  const choice = kind === 'night' ? manualNight(on, s) : manualRain(on, new Date());
  choices = { ...choices, [kind]: choice };
  visit = { ...visit, [kind]: null };
  write(CHOICES_KEY, choices);
  changed();
}

export function resetModes(): void {
  choices = { night: null, rain: null };
  visit = { night: null, rain: null };
  weather = null;
  fetchedAt = 0;
  changed();
}

/** Run something whenever the modes change (the display theme follows night mode). Runs once at once. */
export function onModes(fn: (s: ModeState) => void): () => void {
  sideEffects.add(fn);
  fn(getModes());
  return () => sideEffects.delete(fn);
}
