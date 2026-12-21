/**
 * Offline place search over the pipeline's gazetteer and spatial shards (pipeline/search/build.py).
 *
 * 1. The gazetteer (regions, provinces, cities and towns, Manila districts, rail stations, curated landmarks) is
 *    always searched: it answers "Parañaque", "Pedro Gil", "Taft" from anywhere in the Philippines.
 * 2. Detailed places come from shards near a focus: an area named in the query ("palengke Cubao", "church Ermita"),
 *    else the map view or point the caller passes. At most `maxShards` shards are loaded for one query.
 * Each loaded file is indexed with MiniSearch in memory; terms are accent- and case-folded (normalize.ts), spelling
 * shortcuts are expanded (brgy -> barangay) and place words match every place of that kind (palengke -> markets).
 * Matching is typo tolerant (edit distance up to 20% of a word of 4+ letters) and the last word matches as a prefix,
 * so results appear while typing.
 */
import MiniSearch from 'minisearch';
import { DataUnavailableError, decodeJson, type DataFile } from './data';
import { englishName } from './english-name';
import { searchKey, tokenize } from './normalize';

export type LngLat = [number, number];
export type BBox = [number, number, number, number]; // west, south, east, north

export interface Columns {
  format: 'landas-search';
  version: number;
  kinds: string[];
  areas: string[];
  name: string[];
  alt: string[];
  kind: number[];
  area: number[];
  x: number[];
  y: number[];
  rank: number[];
  ref: string[];
  approx: number[];
  tile?: [number, number, number];
}
export interface GazetteerBody extends Columns {
  box: (BBox | null)[];
  words: Record<string, string>;
  terms: Record<string, string>;
  stopwords: string[];
  /** [z, x, y, bytes, places, sha256 prefix] */
  shards: [number, number, number, number, number, string][];
  extract_date?: string;
}

export interface SearchResult {
  id: string;
  name: string;
  kind: string;
  area: string;
  lon: number;
  lat: number;
  /** Read from a file saved on this device (a downloaded area). */
  fromDevice: boolean;
  /** Only the town is known, not the exact spot (some barangays). */
  approx: boolean;
}
export interface SearchResponse {
  query: string;
  results: SearchResult[];
  /** Some nearby data could not be read (no signal and not downloaded). */
  incomplete: boolean;
  /** A file was missing because there was no network. */
  offline: boolean;
}
export interface SearchOptions {
  /** The map view: places inside and near it are searched. */
  bbox?: BBox;
  /** A point to search around when there is no map view (last known location). */
  near?: LngLat;
  limit?: number;
  /** Show the English name of a place when the data has one. */
  english?: boolean;
}

export type ReadFile = (path: string, opts: { keep?: boolean }) => Promise<DataFile>;

interface Loaded {
  body: Columns;
  lon: Float64Array;
  lat: Float64Array;
  approx: Set<number>;
  index: MiniSearch<number>;
  from: DataFile['from'];
}

const ADMIN = new Set(['region', 'province', 'city', 'town', 'district', 'neighbourhood']);
const BOOST = { name: 3, alt: 2.5, kind: 1.4, area: 0.9 };
/** When every word is a place word ("palengke", "barangay hall"), the kind matters more than a name that has it. */
const PLACE_WORD_BOOST = { name: 1.2, alt: 1, kind: 3, area: 0.9 };
/** A place with exactly the typed name this close is what the person means, whatever town the words also name. */
const NAMED_NEARBY_KM = 15;
/** A close look at a few streets still finds what is a short walk away: about 1.6 km. */
const NEAR_VIEW_DEG = 0.015;
const GAZETTEER = 'search/gazetteer.json.gz';

export function tileBBox(z: number, x: number, y: number): BBox {
  const n = 2 ** z;
  const lat = (yy: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * yy) / n))) * 180) / Math.PI;
  return [(x / n) * 360 - 180, lat(y + 1), ((x + 1) / n) * 360 - 180, lat(y)];
}

export function shardPath(z: number, x: number, y: number): string {
  return `search/${z}-${x}-${y}.json.gz`;
}

const intersects = (a: BBox, b: BBox) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
const center = (b: BBox): LngLat => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];

/** Grows a small box so that it reaches `half` degrees from its middle on every side. */
function atLeast(b: BBox, half: number): BBox {
  const [lon, lat] = center(b);
  return [Math.min(b[0], lon - half), Math.min(b[1], lat - half), Math.max(b[2], lon + half), Math.max(b[3], lat + half)];
}

/** Approximate kilometres between two points (equirectangular; fine at city scale). */
export function km(a: LngLat, b: LngLat): number {
  const k = Math.cos((((a[1] + b[1]) / 2) * Math.PI) / 180);
  return Math.hypot((a[0] - b[0]) * k, a[1] - b[1]) * 111.2;
}

