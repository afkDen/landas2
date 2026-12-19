import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { expect, test } from 'vitest';
import { decodeGraphTile, type AttrRecord } from '../routing/graph-format';
import { AreaTooBigError, edgesOfTile, MAX_TASKS, parseKey, splitArea, type BBox, type StreetEdge } from './split';

const box: BBox = [121.0, 14.55, 121.01, 14.56];
const attr = (o: Partial<AttrRecord> = {}): AttrRecord =>
  ({ kind: 12, surface: 0, smoothness: 0, kerb: 0, lit: 0, sidewalkLeft: 0, sidewalkRight: 0, provenance: 0, ...o }) as AttrRecord;

/** A straight way going east from `lon`, cut into edges of `stepM` metres (1e-5 degrees is about 1.08 m here). */
function way(id: number, lat: number, lon: number, edges: number, stepM = 50, o: Partial<StreetEdge> = {}, a: Partial<AttrRecord> = {}): StreetEdge[] {
  const step = stepM / 108_000;
  return Array.from({ length: edges }, (_, i) => ({
    way: id, seq: i, shapeCount: 0, kind: a.kind ?? 12, name: 'Mabini Street', lengthM: stepM,
    coords: [[lon + i * step, lat], [lon + (i + 1) * step, lat]] as Array<[number, number]>, attr: attr(a), ...o,
  }));
}

test('a long street inside the area becomes stretches of at most 300 m with stable keys', () => {
  const edges = way(42, 14.555, 121.001, 16); // 800 m
  const tasks = splitArea(box, edges);
  expect(tasks.map((t) => t.key)).toEqual(['w42:0-6', 'w42:6-12', 'w42:12-16']);
  expect(tasks.map((t) => t.lengthM)).toEqual([300, 300, 200]);
  expect(tasks.every((t) => t.wayInside)).toBe(true);
  expect(tasks[0]!.line[0]).toEqual([121.001, 14.555]);
  for (const t of tasks) expect(parseKey(t.key)).toEqual({ way: 42, seqStart: t.seqStart, seqEnd: t.seqEnd });
  // Same input, same tasks: the server and the export rebuild the list from the keys.
  expect(splitArea(box, [...edges].reverse()).map((t) => t.key)).toEqual(tasks.map((t) => t.key));
});

test('only the part inside the box is taken, and a way that leaves it is never "whole"', () => {
  const edges = way(7, 14.555, 121.008, 8); // starts inside, leaves the box to the east after ~2 edges
  const tasks = splitArea(box, edges);
  expect(tasks).toHaveLength(1);
  expect(tasks[0]!.seqStart).toBe(0);
  expect(tasks[0]!.wayInside).toBe(false);
  for (const t of tasks) for (const [lon] of t.line.slice(0, -1)) expect(lon).toBeLessThanOrEqual(box[2]);
});

test('crossings, steps, service roads and tiny bits are left out; border edges count once', () => {
  const edges = [
    ...way(1, 14.551, 121.001, 2, 50, {}, { kind: 3 }),
    ...way(2, 14.552, 121.001, 2, 50, {}, { kind: 7 }),
    ...way(3, 14.553, 121.001, 2, 50, {}, { kind: 13 }),
    ...way(4, 14.554, 121.001, 1, 8),
    ...way(5, 14.557, 121.001, 2, 50, { name: null }, { kind: 1 }),
  ];
  const tasks = splitArea(box, [...edges, ...way(5, 14.557, 121.001, 2, 50, { name: null }, { kind: 1 })]);
  expect(tasks.map((t) => t.key)).toEqual(['w5:0-2']);
  expect(tasks[0]!.name).toBeNull();
});

test('what the map already says is read only from recorded values, never inferred ones', () => {
  const surfaceInferred = 1 << (2 * 4);
  const [t] = splitArea(box, way(9, 14.555, 121.001, 2, 50, {}, { lit: 2, sidewalkLeft: 2, sidewalkRight: 2, surface: 1, provenance: surfaceInferred }));
  expect(t!.facts).toEqual({ lit: 'yes', sidewalk: 'both', smoothness: 'unknown', surface: 'unknown' });
  const mixed = [...way(10, 14.555, 121.001, 1, 50, {}, { lit: 2 }), ...way(10, 14.555, 121.001, 2, 50, {}, { lit: 1 }).slice(1)];
  expect(splitArea(box, mixed)[0]!.facts.lit).toBe('mixed');
});

test('areas that are too wide or hold too many streets are refused', () => {
  expect(() => splitArea([121, 14.5, 121.05, 14.51], [])).toThrow(AreaTooBigError);
  const many = Array.from({ length: MAX_TASKS + 1 }, (_, i) => way(100 + i, 14.5505 + i * 0.00007, 121.001, 1))
    .flat();
  try {
    splitArea(box, many);
    expect.unreachable();
  } catch (err) {
    expect(err).toBeInstanceOf(AreaTooBigError);
    expect((err as AreaTooBigError).reason).toBe('streets');
    expect((err as AreaTooBigError).count).toBe(MAX_TASKS + 1);
  }
});

test('the published tile format decodes into edges the splitter accepts (fixture tile)', () => {
  const gz = readFileSync(resolve(__dirname, '../../tests/fixtures/graph/manila-3424-1880.bin'));
  const tile = decodeGraphTile(new Uint8Array(gunzipSync(gz)));
  const edges = edgesOfTile(tile);
  expect(edges.length).toBe(tile.edgeFrom.length);
  for (const e of edges) {
    expect(e.coords.length).toBe(e.shapeCount + 2);
    expect(Number.isInteger(e.way)).toBe(true);
  }
  // Whatever the fixture holds, every task key parses and lies on a way that exists in the tile.
  const xs = edges.flatMap((e) => e.coords.map((p) => p[0]));
  const ys = edges.flatMap((e) => e.coords.map((p) => p[1]));
  const area: BBox = [Math.min(...xs), Math.min(...ys), Math.min(...xs) + 0.019, Math.min(...ys) + 0.019];
  for (const t of splitArea(area, edges)) {
    expect(parseKey(t.key)).not.toBeNull();
    expect(edges.some((e) => e.way === t.way && e.seq === t.seqStart)).toBe(true);
  }
});
