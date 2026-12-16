import { expect, test } from 'vitest';
import { chainInScope } from './rbac.js';

const manila = '1380600000';
const ermita = '1380601000';
const cebu = '0730600000';

test('a city grant covers its barangays, not another city', () => {
  const grants = [{ role: 'lgu_officer' as const, psgcCode: manila }];
  expect(chainInScope(grants, [ermita, manila, '1300000000'])).toBe(true);
  expect(chainInScope(grants, [cebu, '0700000000'])).toBe(false);
});

test('an admin grant (no scope) covers everything', () => {
  expect(chainInScope([{ role: 'admin', psgcCode: null }], [cebu])).toBe(true);
});
