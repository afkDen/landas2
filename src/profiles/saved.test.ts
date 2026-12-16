import { expect, test } from 'vitest';
import { getActiveProfile, setActiveProfile } from '../app/active-profile';
import { trip } from '../routing/trip';
import { buildProfile, isSaved } from './saved';

const record = {
  id: 'custom:abc',
  base: 'standard',
  name: 'Family',
  missingData: 'cautious',
  limits: { maxInclinePermille: 53, minWidthCm: 95, maxKerbMm: 0, stairsAllowed: false, speedMps: 1.2 },
} as const;

test('personal limits keep zero, retain unchanged sources and stay within bounds', () => {
  expect(isSaved(record)).toBe(true);
  const profile = buildProfile(record);
  expect(profile.limits.maxKerbMm).toMatchObject({ value: 0, source: { standard: 'user' } });
  expect(profile.limits.speedMps.source.standard).not.toBe('user');
  expect(profile.missingData).toBe('cautious');
  expect(profile).not.toHaveProperty('name');
});
test('rejects damaged local profiles before routing', () => {
  expect(isSaved({ ...record, base: 'constructor' })).toBe(false);
  expect(isSaved({ ...record, limits: { ...record.limits, speedMps: 11 } })).toBe(false);
  expect(isSaved({ ...record, limits: { ...record.limits, maxKerbMm: -1 } })).toBe(false);
});

test('editing an active profile replaces its routing inputs and discards the previous walk', () => {
  setActiveProfile(record.id, [record]);
  const before = getActiveProfile();
  trip.walk = { profile: before } as NonNullable<typeof trip.walk>;
  setActiveProfile(record.id, [{ ...record, limits: { ...record.limits, speedMps: 0.8 } }]);
  expect(getActiveProfile()).not.toBe(before);
  expect(getActiveProfile().limits.speedMps.value).toBe(0.8);
  expect(trip.walk).toBeUndefined();
  setActiveProfile('standard', []);
});
