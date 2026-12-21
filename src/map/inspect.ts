/**
 * "Look at this street": what one mapped thing is and what we know about it, in plain words (DIRECTION.md §6.5). Pure:
 * the map's features come in through inspect-map.ts. Honesty rules (docs/design/data-honesty.md): a fact is stated only
 * when it is tagged; a value listed in `inferred` is a guess and appears behind More info as one; a missing tag is
 * named in the one "Not checked yet" line. No tag names, codes or scores leave this file.
 */
import { m } from '../i18n';
import { distanceM } from '../places/data';
import type { Hazard } from '../reports/rules';
import { type DirectionKey, type Point, compassDirection } from './a11y/around';
import { ROAD_KINDS } from './street';

export type Props = Record<string, unknown>;
export type SourceLayer = 'ways' | 'points' | 'street';
export interface StreetGeometry {
  type: 'Point' | 'LineString' | 'MultiLineString';
  coordinates: unknown;
}

/** One picked thing. Plain data, so it can travel in the browser history and Back can close it. */
export interface StreetPick {
  layer: SourceLayer;
  props: Props;
  geometry: StreetGeometry;
  /** The spot on it closest to where the walker pointed. */
  at: Point;
  /** The street it is on or at, when the map has a name for it. */
  street?: string;
}
export type StreetFeature = Omit<StreetPick, 'at'>;

export interface Fact {
  icon: string;
  text: string;
  /** Something to watch out for. */
  warn?: boolean;
}

export interface Description {
  icon: string;
  title: string;
  /** What kind of thing it is, when the title is a name. */
  kind: string;
  facts: Fact[];
  /** What nobody has checked, as words for one line. */
  unknown: string[];
  /** What the data only guesses, as words for More info. */
  guessed: string[];
  hazard?: Hazard;
}

const str = (p: Props, k: string) => (p[k] === undefined || p[k] === null ? '' : String(p[k]));
const num = (p: Props, k: string): number | null => {
  const v = str(p, k);
  const n = v.trim() === '' ? NaN : Number(v);
  return Number.isFinite(n) ? n : null;
};
const guessed = (p: Props, k: string) => str(p, 'inferred').split(',').includes(k);
/** A tagged value; '' when it is absent or only a guess. */
const known = (p: Props, k: string, attr = k) => (guessed(p, attr) ? '' : str(p, k));

/** What a feature is, as one word for grouping, ranking and icons. */
export type StreetKind = 'road' | 'walk' | 'crossing' | 'steps' | 'curb' | 'elevator' | 'lights' | 'entrance' | 'barrier' | 'tactile' | 'other';

export function streetKind(layer: SourceLayer, p: Props): StreetKind {
  const kind = str(p, 'kind');
  if (layer === 'street') return kind === 'traffic_signals' ? 'lights' : kind === 'entrance' ? 'entrance' : 'other';
  if (kind === 'elevator' || str(p, 'elevator') === 'yes') return 'elevator';
  if (kind === 'steps' || known(p, 'steps') === 'yes') return 'steps';
  if (kind === 'crossing') return 'crossing';
  if (kind === 'kerb') return 'curb';
  if (kind === 'barrier') return 'barrier';
  if (layer === 'points') return str(p, 'kerb') ? 'curb' : str(p, 'tactile') === 'yes' ? 'tactile' : 'other';
  return ROAD_KINDS.includes(kind) ? 'road' : 'walk';
}

const OK = 'state-ok';
const BAD = 'state-problem';
const BUMPY = ['bad', 'very_bad', 'horrible', 'very_horrible', 'impassable'];

function crossingType(p: Props): { icon: string; title: string; known: boolean } {
  const type = known(p, 'crossing');
  const marks = str(p, 'crossing_markings');
  if (type === 'prohibited') return { icon: BAD, title: m.find_crossing_none(), known: true };
  if (hasLights(p))
    return { icon: 'crossing-signal', title: m.find_crossing_lights(), known: true };
  if (type === 'marked' || (marks && marks !== 'no')) return { icon: 'crossing', title: m.find_crossing_marked(), known: true };
  if (type === 'unmarked' || marks === 'no') return { icon: 'crossing-unmarked', title: m.find_crossing_unmarked(), known: true };
  return { icon: 'crossing-unmarked', title: m.find_crossing(), known: false };
}

