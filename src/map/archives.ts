/**
 * Where the map's archives live. The published data root (GitHub Pages) holds `latest.json`, which names the current
 * versioned folder and the archive files in it (published as `*.pmtiles.gz` so Pages serves the raw bytes and keeps
 * Range requests working; the bytes are a plain PMTiles archive). The local stand-in (`/data` on the dev and e2e
 * servers) has no `latest.json`, only the flat pipeline output, so that layout is checked second.
 *
 * Split archives (docs/DECISIONS.md 2026-12-16). The Pages edge answers a Range read only after it has fetched the
 * whole file, so a cold read of a 163 MB archive waits about 10 s. The publisher therefore cuts each national archive
 * into byte-identical parts of at most `part_bytes` (`<archive>.parts/<offset>.gz`), and `latest.json` lists them under
 * `parts`. The archive URL stays the archive's name: the map style, the offline planner and saved areas all use it and
 * its byte offsets as before; `PartsSource` and `archiveRangeReader` turn a read of it into reads of the parts.
 *
 * The map is built only once this resolves: until then the home screen shows its panel and a quiet placeholder, and
 * the map library is not downloaded at all when no archive can be reached.
 */
import { again } from '../app/again';

export interface MapArchives {
  basemap: string;
  pedestrian: string;
  flood: string;
  coverage: string;
}

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

/** One split archive: its total size, the size of every part but the last, and the folder of the parts. */
export interface PartsLayout {
  /** Absolute URL of the archive this layout stands for (the key the map, planner and saved areas use). */
  url: string;
  bytes: number;
  partBytes: number;
  /** Absolute URL of the parts folder, ending in '/'; part `i` is `${dir}${i * partBytes}.gz`. */
  dir: string;
}

/** The shape of `pmtiles`' `Source`, written out so this module stays free of runtime dependencies (it is on the home screen's path). */
export interface RangeSource {
  getKey: () => string;
  getBytes: (offset: number, length: number, signal?: AbortSignal, etag?: string) => Promise<{ data: ArrayBuffer }>;
}

const PMTILES_MAGIC = 'PMTiles';

/** `latest.json` → absolute archive URLs, or null when the file is not a LANDAS pointer. */
export function parseLatest(json: unknown, dataBase: string): MapArchives | null {
  const j = json as { format?: string; path?: string; archives?: Record<string, unknown> } | null;
  if (j?.format !== 'landas-latest' || typeof j.path !== 'string' || !j.archives) return null;
  const root = `${dataBase}/`;
  const abs = (p: unknown) => (typeof p === 'string' && p ? new URL(p, root).href : null);
  const [basemap, pedestrian, flood] = [abs(j.archives.basemap), abs(j.archives.pedestrian), abs(j.archives.flood)];
  const folder = new URL(j.path.endsWith('/') ? j.path : `${j.path}/`, root).href;
  if (!basemap || !pedestrian || !flood) return null;
  const parts = (json as { parts?: Record<string, unknown> }).parts;
  const urls: Record<string, string> = { basemap, pedestrian, flood };
  for (const [name, url] of Object.entries(urls)) {
    const layout = parseParts(parts?.[name], url, root);
    if (layout) rememberLayout(layout);
  }
  return { basemap, pedestrian, flood, coverage: `${folder}coverage.json` };
}

function parseParts(raw: unknown, url: string, root: string): PartsLayout | null {
  const p = raw as { bytes?: unknown; part_bytes?: unknown; dir?: unknown } | undefined;
  if (!p || typeof p.dir !== 'string' || !p.dir) return null;
  const { bytes, part_bytes: partBytes } = p;
  if (!Number.isSafeInteger(bytes) || !Number.isSafeInteger(partBytes) || (bytes as number) <= 0 || (partBytes as number) <= 0) return null;
  const dir = new URL(p.dir.endsWith('/') ? p.dir : `${p.dir}/`, root).href;
  return { url, bytes: bytes as number, partBytes: partBytes as number, dir };
}

// Split layouts by archive URL. Filled by parseLatest, which every reader of latest.json goes through (the map, the
// offline planner, saved areas). URLs carry the data version, so an entry never changes once written.
const layouts = new Map<string, PartsLayout>();
type LayoutListener = (layout: PartsLayout) => void;
const listeners = new Set<LayoutListener>();

function rememberLayout(layout: PartsLayout) {
  if (layouts.has(layout.url)) return;
  layouts.set(layout.url, layout);
  for (const l of listeners) l(layout);
}

/** The split layout of an archive URL, or null when the archive is one plain file. */
export function partsLayout(url: string): PartsLayout | null {
  return layouts.get(url) ?? null;
}

