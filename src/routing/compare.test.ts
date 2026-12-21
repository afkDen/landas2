import { describe, expect, it } from 'vitest';
import { differences, hasLimits, headlineFor } from './compare';
import { BASE_PROFILES } from './profiles';
import type { Route, RouteStep } from './types';

const { standard, wheelchair, ligtas_night: night } = BASE_PROFILES;
const part = (kind: string, lengthM: number, issues: RouteStep['issues'] = []): RouteStep => ({
  segment: { way: 1, seq: 0 }, name: kind === 'steps' ? null : 'A', kind, lengthM, startIndex: 0, issues,
});
const way = (over: Partial<Route> = {}): Route => ({
  kind: 'balanced', nameKey: 'route_card_name_balanced', distanceM: 1600, durationS: 1200, geometry: [[121, 14], [121, 14.01]],
  steps: [part('sidewalk', 1600)], points: [], headline: { key: 'route_card_reason_fits' }, reasons: [], cautions: [],
  summary: { fits: 0, blocks: 0, notChecked: 0, cautions: 0 }, unknowns: [], checkedLevel: 'well', extraSecondsVsFastest: 0,
  _rankScore: 1, _confidence: 1, ...over,
});
const unsignalled = (count: number) => ({ cautions: [{ key: 'route_why_crossings_no_signal' as const, params: { count } }] });

describe('differences', () => {
  it('says nothing for one way, or for ways the map records as alike', () => {
    expect(differences([way()], standard)).toEqual([null]);
    expect(differences([way(), way({ distanceM: 1620 })], standard)).toEqual([null, null]);
  });
  it('gives each way the thing it alone is best at', () => {
    const stairs = way({ ...unsignalled(4), steps: [part('steps', 10), part('sidewalk', 1500)], distanceM: 1400 });
    expect(differences([way(unsignalled(1)), way(unsignalled(4)), stairs], standard)).toEqual(['crossings', 'stairs', 'shortest']);
    expect(differences([way(unsignalled(1)), way({ ...unsignalled(4), distanceM: 1400 })], standard)).toEqual(['crossings', 'shortest']);
  });
  it('calls no way the shortest when another card shows the same distance', () => {
    expect(differences([way({ distanceM: 1580 }), way({ distanceM: 1640 }), way({ distanceM: 1900 })], standard)).toEqual([null, null, null]);
  });
  it('never calls a way better because less is known about it', () => {
    const vague = way({ unknowns: [{ check: 'crossing', places: 3, lengthM: 0, names: [] }] });
    expect(differences([vague, way(unsignalled(2))], standard)).toEqual([null, null]);
  });
  it('speaks of lights only when walking at night', () => {
    const lit = way({ steps: [part('sidewalk', 1600, [{ check: 'lit', state: 'ok' }])] });
    expect(differences([lit, way()], night)[0]).toBe('lights');
    expect(differences([lit, way()], standard)[0]).toBeNull();
  });
});

describe('headlineFor', () => {
  it('claims limits only for someone who has them', () => {
    expect(hasLimits(standard)).toBe(false);
    expect(hasLimits(wheelchair)).toBe(true);
    expect(headlineFor(way(), null, standard)).toBeNull();
    expect(headlineFor(way(), null, wheelchair)?.key).toBe('route_card_reason_fits');
  });
  it('keeps "not checked yet" beside a difference', () => {
    const open = way({ headline: { key: 'route_card_reason_shorter_unchecked' } });
    expect(headlineFor(open, 'shortest', standard)?.key).toBe('route_card_reason_parts_unchecked');
    expect(headlineFor(way({ headline: { key: 'route_card_reason_avoids_stairs' } }), 'turns', wheelchair)).toBeNull();
  });
});