/** How well a matched word fits the typed words: exact 1, a prefix or one typo 0.6, two typos 0.35
 * ("Paranaque" should not bring up "Aranque" above places in Parañaque). */
function termFit(docTerm: string, terms: string[], exact: Set<string>): number {
  if (exact.has(docTerm)) return 1;
  if (terms.some((t) => docTerm.startsWith(t))) return 0.6;
  return terms.some((t) => editDistance(docTerm, t) <= 1) ? 0.6 : 0.35;
}

/** Optimal-string-alignment distance (a swap of two neighbours counts as one typo: "chruch" → "church"). */
export function editDistance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 3;
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0]![j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, d[i - 2]![j - 2]! + 1);
      d[i]![j] = v;
    }
  }
  return d[a.length]![b.length]!;
}

/** For equal-length names, prefer a leading or trailing area over a municipality
 * embedded in a landmark. At least one word must remain outside the area. */
function* qualifierStarts(last: number) {
  yield 0;
  yield last;
  for (let i = 1; i < last; i++) yield i;
}

export class SearchEngine {
  private gaz: Promise<{ g: GazetteerBody; loaded: Loaded; qualifiers: Map<string, number[]> }> | null = null;
  private shards = new Map<string, Promise<Loaded>>();
  private terms: Record<string, string> = {};
  private stop = new Set<string>();
  private words: Record<string, string> = {};
  private placeWords = new Set<string>();

  constructor(
    private readonly read: ReadFile,
    private readonly opts: { maxShards?: number; keepShards?: number } = {},
  ) {}

  private term = (t: string): string | null => {
    const k = this.terms[t] ?? t;
    return this.stop.has(k) ? null : k;
  };

  private build(body: Columns, from: DataFile['from']): Loaded {
    const n = body.name.length;
    const lon = new Float64Array(n);
    const lat = new Float64Array(n);
    let x = 0;
    let y = 0;
    for (let i = 0; i < n; i++) {
      x += body.x[i]!;
      y += body.y[i]!;
      lon[i] = x / 1e5;
      lat[i] = y / 1e5;
    }
    const words = this.words;
    const index = new MiniSearch<number>({
      idField: 'i',
      fields: ['name', 'alt', 'kind', 'area'],
      extractField: (i, f) =>
        f === 'i' ? i : f === 'name' ? body.name[i] : f === 'alt' ? body.alt[i]!.replace(/\|/g, ' ') : f === 'kind' ? (words[body.kinds[body.kind[i]!]!] ?? '') : body.areas[body.area[i]!],
      tokenize: (text) => tokenize(text),
      processTerm: (t) => this.term(t),
    });
    index.addAll(Array.from({ length: n }, (_, i) => i));
    return { body, lon, lat, approx: new Set(body.approx), index, from };
  }

  private gazetteer() {
    this.gaz ??= (async () => {
      const file = await this.read(GAZETTEER, { keep: true });
      const g = await decodeJson<GazetteerBody>(file.bytes);
      this.terms = g.terms;
      this.stop = new Set(g.stopwords);
      this.words = g.words;
      this.placeWords = new Set(Object.values(g.words).flatMap((w) => tokenize(w).map(this.term).filter((t): t is string => !!t)));
      const loaded = this.build(g, file.from);
      const qualifiers = new Map<string, number[]>();
      g.name.forEach((name, i) => {
        if (!ADMIN.has(g.kinds[g.kind[i]!]!)) return;
        for (const n of [name, ...g.alt[i]!.split('|')]) {
          const k = this.key(n);
          if (k) qualifiers.set(k, [...(qualifiers.get(k) ?? []), i]);
        }
      });
      return { g, loaded, qualifiers };
    })();
    this.gaz.catch(() => (this.gaz = null));
    return this.gaz;
  }

  private key(text: string): string {
    return tokenize(text)
      .map(this.term)
      .filter((t): t is string => !!t)
      .join(' ');
  }

  private shard(z: number, x: number, y: number): Promise<Loaded> {
    const key = `${z}-${x}-${y}`;
    let p = this.shards.get(key);
    if (p) {
      this.shards.delete(key); // refresh its place in the LRU order
      this.shards.set(key, p);
      return p;
    }
    p = (async () => {
      const file = await this.read(shardPath(z, x, y), {});
      return this.build(await decodeJson<Columns>(file.bytes), file.from);
    })();
    p.catch(() => this.shards.delete(key));
    this.shards.set(key, p);
    const keep = this.opts.keepShards ?? 16;
    while (this.shards.size > keep) this.shards.delete(this.shards.keys().next().value as string);
    return p;
  }

  /** Warm up: load the gazetteer before the first query. */
  async ready(): Promise<void> {
    await this.gazetteer();
  }

