import { routeStripCellCount } from './trip';
import type { LngLat, Route, RouteStep, SegmentRef } from './types';

export type HabiSteepness = 'flat' | 'steep' | 'steps' | 'unknown';
export type HabiSurface = 'smooth' | 'rough' | 'unknown';

export interface HabiCell {
  index: number;
  startM: number;
  endM: number;
  midM: number;
  at: LngLat;
  street: string | null;
  segment: SegmentRef;
  steepness: HabiSteepness;
  surface: HabiSurface;
  known: boolean;
}

interface StepSpan {
  step: RouteStep;
  startM: number;
  endM: number;
}

/** Distance in planar-projected degrees scaled by mid-latitude cosine; used for proportional interpolation. */
function segmentSpan(a: [number, number], b: [number, number]): number {
  const midLat = ((a[1] + b[1]) * 0.5 * Math.PI) / 180;
  const dx = (b[0] - a[0]) * Math.cos(midLat);
  const dy = b[1] - a[1];
  return Math.hypot(dx, dy);
}

/** Interpolate a point along a multi-vertex `[lon, lat][]` polyline at `fraction` in `[0, 1]`. */
function interpolateAlongGeometry(geometry: Route['geometry'], fraction: number): LngLat {
  const first = geometry[0]!;
  if (geometry.length === 1 || fraction <= 0) return { lon: first[0], lat: first[1] };
  const last = geometry[geometry.length - 1]!;
  if (fraction >= 1) return { lon: last[0], lat: last[1] };

  const lengths: number[] = [];
  let total = 0;
  for (let i = 0; i < geometry.length - 1; i++) {
    const seg = segmentSpan(geometry[i]!, geometry[i + 1]!);
    lengths.push(seg);
    total += seg;
  }
  if (total <= 0) return { lon: first[0], lat: first[1] };

  const target = fraction * total;
  let acc = 0;
  for (let i = 0; i < lengths.length; i++) {
    const seg = lengths[i]!;
    const a = geometry[i]!;
    const b = geometry[i + 1]!;
    if (acc + seg >= target && seg > 0) {
      const t = Math.max(0, Math.min(1, (target - acc) / seg));
      return {
        lon: a[0] + (b[0] - a[0]) * t,
        lat: a[1] + (b[1] - a[1]) * t,
      };
    }
    acc += seg;
  }
  return { lon: last[0], lat: last[1] };
}

/**
 * The profile's own check wins (it knows the walker's limits); when the profile does not check slope or ground at
 * all, the mapped facts on the step speak instead, so a checked street never reads "not checked yet".
 */
function stepSteepness(step: RouteStep): HabiSteepness {
  if (step.kind === 'steps') return 'steps';
  if (step.issues.some((i) => i.check === 'steps' && (i.state === 'bad' || i.caution === true))) return 'steps';
  const incline = step.issues.filter((i) => i.check === 'incline');
  if (incline.some((i) => i.state === 'bad' || i.caution === true)) return 'steep';
  if (incline.some((i) => i.state === 'ok' && !i.caution && !i.inferred)) return 'flat';
  if (incline.length === 0 && step.ground) return step.ground.incline;
  return 'unknown';
}

function stepSurface(step: RouteStep): HabiSurface {
  const surface = step.issues.filter((i) => i.check === 'surface');
  if (surface.some((i) => i.state === 'bad' || i.caution === true)) return 'rough';
  if (surface.some((i) => i.state === 'ok' && !i.caution && !i.inferred)) return 'smooth';
  if (surface.length === 0 && step.ground) return step.ground.surface;
  return 'unknown';
}

function overlapAmount(aStart: number, aEnd: number, bStart: number, bEnd: number): number {
  return Math.max(0, Math.min(aEnd, bEnd) - Math.max(aStart, bStart));
}

function pickRepresentativeStep(overlapping: StepSpan[], startM: number, endM: number, midM: number): RouteStep {
  const byHazard = (pred: (s: RouteStep) => boolean) => {
    let best: StepSpan | null = null;
    let bestOverlap = 0;
    for (const span of overlapping) {
      if (!pred(span.step)) continue;
      const ov = overlapAmount(span.startM, span.endM, startM, endM);
      if (ov > bestOverlap) {
        bestOverlap = ov;
        best = span;
      }
    }
    return best?.step ?? null;
  };
  const hazardStep =
    byHazard((s) => stepSteepness(s) === 'steps') ??
    byHazard((s) => stepSteepness(s) === 'steep') ??
    byHazard((s) => stepSurface(s) === 'rough');
  if (hazardStep) return hazardStep;

  const atMid = overlapping.find((s) => midM >= s.startM - 1e-6 && midM <= s.endM + 1e-6);
  return (atMid ?? overlapping[0])!.step;
}

/**
 * Divide `route.distanceM` into 6..40 equal-distance cells along `route.steps` and `route.geometry`,
 * preserving unknown gaps rather than defaulting them to flat or smooth.
 */
export function buildHabiStrip(route: Route): HabiCell[] {
  const totalM = route.distanceM;
  const count = routeStripCellCount(totalM);
  if (!count || !route.steps.length || !route.geometry.length) return [];

  const stepsTotalM = route.steps.reduce((sum, step) => sum + Math.max(0, step.lengthM), 0);
  if (stepsTotalM <= 0) return [];

  const scale = totalM / stepsTotalM;
  const spans: StepSpan[] = [];
  let acc = 0;
  for (const step of route.steps) {
    const startM = acc * scale;
    acc += Math.max(0, step.lengthM);
    const endM = acc * scale;
    spans.push({ step, startM, endM });
  }

  const cells: HabiCell[] = [];
  for (let index = 0; index < count; index++) {
    const startM = (index * totalM) / count;
    const endM = ((index + 1) * totalM) / count;
    const midM = (startM + endM) / 2;

    const overlapping = spans.filter((s) => s.endM > startM + 1e-6 && s.startM < endM - 1e-6);
    const activeSpans = overlapping.length
      ? overlapping
      : [spans.find((s) => midM >= s.startM && midM <= s.endM) ?? spans[spans.length - 1]!];

    const steepStates = activeSpans.map((s) => stepSteepness(s.step));
    const surfaceStates = activeSpans.map((s) => stepSurface(s.step));

    let steepness: HabiSteepness = 'unknown';
    if (steepStates.includes('steps')) steepness = 'steps';
    else if (steepStates.includes('steep')) steepness = 'steep';
    else if (steepStates.every((s) => s === 'flat')) steepness = 'flat';

    let surface: HabiSurface = 'unknown';
    if (surfaceStates.includes('rough')) surface = 'rough';
    else if (surfaceStates.every((s) => s === 'smooth')) surface = 'smooth';

    const rep = pickRepresentativeStep(activeSpans, startM, endM, midM);
    const at = interpolateAlongGeometry(route.geometry, midM / totalM);
    const known = steepness !== 'unknown' || surface !== 'unknown';

    cells.push({
      index,
      startM,
      endM,
      midM,
      at,
      street: rep.name || null,
      segment: rep.segment,
      steepness,
      surface,
      known,
    });
  }

  return cells;
}
