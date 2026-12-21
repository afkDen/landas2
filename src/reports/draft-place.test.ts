import { expect, test } from 'vitest';
import { readDraftPlace } from './draft-place';

test('reads the place, the problem and what it is about', () => {
  expect(readDraftPlace('#lat=14.5826&lng=120.9848&kind=no_curb_ramp&what=Taft%20Avenue')).toEqual({
    at: { lon: 120.9848, lat: 14.5826 }, kind: 'no_curb_ramp', what: 'Taft Avenue',
  });
});

test('ignores half a place, places off the map and unknown problems', () => {
  expect(readDraftPlace('#lat=14.5')).toEqual({});
  expect(readDraftPlace('#lat=&lng=')).toEqual({});
  expect(readDraftPlace('#lat=51.5&lng=-0.1&kind=dragon')).toEqual({});
  expect(readDraftPlace('#lat=abc&lng=120')).toEqual({});
});

test('keeps the label short and on one line', () => {
  expect(readDraftPlace(`#what=${encodeURIComponent('A\n\u202eB ' + 'x'.repeat(200))}`).what).toMatch(/^A B x{56}$/);
});