  /** The shards that meet a box, nearest to `focus` first. */
  private shardsIn(g: GazetteerBody, box: BBox, focus: LngLat) {
    return g.shards
      .filter(([z, x, y]) => intersects(tileBBox(z, x, y), box))
      .sort((a, b) => km(center(tileBBox(a[0], a[1], a[2])), focus) - km(center(tileBBox(b[0], b[1], b[2])), focus))
      .slice(0, this.opts.maxShards ?? 6);
  }

  /** "Rizal Park" in Manila is a park, not a park in the province of Rizal. */
  private async isPlaceInView(tokens: string[], gz: { g: GazetteerBody; loaded: Loaded }, view: BBox): Promise<boolean> {
    const from = center(view);
    const key = tokens.join(' ');
    const has = (set: Loaded) => set.index.search(key, { combineWith: 'AND', fields: ['name', 'alt'] }).some((hit) => {
      const i = hit.id as number;
      const { body } = set;
      return !ADMIN.has(body.kinds[body.kind[i]!]!) && km(from, [set.lon[i]!, set.lat[i]!]) < NAMED_NEARBY_KM
        && [body.name[i]!, ...body.alt[i]!.split('|')].some((name) => this.key(name) === key);
    });
    if (has(gz.loaded)) return true;
    const sets = await Promise.all(this.shardsIn(gz.g, view, from).map(([z, x, y]) => this.shard(z, x, y).catch((err: unknown) => {
      if (err instanceof DataUnavailableError) return null;
      throw err;
    })));
    return sets.some((set) => set && has(set));
  }

