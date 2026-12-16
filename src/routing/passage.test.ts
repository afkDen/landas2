import { expect, test } from 'vitest';
import { openForPassage } from './passage';

test('checks arrival, the entire passage and five minutes beyond exit in Philippine time', () => {
  const at = { day: 0, minute: 23 * 60 + 50 };
  expect(openForPassage('Mo 22:00-00:15', at, 600, 900)).toBe(true);
  expect(openForPassage('Mo 22:00-00:10', at, 600, 900)).toBe(false);
  expect(openForPassage('Mo 22:00-23:57,23:59-00:20', at, 60, 900)).toBe(false);
  expect(openForPassage('PH off', at, 60, 90)).toBe(false);
});
