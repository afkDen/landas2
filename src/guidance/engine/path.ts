import { distE7, projectOnPolyline, toE7 } from '../../routing/geo';
import type { AvoidOverride, BarrierName, Route } from '../../routing/types';

type Annotated<T> = T & { crossing?: Partial<Crossing> };
export type Walk = Pick<Route, 'geometry' | 'distanceM' | 'durationS'> & {
  steps: Annotated<Route['steps'][number]>[];
  points: Annotated<Route['points'][number]>[];
};
export type Closure = Extract<AvoidOverride, { type: 'closure' }>;
export interface Crossing {
  markings: 'marked' | 'unmarked' | 'unknown';
  signal: 'traffic' | 'pedestrian' | 'audible' | 'none' | 'unknown';
}
export type Feature =
  | { kind: 'left' | 'right' | 'u-turn' | 'steps' | 'elevator' | 'kerb' | 'ramp' }
  | { kind: 'barrier'; what?: BarrierName }
  | ({ kind: 'crossing' } & Crossing);
export type Landmark = Feature & { index: number; atM: number; name: string | null };
export interface Details {
  /** Optional verified annotations keyed by Route.geometry index. Missing facts stay unknown. */
  crossings?: Readonly<Record<number, Partial<Crossing>>>;
  ramps?: readonly number[];
}

export function plan(route: Walk, details: Details) {
  if (!route.geometry.length) throw new RangeError('Empty geometry');
  let length = 0;
  const vertices = route.geometry.map(([lon, lat], i) => {
    const prev = route.geometry[i - 1];
    if (prev) length += distE7(toE7(prev[0]), toE7(prev[1]), toE7(lon), toE7(lat));
    return { x: toE7(lon), y: toE7(lat), atM: length };
  });
  const edges = vertices.slice(1).map((b, i) => {
    const a = vertices[i]!;
    return { a, b, line: [a.x, a.y, b.x, b.y] };
  });
  if (!edges.length) {
    const a = vertices[0]!;
    edges.push({ a, b: a, line: [a.x, a.y, a.x, a.y] });
  }
  const names = new Map(route.steps.map((s) => [s.startIndex, s.name]));
  const landmarks: Landmark[] = [];
  const seen = new Set<string>();
  function add(index: number, feature: Feature) {
    const v = vertices[index];
    const key = index + '-' + feature.kind;
    if (!v || seen.has(key)) return;
    seen.add(key);
    landmarks.push({ ...feature, index, atM: v.atM, name: names.get(index) ?? null });
  }
  // Use a few metres of approach and departure to suppress tiny shape-point bends.
  let lastTurn = -Infinity;
  for (let i = 1; i < vertices.length - 1; i++) {
    const v = vertices[i]!;
    if (v.atM - lastTurn < 3) continue;
    let j = i - 1,
      k = i + 1;
    while (j > 0 && v.atM - vertices[j]!.atM < 3) j--;
    while (k < vertices.length - 1 && vertices[k]!.atM - v.atM < 3) k++;
    const a = vertices[j]!,
      b = vertices[k]!;
    if (a.atM === v.atM || v.atM === b.atM) continue;
    const c = Math.cos((v.y * 1e-7 * Math.PI) / 180);
    const x = (v.x - a.x) * c,
      y = v.y - a.y,
      u = (b.x - v.x) * c,
      w = b.y - v.y;
    const angle = (Math.atan2(x * w - y * u, x * u + y * w) * 180) / Math.PI;
    if (Math.abs(angle) < 45) continue;
    add(i, { kind: Math.abs(angle) > 155 ? 'u-turn' : angle > 0 ? 'left' : 'right' });
    lastTurn = v.atM;
  }
  // Merge evidence for the same crossing. Neither a profile cost nor missing tags
  // establish the absence of signals. Disagreement leaves the specific fact unknown.
  const annotations = new Map<number, Partial<Crossing>[]>();
  function record(i: number, facts?: Partial<Crossing>) {
    if (facts) annotations.set(i, [...(annotations.get(i) ?? []), facts]);
  }
  for (const step of route.steps) record(step.startIndex, step.crossing);
  for (const point of route.points) record(point.index, point.crossing);
  const covered = new Set<number>();
  let lastCrossingEnd = 0;
  function crossing(index: number, end = index) {
    lastCrossingEnd = Math.max(lastCrossingEnd, vertices[end]?.atM ?? 0);
    const markings = new Set<Crossing['markings']>();
    const signals = new Set<Crossing['signal']>();
    for (let i = index; i <= end; i++) {
      covered.add(i);
      for (const facts of [...(annotations.get(i) ?? []), details.crossings?.[i]]) {
        if (facts?.markings && facts.markings !== 'unknown') markings.add(facts.markings);
        if (facts?.signal && facts.signal !== 'unknown') signals.add(facts.signal);
      }
    }
    add(index, {
      kind: 'crossing',
      markings: markings.size === 1 ? [...markings][0]! : 'unknown',
      signal: signals.size === 1 ? [...signals][0]! : 'unknown',
    });
  }
  function feature(index: number, kind: string) {
    if (kind === 'steps' || kind === 'kerb' || kind === 'ramp' || kind === 'barrier' || kind === 'elevator')
      add(index, { kind });
  }
  for (let i = 0; i < route.steps.length; i++) {
    const step = route.steps[i]!;
    if (step.issues.some((issue) => issue.check === 'kerb')) add(step.startIndex, { kind: 'kerb' });
    if (step.kind === route.steps[i - 1]?.kind) continue;
    if (step.kind === 'crossing') {
      let end = i + 1;
      while (route.steps[end]?.kind === 'crossing') end++;
      crossing(step.startIndex, route.steps[end]?.startIndex ?? vertices.length - 1);
    } else feature(step.startIndex, step.kind);
  }
  for (const p of route.points) {
    if (p.barrier) add(p.index, { kind: 'barrier', what: p.barrier });
    if (p.kind === 'crossing' && !covered.has(p.index)) crossing(p.index);
    feature(p.index, p.kind);
    if (p.issues.some((issue) => issue.check === 'kerb')) add(p.index, { kind: 'kerb' });
    if (p.issues.some((issue) => issue.check === 'barrier')) add(p.index, { kind: 'barrier' });
  }
  for (const i of details.ramps ?? []) add(i, { kind: 'ramp' });
  return { edges, length, lastCrossingEnd, end: vertices.at(-1)!, landmarks: landmarks.sort((a, b) => a.atM - b.atM) };
}

