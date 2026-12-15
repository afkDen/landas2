import { expect, test } from 'vitest';
import { progressText, sizeText, underOneMb } from './format';

test('sizes read like a phone shows them', () => {
  expect(sizeText(4_200_000)).toBe('4.2 MB');
  expect(sizeText(5_000_000)).toBe('5 MB');
  expect(sizeText(47_559_883)).toBe('48 MB');
  expect(sizeText(1_250_000_000)).toBe('1.3 GB');
  expect(underOneMb(400_000)).toBe(true);
});

test('progress is a pair in one unit, never a percentage', () => {
  expect(progressText(2_150_000, 4_200_000)).toEqual({ done: '2.1', total: '4.2 MB' });
  expect(progressText(12_900_000, 47_559_883)).toEqual({ done: '12', total: '48 MB' });
  expect(progressText(0, 4_200_000)).toEqual({ done: '0', total: '4.2 MB' });
});