/** One read inside one part: the part's URL and the range within it. */
export interface PartRead {
  url: string;
  start: number;
  length: number;
  /** The whole part's size (every part is `partBytes` except the last). */
  partLength: number;
}

/** Splits a read of the archive into reads of its parts. Throws on a read outside the archive. */
export function partReads(layout: PartsLayout, offset: number, length: number): PartRead[] {
  if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(length) || offset < 0 || length <= 0 || offset + length > layout.bytes) {
    throw new RangeError(`read ${offset}+${length} is outside the archive (${layout.bytes} bytes)`);
  }
  const reads: PartRead[] = [];
  let at = offset;
  const end = offset + length;
  while (at < end) {
    const partStart = Math.floor(at / layout.partBytes) * layout.partBytes;
    const partEnd = Math.min(partStart + layout.partBytes, layout.bytes);
    const stop = Math.min(end, partEnd);
    reads.push({ url: `${layout.dir}${partStart}.gz`, start: at - partStart, length: stop - at, partLength: partEnd - partStart });
    at = stop;
  }
  return reads;
}

/**
 * Bytes `start..start+length-1` of one part. Anything but exactly those bytes throws (a missing part is a 404).
 * Chrome's own cache can answer a range with only the first bytes of it, left there by a read that was cancelled while
 * the map moved. That short answer is asked for once more, past the cache.
 */
