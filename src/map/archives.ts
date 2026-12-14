/**
 * Where the map's archives live. The published data root (GitHub Pages) holds `latest.json`, which names the current
 * versioned folder and the archive files in it (published as `*.pmtiles.gz` so Pages serves the raw bytes and keeps
 * Range requests working; the bytes are a plain PMTiles archive). The local stand-in (`/data` on the dev and e2e
 * servers) has no `latest.json`, only the flat pipeline output, so that layout is checked second.
 *
 * The map is built only once this resolves: until then the home screen shows its panel and a quiet placeholder, and
 * the map library is not downloaded at all when no archive can be reached.
 */
export interface MapArchives {
  basemap: string;
  pedestrian: string;
  flood: string;
  coverage: string;
}

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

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
  return { basemap, pedestrian, flood, coverage: `${folder}coverage.json` };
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

async function readLatest(dataBase: string, fetchFn: Fetch, signal?: AbortSignal): Promise<MapArchives | null> {
  const res = await fetchFn(`${dataBase}/latest.json`, { cache: 'no-cache', signal });
  if (!res.ok || !/json/i.test(res.headers.get('content-type') ?? '')) return null;
  return parseLatest(await res.json(), dataBase);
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
export async function resolveArchives(dataBase: string, fetchFn: Fetch = (i, o) => fetch(i, o), signal?: AbortSignal): Promise<MapArchives | null> {
  try {
    const published = await readLatest(dataBase, fetchFn, signal);
    if (published) return published;
    const flat = flatArchives(dataBase);
    return (await isArchive(flat.basemap, fetchFn, signal)) ? flat : null;
  } catch (err) {
    if (signal?.aborted) throw err;
    return null;
  }
}
