import { expect, test } from 'vitest';
import { FRESH_AUTH_S, isFresh, sessionExpired } from './sessions.js';

const t0 = new Date('2026-12-13T08:00:00Z');
const plus = (s: number) => new Date(t0.getTime() + s * 1000);
const session = { createdAt: t0, lastSeenAt: t0, expiresAt: plus(30 * 86400) };

test('walker sessions last until expires_at', () => {
  expect(sessionExpired(session, false, plus(29 * 86400))).toBe(false);
  expect(sessionExpired(session, false, plus(30 * 86400))).toBe(true);
});

test('staff sessions end after 30 min idle', () => {
  expect(sessionExpired(session, true, plus(29 * 60))).toBe(false);
  expect(sessionExpired(session, true, plus(31 * 60))).toBe(true);
});

test('staff sessions end 12 h after sign-in even when active', () => {
  const active = { ...session, lastSeenAt: plus(12 * 3600) };
  expect(sessionExpired(active, true, plus(12 * 3600 + 60))).toBe(true);
});

test('a passkey confirmation counts as fresh for 5 minutes', () => {
  expect(isFresh(null, t0)).toBe(false);
  expect(isFresh(t0, plus(FRESH_AUTH_S))).toBe(true);
  expect(isFresh(t0, plus(FRESH_AUTH_S + 1))).toBe(false);
});