async function readPart(read: PartRead, fetchFn: Fetch, signal?: AbortSignal, cache?: RequestCache): Promise<Uint8Array> {
  const res = await fetchFn(read.url, { headers: { Range: `bytes=${read.start}-${read.start + read.length - 1}` }, signal, ...(cache && { cache }) });
  if (res.status !== 206 && res.status !== 200) throw new Error(`archive part ${read.url} answered HTTP ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  // A server that ignores Range sends the whole part; take the slice only when it really is the whole part.
  if (res.status === 200 && bytes.byteLength === read.partLength) return bytes.subarray(read.start, read.start + read.length);
  if (res.status === 206 && bytes.byteLength === read.length) return bytes;
  if (res.status === 206 && bytes.byteLength < read.length && !cache) return readPart(read, fetchFn, signal, 'no-store');
  throw new Error(`archive part ${read.url} sent ${bytes.byteLength} bytes for ${read.length} (HTTP ${res.status})`);
}

/**
 * Reads `length` bytes at `offset` of a split archive from its parts, in parallel, joined in order. A read that runs
 * past the end is cut at the end only when it starts at 0 (the reader's first 16 KiB read of a small archive), as a
 * server would; any other short, missing or failed part throws.
 */
export async function readSplit(layout: PartsLayout, offset: number, length: number, fetchFn: Fetch, signal?: AbortSignal): Promise<Uint8Array> {
  const len = offset === 0 ? Math.min(length, layout.bytes) : length;
  const reads = partReads(layout, offset, len);
  const chunks = await Promise.all(reads.map((r) => readPart(r, fetchFn, signal)));
  if (chunks.length === 1) return chunks[0]!;
  const out = new Uint8Array(len);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return out;
}

/** A read that fails is tried again after these pauses. */
const READ_PAUSES = [400, 1200];

/** A pmtiles `Source` for a split archive, keyed by the archive URL so `pmtiles://<url>` in the style finds it. */
export class PartsSource implements RangeSource {
  constructor(
    readonly layout: PartsLayout,
    private readonly fetchFn: Fetch = (i, o) => fetch(i, o),
    /** A read failed for good. */
    private readonly onFail?: () => void,
    private readonly pauses: readonly number[] = READ_PAUSES,
  ) {}
  getKey() {
    return this.layout.url;
  }
  async getBytes(offset: number, length: number, signal?: AbortSignal) {
    let bytes: Uint8Array;
    try {
      bytes = await again(() => readSplit(this.layout, offset, length, this.fetchFn, signal), this.pauses, signal);
    } catch (error) {
      if (!signal?.aborted) this.onFail?.();
      throw error;
    }
    const data = bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength ? bytes.buffer : bytes.slice().buffer;
    return { data: data as ArrayBuffer };
  }
}

/**
 * Range reads of an archive URL for the offline planner and downloader: through its parts when it is split, else
 * null (the caller reads the URL itself).
 */
export function archiveRangeReader(url: string, fetchFn: Fetch = (i, o) => fetch(i, o)) {
  const layout = partsLayout(url);
  if (!layout) return null;
  return (start: number, length: number, signal?: AbortSignal) => readSplit(layout, start, length, fetchFn, signal);
}

/** The archive path and byte offset a part path stands for (`data/v1/x.pmtiles.gz.parts/8388608.gz`), or null. */
export function partOf(path: string): { archive: string; offset: number } | null {
  const m = /^(.+\.pmtiles\.gz)\.parts\/(\d+)\.gz$/.exec(path);
  return m ? { archive: m[1]!, offset: Number(m[2]) } : null;
}

interface PMTilesLib<P> {
  Protocol: new () => P & { tile: unknown; add: (p: never) => void };
  PMTiles: new (source: RangeSource) => unknown;
}
let sharedProtocol: unknown = null;

/**
 * The one pmtiles protocol for every map on the page (MapLibre's protocol registry is global). Split archives are
 * added to it as their layouts become known, so `pmtiles://<archive url>` reads the parts. The caller passes the
 * `pmtiles` module, which keeps it out of the home screen's bundle.
 */
export function archiveProtocol<P>(lib: PMTilesLib<P>): P & { tile: unknown } {
  if (sharedProtocol) return sharedProtocol as P & { tile: unknown };
  const protocol = new lib.Protocol();
  // PMTiles keeps a failed answer for as long as it lives, so after a failure the next read starts with a new one.
  const add = (layout: PartsLayout): void => protocol.add(new lib.PMTiles(new PartsSource(layout, undefined, () => add(layout))) as never);
  for (const layout of layouts.values()) add(layout);
  listeners.add(add);
  sharedProtocol = protocol;
  return protocol;
}

/**
 * A plain (not split) archive whose read failed starts over: the protocol keeps a failed header for as long as it keeps
 * the archive, so the next read gets a new one. Split archives start over by themselves (`PartsSource`).
 */
export function forgetArchive(url: string | undefined): void {
  if (url && !layouts.has(url)) (sharedProtocol as { tiles?: Map<string, unknown> } | null)?.tiles?.delete(url);
}

/** The flat layout of the local pipeline output (`/data/basemap.pmtiles`, `/data/coverage.json`). */
export function flatArchives(dataBase: string): MapArchives {
  return {
    basemap: `${dataBase}/basemap.pmtiles`,
    pedestrian: `${dataBase}/pedestrian.pmtiles`,
    flood: `${dataBase}/flood.pmtiles`,
    coverage: `${dataBase}/coverage.json`,
  };
}

async function readLatest(dataBase: string, fetchFn: Fetch, signal?: AbortSignal): Promise<unknown> {
  const res = await fetchFn(`${dataBase}/latest.json`, { cache: 'no-cache', signal });
  if (res.status >= 500) throw new Error(`latest.json answered HTTP ${res.status}`);
  if (!res.ok || !/json/i.test(res.headers.get('content-type') ?? '')) return null;
  return res.json();
}

const asked = new Map<string, Promise<unknown>>();

/**
 * `latest.json`, read once per visit for everyone who needs it (the map, places, search, the router, downloads), so one
 * visit never mixes two data versions. Null when the server has none. Only an answer is kept: after a failure the next
 * caller asks again.
 */
export function latestJson(dataBase: string): Promise<unknown> {
  let answer = asked.get(dataBase);
  if (!answer) {
    answer = again(() => readLatest(dataBase, (i, o) => fetch(i, o)), [500, 1500, 3000]);
    asked.set(dataBase, answer);
    const forget = () => asked.delete(dataBase);
    answer.then((json) => json ?? forget(), forget);
  }
  return answer;
}

/** True when the URL answers a Range read with a PMTiles header (an SPA fallback page or a 404 does not). */
async function isArchive(url: string, fetchFn: Fetch, signal?: AbortSignal): Promise<boolean> {
  const res = await fetchFn(url, { headers: { Range: 'bytes=0-6' }, cache: 'no-cache', signal });
  if (!res.ok) return false;
  const head = new Uint8Array(await res.arrayBuffer()).subarray(0, PMTILES_MAGIC.length);
  return String.fromCharCode(...head) === PMTILES_MAGIC;
}

/**
 * The archives to draw, or null when no map data can be reached (offline with nothing saved, or a server without
 * data). Network errors count as "not available"; an abort rethrows so a closed screen stays quiet.
 */
export async function resolveArchives(dataBase: string, ownFetch?: Fetch, signal?: AbortSignal): Promise<MapArchives | null> {
  const fetchFn: Fetch = ownFetch ?? ((i, o) => fetch(i, o));
  try {
    const published = parseLatest(await (ownFetch ? readLatest(dataBase, ownFetch, signal) : latestJson(dataBase)), dataBase);
    signal?.throwIfAborted();
    if (published) return published;
    const flat = flatArchives(dataBase);
    return (await isArchive(flat.basemap, fetchFn, signal)) ? flat : null;
  } catch (err) {
    if (signal?.aborted) throw err;
    return null;
  }
}
