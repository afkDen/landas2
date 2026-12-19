/**
 * Splits a mapathon's bounded area into street-check tasks (SPEC AC18). Pure: the browser feeds it the graph tiles
 * that cover the box (src/community/streets.ts), tests feed it hand-made edges or the fixture tile.
 *
 * A task is one stretch of one OSM way, at most about 300 m, so one volunteer can walk it in a few minutes. Its key
 * is `w{wayId}:{firstNode}-{lastNode}`: the same `(way, seq)` numbering the router uses for segment keys
 * (docs/graph-format.md), so a key always names the same stretch while the way is unchanged.
 */
import type { AttrRecord, GraphTile } from '../routing/graph-format';
import { WALKWAY_KINDS } from './questions.js';

export type BBox = [west: number, south: number, east: number, north: number];

/** One graph edge, already decoded to degrees. */
export interface StreetEdge {
  way: number;
  seq: number;
  shapeCount: number;
  kind: number;
  name: string | null;
  lengthM: number;
  /** [lon, lat] from the first node through the shape points to the last node. */
  coords: Array<[number, number]>;
  attr: AttrRecord | null;
}

/** What the map says about a stretch today, so the export only suggests real changes. */
export interface MapFacts {
  lit: 'yes' | 'no' | 'limited' | 'unknown' | 'mixed';
  sidewalk: 'both' | 'left' | 'right' | 'no' | 'separate' | 'unknown' | 'mixed';
  smoothness: 'good' | 'bad' | 'unknown' | 'mixed';
  surface: 'paved' | 'unpaved' | 'unknown' | 'mixed';
}

export interface StreetTask {
  key: string;
  way: number;
  seqStart: number;
  seqEnd: number;
  kind: number;
  name: string | null;
  lengthM: number;
  line: Array<[number, number]>;
  center: [number, number];
  /** Every edge of this way lies inside the area, so the tasks of this way together cover the whole way. */
  wayInside: boolean;
  facts: MapFacts;
}

/** Streets a person can walk along and check: walkways and roads from living streets up to trunk roads. */
export const AUDITABLE_KINDS: ReadonlySet<number> = new Set([1, 2, 4, 5, 11, 12, 15, 16, 17, 18, 19]);
export const MAX_TASK_M = 300;
export const MIN_TASK_M = 15;
export const MAX_TASKS = 120;
/** About 2.2 km at Manila's latitude: an area a group can walk in an afternoon. */
export const MAX_SPAN_DEG = 0.02;

export const KEY_RE = /^w(\d{1,13}):(\d{1,6})-(\d{1,6})$/;

export class AreaTooBigError extends Error {
  constructor(readonly reason: 'span' | 'streets', readonly count = 0) {
    super(`area too big (${reason})`);
  }
}

export function taskKey(way: number, seqStart: number, seqEnd: number): string {
  return `w${way}:${seqStart}-${seqEnd}`;
}

export function parseKey(key: string): { way: number; seqStart: number; seqEnd: number } | null {
  const m = KEY_RE.exec(key);
  if (!m) return null;
  const seqStart = Number(m[2]);
  const seqEnd = Number(m[3]);
  return seqEnd > seqStart ? { way: Number(m[1]), seqStart, seqEnd } : null;
}

export function bboxOk(b: BBox): boolean {
  const [w, s, e, n] = b;
  return [w, s, e, n].every(Number.isFinite) && e > w && n > s && e - w <= MAX_SPAN_DEG && n - s <= MAX_SPAN_DEG;
}

const inside = ([lon, lat]: [number, number], [w, s, e, n]: BBox) => lon >= w && lon <= e && lat >= s && lat <= n;

/** The point halfway along a line (by vertex count is enough for a short edge). */
function middle(coords: Array<[number, number]>): [number, number] {
  if (coords.length === 2) return [(coords[0]![0] + coords[1]![0]) / 2, (coords[0]![1] + coords[1]![1]) / 2];
  return coords[Math.floor(coords.length / 2)]!;
}

const edgeEnd = (e: StreetEdge) => e.seq + e.shapeCount + 1;

function agree<T extends string>(values: T[]): T | 'unknown' | 'mixed' {
  const known = values.filter((v) => v !== 'unknown');
  if (!known.length) return 'unknown';
  if (known.length !== values.length) return 'mixed';
  return known.every((v) => v === known[0]) ? known[0]! : 'mixed';
}

/** What the graph records for these edges. Inferred values never count as known (docs/graph-format.md). */
export function factsOf(edges: StreetEdge[]): MapFacts {
  const lit = edges.map((e) => (['unknown', 'no', 'yes', 'limited'] as const)[e.attr?.lit ?? 0] ?? 'unknown');
  const side = (v: number) => (v === 1 ? 'no' : v === 2 ? 'yes' : v === 3 ? 'separate' : v === 4 ? 'some' : 'unknown');
  const sidewalk = edges.map((e): MapFacts['sidewalk'] => {
    const l = side(e.attr?.sidewalkLeft ?? 0);
    const r = side(e.attr?.sidewalkRight ?? 0);
    if (l === 'separate' || r === 'separate') return 'separate';
    if (l === 'yes' && r === 'yes') return 'both';
    if (l === 'no' && r === 'no') return 'no';
    if (l === 'yes' && r === 'no') return 'left';
    if (l === 'no' && r === 'yes') return 'right';
    return 'unknown';
  });
  // Surface is inferred for some sidewalks (rule I4, provenance slot 4); only explicit values count.
  const explicit = (e: StreetEdge, slot: number) => e.attr && ((e.attr.provenance >>> (2 * slot)) & 3) === 0;
  const smoothness = edges.map((e): 'good' | 'bad' | 'unknown' => {
    const v = explicit(e, 12) ? (e.attr?.smoothness ?? 0) : 0;
    return v === 0 ? 'unknown' : v <= 3 ? 'good' : 'bad';
  });
  const surface = edges.map((e): 'paved' | 'unpaved' | 'unknown' => {
    const v = explicit(e, 4) ? (e.attr?.surface ?? 0) : 0;
    return v === 0 ? 'unknown' : v === 4 ? 'unpaved' : 'paved';
  });
  return {
    lit: agree(lit),
    sidewalk: agree(sidewalk) as MapFacts['sidewalk'],
    smoothness: agree(smoothness),
    surface: agree(surface),
  };
}

