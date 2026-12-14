/**
 * "How well is this area checked?" from the published coverage.json (pipeline output, columnar tables; levels from
 * DESIGN.md §3: well ≥ 80 %, partly ≥ 40 %, otherwise not). The map's checked badge shows only the plain level;
 * the share and the extract date sit behind More info.
 */
export type CheckedLevel = 'well' | 'partly' | 'not';

export interface CoverageArea {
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
  const [iName, iTier, iBbox, iLevel, iChecked] = ['name', 'tier', 'bbox', 'level', 'checked'].map(col) as [number, number, number, number, number];
  const areas: CoverageArea[] = [];
  for (const row of j.cities.rows) {
    const bbox = row[iBbox] as number[] | null;
    const level = row[iLevel] as CheckedLevel;
    if (!Array.isArray(bbox) || bbox.length !== 4 || !LEVELS.has(level)) continue;
    areas.push({
      name: String(row[iName]),
      tier: Number(row[iTier] ?? 3),
      bbox: bbox as CoverageArea['bbox'],
      level,
      checked: Number(row[iChecked] ?? 0),
    });
  }
  return { extractDate: j.extract_date ?? '', areas };
}

/** The smallest city or town whose box holds the point (boxes overlap at borders and along coasts). */
export function areaAt(index: CoverageIndex, lon: number, lat: number): CoverageArea | null {
  let best: CoverageArea | null = null;
  let bestSize = Infinity;
  for (const a of index.areas) {
    const [w, s, e, n] = a.bbox;
    if (lon < w || lon > e || lat < s || lat > n) continue;
    const size = (e - w) * (n - s);
    if (size < bestSize) {
      best = a;
      bestSize = size;
    }
  }
  return best;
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
