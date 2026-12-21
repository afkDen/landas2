import { describe, expect, it } from 'vitest';
import { BASE_PROFILES } from './profiles';
import type { Issue, Reason, Route, RouteStep } from './types';
import { whyGroups } from './why-groups';

const { standard, wheelchair } = BASE_PROFILES;
const part = (...issues: Issue[]): RouteStep => ({
  segment: { way: 1, seq: 0 }, name: 'A', kind: 'sidewalk', lengthM: 100, startIndex: 0, issues,
});
const way = (reasons: Reason[], over: Partial<Pick<Route, 'steps' | 'points' | 'checkedLevel'>> = {}) =>
  ({ reasons, steps: [part()], points: [], checkedLevel: 'partly' as const, ...over });

describe('whyGroups', () => {
  it('sorts good points, warnings and unknowns, and names the missing details together', () => {
    const groups = whyGroups(way([
      { key: 'route_why_avoids_stairs' },
      { key: 'route_why_crossings_no_signal', params: { count: 2 } },
      { key: 'route_why_unknown_curb', params: { count: 3 } },
      { key: 'route_why_unknown_slope_most' },
      { key: 'route_why_unknown_width_most' },
      { key: 'route_why_unknown_lit_some' },
      { key: 'route_why_tradeoff_longer', params: { count: 4 } },
    ]), wheelchair);
    expect(groups).toEqual({
      good: ['A shorter way has stairs. This way avoids them.'],
      watch: ['2 crossings have no traffic light recorded.', 'It takes 4 minutes longer than the fastest way.'],
      unknown: ['Curb height not checked at 3 corners.', 'Most of this way: slopes and path width.', 'Some of this way: street lights.'],
    });
  });

  it('says a crossing without lights or a set of steps once, not again as a caution', () => {
    const steps = [part({ check: 'crossing', state: 'ok', caution: true }, { check: 'surface', state: 'ok', caution: true })];
    expect(whyGroups(way([{ key: 'route_why_crossings_no_signal', params: { count: 1 } }], { steps }), standard).watch)
      .toEqual(['1 crossing has no traffic light recorded.', 'Rough or unpaved ground.']);
  });

  it('never says "nothing to watch for" beside something to watch for', () => {
    const fits: Reason[] = [{ key: 'route_why_fits' }];
    expect(whyGroups(way(fits, { checkedLevel: 'well' }), standard).good[0]).toBe('The map records nothing to watch for on this way.');
    const steps = [part({ check: 'road', state: 'ok', caution: true })];
    expect(whyGroups(way(fits, { steps, checkedLevel: 'well' }), standard))
      .toEqual({ good: ['We know most details on this way.'], watch: ['A busy road with no sidewalk recorded.'], unknown: [] });
    expect(whyGroups(way(fits, { steps }), wheelchair).good).toEqual(['Everything we know about this way fits your limits.']);
  });

  it('always admits that parts are not checked', () => {
    expect(whyGroups(way([{ key: 'route_why_signal_crossings', params: { count: 1 } }]), standard).unknown).toEqual(['Some details on this way.']);
  });
});
