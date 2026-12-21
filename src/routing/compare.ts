/**
 * What sets one way apart from the others on offer, for the plan's cards. It only reads what the router already found
 * and only claims what the map records; when nothing real differs it says nothing. It never changes the ways or their order.
 */
import { roundDistance } from '../i18n/format';
import { legs } from './legs';
import type { CheckId, Profile, Reason, Route } from './types';

export type Difference = 'stairs' | 'busy_roads' | 'crossings' | 'lights' | 'cover' | 'shortest' | 'turns';

const metres = (route: Route, check: CheckId, wanted: (i: { state: string; caution?: boolean }) => boolean) =>
  route.steps.reduce((sum, s) => sum + (s.issues.some((i) => i.check === check && wanted(i)) ? s.lengthM : 0), 0);

/**
 * Each measure is "less is better". `step` is the smallest gap worth telling someone about; `open` counts what nobody
 * checked, so a way never looks better only because less is known about it.
 */
interface Measure {
  key: Difference;
  step: number;
  of: (route: Route) => number;
  open?: (route: Route) => number;
  when?: (profile: Profile) => boolean;
}
const shownMetres = (m: number) => {
  const { unit, value } = roundDistance(m);
  return unit === 'km' ? Math.round(Number(value) * 1000) : value;
};
const share = (route: Route, m: number) => m / Math.max(1, route.distanceM);
const MEASURES: Measure[] = [
  { key: 'stairs', step: 1, of: (r) => legs(r).filter((l) => l.kind === 'steps').length },
  {
    key: 'busy_roads', step: 50,
    of: (r) => metres(r, 'road', (i) => !!i.caution),
    open: (r) => metres(r, 'road', (i) => i.state === 'unknown'),
  },
  {
    key: 'crossings', step: 1,
    of: (r) => Number(r.cautions.find((c) => c.key === 'route_why_crossings_no_signal')?.params?.count ?? 0),
    open: (r) => r.unknowns.find((u) => u.check === 'crossing')?.places ?? 0,
  },
  { key: 'lights', step: 0.1, of: (r) => 1 - share(r, metres(r, 'lit', (i) => i.state === 'ok')), when: (p) => p.prefs.night },
  { key: 'cover', step: 0.1, of: (r) => 1 - share(r, metres(r, 'covered', (i) => i.state === 'ok')), when: (p) => !!p.prefs.rain },
  // As the cards show it: two that both say 1.6 km are the same length.
  { key: 'shortest', step: 10, of: (r) => shownMetres(r.distanceM) },
  { key: 'turns', step: 2, of: (r) => legs(r).filter((l) => l.turn).length },
];

/**
 * For each way, the first thing it alone is clearly best at; failing that, one it shares with another way but not with
 * all of them. No two cards say the same.
 */
export function differences(routes: readonly Route[], profile: Profile): Array<Difference | null> {
  if (routes.length < 2) return routes.map(() => null);
  const table = MEASURES.filter((x) => x.when?.(profile) ?? true).map((x) => ({
    key: x.key, step: x.step, of: routes.map(x.of), open: routes.map((r) => x.open?.(r) ?? 0),
  }));
  const beats = (row: (typeof table)[number], i: number, j: number) => row.of[j]! - row.of[i]! >= row.step && row.open[i]! <= row.open[j]!;
  const rest = (i: number) => routes.map((_, j) => j).filter((j) => j !== i);
  const alone = routes.map((_, i) => table.find((row) => rest(i).every((j) => beats(row, i, j)))?.key ?? null);
  const said = new Set(alone);
  return alone.map((key, i) => {
    if (key) return key;
    const shared = table.find((row) =>
      row.key !== 'shortest' && !said.has(row.key) && rest(i).some((j) => beats(row, i, j)) && rest(i).every((j) => row.of[j]! >= row.of[i]! && row.open[i]! <= row.open[j]!));
    if (shared) said.add(shared.key);
    return shared?.key ?? null;
  });
}

/** Whether the profile sets any limit at all; without one, "Fits your limits" says nothing. */
export function hasLimits({ limits }: Profile): boolean {
  return !limits.stairsAllowed.value || [limits.maxInclinePermille, limits.minWidthCm, limits.maxKerbMm].some((l) => l.value !== null);
}

/** The name on a way's card; "that fits" only for a walker with limits to fit. */
export function nameFor(route: Route, profile: Profile): Route['nameKey'] {
  return route.kind === 'fastest' && !hasLimits(profile) ? 'walk_name_fastest' : route.nameKey;
}

const UNCHECKED = new Set<Reason['key']>(['route_card_reason_few_checked', 'route_card_reason_parts_unchecked']);

/**
 * The router's own headline, kept beside a difference only when it admits that something is not checked, and dropped
 * when it would claim limits the walker does not have.
 */
export function headlineFor(route: Route, difference: Difference | null, profile: Profile): Reason | null {
  const { headline } = route;
  if (headline.key === 'route_card_reason_fits') return !difference && hasLimits(profile) ? headline : null;
  // "The shortest way" is measured here, against the ways on the cards.
  if (headline.key === 'route_card_reason_shortest') return null;
  if (headline.key === 'route_card_reason_shorter_unchecked') return { key: 'route_card_reason_parts_unchecked' };
  return !difference || UNCHECKED.has(headline.key) ? headline : null;
}