  /** `areas`: a town named in the query moves the search there. */
  async search(query: string, o: SearchOptions = {}, areas = true): Promise<SearchResponse> {
    const limit = o.limit ?? 8;
    const empty = (offline = false): SearchResponse => ({ query, results: [], incomplete: offline, offline });
    let gz: Awaited<ReturnType<SearchEngine['gazetteer']>>;
    try {
      gz = await this.gazetteer();
    } catch (err) {
      if (err instanceof DataUnavailableError) return empty(err.offline);
      throw err;
    }
    const tokens = tokenize(query).map(this.term).filter((t): t is string => !!t);
    if (!tokens.length || tokens.join('').length < 2) return empty();

    // An area named in the query ("palengke Cubao", "SM Lanang Davao") sets the focus: the longest run of words that
    // is an area's full name, as long as something else is left to look for.
    let focusBox: BBox | null;
    let qualifier: number | null = null;
    let rest: string[] = tokens;
    for (let len = areas ? Math.min(4, tokens.length - 1) : 0; len >= 1 && qualifier === null; len--) {
      for (const start of qualifierStarts(tokens.length - len)) {
        const hits = gz.qualifiers.get(tokens.slice(start, start + len).join(' '));
        if (!hits?.length) continue;
        qualifier = hits.reduce((a, b) => (gz.g.rank[b]! > gz.g.rank[a]! ? b : a));
        rest = [...tokens.slice(0, start), ...tokens.slice(start + len)];
        break;
      }
    }
    const view = o.bbox ? atLeast(o.bbox, NEAR_VIEW_DEG) : o.near ? atLeast([...o.near, ...o.near], 0.04) : null;
    if (qualifier !== null && view && (await this.isPlaceInView(tokens, gz, view))) return this.search(query, o, false);
    if (qualifier !== null) {
      const box = gz.g.box[qualifier];
      const p: LngLat = [gz.loaded.lon[qualifier]!, gz.loaded.lat[qualifier]!];
      focusBox = box ?? [p[0] - 0.03, p[1] - 0.03, p[0] + 0.03, p[1] + 0.03];
    } else focusBox = view;
    const focus: LngLat | null = qualifier !== null ? [gz.loaded.lon[qualifier]!, gz.loaded.lat[qualifier]!] : focusBox ? center(focusBox) : null;

    const wanted = focusBox ? this.shardsIn(gz.g, focusBox, focus!) : [];
    let incomplete = false;
    let offline = false;
    const sets: Loaded[] = [gz.loaded];
    await Promise.all(
      wanted.map(async ([z, x, y]) => {
        try {
          sets.push(await this.shard(z, x, y));
        } catch (err) {
          if (!(err instanceof DataUnavailableError)) throw err;
          incomplete = true;
          offline ||= err.offline;
        }
      }),
    );

    type Scored = SearchResult & { score: number; far: boolean };
    const onlyPlaceWords = tokens.every((t) => this.placeWords.has(t));
    /** One pass over every loaded set. `near`: kilometres at which a place's score halves (distance from the focus). */
    const run = (terms: string[], combineWith: 'AND' | 'OR', near: number, bonus: number): Scored[] => {
      const out: Scored[] = [];
      const key = terms.join(' ');
      for (const set of sets) {
        const hits = set.index.search(key, {
          boost: onlyPlaceWords ? PLACE_WORD_BOOST : BOOST,
          combineWith,
          prefix: (_t, i, all) => i === all.length - 1,
          fuzzy: (t) => (t.length >= 6 ? 0.34 : t.length >= 4 ? 0.25 : false),
          maxFuzzy: 2,
        });
        for (const h of hits.slice(0, 120)) {
          const i = h.id as number;
          const b = set.body;
          const kind = b.kinds[b.kind[i]!]!;
          const lon = set.lon[i]!;
          const lat = set.lat[i]!;
          // Scores from different files are not comparable (BM25 depends on each file's word counts), so the score is
          // built from what matched: the field (name > other name > kind > area), exact or fuzzy, and how much of the
          // place's name the query covers ("Luneta" covers all of "Luneta", half of "Luneta Hotel").
          const tset = new Set(terms);
          const weights = onlyPlaceWords ? PLACE_WORD_BOOST : BOOST;
          let quality = 0;
          let far = false;
          const matched = new Set<string>();
          for (const [docTerm, fields] of Object.entries(h.match)) {
            const fit = termFit(docTerm, terms, tset);
            if (fit < 0.6) far = true;
            quality += Math.max(...fields.map((f) => weights[f as keyof typeof weights] ?? 1)) * fit;
            if (fields.includes('name') || fields.includes('alt')) matched.add(docTerm);
          }
          quality = Math.min(quality / terms.length, 3);
          let coverage = 0;
          for (const n of [b.name[i]!, ...b.alt[i]!.split('|')]) {
            const words = this.key(n).split(' ').filter(Boolean);
            if (words.length) coverage = Math.max(coverage, words.filter((w) => matched.has(w)).length / words.length);
          }
          let score = quality * (0.55 + 0.45 * coverage) * (1 + b.rank[i]! / 12) * bonus * (1 + Math.min(h.score, 50) / 500);
          if (combineWith === 'OR') score *= h.queryTerms.length / terms.length;
          const curated = set === gz.loaded && !ADMIN.has(kind);
          if (this.key(b.name[i]!) === key || b.alt[i]!.split('|').some((a) => this.key(a) === key)) score *= curated ? 2.4 : 1.6;
          if (focus) {
            const d = km(focus, [lon, lat]);
            // areas (cities, towns) are found from anywhere; they only fade a little with distance
            score *= set === gz.loaded && ADMIN.has(kind) ? Math.max(0.35, 1 / (1 + d / 300)) : 1 / (1 + d / near);
          }
          if (set === gz.loaded && i === qualifier) score *= 0.4;
          // curated landmarks and rail stations: the place people mean by "Luneta" or "Taft"
          if (curated) score *= 1.4;
          out.push({ id: b.ref[i]!, name: o.english ? englishName(b.name[i]!, b.alt[i]!.split('|')) : b.name[i]!, kind, area: b.areas[b.area[i]!] ?? '', lon, lat, fromDevice: set.from === 'device', approx: set.approx.has(i), score, far });
        }
      }
      return out;
    };
    let found = run(tokens, 'AND', qualifier !== null ? 4 : 10, 1.3);
    if (qualifier !== null && rest.length) found = found.concat(run(rest, 'AND', 2, 1));
    if (!found.length && tokens.length > 1) found = run(tokens, 'OR', 10, 1);
    // As in typo-tolerant search engines, fewer typos rank first: a two-typo look-alike ("Aranque" for "Paranaque")
    // only follows places that matched with at most one typo.
    found.sort((a, b) => Number(a.far) - Number(b.far) || b.score - a.score);

    // A bus or jeepney stop often carries the name of the place it serves. The place itself comes first.
    const twin = (stop: Scored) => found.findLastIndex((p) => p.kind !== 'stop' && searchKey(p.name) === searchKey(stop.name) && km([p.lon, p.lat], [stop.lon, stop.lat]) < 0.5);
    for (let i = found.length - 1; i >= 0; i--) {
      const at = found[i]!.kind === 'stop' ? twin(found[i]!) : -1;
      if (at > i) found.splice(at, 0, ...found.splice(i, 1));
    }

    const results: SearchResult[] = [];
    for (const r of found) {
      const dup = results.some((x) => x.id === r.id || (x.kind === r.kind && searchKey(x.name) === searchKey(r.name) && km([x.lon, x.lat], [r.lon, r.lat]) < 0.4));
      if (dup) continue;
      const { score: _score, far: _far, ...plain } = r;
      void _score;
      void _far;
      results.push(plain);
      if (results.length >= limit) break;
    }
    return { query, results, incomplete, offline };
  }
}
