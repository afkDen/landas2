/**
 * Reference decoder for LANDAS graph tiles, format v1 (spec: docs/graph-format.md; writer: pipeline/graph/fmt.py).
 *
 * Tiles sit on a z12 grid; a z12 tile too dense for the size budget is replaced by its four z13 children (and so on),
 * listed in graph/tiles.json. Input is the tile *body*. Files on the wire are gzip; `isGzip` tells the loader whether it must still run
 * `DecompressionStream('gzip')` (a server may already have removed the gzip layer). Pure and synchronous, so it runs
 * the same in a Web Worker and in Node tests. The router (T022) builds adjacency from the edge arrays.
 */

export const GRAPH_MAGIC = 'LNDG';
export const GRAPH_FORMAT_VERSION = 1;
export const GRAPH_BASE_ZOOM = 12;
const HEADER_BYTES = 48;
const ATTR_BYTES = 40;

/** Enum tables; numbers are part of format v1 and mirror pipeline/graph/attrs.py (the fixture test checks this). */
export const EdgeKind = {
  footway: 1, sidewalk: 2, crossing: 3, path: 4, pedestrian: 5, area_outline: 6, steps: 7, corridor: 8,
  elevator: 9, platform: 10, living_street: 11, residential: 12, service: 13, track: 14, unclassified: 15,
  tertiary: 16, secondary: 17, primary: 18, trunk: 19, motorway: 20, cycleway: 21, other: 22,
} as const;
export const NodeKind = { crossing: 1, kerb: 2, elevator: 3, barrier: 4, other: 5 } as const;
export const Surface = { paved: 1, paved_rough: 2, compacted: 3, unpaved: 4, wood_metal: 5, other: 6 } as const;
export const Smoothness = {
  excellent: 1, good: 2, intermediate: 3, bad: 4, very_bad: 5, horrible: 6, very_horrible: 7, impassable: 8,
} as const;
export const Kerb = { flush: 1, lowered: 2, rolled: 3, raised: 4 } as const;
export const Crossing = { none: 1, unmarked: 2, marked: 3, traffic_signals: 4, prohibited: 5 } as const;
export const Lit = { no: 1, yes: 2, limited: 3 } as const;
export const Covered = { no: 1, yes: 2, partial: 3 } as const;
export const Structure = { none: 1, bridge: 2, tunnel: 3, indoor: 4 } as const;
export const Sidewalk = { no: 1, yes: 2, separate: 3, some_side: 4 } as const;
export const Wheelchair = { no: 1, limited: 2, yes: 3 } as const;
export const Conveying = { none: 1, forward: 2, backward: 3, reversible: 4 } as const;
export const Access = { yes: 1, permissive: 2, restricted: 3, no: 4 } as const;
export const Barrier = {
  none: 1, kerb: 2, gate: 3, bollard: 4, turnstile: 5, stile: 6, cycle_barrier: 7, other: 8,
} as const;
/** Generic three-state fields (steps, rampWheelchair, handrail, crossingIsland, tactile, audibleSignal, elevator). */
export const Tri = { unknown: 0, no: 1, yes: 2 } as const;
export const TACTILE_PARTIAL = 3;
export const UNKNOWN = 0;
export const INCLINE_UNKNOWN = -32768;
export const INCLINE_UP = 32767;
export const INCLINE_DOWN = -32767;
export const INCLINE_YES = 32766;
export const KERB_HEIGHT_UNKNOWN = 0xffff;

export const PROVENANCE_SLOTS = [
  'incline', 'width', 'kerb', 'steps', 'surface', 'crossing', 'tactile', 'lit', 'covered', 'sidewalk', 'elevator',
  'openingHours', 'smoothness', 'wheelchair',
] as const;
export type ProvenanceSlot = (typeof PROVENANCE_SLOTS)[number];
/** 0 = from an explicit tag (or unknown); 1/2/3 = inferred with low/medium/high confidence. */
export const Provenance = { explicit: 0, inferredLow: 1, inferredMedium: 2, inferredHigh: 3 } as const;
export const CONFIDENCE: Readonly<Record<1 | 2 | 3, number>> = { 1: 0.4, 2: 0.7, 3: 0.9 };

