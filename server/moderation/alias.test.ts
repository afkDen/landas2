import { beforeAll, expect, test } from 'vitest';
import { reporterAlias, trustBand } from './alias.js';

beforeAll(() => {
  process.env.AUTH_SECRET ??= 'test-only-auth-secret-0123456789abcdef';
});

test('one reporter gets a different alias on each report, stable per report', () => {
  const user = '6f1c1f9e-1111-4c4c-8888-000000000001';
  const a = reporterAlias('r1', user);
  expect(reporterAlias('r1', user)).toBe(a);
  expect(reporterAlias('r2', user)).not.toBe(a);
  expect(a).toMatch(/^Reporter [A-Z0-9]{4}$/);
  expect(a).not.toContain(user.slice(0, 4));
});

test('trust shows as a band; accounts under a day old are new', () => {
  const now = new Date('2026-12-13T00:00:00Z');
  expect(trustBand(80, new Date('2026-12-12T12:00:00Z'), now)).toBe('new');
  expect(trustBand(80, new Date('2026-11-01T00:00:00Z'), now)).toBe('trusted');
  expect(trustBand(10, new Date('2026-11-01T00:00:00Z'), now)).toBe('known');
});