/** Collects what one card says. */
class Card {
  icon = 'layer-street-details';
  title = '';
  kind = '';
  facts: Fact[] = [];
  unknown: string[] = [];
  guessed: string[] = [];
  hazard?: Hazard;
  constructor(readonly p: Props) {}

  is(icon: string, title: string, kind: string) {
    Object.assign(this, { icon, title, kind });
  }
  say(icon: string, text: string, warn = false) {
    this.facts.push({ icon, text, ...(warn && { warn }) });
  }

  ground(key = 'surface') {
    const smooth = known(this.p, 'smoothness', 'surface');
    const surface = known(this.p, key);
    if (BUMPY.includes(smooth)) {
      this.hazard ??= 'broken_surface';
      this.say('hazard-broken-surface', m.find_fact_broken(), true);
    } else if (surface === 'paved') this.say(OK, ['excellent', 'good'].includes(smooth) ? m.find_fact_smooth() : m.find_fact_paved());
    else if (surface === 'paved_rough') this.say('hazard-broken-surface', m.find_fact_rough(), true);
    else if (surface === 'unpaved' || surface === 'compacted') this.say('hazard-broken-surface', m.find_fact_unpaved(), true);
    else if (surface === 'wood_metal') this.say(OK, m.find_fact_deck());
    else {
      if (str(this.p, key)) this.guessed.push(m.find_unknown_ground());
      this.unknown.push(m.find_unknown_ground());
    }
  }
  light() {
    const lit = known(this.p, 'lit');
    if (lit === 'yes' || lit === 'limited') this.say('lamp', m.find_fact_lit());
    else if (lit === 'no') {
      this.hazard ??= 'light_out';
      this.say('hazard-light-out', m.find_fact_unlit(), true);
    } else this.unknown.push(m.find_unknown_lights());
  }
  slope() {
    const permille = guessed(this.p, 'incline') ? null : num(this.p, 'incline');
    if (permille === null) return;
    const s = Math.abs(permille);
    if (s <= 20) this.say(OK, m.find_fact_flat());
    else if (s <= 83) this.say('ramp', m.find_fact_gentle());
    else this.say('ramp', m.find_fact_steep(), true);
  }
  width() {
    const cm = guessed(this.p, 'width') ? null : num(this.p, 'width');
    if (cm) this.say('more-info', m.find_fact_width({ meters: String(Math.round(cm / 10) / 10) }));
  }
  curb() {
    const kerb = known(this.p, 'kerb');
    const mm = guessed(this.p, 'kerb') ? null : num(this.p, 'kerb_mm');
    const high = mm === null ? kerb === 'raised' : mm > 60;
    if (mm !== null && mm > 20) this.say('curb-high', m.find_fact_curb_cm({ cm: Math.round(mm / 10) }), high);
    else if (mm !== null || kerb === 'flush' || kerb === 'lowered') this.say('curb-ramp', m.find_fact_flush());
    else if (kerb === 'raised' || kerb === 'rolled') this.say('curb-high', m.find_fact_curb_step(), high);
    else this.unknown.push(m.find_unknown_curbs());
    if (high) this.hazard ??= 'no_curb_ramp';
  }
  signal() {
    if (str(this.p, 'audible') === 'yes') this.say('beeps', m.find_fact_sound());
    if (str(this.p, 'button') === 'yes') this.say('button-to-cross', m.find_fact_button());
    if (str(this.p, 'countdown') === 'yes') this.say('crossing-signal', m.find_fact_countdown());
  }
  tactile(sayNo = false) {
    const t = known(this.p, 'tactile');
    if (t === 'yes' || t === 'partial') this.say('tactile-paving', m.find_fact_tactile());
    else if (t === 'no' && sayNo) this.say(BAD, m.find_fact_no_tactile());
  }
  roof() {
    if (known(this.p, 'covered') === 'yes') this.say('shelter', m.find_fact_covered());
  }
  sidewalks() {
    const sides = guessed(this.p, 'sidewalk') ? ['', ''] : [str(this.p, 'sidewalk_left'), str(this.p, 'sidewalk_right')];
    const has = sides.filter((s) => s === 'yes').length;
    if (has === 2) this.say(OK, m.find_fact_side_both());
    else if (has === 1 || sides.includes('some_side')) this.say(OK, m.find_fact_side_one());
    else if (sides.includes('separate')) this.say(OK, m.find_fact_side_own());
    else if (sides.every((s) => s === 'no')) {
      this.hazard ??= 'blocked_sidewalk';
      this.say(BAD, m.find_fact_side_none(), true);
    } else this.unknown.push(m.find_unknown_sidewalk());
  }
  lanes() {
    const count = num(this.p, 'lanes');
    const oneway = ['yes', '-1'].includes(str(this.p, 'oneway'));
    if (count) this.say('lanes', oneway ? m.find_fact_lanes_oneway({ count }) : m.find_fact_lanes({ count }));
    else if (oneway) this.say('lanes', m.find_fact_oneway());
  }
}