export function provenanceOf(provenance: number, slot: ProvenanceSlot): number {
  return (provenance >>> (2 * PROVENANCE_SLOTS.indexOf(slot))) & 3;
}

/** One attribute record (shared by edges and nodes); field order = byte order. */
export interface AttrRecord {
  kind: number;
  surface: number;
  smoothness: number;
  kerb: number;
  /** Per mille along the edge direction, or one of the INCLINE_* sentinels. */
  incline: number;
  /** Clear width in cm; 0 = unknown. */
  widthCm: number;
  /** mm; KERB_HEIGHT_UNKNOWN = unknown. */
  kerbHeightMm: number;
  steps: number;
  /** 0 = unknown. */
  stepCount: number;
  rampWheelchair: number;
  handrail: number;
  crossing: number;
  crossingIsland: number;
  tactile: number;
  lit: number;
  covered: number;
  structure: number;
  sidewalkLeft: number;
  sidewalkRight: number;
  elevator: number;
  wheelchair: number;
  conveying: number;
  access: number;
  barrier: number;
  audibleSignal: number;
  /** null = unknown. */
  openingHours: string | null;
  provenance: number;
}

export interface GraphTile {
  x: number;
  y: number;
  z: number;
  /** YYYYMMDD of the OSM extract. */
  extractDate: number;
  strings: string[];
  attrs: AttrRecord[];
  /** Nodes [0, internalCount) lie in this tile; the rest are ghosts (far ends of border-crossing edges). */
  internalCount: number;
  /** Coordinates in 1e-7 degrees. */
  nodeX: Int32Array;
  nodeY: Int32Array;
  /** Index into attrs, -1 = plain vertex. */
  nodeAttr: Int32Array;
  /** Tiles that ghosts live in, as [z, x, y] (z may be deeper than 12 where dense tiles were split). */
  neighbours: Array<readonly [number, number, number]>;
  /** OSM ids of ghosts and of internal nodes on border-crossing edges, for stitching tiles. */
  idNode: Uint32Array;
  idOsm: Float64Array;
  /** 0 = the node lives in this tile; k = it lives in neighbours[k - 1]. */
  idHome: Uint32Array;
  /** Edges follow the OSM way direction (from -> to); walkable both ways. Sorted by (edgeWay, edgeSeq). */
  edgeFrom: Uint32Array;
  edgeTo: Uint32Array;
  edgeLengthDm: Uint32Array;
  edgeAttr: Uint32Array;
  /** Index into strings, -1 = unnamed. */
  edgeName: Int32Array;
  edgeWay: Float64Array;
  /** Index of the edge's first node within its OSM way: (edgeWay, edgeSeq) is a stable segment key. */
  edgeSeq: Uint32Array;
  /** Intermediate shape points of edge i are shapeX/Y[edgeShapeStart[i] .. edgeShapeStart[i + 1]). */
  edgeShapeStart: Uint32Array;
  shapeX: Int32Array;
  shapeY: Int32Array;
}

export class GraphFormatError extends Error {
  override name = 'GraphFormatError';
}

export function isGzip(bytes: Uint8Array): boolean {
  return bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
}

/** LEB128 reader using arithmetic (not 32-bit bit ops) so OSM ids above 2^32 stay exact. */
class VarintReader {
  pos: number;
  private readonly end: number;
  private readonly b: Uint8Array;
  constructor(b: Uint8Array, start: number, end: number) {
    this.b = b;
    this.pos = start;
    this.end = end;
  }
  u(): number {
    let out = 0;
    let scale = 1;
    for (;;) {
      if (this.pos >= this.end) throw new GraphFormatError('truncated varint');
      const byte = this.b[this.pos++] as number;
      out += (byte & 0x7f) * scale;
      if (byte < 0x80) return out;
      scale *= 128;
    }
  }
  s(): number {
    const v = this.u();
    return v % 2 === 0 ? v / 2 : -(v + 1) / 2;
  }
}

