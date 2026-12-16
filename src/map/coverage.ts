/**
 * "How well is this area checked?" from the published coverage.json (pipeline output, columnar tables; levels from
 * DESIGN.md §3: well ≥ 80 %, partly ≥ 40 %, otherwise not). The map's checked badge shows only the plain level;
 * the share and the extract date sit behind More info.
 */
export type CheckedLevel = 'well' | 'partly' | 'not';

export interface CoverageArea {
  /** OSM id of the boundary (`r103703`), the key into coverage-areas.json. */
  id: string;
  name: string;
  tier: number;
  bbox: [number, number, number, number];
  level: CheckedLevel;
  /** Share of streets with their details known, 0–1 (More info only). */
  checked: number;
}

export interface CoverageIndex {
  extractDate: string;
  areas: CoverageArea[];
}

interface Table {
  columns: string[];
  rows: unknown[][];
}

const LEVELS = new Set<CheckedLevel>(['well', 'partly', 'not']);

export function parseCoverage(json: unknown): CoverageIndex {
  const j = json as { format?: string; extract_date?: string; cities?: Table };
  if (j?.format !== 'landas-coverage' || !j.cities) throw new Error('not a coverage file');
  const col = (name: string) => j.cities!.columns.indexOf(name);
  const [iId, iName, iTier, iBbox, iLevel, iChecked] = ['id', 'name', 'tier', 'bbox', 'level', 'checked'].map(col) as [number, number, number, number, number, number];
  const iPsgc = col('psgc'), iType = col('type');
  const areas: CoverageArea[] = [];
  for (const row of j.cities.rows) {
    const id = String(row[iId]);
    // Mirror graph/coverage.py for older downloads where DOH facility refs passed as PSGC codes.
    if (id.startsWith('w') && !row[iType] && !/^[0-9]{9,10}$/.test(String(row[iPsgc]))) continue;
    const bbox = row[iBbox] as number[] | null;
    const level = row[iLevel] as CheckedLevel;
    if (!Array.isArray(bbox) || bbox.length !== 4 || !LEVELS.has(level)) continue;
    areas.push({
      id,
      name: String(row[iName]),
      tier: Number(row[iTier] ?? 3),
      bbox: bbox as CoverageArea['bbox'],
      level,
      checked: Number(row[iChecked] ?? 0),
    });
  }
  return { extractDate: j.extract_date ?? '', areas };
}

/**
 * Simplified city outlines from coverage-areas.json (docs/graph-format.md): per city id, its polygon parts, each a list
 * of rings (outer ring first, then holes) as flat [lon, lat, lon, lat, ...] arrays in degrees.
 */
export type CoverageOutlines = Map<string, Float64Array[][]>;

/** The boxes that hold the point, smallest first (boxes overlap at every border and along coasts). */
function boxesAt(index: CoverageIndex, lon: number, lat: number): CoverageArea[] {
  const hits: [number, CoverageArea][] = [];
  for (const a of index.areas) {
    const [w, s, e, n] = a.bbox;
    if (lon < w || lon > e || lat < s || lat > n) continue;
    hits.push([(e - w) * (n - s), a]);
  }
  return hits.sort((x, y) => x[0] - y[0]).map((h) => h[1]);
}

/** True when more than one box holds the point, so only the outlines can say which city it is in. */
export function needsOutlines(index: CoverageIndex, lon: number, lat: number): boolean {
  let count = 0;
  for (const a of index.areas) {
    const [w, s, e, n] = a.bbox;
    if (lon >= w && lon <= e && lat >= s && lat <= n && ++count > 1) return true;
  }
  return false;
}

/** Even-odd ray test over every ring of every part, so holes (and islands inside holes) count right. */
export function outlineContains(parts: Float64Array[][], lon: number, lat: number): boolean {
  let inside = false;
  for (const rings of parts) {
    for (const r of rings) {
      for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
        const xi = r[i]!, yi = r[i + 1]!, xj = r[j]!, yj = r[j + 1]!;
        if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
      }
    }
  }
  return inside;
}

/**
 * The city or town the point is in. One box holding it settles it. When boxes overlap, the outlines decide; a point in
 * no outline (offshore, or in a sliver left by simplification) takes an area without an outline, else the smallest
 * box. Without outlines (not loaded, or unavailable offline) the smallest box wins.
 */
export function areaAt(index: CoverageIndex, lon: number, lat: number, outlines?: CoverageOutlines | null): CoverageArea | null {
  const hits = boxesAt(index, lon, lat);
  if (hits.length <= 1 || !outlines) return hits[0] ?? null;
  for (const a of hits) {
    const parts = outlines.get(a.id);
    if (parts && outlineContains(parts, lon, lat)) return a;
  }
  return hits.find((a) => !outlines.has(a.id)) ?? hits[0]!;
}

export function parseOutlines(json: unknown): CoverageOutlines {
  const j = json as { format?: string; scale?: number; areas?: Record<string, number[][][]> };
  if (j?.format !== 'landas-coverage-areas' || !j.areas || !(Number(j.scale) > 0)) throw new Error('not a coverage-areas file');
  const scale = Number(j.scale);
  const out: CoverageOutlines = new Map();
  for (const [id, parts] of Object.entries(j.areas)) {
    if (!Array.isArray(parts)) continue;
    const decoded = parts.map((rings) =>
      rings
        .filter((r) => Array.isArray(r) && r.length >= 6 && r.length % 2 === 0)
        .map((r) => {
          // Delta-encoded integers: the first pair is absolute, each next pair is the step from the one before.
          const ring = new Float64Array(r.length);
          let x = 0;
          let y = 0;
          for (let i = 0; i < r.length; i += 2) {
            x += r[i]!;
            y += r[i + 1]!;
            ring[i] = x / scale;
            ring[i + 1] = y / scale;
          }
          return ring;
        }),
    );
    out.set(id, decoded.filter((rings) => rings.length > 0));
  }
  return out;
}

/** coverage-areas.json sits next to coverage.json, wherever that is (published folder, local data, saved offline). */
export function outlinesUrl(coverageUrl: string): string {
  return coverageUrl.replace(/coverage\.json$/, 'coverage-areas.json');
}

let outlinesCache: Promise<CoverageOutlines> | null = null;

/** Fetched only when boxes overlap at the map centre, once; a failure is not cached so a later view can retry. */
export function loadOutlines(url: string): Promise<CoverageOutlines> {
  outlinesCache ??= fetch(url)
    .then((r) => {
      if (!r.ok) throw new Error(`coverage areas ${r.status}`);
      return r.json();
    })
    .then(parseOutlines)
    .catch((err: unknown) => {
      outlinesCache = null;
      throw err;
    });
  return outlinesCache;
}

/** Below this zoom the view spans many towns, so the badge asks to zoom in instead of naming one. */
export const COVERAGE_MIN_ZOOM = 10;

let cache: Promise<CoverageIndex> | null = null;

/** `url` is the coverage file next to the map archives (archives.ts). */
export function loadCoverage(url: string): Promise<CoverageIndex> {
  cache ??= fetch(url)
    .then((r) => {
      if (!r.ok) throw new Error(`coverage ${r.status}`);
      return r.json();
    })
    .then(parseCoverage)
    .catch((err: unknown) => {
      cache = null;
      throw err;
    });
  return cache;
}
