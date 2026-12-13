import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  Access, Barrier, Conveying, Covered, Crossing, EdgeKind, GraphFormatError, INCLINE_DOWN, INCLINE_UNKNOWN,
  INCLINE_UP, INCLINE_YES, KERB_HEIGHT_UNKNOWN, Kerb, Lit, NodeKind, PROVENANCE_SLOTS, Sidewalk, Smoothness,
  Structure, Surface, Wheelchair, decodeGraphTile, isGzip, provenanceOf,
} from './graph-format';
import type { AttrRecord } from './graph-format';

// Written by the Python pipeline (python -m graph.fixture); pytest keeps it current.
const dir = resolve(__dirname, '../../tests/fixtures/graph');
const gz = new Uint8Array(readFileSync(resolve(dir, 'manila-3424-1880.bin')));
const expected = JSON.parse(readFileSync(resolve(dir, 'manila-3424-1880.json'), 'utf8')) as {
  tile: {
    x: number; y: number; z: number; extractDate: number; internalCount: number; strings: string[];
    attrs: Array<Record<string, number | string | null>>; nodes: number[][]; neighbours: number[][];
    ids: number[][]; edges: number[][];
    shapes: number[][][];
  };
  enums: Record<string, unknown>;
};

const camel = (s: string) => s.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());

describe('graph tile format v1', () => {
  const body = new Uint8Array(gunzipSync(gz));
  const t = decodeGraphTile(body);
  const e = expected.tile;

  it('reads the same header, strings and attribute records as the Python writer', () => {
    expect(isGzip(gz)).toBe(true);
    expect([t.x, t.y, t.z, t.extractDate, t.internalCount]).toEqual([e.x, e.y, e.z, e.extractDate, e.internalCount]);
    expect(t.strings).toEqual(e.strings);
    const want = e.attrs.map((a) => {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(a)) out[k === 'width_cm' ? 'widthCm' : k === 'kerb_height_mm' ? 'kerbHeightMm' : camel(k)] = v;
      return out as unknown as AttrRecord;
    });
    expect(t.attrs).toEqual(want);
  });

  it('reads the same nodes, stitching ids, edges and shapes', () => {
    expect(e.nodes.map((_, i) => [t.nodeX[i], t.nodeY[i], t.nodeAttr[i]])).toEqual(e.nodes);
    expect(t.neighbours.map((n) => [...n])).toEqual(e.neighbours);
    expect(e.ids.map((_, i) => [t.idNode[i], t.idOsm[i], t.idHome[i]])).toEqual(e.ids);
    expect(e.edges.map((_, i) => [
      t.edgeFrom[i], t.edgeTo[i], t.edgeLengthDm[i], t.edgeAttr[i], t.edgeName[i], t.edgeWay[i], t.edgeSeq[i],
    ])).toEqual(e.edges);
    const shapes = e.edges.map((_, i) => {
      const pts: number[][] = [];
      for (let k = t.edgeShapeStart[i] as number; k < (t.edgeShapeStart[i + 1] as number); k++) {
        pts.push([t.shapeX[k] as number, t.shapeY[k] as number]);
      }
      return pts;
    });
    expect(shapes).toEqual(e.shapes);
    expect(t.idNode.some((n) => n >= t.internalCount)).toBe(true); // the border edge has a ghost
  });

  it('keeps Filipino names precomposed (NFC)', () => {
    expect(t.strings).toContain('Las Piñas Road');
    expect(t.strings.join('').normalize('NFC')).toBe(t.strings.join(''));
    expect(/\p{M}/u.test(t.strings.join(''))).toBe(false);
  });

  it('shares enum numbers with the pipeline', () => {
    const en = expected.enums;
    expect(EdgeKind).toEqual(en.edgeKind);
    expect(NodeKind).toEqual(en.nodeKind);
    expect(Surface).toEqual(en.surface);
    expect(Smoothness).toEqual(en.smoothness);
    expect(Kerb).toEqual(en.kerb);
    expect(Crossing).toEqual(en.crossing);
    expect(Lit).toEqual(en.lit);
    expect(Covered).toEqual(en.covered);
    expect(Structure).toEqual(en.structure);
    expect(Sidewalk).toEqual(en.sidewalk);
    expect(Wheelchair).toEqual(en.wheelchair);
    expect(Conveying).toEqual(en.conveying);
    expect(Access).toEqual(en.access);
    expect(Barrier).toEqual(en.barrier);
    expect(PROVENANCE_SLOTS.map((s) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`))).toEqual(en.provenanceSlots);
    expect({
      inclineUnknown: INCLINE_UNKNOWN, inclineUp: INCLINE_UP, inclineDown: INCLINE_DOWN, inclineYes: INCLINE_YES,
      kerbHeightUnknown: KERB_HEIGHT_UNKNOWN,
    }).toEqual(en.sentinels);
  });

  it('exposes inferred values with their provenance', () => {
    const footway = t.attrs.find((a) => a.kind === EdgeKind.footway && a.steps === 1);
    expect(footway && provenanceOf(footway.provenance, 'steps')).toBe(2);
    const crossing = t.attrs.find((a) => a.kind === EdgeKind.crossing && a.crossing === Crossing.traffic_signals);
    expect(crossing && provenanceOf(crossing.provenance, 'crossing')).toBe(3);
  });

  it('rejects gzip input, a wrong magic and a newer version', () => {
    expect(() => decodeGraphTile(gz)).toThrow(GraphFormatError);
    const bad = body.slice();
    bad[0] = 0x58;
    expect(() => decodeGraphTile(bad)).toThrow(/not a LANDAS graph tile/);
    const newer = body.slice();
    newer[4] = 2;
    expect(() => decodeGraphTile(newer)).toThrow(/version 2/);
    expect(() => decodeGraphTile(body.slice(0, 60))).toThrow(GraphFormatError);
  });
});