/** Everything the street card says about one thing: at most five facts, the most useful for the walk first. */
export function describe({ layer, props: p }: Pick<StreetPick, 'layer' | 'props'>): Description {
  const kind = streetKind(layer, p);
  const name = str(p, 'name');
  const c = new Card(p);
  switch (kind) {
    case 'road':
      c.is('layer-street-details', name || m.find_street_unnamed(), m.find_street());
      c.sidewalks();
      c.lanes();
      c.ground(str(p, 'road_surface') ? 'road_surface' : 'surface');
      c.light();
      c.slope();
      break;
    case 'walk': {
      const of = str(p, 'street_name');
      const plain = str(p, 'kind') !== 'sidewalk' ? m.find_footpath() : of ? m.find_sidewalk_of({ street: of }) : m.find_sidewalk();
      c.is('layer-street-details', name || plain, name ? plain : m.find_path());
      c.ground();
      c.width();
      c.slope();
      c.roof();
      c.light();
      c.tactile();
      break;
    }
    case 'crossing': {
      const type = crossingType(p);
      c.is(type.icon, type.title, m.find_crossing());
      if (!type.known) c.unknown.push(m.find_unknown_markings());
      c.signal();
      if (str(p, 'crossing_island') === 'yes') c.say(OK, m.find_fact_island());
      c.curb();
      c.tactile(true);
      c.light();
      break;
    }
    case 'steps': {
      c.is('steps', name || m.find_steps(), name ? m.find_steps() : m.find_path());
      const count = num(p, 'step_count');
      if (count) c.say('steps', m.find_fact_step_count({ count }));
      if (str(p, 'ramp') === 'yes') c.say('ramp', m.find_fact_ramp());
      const rail = str(p, 'handrail');
      if (rail === 'yes') c.say(OK, m.find_fact_handrail());
      else if (rail === 'no') c.say(BAD, m.find_fact_no_handrail(), true);
      else c.unknown.push(m.find_unknown_handrail());
      c.roof();
      c.light();
      break;
    }
    case 'curb': {
      const type = known(p, 'kerb');
      const high = type === 'raised' || type === 'rolled';
      const low = type === 'flush' || type === 'lowered';
      c.is(high ? 'curb-high' : 'curb-ramp', high ? m.find_curb_high() : low ? m.find_curb_ramp() : m.find_curb(), m.find_sidewalk());
      c.curb();
      c.tactile(true);
      break;
    }
    case 'elevator':
      c.is('elevator', name || m.station_facility_elevator(), m.find_path());
      break;
    case 'lights':
      c.is('crossing-signal', m.find_lights(), m.find_street_thing());
      c.signal();
      break;
    case 'entrance': {
      const wheelchair = str(p, 'wheelchair');
      const steps = str(p, 'entrance') === 'staircase';
      const door = str(p, 'automatic_door');
      c.is(steps ? 'entrance-steps' : wheelchair === 'yes' ? 'entrance-step-free' : 'entrance', name || m.station_entrance_label(), m.find_street_thing());
      if (steps || wheelchair === 'no') c.say(BAD, m.place_entrance_step_free_no(), true);
      else if (wheelchair === 'yes') c.say(OK, m.place_entrance_step_free_yes());
      else c.unknown.push(m.find_unknown_steps());
      if (door && door !== 'no') c.say(OK, m.find_fact_auto_door());
      break;
    }
    case 'barrier':
      c.is('hazard-blocked-sidewalk', m.find_barrier(), m.find_path());
      c.hazard = 'blocked_sidewalk';
      c.width();
      break;
    case 'tactile':
      c.is('tactile-paving', m.find_fact_tactile(), m.find_path());
      break;
    default:
      c.is('layer-street-details', name || m.find_path(), m.find_street_thing());
  }
  if (kind !== 'entrance') {
    const wheelchair = str(p, 'wheelchair');
    if (wheelchair === 'no') c.facts.unshift({ icon: BAD, text: m.find_fact_no_wheelchair(), warn: true });
    else if (wheelchair === 'yes' && !c.hazard) c.facts.unshift({ icon: OK, text: m.find_fact_wheelchair() });
  }
  return { icon: c.icon, title: c.title, kind: c.kind, facts: c.facts.slice(0, 5), unknown: c.unknown, guessed: c.guessed, ...(c.hazard && { hazard: c.hazard }) };
}