export function decodeGraphTile(input: ArrayBuffer | Uint8Array): GraphTile {
  const b = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (isGzip(b)) throw new GraphFormatError('tile is still gzip-compressed; decompress it first');
  if (b.length < HEADER_BYTES) throw new GraphFormatError('tile too short');
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const magic = String.fromCharCode(b[0] as number, b[1] as number, b[2] as number, b[3] as number);
  if (magic !== GRAPH_MAGIC) throw new GraphFormatError('not a LANDAS graph tile');
  const version = dv.getUint16(4, true);
  if (version !== GRAPH_FORMAT_VERSION) throw new GraphFormatError(`unsupported graph tile version ${version}`);
  const headerLen = dv.getUint16(6, true);
  const z = dv.getUint8(8);
  const x = dv.getUint16(10, true);
  const y = dv.getUint16(12, true);
  const extractDate = dv.getUint32(16, true);
  const nNodes = dv.getUint32(20, true);
  const internalCount = dv.getUint32(24, true);
  const nEdges = dv.getUint32(28, true);
  const nAttrs = dv.getUint32(32, true);
  const nStrings = dv.getUint32(36, true);
  const nShape = dv.getUint32(40, true);
  const nIds = dv.getUint32(44, true);

  const sections: Array<[number, number]> = [];
  let pos = headerLen;
  for (let i = 0; i < 6; i++) {
    if (pos + 4 > b.length) throw new GraphFormatError('truncated section table');
    const len = dv.getUint32(pos, true);
    if (pos + 4 + len > b.length) throw new GraphFormatError('truncated section');
    sections.push([pos + 4, pos + 4 + len]);
    pos += 4 + len;
  }
  const sec = (i: number): [number, number] => sections[i] as [number, number];

  const utf8 = new TextDecoder('utf-8', { fatal: true });
  const strings: string[] = [];
  let r = new VarintReader(b, ...sec(0));
  for (let i = 0; i < nStrings; i++) {
    const n = r.u();
    strings.push(utf8.decode(b.subarray(r.pos, r.pos + n)));
    r.pos += n;
  }

  const attrs: AttrRecord[] = [];
  let p = sec(1)[0];
  for (let i = 0; i < nAttrs; i++, p += ATTR_BYTES) {
    const u8 = (o: number) => dv.getUint8(p + o);
    const oh = dv.getUint32(p + 28, true);
    attrs.push({
      kind: u8(0), surface: u8(1), smoothness: u8(2), kerb: u8(3),
      incline: dv.getInt16(p + 4, true), widthCm: dv.getUint16(p + 6, true), kerbHeightMm: dv.getUint16(p + 8, true),
      steps: u8(10), stepCount: u8(11), rampWheelchair: u8(12), handrail: u8(13), crossing: u8(14),
      crossingIsland: u8(15), tactile: u8(16), lit: u8(17), covered: u8(18), structure: u8(19), sidewalkLeft: u8(20),
      sidewalkRight: u8(21), elevator: u8(22), wheelchair: u8(23), conveying: u8(24), access: u8(25), barrier: u8(26),
      audibleSignal: u8(27), openingHours: oh === 0 ? null : (strings[oh - 1] ?? null),
      provenance: dv.getUint32(p + 32, true),
    });
  }

  // nodes: columns dx, dy, attr+1
  const nodeX = new Int32Array(nNodes);
  const nodeY = new Int32Array(nNodes);
  const nodeAttr = new Int32Array(nNodes);
  r = new VarintReader(b, ...sec(2));
  let acc = 0;
  for (let i = 0; i < nNodes; i++) nodeX[i] = acc += r.s();
  acc = 0;
  for (let i = 0; i < nNodes; i++) nodeY[i] = acc += r.s();
  for (let i = 0; i < nNodes; i++) nodeAttr[i] = r.u() - 1;

  // ids: neighbour table, then columns dNode, dOsm, home
  r = new VarintReader(b, ...sec(3));
  const neighbours: Array<readonly [number, number, number]> = [];
  for (let i = 0, n = r.u(); i < n; i++) neighbours.push([r.u(), r.u(), r.u()] as const);
  const idNode = new Uint32Array(nIds);
  const idOsm = new Float64Array(nIds);
  const idHome = new Uint32Array(nIds);
  acc = 0;
  for (let i = 0; i < nIds; i++) idNode[i] = acc += r.u();
  acc = 0;
  for (let i = 0; i < nIds; i++) idOsm[i] = acc += r.s();
  for (let i = 0; i < nIds; i++) idHome[i] = r.u();

  // edges: columns dWay, shapeCount, seq (vs. continuing the previous edge of the same way), dFrom (vs. the
  // previous edge's to), to - from, lengthDm, attr, name+1
  const edgeFrom = new Uint32Array(nEdges);
  const edgeTo = new Uint32Array(nEdges);
  const edgeLengthDm = new Uint32Array(nEdges);
  const edgeAttr = new Uint32Array(nEdges);
  const edgeName = new Int32Array(nEdges);
  const edgeWay = new Float64Array(nEdges);
  const edgeSeq = new Uint32Array(nEdges);
  const edgeShapeStart = new Uint32Array(nEdges + 1);
  r = new VarintReader(b, ...sec(4));
  acc = 0;
  for (let i = 0; i < nEdges; i++) edgeWay[i] = acc += r.s();
  for (let i = 0; i < nEdges; i++) edgeShapeStart[i + 1] = (edgeShapeStart[i] as number) + r.u();
  for (let i = 0; i < nEdges; i++) {
    const continues = i > 0 && edgeWay[i] === edgeWay[i - 1];
    const expected = continues ? (edgeSeq[i - 1] as number) + (edgeShapeStart[i] as number) - (edgeShapeStart[i - 1] as number) + 1 : 0;
    edgeSeq[i] = expected + r.s();
  }
  const dFrom = new Int32Array(nEdges);
  for (let i = 0; i < nEdges; i++) dFrom[i] = r.s();
  for (let i = 0; i < nEdges; i++) {
    const from = (i > 0 ? (edgeTo[i - 1] as number) : 0) + (dFrom[i] as number);
    edgeFrom[i] = from;
    edgeTo[i] = from + r.s();
  }
  for (let i = 0; i < nEdges; i++) edgeLengthDm[i] = r.u();
  for (let i = 0; i < nEdges; i++) edgeAttr[i] = r.u();
  for (let i = 0; i < nEdges; i++) edgeName[i] = r.u() - 1;
  if (edgeShapeStart[nEdges] !== nShape) throw new GraphFormatError('shape count mismatch');

  // shapes: columns dx, dy over all points; each edge's first point is relative to its from node
  const shapeX = new Int32Array(nShape);
  const shapeY = new Int32Array(nShape);
  r = new VarintReader(b, ...sec(5));
  for (const [out, base] of [[shapeX, nodeX], [shapeY, nodeY]] as const) {
    for (let i = 0; i < nEdges; i++) {
      let c = base[edgeFrom[i] as number] as number;
      for (let k = edgeShapeStart[i] as number; k < (edgeShapeStart[i + 1] as number); k++) out[k] = c += r.s();
    }
  }

  return {
    x, y, z, extractDate, strings, attrs, internalCount, nodeX, nodeY, nodeAttr, neighbours, idNode, idOsm, idHome,
    edgeFrom, edgeTo, edgeLengthDm, edgeAttr, edgeName, edgeWay, edgeSeq, edgeShapeStart, shapeX, shapeY,
  };
}
