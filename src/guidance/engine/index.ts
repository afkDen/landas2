import { distE7, toE7 } from '../../routing/geo';
import { contact, match, plan, type Closure, type Details, type Landmark, type Walk } from './path';

export type { Closure, Crossing, Landmark } from './path';
/** Accepts a GeolocationPosition directly. Time is epoch milliseconds, speed m/s, accuracy metres. */
export interface Fix {
  timestamp: number;
  coords: Pick<GeolocationCoordinates, 'longitude' | 'latitude' | 'accuracy' | 'speed'>;
}
export interface Options extends Details {
  /** Defaults to route distance / duration. Pass profile.limits.speedMps.value for exact timing. */
  speedMps?: number;
  prepareSeconds?: number;
  speechDelaySeconds?: number;
  reassurance?: boolean;
  /** Closures already known at planning time. */
  closures?: readonly Closure[];
}
export type Ahead = Landmark & { distanceM: number };
export type Cue =
  | (Ahead & { phase: 'ahead' | 'prepare' | 'now' })
  | { kind: 'hazard'; closure: Closure; distanceM: number }
  | { kind: 'arrived' | 'off-route' | 'reassurance' };
type Sample = { seconds: number; speed: number };

/**
 * In-memory snapshot for one walk. Replace with each reducer result. Render next and remainingM
 * continuously. Dispatch cue only once on that update. Keep the last spoken cue separately for repeat.
 * On off-route request a replacement route automatically. For closure offer a choice instead.
 * Start a fresh snapshot when the route changes. Discard on stop, never persist position history.
 */
export interface Guidance {
  status: 'waiting' | 'weak' | 'tracking' | 'drifting' | 'off-route' | 'arrived';
  progressM: number;
  remainingM: number;
  speedMps: number;
  next: Ahead | null;
  cue: Cue | null;
  closure: Closure | null;
  /** Internal reducer data. Treat the whole snapshot as immutable. */
  readonly internal: {
    path: ReturnType<typeof plan>;
    options: Options;
    last?: { time: number; progress: number };
    observed?: number;
    /** When the last reading exact enough to follow came in. */
    good?: number;
    samples: Sample[];
    driftSince?: number;
    nearEnd?: number;
    lastPrompt?: number;
    started?: number;
    spoken: ReadonlySet<string>;
    closures: readonly Closure[];
  };
}

/** Longest straight lead-in from the walker to a new route's first street (a plaza, a car park, a market yard). */
export const LEAD_IN_MAX_M = 80;

/**
 * A new route starts where the router put the walker on a street, which can be tens of metres away when they stand
 * in an open space with no mapped path. Joining their position to that start lets guidance follow them from where
 * they are. Returns null when the start is farther than LEAD_IN_MAX_M: that route does not begin near them.
 */
export function joinFromPosition<T extends Walk>(route: T, longitude: number, latitude: number): T | null {
  const first = route.geometry[0];
  if (!first) return null;
  const x = toE7(longitude),
    y = toE7(latitude);
  const lead = distE7(x, y, toE7(first[0]), toE7(first[1]));
  if (lead > LEAD_IN_MAX_M) return null;
  if (lead < 1) return route;
  const speed = route.durationS > 0 ? route.distanceM / route.durationS : 1;
  return {
    ...route,
    geometry: [[longitude, latitude], ...route.geometry],
    distanceM: route.distanceM + lead,
    durationS: route.durationS + lead / (speed > 0 ? speed : 1),
    steps: route.steps.map((s) => ({ ...s, startIndex: s.startIndex + 1 })),
    points: route.points.map((p) => ({ ...p, index: p.index + 1 })),
  };
}

export function createGuidance(route: Walk, options: Options = {}): Guidance {
  const path = plan(route, options);
  const speed = options.speedMps ?? route.distanceM / route.durationS;
  const first = path.landmarks[0];
  return {
    status: 'waiting',
    progressM: 0,
    remainingM: path.length,
    speedMps: speed > 0 && speed <= 5 ? speed : 1,
    next: first ? { ...first, distanceM: first.atM } : null,
    cue: null,
    closure: null,
    internal: { path, options, samples: [], spoken: new Set(), closures: [] },
  };
}