type Line = Array<[number, number]>;
export const linesOf = (g: StreetGeometry): Line[] =>
  g.type === 'LineString' ? [g.coordinates as Line] : g.type === 'MultiLineString' ? (g.coordinates as Line[]) : [[g.coordinates as [number, number]]];

/** The spot on a feature closest to a point (flat geometry: these are tens of metres). */
export function closestPoint(g: StreetGeometry, to: Point): Point {
  const k = Math.cos((to.lat * Math.PI) / 180);
  let best: Point = { lon: NaN, lat: NaN };
  let bestD = Infinity;
  const take = (lon: number, lat: number) => {
    const d = ((lon - to.lon) * k) ** 2 + (lat - to.lat) ** 2;
    if (d >= bestD) return;
    bestD = d;
    best = { lon, lat };
  };
  for (const line of linesOf(g)) {
    if (line.length === 1) take(line[0]![0], line[0]![1]);
    for (let i = 1; i < line.length; i++) {
      const [ax, ay] = line[i - 1]!;
      const [bx, by] = line[i]!;
      const dx = (bx - ax) * k;
      const dy = by - ay;
      const len = dx * dx + dy * dy;
      const t = len ? Math.max(0, Math.min(1, ((to.lon - ax) * k * dx + (to.lat - ay) * dy) / len)) : 0;
      take(ax + (bx - ax) * t, ay + (by - ay) * t);
    }
  }
  return best;
}

/** What wins when a tap lands on several things: the small ones first, the road itself last. */
const TAP_RANK: Record<StreetKind, number> = {
  elevator: 0, curb: 1, crossing: 1, steps: 1, lights: 2, entrance: 2, barrier: 2, tactile: 3, walk: 4, road: 5, other: 9,
};
/** Half a street's width: a tap on the asphalt is a tap on the street. */
const ROAD_HALF_M = 7;

/** The thing under a tap, or null. `reachM`: how far off the tap may be, in metres at the current zoom. */
export function pickAt(features: readonly StreetFeature[], tap: Point, reachM: number): StreetPick | null {
  let best: { pick: StreetPick; score: number } | null = null;
  for (const f of features) {
    const kind = streetKind(f.layer, f.props);
    if (kind === 'other') continue;
    const at = closestPoint(f.geometry, tap);
    const d = distanceM(at, tap);
    if (d > reachM + (kind === 'road' ? ROAD_HALF_M : 0)) continue;
    const score = TAP_RANK[kind] * 100 + d;
    if (!best || score < best.score) best = { pick: { ...f, at }, score };
  }
  return best?.pick ?? null;
}

export interface Nearby {
  pick: StreetPick;
  distanceM: number;
  direction: DirectionKey;
}

/**
 * A crossing is often mapped twice: the way over the road, and the point where it meets the road with the lights and the
 * paint on it. The card says what both know. Only tagged values are taken over, never a guess.
 */
