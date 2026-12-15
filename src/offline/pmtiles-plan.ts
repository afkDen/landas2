/**
 * Plans an area download from one national map archive with Range reads only (PMTiles v3, see
 * https://github.com/protomaps/PMTiles/blob/main/spec/v3/spec.md).
 *
 * For every zoom the archive has and every tile that meets the area's box, the plan walks the archive's directories
 * the same way the map's reader does (root directory, then leaf directories) and records the exact byte ranges the map
 * will ask for: the first 16 KiB (header and root directory), the metadata, each leaf directory and each tile. The
 * directory reads happen during planning, so the size shown before a download is the real size, not a guess.
 */
import { bytesToHeader, findTile, readVarint, zxyToTileId, type Entry, type Header } from 'pmtiles';
import { mergeRanges, totalBytes, type ByteRange } from './ranges';

export type BBox = [number, number, number, number]; // west, south, east, north

/** Reads `length` bytes at `start` of the archive. */
export type RangeReader = (start: number, length: number, signal?: AbortSignal) => Promise<Uint8Array>;

/** The first read of the map's reader (pmtiles `getHeaderAndRoot`). */
export const HEAD_BYTES = 16384;

export interface ArchivePlan {
  header: Header;
  /** Joined ranges to download, in archive order. */
  blocks: ByteRange[];
  bytes: number;
  tiles: number;
}

/** Tile x/y spans at zoom `z` that meet the box (Web Mercator, y down). */
export function tileSpan(bbox: BBox, z: number): { x0: number; x1: number; y0: number; y1: number } {
  const n = 2 ** z;
  const clampLat = (lat: number) => Math.max(-85.0511, Math.min(85.0511, lat));
  const tx = (lon: number) => Math.min(n - 1, Math.max(0, Math.floor(((lon + 180) / 360) * n)));
  const ty = (lat: number) => {
    const r = (clampLat(lat) * Math.PI) / 180;
    return Math.min(n - 1, Math.max(0, Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n)));
  };
  return { x0: tx(bbox[0]), x1: tx(bbox[2]), y0: ty(bbox[3]), y1: ty(bbox[1]) };
}

/** Number of tiles in the box over a zoom range (for a quick "too big" check before any read). */
export function countTiles(bbox: BBox, minZoom: number, maxZoom: number): number {
  let n = 0;
  for (let z = minZoom; z <= maxZoom; z++) {
    const s = tileSpan(bbox, z);
    n += (s.x1 - s.x0 + 1) * (s.y1 - s.y0 + 1);
  }
  return n;
}

/** Decodes one PMTiles directory (spec §4.4: delta tile ids, run lengths, lengths, offsets). */
export function deserializeDirectory(bytes: Uint8Array): Entry[] {
  const p = { buf: bytes, pos: 0 };
  const count = readVarint(p);
  const entries: Entry[] = [];
  let lastId = 0;
  for (let i = 0; i < count; i++) {
    lastId += readVarint(p);
    entries.push({ tileId: lastId, offset: 0, length: 0, runLength: 1 });
  }
  for (const e of entries) e.runLength = readVarint(p);
  for (const e of entries) e.length = readVarint(p);
  for (let i = 0; i < count; i++) {
    const v = readVarint(p);
    const e = entries[i]!;
    e.offset = v === 0 && i > 0 ? entries[i - 1]!.offset + entries[i - 1]!.length : v - 1;
  }
  return entries;
}

async function decompress(bytes: Uint8Array, compression: number): Promise<Uint8Array> {
  if (compression === 1 || compression === 0) return bytes; // none / unknown (treated as none)
  if (compression !== 2) throw new Error(`Unsupported directory compression ${compression}`);
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export interface PlanOptions {
  minZoom?: number;
  maxZoom?: number;
  signal?: AbortSignal;
  /** Stop early (throws AreaTooBigError) when the planned bytes pass this. */
  maxBytes?: number;
}

export class AreaTooBigError extends Error {
  constructor() {
    super('The area is too big to download');
    this.name = 'AreaTooBigError';
  }
}

export async function planArchive(read: RangeReader, bbox: BBox, opts: PlanOptions = {}): Promise<ArchivePlan> {
  const head = await read(0, HEAD_BYTES, opts.signal);
  const header = bytesToHeader(head.buffer.slice(head.byteOffset, head.byteOffset + head.byteLength) as ArrayBuffer);
  if (header.specVersion < 3) throw new Error('Only PMTiles v3 archives can be planned');
  const ranges: ByteRange[] = [{ start: 0, length: head.byteLength }];
  if (header.jsonMetadataLength > 0) ranges.push({ start: header.jsonMetadataOffset, length: header.jsonMetadataLength });

  const dirs = new Map<number, Promise<Entry[]>>();
  const directory = (offset: number, length: number): Promise<Entry[]> => {
    let p = dirs.get(offset);
    if (!p) {
      p = (async () => {
        let raw: Uint8Array;
        if (offset + length <= head.byteLength) raw = head.subarray(offset, offset + length);
        else {
          raw = await read(offset, length, opts.signal);
          ranges.push({ start: offset, length });
        }
        return deserializeDirectory(await decompress(raw, header.internalCompression));
      })();
      dirs.set(offset, p);
    }
    return p;
  };

  /** The tile's bytes in the archive, or null when the archive has no such tile. Mirrors pmtiles getZxyAttempt. */
  const locate = async (tileId: number): Promise<ByteRange | null> => {
    let offset = header.rootDirectoryOffset;
    let length = header.rootDirectoryLength;
    for (let depth = 0; depth <= 3; depth++) {
      const entry = findTile(await directory(offset, length), tileId);
      if (!entry) return null;
      if (entry.runLength > 0) return { start: header.tileDataOffset + entry.offset, length: entry.length };
      offset = header.leafDirectoryOffset + entry.offset;
      length = entry.length;
    }
    return null;
  };

  const minZoom = Math.max(header.minZoom, opts.minZoom ?? 0);
  const maxZoom = Math.min(header.maxZoom, opts.maxZoom ?? 30);
  const ids: number[] = [];
  for (let z = minZoom; z <= maxZoom; z++) {
    const s = tileSpan(bbox, z);
    for (let x = s.x0; x <= s.x1; x++) for (let y = s.y0; y <= s.y1; y++) ids.push(zxyToTileId(z, x, y));
  }
  ids.sort((a, b) => a - b); // directory order: nearby ids share leaf directories
  let tiles = 0;
  let planned = 0;
  for (const id of ids) {
    if (opts.signal?.aborted) throw new DOMException('The download was cancelled.', 'AbortError');
    const r = await locate(id);
    if (!r) continue;
    tiles++;
    planned += r.length;
    ranges.push(r);
    if (opts.maxBytes && planned > opts.maxBytes) throw new AreaTooBigError();
  }
  const blocks = mergeRanges(ranges);
  return { header, blocks, bytes: totalBytes(blocks), tiles };
}