type Path = ReturnType<typeof plan>;
export function match(path: Path, x: number, y: number, previous: number, reach: number) {
  let best = Infinity,
    along = 0,
    distance = Infinity;
  for (const { a, b, line } of path.edges) {
    if (b.atM < previous - 20 || a.atM > previous + reach) continue;
    const p = projectOnPolyline(x, y, line);
    const atM = a.atM + (b.atM - a.atM) * (p.total ? p.along / p.total : 0);
    if (atM < previous - 20 || atM > previous + reach) continue;
    // Prefer continuity where parallel legs fit the same accuracy circle.
    const score = p.dist + Math.min(10, Math.abs(atM - previous) * 0.15);
    if (score < best - 0.01 || (Math.abs(score - best) <= 0.01 && along < previous && atM >= previous)) {
      best = score;
      along = atM;
      distance = p.dist;
    }
  }
  return { along, distance };
}

/** First contact with a closure's disk, including a walker already inside it. */
export function contact(path: Path, progress: number, closure: Closure) {
  const { x, y, radiusM } = closure;
  for (const { a, b, line } of path.edges) {
    if (b.atM < progress) continue;
    const p = projectOnPolyline(x, y, line);
    if (p.dist > radiusM) continue;
    const t = b.atM > a.atM ? Math.max(0, (progress - a.atM) / (b.atM - a.atM)) : 0;
    const startX = a.x + t * (b.x - a.x),
      startY = a.y + t * (b.y - a.y);
    if (distE7(x, y, startX, startY) <= radiusM) return Math.max(progress, a.atM);
    if (p.along <= p.total * t) continue;
    const dx = (b.x - a.x) * Math.cos((y * 1e-7 * Math.PI) / 180),
      dy = b.y - a.y;
    const vx = (x - a.x) * Math.cos((y * 1e-7 * Math.PI) / 180),
      vy = y - a.y;
    const center = (vx * dx + vy * dy) / (dx * dx + dy * dy);
    const offset = distE7(x, y, a.x + center * (b.x - a.x), a.y + center * dy);
    return Math.max(progress, a.atM + center * (b.atM - a.atM) - Math.sqrt(Math.max(0, radiusM ** 2 - offset ** 2)));
  }
  return Infinity;
}