export function withTwins(features: readonly StreetFeature[], pick: StreetPick): StreetPick {
  if (streetKind(pick.layer, pick.props) !== 'crossing') return pick;
  const props = { ...pick.props };
  for (const f of features) {
    if (streetKind(f.layer, f.props) !== 'crossing' || f.geometry.type === pick.geometry.type) continue;
    const [spot, line] = f.geometry.type === 'Point' ? [f.geometry, pick.geometry] : [pick.geometry, f.geometry];
    const at = closestPoint(spot, pick.at);
    if (distanceM(closestPoint(line, at), at) > 3) continue;
    for (const [key, value] of Object.entries(f.props)) {
      if (key === 'inferred' || guessed(f.props, key) || (props[key] !== undefined && !guessed(props, key))) continue;
      props[key] = value;
      if (guessed(props, key)) props.inferred = str(props, 'inferred').split(',').filter((k) => k !== key).join(',');
    }
  }
  return { ...pick, props };
}

const LISTED: ReadonlySet<StreetKind> = new Set(['crossing', 'curb', 'steps', 'elevator', 'lights']);
/** A curb nobody has described says nothing in a list. */
const saysNothing = ({ layer, props }: StreetFeature) =>
  streetKind(layer, props) === 'curb' && !['kerb', 'kerb_mm', 'tactile'].some((k) => known(props, k, k === 'kerb_mm' ? 'kerb' : k));
/** Lights on a pole beside a crossing that already says it has them. */
const LIGHTS_M = 45;
const hasLights = (p: Props) => known(p, 'crossing') === 'traffic_signals' || str(p, 'crossing_signals') === 'yes';
/** How much a feature says about itself: of two copies of one crossing, the fuller one is kept. */
const weight = (p: Props) => Object.keys(p).length;

/** Two features that are one thing on the street: mapped as a line and as a point, or cut by a tile edge. */
function sameThing(a: StreetPick, b: StreetPick): boolean {
  const kind = streetKind(a.layer, a.props);
  if (kind !== streetKind(b.layer, b.props)) return false;
  // One junction's lights stand on several poles; the two curbs of a corner are one curb to a walker.
  const reach = kind === 'lights' ? LIGHTS_M : kind === 'crossing' ? 14 : 8;
  return distanceM(a.at, b.at) < reach || distanceM(closestPoint(a.geometry, b.at), b.at) < 3;
}

/**
 * Crossings, curbs, steps, elevators and lights around a spot, nearest first: the words version of the map. No kind
 * takes more than half the list, so the nearest steps are not crowded out by ten curbs.
 */
export function closeBy(
  features: readonly StreetFeature[],
  from: Point,
  { limit = 4, maxM = 200, except }: { limit?: number; maxM?: number; except?: StreetPick } = {},
): Nearby[] {
  const lit = features.filter((f) => streetKind(f.layer, f.props) === 'crossing' && hasLights(f.props)).map((f) => closestPoint(f.geometry, from));
  const near = features
    .filter((f) => LISTED.has(streetKind(f.layer, f.props)) && !saysNothing(f))
    .map((f) => {
      const at = closestPoint(f.geometry, from);
      return { pick: { ...f, at }, distanceM: distanceM(from, at), direction: compassDirection(from, at) };
    })
    .filter((x) => x.distanceM <= maxM && !(streetKind(x.pick.layer, x.pick.props) === 'lights' && lit.some((at) => distanceM(at, x.pick.at) < LIGHTS_M)))
    .sort((a, b) => a.distanceM - b.distanceM);
  const kept: Nearby[] = [];
  const count = new Map<StreetKind, number>();
  for (const x of near) {
    if (except && sameThing(except, x.pick)) continue;
    const twin = kept.find((k) => sameThing(k.pick, x.pick));
    if (twin) {
      if (weight(x.pick.props) > weight(twin.pick.props)) twin.pick = x.pick;
      continue;
    }
    const kind = streetKind(x.pick.layer, x.pick.props);
    const n = count.get(kind) ?? 0;
    if (kept.length >= limit || n >= Math.ceil(limit / 2)) continue;
    count.set(kind, n + 1);
    kept.push(x);
  }
  return kept.map((x) => ({ ...x, pick: withTwins(features, x.pick) }));
}
