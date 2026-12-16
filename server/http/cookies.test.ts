import { expect, test } from 'vitest';
import { SESSION_COOKIE, clearSessionCookie, readCookie, sessionCookie } from './cookies.js';

test('session cookie flags follow THREAT_MODEL §6.2', () => {
  const c = sessionCookie('tok', 3600);
  expect(c.startsWith(`${SESSION_COOKIE}=tok;`)).toBe(true);
  for (const flag of ['Path=/', 'Secure', 'HttpOnly', 'SameSite=Lax', 'Max-Age=3600']) expect(c).toContain(flag);
  expect(c).not.toMatch(/Domain=/i);
  expect(clearSessionCookie()).toContain('Max-Age=0');
});

test('readCookie finds the session among others', () => {
  expect(readCookie(`a=1; ${SESSION_COOKIE}=xyz; b=2`, SESSION_COOKIE)).toBe('xyz');
  expect(readCookie(null, SESSION_COOKIE)).toBeUndefined();
});
