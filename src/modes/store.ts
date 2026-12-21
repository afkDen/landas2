/**
 * The modes as the app sees them: the clock, the place the map is showing, the /api/weather answer for that place's
 * coarse cell, and the walker's own switches (kept on this phone). `useModes()` re-renders when any of them change.
 *
 * Privacy: the browser only ever asks its own server (`/api/weather?cell=…`), with the 0.1° cell id (grid.ts), never a
 * position. The last answer per cell is kept for offline use and trusted for three hours at most (modes.ts).
 * Address parameters `?night=on|off` and `?rain=on|off` set a switch for one visit (evidence and support links).
 */
import { useSyncExternalStore } from 'react';
import { CELL_DEG, cellAt, type Cell } from './grid';
import { DEFAULT_PLACE, type ManualChoice, type ModeState, manualNight, manualRain, resolveModes } from './modes';
import { REPORTS_STALE_MS, fromAnswer, mergeReports, stillLive, type KnownReport } from './reports';
import type { WeatherReport } from './weather-types';

const CHOICES_KEY = 'landas.modes.v1';
const WEATHER_KEY = 'landas.weather.v1';
/** Ask again after this long while the app is open (the server's own cache is 15 minutes). */
const REFRESH_MS = 10 * 60_000;
const TICK_MS = 60_000;
/**
 * Problems people reported, per coarse cell (GET /api/reports?cell=…): the last answer for each cell, kept on this
 * phone so the map and the router still know them offline. Cells inside a downloaded area are kept until the area is
 * removed; others are dropped after a week or when more than MAX_REPORT_CELLS are stored.
 */
const REPORTS_KEY = 'landas.reports.v1';
const MAX_REPORT_CELLS = 48;
const REPORT_CELL_KEEP_MS = 7 * 86_400_000;
/** When this person last sent a report or answered one on this phone. */
const REPORTS_CHANGED_KEY = 'landas.reports.changed.v1';
/** An answer this soon after the change may have left the server before it. */
const CHANGE_SETTLES_MS = 10_000;
/** Cells a downloaded area keeps (an area larger than this keeps its centre cells only). */
const MAX_AREA_CELLS = 36;

type ReportCell = { reports: KnownReport[]; fetchedAt: number; kept?: boolean };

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
let reportCells: Record<string, ReportCell> = {};
/** Cells a planned or active walk passes through: their reports count too while the walk is on screen. */
let walkCells: string[] = [];
const reportsInflight = new Set<string>();
/** Cells whose last request got no answer, or could not be sent. */
const reportsFailed = new Set<string>();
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

/** The cell at the place on screen and its eight neighbours (a report near a cell edge belongs to both views). */
function nearbyCells(): string[] {
  if (!placeKnown) return [];
  const out: string[] = [];
  for (const dy of [-1, 0, 1]) for (const dx of [-1, 0, 1]) {
    const c = cellAt(place.lat + dy * CELL_DEG, place.lon + dx * CELL_DEG);
    if (c) out.push(c.id);
  }
  return out;
}

function compute(): ModeState {
  const manual = { night: visit.night ?? choices.night, rain: visit.rain ?? choices.rain };
  // An answer for another cell does not describe this place (the walker moved the map far away).
  const here = weather && (!placeKnown || weather.cell === cellAt(place.lat, place.lon)?.id) ? weather : null;
  const now = Date.now();
  const resolved = resolveModes({ now: new Date(now), place, weather: here, manual });
  const cells = [...new Set([...nearbyCells(), ...walkCells])];
  const reports = mergeReports(cells.map((id) => reportCells[id]?.reports ?? []), now);
  // How current the reports are: the oldest answer among the place on screen and the walk on screen.
  const asked = [placeKnown ? cellAt(place.lat, place.lon)?.id : undefined, ...walkCells]
    .map((id) => (id ? reportCells[id] : undefined))
    .filter((c): c is ReportCell => !!c);
  const oldest = asked.length ? Math.min(...asked.map((c) => c.fetchedAt)) : null;
  const freshness = oldest === null ? 'none' : now - oldest < REPORTS_STALE_MS ? 'fresh' : 'old';
  const missing = walkCells.some((id) => !reportCells[id] && reportsFailed.has(id));
  return { ...resolved, reports, reportsFreshness: freshness, reportsMissing: missing };
}

function saveReports() {
  const now = Date.now();
  const ids = Object.keys(reportCells)
    .filter((id) => {
      const c = reportCells[id]!;
      c.reports = c.reports.filter((r) => stillLive(r, now));
      return c.kept || now - c.fetchedAt < REPORT_CELL_KEEP_MS;
    })
    .sort((a, b) => Number(!!reportCells[b]!.kept) - Number(!!reportCells[a]!.kept) || reportCells[b]!.fetchedAt - reportCells[a]!.fetchedAt)
    .slice(0, MAX_REPORT_CELLS);
  reportCells = Object.fromEntries(ids.map((id) => [id, reportCells[id]!]));
  write(REPORTS_KEY, reportCells);
}

/** A cell nobody asked for yet, one asked for too long ago, or one asked for before this person's own last change. */
function isDue(id: string): boolean {
  const cell = reportCells[id];
  if (!cell || Date.now() - cell.fetchedAt >= REFRESH_MS) return true;
  const changedAt = Number(read<number>(REPORTS_CHANGED_KEY));
  return changedAt > 0 && cell.fetchedAt < changedAt + CHANGE_SETTLES_MS;
}

/** This person's own report or answer reached the server: the map and the router must know it now. */
export function reportsChanged() {
  write(REPORTS_CHANGED_KEY, Date.now());
  void refreshReports(true);
}