function lengthOf(edges: StreetEdge[]) {
  return edges.reduce((sum, e) => sum + e.lengthM, 0);
}

function lineOf(edges: StreetEdge[]): Array<[number, number]> {
  const line: Array<[number, number]> = [];
  for (const e of edges) for (const [i, p] of e.coords.entries()) if (i > 0 || !line.length) line.push(p);
  return line;
}

/**
 * The tasks for an area. Throws AreaTooBigError when the box is wider than MAX_SPAN_DEG or holds more than
 * MAX_TASKS stretches. Deterministic: the same edges always give the same keys in the same order.
 */
export function splitArea(bbox: BBox, edges: Iterable<StreetEdge>): StreetTask[] {
  if (!bboxOk(bbox)) throw new AreaTooBigError('span');
  const byWay = new Map<number, Map<number, StreetEdge>>();
  for (const e of edges) {
    if (!AUDITABLE_KINDS.has(e.kind) || e.coords.length < 2) continue;
    let list = byWay.get(e.way);
    if (!list) byWay.set(e.way, (list = new Map()));
    list.set(e.seq, e); // a border edge is stored in both tiles: keep one
  }

  const tasks: StreetTask[] = [];
  for (const [way, edgeMap] of byWay) {
    const all = [...edgeMap.values()].sort((a, b) => a.seq - b.seq);
    const wayInside =
      all[0]!.seq === 0 &&
      all.every((e, i) => i === 0 || all[i - 1]!.seq + all[i - 1]!.shapeCount + 1 === e.seq) &&
      all.every((e) => e.coords.every((p) => inside(p, bbox)));

    // Runs of consecutive edges whose middle lies in the area.
    const runs: StreetEdge[][] = [];
    let run: StreetEdge[] = [];
    for (const e of all) {
      const joins = run.length > 0 && edgeEnd(run[run.length - 1]!) === e.seq;
      if (!inside(middle(e.coords), bbox)) {
        if (run.length) runs.push(run);
        run = [];
        continue;
      }
      if (run.length && !joins) {
        runs.push(run);
        run = [];
      }
      run.push(e);
    }
    if (run.length) runs.push(run);

    for (const r of runs) {
      // Cut long runs into stretches of at most MAX_TASK_M (an edge longer than that stays whole).
      let chunk: StreetEdge[] = [];
      const flush = () => {
        if (chunk.length && lengthOf(chunk) >= MIN_TASK_M) {
          const first = chunk[0]!;
          const last = chunk[chunk.length - 1]!;
          const line = lineOf(chunk);
          tasks.push({
            key: taskKey(way, first.seq, edgeEnd(last)),
            way,
            seqStart: first.seq,
            seqEnd: edgeEnd(last),
            kind: first.kind,
            name: chunk.find((e) => e.name)?.name ?? null,
            lengthM: Math.round(lengthOf(chunk)),
            line,
            center: middle(line),
            wayInside,
            facts: factsOf(chunk),
          });
        }
        chunk = [];
      };
      for (const e of r) {
        if (chunk.length && lengthOf(chunk) + e.lengthM > MAX_TASK_M) flush();
        chunk.push(e);
      }
      flush();
    }
  }

  if (tasks.length > MAX_TASKS) throw new AreaTooBigError('streets', tasks.length);
  // Neighbouring streets sit next to each other in the list: rows of about 200 m from north to south.
  const row = (t: StreetTask) => Math.floor(-t.center[1] / 0.002);
  return tasks.sort((a, b) => row(a) - row(b) || a.center[0] - b.center[0] || (a.key < b.key ? -1 : 1));
}

/** Decodes the edges of one graph tile to degrees. */
export function edgesOfTile(t: GraphTile): StreetEdge[] {
  const out: StreetEdge[] = [];
  const n = t.edgeFrom.length;
  for (let i = 0; i < n; i++) {
    const from = t.edgeFrom[i]!;
    const to = t.edgeTo[i]!;
    const coords: Array<[number, number]> = [[t.nodeX[from]! / 1e7, t.nodeY[from]! / 1e7]];
    for (let k = t.edgeShapeStart[i]!; k < t.edgeShapeStart[i + 1]!; k++) coords.push([t.shapeX[k]! / 1e7, t.shapeY[k]! / 1e7]);
    coords.push([t.nodeX[to]! / 1e7, t.nodeY[to]! / 1e7]);
    const attr = t.attrs[t.edgeAttr[i]!] ?? null;
    out.push({
      way: t.edgeWay[i]!,
      seq: t.edgeSeq[i]!,
      shapeCount: t.edgeShapeStart[i + 1]! - t.edgeShapeStart[i]!,
      kind: attr?.kind ?? 0,
      name: t.edgeName[i]! >= 0 ? t.strings[t.edgeName[i]!]! : null,
      lengthM: t.edgeLengthDm[i]! / 10,
      coords,
      attr,
    });
  }
  return out;
}

export const isWalkway = (kind: number) => WALKWAY_KINDS.has(kind);
