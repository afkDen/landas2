import { beforeAll, expect, test } from 'vitest';
import { hashRecoveryCode, ipKey, newHandle, newRecoveryCode, normaliseRecoveryCode, randomToken, safeEqual } from './crypto.js';

beforeAll(() => {
  process.env.AUTH_SECRET ??= 'test-only-auth-secret-0123456789abcdef';
});

test('session tokens are 256-bit base64url', () => {
  const t = randomToken();
  expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/);
  expect(randomToken()).not.toBe(t);
});

test('recovery codes carry at least 128 bits, in short readable groups', () => {
  const code = newRecoveryCode();
  const raw = code.replace(/ /g, '');
  expect(raw).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/); // 26 x 5 bits = 130 bits
  expect(code.split(' ').every((g) => g.length <= 4)).toBe(true);
  // Never shown as one long token (banned-terms "token" pattern) nor as a 5+ letter capital run.
  expect(code).not.toMatch(/[A-Za-z0-9_-]{22,}/);
});

test('recovery code typing mistakes are forgiven: case, spaces, dashes, I/L/O', () => {
  const code = newRecoveryCode();
  const typed = code.toLowerCase().replace(/ /g, '-');
  expect(hashRecoveryCode(typed)).toBe(hashRecoveryCode(code));
  expect(normaliseRecoveryCode('o1 Il')).toBe('0111');
});

test('ip keys are pseudonymous and rotate daily', () => {
  const a = ipKey('203.0.113.9', new Date('2026-12-13T10:00:00Z'));
  const b = ipKey('203.0.113.9', new Date('2026-12-13T23:00:00Z'));
  const c = ipKey('203.0.113.9', new Date('2026-12-14T01:00:00Z'));
  expect(a).toBe(b);
  expect(a).not.toBe(c);
  expect(a).not.toContain('203');
});

test('handles fit the users_handle_shape rule', () => {
  expect(newHandle()).toMatch(/^[a-z0-9_]{3,24}$/);
});

test('safeEqual compares without length leaks', () => {
  expect(safeEqual('abc', 'abc')).toBe(true);
  expect(safeEqual('abc', 'abcd')).toBe(false);
});