function pace(s: Guidance, fix: Fix, progress: number) {
  const { last, samples } = s.internal;
  if (!last) return samples;
  const seconds = (fix.timestamp - last.time) / 1000;
  if (seconds > 15) return samples;
  const speed = fix.coords.speed ?? (progress - last.progress) / seconds;
  if (!(speed >= 0.2 && speed <= 5)) return samples;
  const window = [...samples, { seconds, speed }];
  let excess = window.reduce((sum, p) => sum + p.seconds, 0) - 30;
  while (excess > 0 && window.length) {
    const oldest = window[0]!;
    if (oldest.seconds > excess) window[0] = { ...oldest, seconds: oldest.seconds - excess };
    else window.shift();
    excess -= oldest.seconds;
  }
  return window;
}

function selectCue(s: Guidance, time: number): Guidance {
  const { options, path, spoken, lastPrompt } = s.internal;
  let winner: Ahead | null = null,
    phase: 'now' | 'prepare' | 'ahead' = 'ahead',
    priority = 0;
  const now = s.speedMps * (2 + Math.max(0, options.speechDelaySeconds ?? 0));
  const prepare = s.speedMps * Math.max(6, Math.min(12, options.prepareSeconds ?? 8));
  s.next = null;
  for (const item of path.landmarks) {
    const distanceM = item.atM - s.progressM;
    if (distanceM < -2) continue;
    const ahead = { ...item, distanceM: Math.max(0, distanceM) };
    s.next ??= ahead;
    if (distanceM > Math.max(50, s.speedMps * 30)) break;
    const turn = item.kind === 'left' || item.kind === 'right' || item.kind === 'u-turn';
    if (turn && distanceM > prepare) continue;
    const stage = (turn || item.kind === 'crossing') && distanceM <= now ? 'now' : turn ? 'prepare' : 'ahead';
    const id = item.index + '-' + item.kind;
    if (spoken.has(id + '-now') || spoken.has(id + '-' + stage)) continue;
    // Within the same time window, use VOICE §11.2 priority. A future
    // warning can wait for the next fix when a manoeuvre is due now.
    const order = item.kind === 'barrier' ? 4 : item.kind === 'crossing' ? 3 : turn ? 2 : 1;
    const urgent = stage === 'now' || (item.kind === 'barrier' && distanceM <= now);
    const rank = order + (urgent ? 8 : distanceM <= 30 && order > 1 ? 4 : 0);
    if (rank > priority) {
      winner = ahead;
      priority = rank;
      phase = stage;
    }
  }
  // Each phase is announced once. A new immediate action is not a repeat.
  const immediate = phase === 'now' || (winner?.kind === 'barrier' && winner.distanceM <= now);
  if (!immediate && lastPrompt !== undefined && time - lastPrompt < 4000) return s;
  if (winner) {
    const id = winner.index + '-' + winner.kind + '-' + phase;
    return {
      ...s,
      cue: { ...winner, phase },
      internal: { ...s.internal, spoken: new Set(spoken).add(id), lastPrompt: time },
    };
  }
  if (options.reassurance && time - (lastPrompt ?? s.internal.started ?? time) >= 120000) {
    return { ...s, cue: { kind: 'reassurance' }, internal: { ...s.internal, lastPrompt: time } };
  }
  return s;
}

/** A reading less exact than this cannot tell one side of a street, or one street, from the next. */
const ACCURATE_M = 25;
/** How long the last good reading still stands for where the walker is. */
export const GOOD_FOR_MS = 15000;

/** Whether a reading is exact enough to guide by. */
export function accurate({ coords: { longitude, latitude, accuracy } }: Fix): boolean {
  return accuracy > 0 && accuracy <= ACCURATE_M && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;
}

