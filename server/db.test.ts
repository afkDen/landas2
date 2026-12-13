import { afterEach, expect, test, vi } from 'vitest';

afterEach(() => vi.unstubAllEnvs());

test('importing the db module does not read env or connect', async () => {
  await expect(import('./db')).resolves.toHaveProperty('getDb');
});

test('getDb fails clearly when no connection string is set', async () => {
  vi.stubEnv('DATABASE_URL_APP', '');
  vi.stubEnv('DATABASE_URL', '');
  delete process.env.DATABASE_URL_APP;
  delete process.env.DATABASE_URL;
  const { getDb } = await import('./db');
  expect(() => getDb()).toThrow(/DATABASE_URL/);
});
