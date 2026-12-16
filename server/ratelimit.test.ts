import { beforeEach, expect, test } from 'vitest';
import { localOverLimit, resetLocalCounters, retryAfterS, windowStart } from './ratelimit.js';

beforeEach(() => resetLocalCounters());

test('fixed windows align to the window size', () => {
  const now = new Date('2026-12-13T08:07:30Z');
  expect(windowStart(now, 900).toISOString()).toBe('2026-12-13T08:00:00.000Z');
  expect(retryAfterS(now, 900)).toBe(450);
});

test('the per-instance pre-filter trips after the limit and resets with the window', () => {
  const now = new Date('2026-12-13T08:00:01Z');
  for (let i = 0; i < 5; i++) expect(localOverLimit('k', 5, 3600, now)).toBe(false);
  expect(localOverLimit('k', 5, 3600, now)).toBe(true);
  expect(localOverLimit('k', 5, 3600, new Date('2026-12-13T09:00:01Z'))).toBe(false);
});
