/**
 * The walk as a walker thinks of it: street by street, with positions and directions along its line. Pure functions
 * for the plan's "On the way" list and the guidance screen; none of this changes what the router or the prompts say.
 */
import { distE7, toE7 } from './geo';
import type { Route, RouteStep } from './types';

type Line = Route['geometry'];

/** Metres from the start to every point of the line. */
export function alongLine(line: Line): number[] {
  const out: number[] = [];
  let total = 0;
  line.forEach(([lon, lat], i) => {
    const prev = line[i - 1];
    if (prev) total += distE7(toE7(prev[0]), toE7(prev[1]), toE7(lon), toE7(lat));
    out.push(total);
  });
  return out;
}

/** The point `m` metres along the line, held to its ends. */
export function pointAlong(line: Line, along: readonly number[], m: number): [number, number] {
  const end = line.length - 1;
  if (m <= 0 || end < 1) return line[0]!;
  const i = along.findIndex((d) => d >= m);
  if (i < 1) return line[end]!;
  const [a, b] = [line[i - 1]!, line[i]!];
  const span = along[i]! - along[i - 1]!;
  const t = span > 0 ? (m - along[i - 1]!) / span : 1;
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

/** Compass bearing (degrees, 0 is north) from one point to another; null when they are the same place. */
export function bearing(a: readonly [number, number], b: readonly [number, number]): number | null {
  const x = (b[0] - a[0]) * Math.cos((((a[1] + b[1]) / 2) * Math.PI) / 180);
  const y = b[1] - a[1];
  if (Math.abs(x) < 1e-9 && Math.abs(y) < 1e-9) return null;
  return ((Math.atan2(x, y) * 180) / Math.PI + 360) % 360;
}

/** Which way the walk goes from `m` metres on, looking `reach` metres ahead so small bends do not turn the map. */
export function headingAlong(line: Line, along: readonly number[], m: number, reach = 18): number | null {
  const total = along.at(-1) ?? 0;
  const from = Math.min(m, Math.max(0, total - 2));
  return bearing(pointAlong(line, along, from), pointAlong(line, along, Math.min(total, from + reach)));
}

export type LegKind = 'street' | 'crossing' | 'steps' | 'elevator' | 'path';
/** What an unnamed part is underfoot. */
export type PathKind = 'sidewalk' | 'path' | 'road';
export interface Leg {
  kind: LegKind;
  /** Street name as mapped; null for a crossing, stairs or a path with no name. */
  name: string | null;
  lengthM: number;
  /** Metres from the start of the walk. */
  fromM: number;
  /** A crossing with traffic lights on the map. */
  signal?: boolean;
  /** Unnamed parts only: what most of it is, and whether the map records it as steep. */
  path?: PathKind;
  steep?: boolean;
  /** Which way the walk turns onto this part, when it clearly turns. */
  turn?: 'left' | 'right';
}

/** The change of direction at `m` metres, looking far enough each way that a kink in the line is not a turn. */
function turnAt(line: Line, along: readonly number[], m: number): Leg['turn'] {
  if (m < 5) return undefined;
  const before = bearing(pointAlong(line, along, m - 20), pointAlong(line, along, m - 2));
  const after = headingAlong(line, along, m + 2);
  if (before === null || after === null) return undefined;
  const change = ((after - before + 540) % 360) - 180;
  return Math.abs(change) < 40 ? undefined : change < 0 ? 'left' : 'right';
}

/** Unnamed stretches shorter than this are part of getting onto the next street, not a leg of their own. */
const SHORT_PATH_M = 25;

const OWN_LEG = new Set(['crossing', 'steps', 'elevator']);
const kindOf = (s: RouteStep): LegKind => (OWN_LEG.has(s.kind) ? (s.kind as LegKind) : s.name ? 'street' : 'path');
const ROADS = new Set(['residential', 'living_street', 'service', 'unclassified', 'tertiary', 'secondary', 'primary', 'trunk', 'motorway', 'other']);
const pathKind = (s: RouteStep): PathKind => (s.kind === 'sidewalk' ? 'sidewalk' : ROADS.has(s.kind) ? 'road' : 'path');
const isSteep = (s: RouteStep) => s.ground?.incline === 'steep';

/** The unnamed stretch from part `i` on: as far as nothing changes for the walker (a ramp or steep part is its own). */
function stretch(steps: readonly RouteStep[], i: number): { lengthM: number; path: PathKind } {
  const by: Record<PathKind, number> = { sidewalk: 0, path: 0, road: 0 };
  let lengthM = 0;
  for (let j = i; j < steps.length && kindOf(steps[j]!) === 'path' && isSteep(steps[j]!) === isSteep(steps[i]!); j++) {
    by[pathKind(steps[j]!)] += steps[j]!.lengthM;
    lengthM += steps[j]!.lengthM;
  }
  return { lengthM, path: (Object.keys(by) as PathKind[]).reduce((a, b) => (by[b] > by[a] ? b : a)) };
}

/** Consecutive parts of one street become one leg. Crossings, stairs, elevators and steep parts always
 * stay: they change how one walks. */
export function legs(route: Pick<Route, 'steps' | 'geometry'>): Leg[] {
  const along = alongLine(route.geometry);
  const out: Leg[] = [];
  let skippedM = 0;
  route.steps.forEach((step, i) => {
    const kind = kindOf(step);
    const fromM = along[step.startIndex] ?? 0;
    const last = out.at(-1);
    const name = kind === 'street' ? step.name : null;
    const signal = kind === 'crossing' && !!step.crossing?.signal && step.crossing.signal !== 'none';
    const steep = kind === 'path' && isSteep(step);
    if (last && last.kind === kind && last.name === name && !!last.steep === steep) {
      last.lengthM += step.lengthM + skippedM;
      last.signal ||= signal || undefined;
      skippedM = 0;
      return;
    }
    const whole = kind === 'path' ? stretch(route.steps, i) : null;
    if (whole && whole.lengthM < SHORT_PATH_M && !steep) {
      skippedM += step.lengthM;
      return;
    }
    skippedM = 0;
    const turn = kind === 'street' || kind === 'path' ? turnAt(route.geometry, along, fromM) : undefined;
    out.push({
      kind, name, lengthM: step.lengthM, fromM,
      ...(signal && { signal }), ...(whole && { path: whole.path }), ...(steep && { steep }), ...(turn && { turn }),
    });
  });
  return out;
}

/** The street a turn at geometry point `index` leads onto, when the map names it and it differs from the one before. */
export function streetOnto(route: Pick<Route, 'steps'>, index: number): string | null {
  const i = route.steps.findLastIndex((s) => s.startIndex <= index);
  const onto = route.steps[i];
  if (!onto?.name || onto.startIndex !== index || route.steps[i - 1]?.name === onto.name) return null;
  return onto.name;
}
