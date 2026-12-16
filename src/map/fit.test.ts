import { featureFilter } from '@maplibre/maplibre-gl-style-spec';
import { describe, expect, test } from 'vitest';
import { BASE_PROFILES, makeProfile } from '../routing/profiles';
import type { BaseProfileId, Profile } from '../routing/types';
import { type Fit, fitIs, fitStateFor } from './fit';

/** Evaluates the style's fit for a `ways` feature with the given properties, as MapLibre would. */
function fitOf(profile: BaseProfileId | Profile, props: Record<string, string | number>): Fit {
  const state = fitStateFor(typeof profile === 'string' ? BASE_PROFILES[profile] : profile);
  const feature = { type: 2 as const, properties: props, geometry: [] };
  for (const fit of ['blocked', 'unknown', 'likely', 'fits'] as const) {
    if (featureFilter(fitIs(fit), 'filter', state).filter({ zoom: 16 }, feature)) return fit;
  }
  throw new Error('no fit matched');
}

describe('fit for the wheelchair profile (incline 83‰, width 90 cm, no stairs)', () => {
  test('steps block', () => expect(fitOf('wheelchair', { kind: 'steps', steps: 'yes', steps_state: 'bad' })).toBe('blocked'));
  test('a known steep slope blocks', () => expect(fitOf('wheelchair', { kind: 'footway', incline: 120, width: 200 })).toBe('blocked'));
  test('a known narrow path blocks', () => expect(fitOf('wheelchair', { kind: 'footway', incline: 10, width: 60 })).toBe('blocked'));
  test('an inferred width is never known', () =>
    expect(fitOf('wheelchair', { kind: 'footway', incline: 10, width: 60, inferred: 'width' })).toBe('unknown'));
  test('a known gentle, wide, paved path fits', () =>
    expect(fitOf('wheelchair', { kind: 'footway', incline: 20, width: 180, surface: 'paved' })).toBe('fits'));
  test('a path with no slope or width mapped is not checked yet', () => expect(fitOf('wheelchair', { kind: 'footway' })).toBe('unknown'));
  test('a direction-only slope is not a known value', () =>
    expect(fitOf('wheelchair', { kind: 'footway', incline: 'up', width: 180, surface: 'paved' })).toBe('unknown'));
  test('a way tagged not usable by wheelchair blocks', () =>
    expect(fitOf('wheelchair', { kind: 'footway', incline: 0, width: 200, surface: 'paved', wheelchair: 'no' })).toBe('blocked'));
  test('horrible ground blocks without stairs', () =>
    expect(fitOf('wheelchair', { kind: 'path', incline: 0, width: 200, surface: 'unpaved', smoothness: 'horrible' })).toBe('blocked'));
});

describe('fit for the standard profile (no hard limits)', () => {
  test('steps fit', () => expect(fitOf('standard', { kind: 'steps', steps: 'yes' })).toBe('fits'));
  test('an unmapped street fits: none of its missing details matter here', () => expect(fitOf('standard', { kind: 'residential' })).toBe('fits'));
  test('a crossing of unknown type is not checked yet', () => expect(fitOf('standard', { kind: 'crossing' })).toBe('unknown'));
  test('a closed crossing blocks everyone', () => expect(fitOf('standard', { kind: 'crossing', crossing: 'prohibited' })).toBe('blocked'));
  test('access=no blocks everyone', () => expect(fitOf('standard', { kind: 'service', access: 'no' })).toBe('blocked'));
  test('impassable ground blocks everyone', () => expect(fitOf('standard', { kind: 'path', smoothness: 'impassable' })).toBe('blocked'));
});

describe('fit for Ligtas (night walking)', () => {
  test('unknown lighting is not checked yet', () => expect(fitOf('ligtas_night', { kind: 'footway' })).toBe('unknown'));
  test('known lighting fits', () => expect(fitOf('ligtas_night', { kind: 'footway', lit: 'yes', lit_state: 'ok' })).toBe('fits'));
  test('covered walkways need no street light', () => expect(fitOf('ligtas_night', { kind: 'footway', covered: 'yes' })).toBe('fits'));
});

describe('fit for cane and senior walkers (surface matters)', () => {
  test('unknown surface is not checked yet', () => expect(fitOf('cane_senior', { kind: 'footway' })).toBe('unknown'));
  test('an inferred surface is not known', () => expect(fitOf('cane_senior', { kind: 'footway', surface: 'paved', inferred: 'surface' })).toBe('likely'));
  test('a known surface and slope fit (gentle slopes are a preference)', () => expect(fitOf('cane_senior', { kind: 'footway', surface: 'paved', incline: 30 })).toBe('fits'));
});

