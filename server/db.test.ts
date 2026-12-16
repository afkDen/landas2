import { afterEach, expect, test, vi } from 'vitest';

afterEach(() => vi.unstubAllEnvs());

test('importing the db module does not read env or connect', async () => {
  await expect(import('./db.js')).resolves.toHaveProperty('getDb');
});

test('getDb fails clearly when the app role string is missing, and never falls back to the owner role', async () => {
  vi.stubEnv('DATABASE_URL', 'postgres://owner:x@example.invalid/db');
  vi.stubEnv('DATABASE_URL_APP', '');
  delete process.env.DATABASE_URL_APP;
  vi.resetModules();
  const { getDb } = await import('./db.js');
  expect(() => getDb()).toThrow(/DATABASE_URL_APP/);
});