/** Asks for one cell's reports. Resolves true when the cell's answer arrived. */
async function fetchReportCell(id: string, kept = false): Promise<boolean> {
  if (reportsInflight.has(id)) return false;
  reportsInflight.add(id);
  const answered = await readReportCell(id, kept);
  reportsInflight.delete(id);
  if (answered) reportsFailed.delete(id);
  else reportsFailed.add(id);
  return answered;
}

async function readReportCell(id: string, kept: boolean): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  try {
    const res = await fetch(`/api/reports?cell=${encodeURIComponent(id)}`, { headers: { accept: 'application/json' } });
    if (!res.ok) return false;
    const body = (await res.json()) as { cell?: string; reports?: unknown };
    if (body.cell !== id) return false;
    const now = Date.now();
    reportCells[id] = { reports: fromAnswer(body.reports, now), fetchedAt: now, kept: kept || reportCells[id]?.kept };
    return true;
  } catch {
    return false; /* offline or the server is busy: keep the last answer */
  }
}

/** Refreshes the reports for the place on screen (and walk cells) that are due. */
async function refreshReports(force = false) {
  const here = placeKnown ? cellAt(place.lat, place.lon)?.id : undefined;
  const want = [...new Set([here, ...walkCells])].filter((id): id is string => !!id);
  const due = want.filter((id) => force || isDue(id));
  if (!due.length) return;
  const got = await Promise.all(due.map((id) => fetchReportCell(id)));
  if (got.some(Boolean)) saveReports();
  changed();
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
    void refreshReports();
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
  const keptReports = read<Record<string, ReportCell>>(REPORTS_KEY);
  if (keptReports && typeof keptReports === 'object') {
    for (const [id, c] of Object.entries(keptReports)) {
      if (!c || !Array.isArray(c.reports) || !Number.isFinite(c.fetchedAt)) continue;
      const reports = c.reports.flatMap((r) => fromAnswer([r], Number(r?.seenAt) || c.fetchedAt));
      reportCells[id] = { reports, fetchedAt: c.fetchedAt, kept: c.kept === true };
    }
  }
  state = compute();
  window.setInterval(() => {
    changed();
    if (document.visibilityState === 'visible') {
      void refreshWeather();
      void refreshReports();
    }
  }, TICK_MS);
  window.addEventListener('online', () => {
    void refreshWeather(true);
    void refreshReports(true);
  });
  window.addEventListener('offline', () => changed());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      changed();
      void refreshWeather();
      void refreshReports();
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
  if (first || cellAt(lat, lon)?.id !== before) {
    void refreshWeather();
    void refreshReports();
  }
}

/** Cells covering a box, row by row; null when the box holds more than `max` cells. */
function cellsIn(west: number, south: number, east: number, north: number, max: number): Cell[] | null {
  const out: Cell[] = [];
  for (let lat = south; lat < north + CELL_DEG; lat += CELL_DEG) {
    for (let lon = west; lon < east + CELL_DEG; lon += CELL_DEG) {
      const c = cellAt(Math.min(lat, north), Math.min(lon, east));
      if (c && !out.some((o) => o.id === c.id)) out.push(c);
      if (out.length > max) return null;
    }
  }
  return out;
}

/**
 * The reports a planned or active walk needs: the cells around its two ends and the box between them. Fetched now
 * when online; offline, the kept answers are used. Pass [] when the walk leaves the screen.
 */
export function setWalkPlaces(points: ReadonlyArray<{ lon: number; lat: number }>) {
  start();
  let ids: string[] = [];
  if (points.length) {
    const lons = points.map((p) => p.lon), lats = points.map((p) => p.lat);
    const box = cellsIn(Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats), 9);
    ids = (box ?? points.map((p) => cellAt(p.lat, p.lon)).filter((c): c is Cell => !!c)).map((c) => c.id);
  }
  if (ids.join() === walkCells.join()) return;
  walkCells = ids;
  changed();
  const missing = ids.filter(isDue);
  if (missing.length) {
    void Promise.all(missing.map((id) => fetchReportCell(id))).then((got) => {
      if (got.some(Boolean)) saveReports();
      changed();
    });
  }
}

/**
 * Keeps the reports of a downloaded area on this phone (offline use, SPEC AC12). 'fetch' asks for every cell of the
 * box now and marks them kept; 'mark' only marks what is already stored (another area still needs them); 'release'
 * lets them go (the area was removed). Never throws.
 */
export async function keepAreaReports(bbox: readonly [number, number, number, number], mode: 'fetch' | 'mark' | 'release' = 'fetch'): Promise<void> {
  start();
  const [w, s2, e, n] = bbox;
  let cells = cellsIn(w, s2, e, n, MAX_AREA_CELLS);
  if (!cells) {
    // A very large area: keep the cells around its centre.
    const cy = (s2 + n) / 2, cx = (w + e) / 2, half = (CELL_DEG * 5) / 2;
    cells = cellsIn(cx - half, cy - half, cx + half, cy + half, MAX_AREA_CELLS) ?? [];
  }
  if (mode !== 'fetch') {
    for (const c of cells) if (reportCells[c.id]) reportCells[c.id]!.kept = mode === 'mark';
    saveReports();
    return;
  }
  for (let i = 0; i < cells.length; i += 4) {
    await Promise.all(cells.slice(i, i + 4).map((c) => fetchReportCell(c.id, true)));
  }
  saveReports();
  changed();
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
  reportCells = {};
  walkCells = [];
  changed();
}

/** Run something whenever the modes change (the display theme follows night mode). Runs once at once. */
export function onModes(fn: (s: ModeState) => void): () => void {
  sideEffects.add(fn);
  fn(getModes());
  return () => sideEffects.delete(fn);
}
