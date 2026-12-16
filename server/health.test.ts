import { expect, test } from 'vitest';
import { GET } from '../api/health.js';

test('health returns ok and a version', async () => {
  const res = GET();
  expect(res.status).toBe(200);
  const body = (await res.json()) as { ok: boolean; version: string };
  expect(body.ok).toBe(true);
  expect(body.version).toMatch(/^\d+\.\d+\.\d+/);
});