test('the global state carries the profile limits, -1 meaning none', () => {
  expect(fitStateFor(BASE_PROFILES.wheelchair)).toMatchObject({ fitStairs: false, fitMaxIncline: 83, fitMinWidth: 90, fitWheelchair: true });
  expect(fitStateFor(BASE_PROFILES.standard)).toMatchObject({ fitStairs: true, fitMaxIncline: -1, fitMinWidth: -1, fitInclineMatters: false });
});

describe('likely paved paths on the map', () => {
  const paved = { kind: 'footway', surface: 'paved' };
  test('a hint never outranks a known blocker or a complete check', () => {
    expect(fitOf('wheelchair', paved)).toBe('likely');
    expect(fitOf('wheelchair', { ...paved, width: 60 })).toBe('blocked');
    expect(fitOf('wheelchair', { ...paved, width: 180, incline: 20 })).toBe('fits');
    expect(fitOf('wheelchair', { ...paved, width: 180, incline: 20, inferred: 'surface,width' })).toBe('likely');
  });
  test('a paved road needs sidewalk evidence', () => {
    const road = { kind: 'residential', surface: 'paved', inferred: 'surface' };
    expect(fitOf('wheelchair', road)).toBe('unknown');
    expect(fitOf('wheelchair', { ...road, sidewalk_right: 'yes' })).toBe('likely');
    expect(fitOf('wheelchair', { ...road, sidewalk_left: 'some_side' })).toBe('likely');
  });
  test('rough or possibly steep paths and missing light checks get no hint', () => {
    expect(fitOf('wheelchair', { ...paved, surface: 'unpaved' })).toBe('unknown');
    expect(fitOf('wheelchair', { ...paved, may_be_steep: 1 })).toBe('unknown');
    expect(fitOf('ligtas_night', paved)).toBe('unknown');
    expect(fitOf('standard', { ...paved, kind: 'crossing' })).toBe('unknown');
  });
});
describe('profile-specific map checks', () => {
  const paved = { kind: 'crossing', surface: 'paved' };
  test('a custom curb limit uses measured millimetres first, including zero', () => {
    const p = makeProfile('standard', { limits: { maxKerbMm: 0 } });
    expect(fitOf(p, { kerb: 'lowered' })).toBe('blocked');
    expect(fitOf(p, { kerb: 'raised', kerb_mm: 0 })).toBe('fits');
    expect(fitOf(p, { kerb_mm: 1, inferred: 'kerb' })).toBe('unknown');
    expect(fitOf({ ...p, missingData: 'cautious' }, { kerb: 'unknown' })).toBe('blocked');
    expect(fitOf(p, { kind: 'footway' })).toBe('fits');
    const crossing = { kind: 'crossing', crossing: 'marked' };
    expect(fitOf(p, crossing)).toBe('unknown');
    expect(fitOf({ ...p, missingData: 'cautious' }, crossing)).toBe('blocked');
    expect(fitOf(p, { ...crossing, kerb_mm: 0 })).toBe('fits');
  });
  test('custom safety checks distinguish inferred values, exact thresholds and missing steps', () => {
    const p = makeProfile('standard', {
      limits: { maxInclinePermille: 45, minWidthCm: 115, stairsAllowed: false }, missingData: 'cautious',
    });
    const way = { kind: 'footway', surface: 'paved', incline: -45, width: 115, steps: 'no' };
    expect(fitOf(p, way)).toBe('fits');
    for (const inferred of ['width', 'incline', 'steps']) {
      expect(fitOf(p, { ...way, inferred })).toBe('blocked');
    }
    expect(fitOf(p, { incline: 0, width: 120 })).toBe('blocked');
    expect(fitOf({ ...p, missingData: 'optimistic' }, { ...way, incline: -46 })).toBe('blocked');
  });
  test('a cautious exclusion outranks a paved hint', () => {
    const p = makeProfile('cane_senior', { missingData: 'cautious' });
    expect(fitOf(p, paved)).toBe('blocked');
    expect(fitOf(p, { ...paved, crossing: 'marked', inferred: 'crossing' })).toBe('blocked');
    expect(fitOf(p, { ...paved, crossing: 'marked' })).toBe('likely');
    expect(fitOf({ ...p, safetyCritical: ['incline'] }, paved)).toBe('blocked');
  });
});