/** Pass Date.now() as receivedAt for cached-fix rejection. No clocks or device APIs are read here. */
export function updateGuidance(previous: Guidance, fix: Fix, receivedAt = fix.timestamp): Guidance {
  const {
    timestamp: time,
    coords: { longitude, latitude, accuracy },
  } = fix;
  const internal = { ...previous.internal };
  const s: Guidance = { ...previous, internal, cue: null };
  if (s.status === 'arrived' || time <= (internal.observed ?? -Infinity)) return s;
  const weak = (): Guidance => ({
    ...s,
    status: 'weak',
    next: null,
    internal: { ...internal, nearEnd: undefined, driftSince: undefined },
  });
  if (!Number.isFinite(time) || receivedAt - time > 15000 || time - receivedAt > 1000) return weak();
  if (!accurate(fix)) {
    // One poor reading between good ones says nothing new, so the walk goes on from the last good one.
    if (time - (internal.good ?? -Infinity) < GOOD_FOR_MS) return s;
    internal.observed = time;
    return weak();
  }
  internal.observed = time;
  internal.good = time;
  const { path, last } = internal;
  const x = toE7(longitude),
    y = toE7(latitude);
  const elapsed = last ? (time - last.time) / 1000 : Infinity;
  const hit = match(path, x, y, s.progressM, elapsed * 5 + Math.max(10, accuracy));
  if (hit.distance > Math.max(18, accuracy + 8)) {
    internal.nearEnd = undefined;
    if (time - (previous.internal.observed ?? time) > 15000) internal.driftSince = undefined;
    internal.driftSince ??= time;
    if (time - internal.driftSince < 10000) return { ...s, status: 'drifting', next: null };
    return {
      ...s,
      status: 'off-route',
      next: null,
      cue: previous.status === 'off-route' ? null : { kind: 'off-route' },
    };
  }
  internal.driftSince = undefined;
  s.status = 'tracking';
  s.progressM = Math.max(hit.along, s.progressM);
  s.remainingM = path.length - s.progressM;
  internal.samples = pace(previous, fix, s.progressM);
  if (internal.samples.reduce((n, a) => n + a.seconds, 0) >= 29.999) {
    s.speedMps = internal.samples.reduce((n, a) => n + a.speed * a.seconds, 0) / 30;
  }
  internal.last = { time, progress: s.progressM };
  internal.started ??= time;
  // A nearby endpoint may still be across a street or around a corner.
  const radius = Math.min(9, path.length * 0.4);
  const beforeFeature = path.landmarks.some((item) => item.atM > s.progressM + 0.5);
  if (
    !beforeFeature &&
    s.progressM + 0.5 >= path.lastCrossingEnd &&
    s.remainingM <= radius &&
    accuracy <= 15 &&
    distE7(x, y, path.end.x, path.end.y) <= Math.max(3, radius)
  ) {
    if (internal.nearEnd !== undefined && elapsed <= 15 && time - internal.nearEnd >= 1000) {
      return {
        ...s,
        status: 'arrived',
        cue: { kind: 'arrived' },
        progressM: path.length,
        remainingM: 0,
        next: null,
        closure: null,
      };
    }
    if (elapsed > 15 || internal.nearEnd === undefined) internal.nearEnd = time;
  } else internal.nearEnd = undefined;
  if (s.closure && contact(path, s.progressM, s.closure) === Infinity) {
    const refreshed = updateClosures(s, internal.closures);
    if (refreshed.cue) return refreshed;
    s.closure = refreshed.closure;
  }
  return selectCue(s, time);
}

function same(a: Closure, b: Closure) {
  return a.x === b.x && a.y === b.y && a.radiusM === b.radiusM && a.cause === b.cause;
}

/** Supply the complete active closure list on each refresh, including removals. Identical polls are silent. */
export function updateClosures(s: Guidance, closures: readonly Closure[]): Guidance {
  if (s.status === 'arrived') return { ...s, cue: null };
  const internal = { ...s.internal, closures };
  let closure: Closure | null = null,
    first = Infinity;
  for (const c of closures) {
    if (internal.options.closures?.some((old) => same(c, old))) continue;
    const at = contact(internal.path, s.progressM, c);
    if (at < first) {
      first = at;
      closure = c;
    }
  }
  const changed = closure && (!s.closure || !same(closure, s.closure));
  if (changed) internal.lastPrompt = internal.observed;
  return {
    ...s,
    internal,
    closure,
    cue: closure && changed ? { kind: 'hazard', closure, distanceM: first - s.progressM } : null,
  };
}
