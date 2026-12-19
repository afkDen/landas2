import { expect, test } from 'vitest';
import { tilesFor } from './streets';

test('only listed tiles that touch the box are fetched, including split children', () => {
  // z12 3424/1880 is split into z13 children; a small box in its north-west quarter needs one child only.
  const index = { baseZoom: 12, maxZoom: 13, extractDate: '', tiles: new Set(['13/6848/3760', '13/6849/3760', '13/6848/3761', '13/6849/3761', '12/3425/1880']) };
  expect(tilesFor(index, [120.975, 14.585, 120.98, 14.59])).toEqual(['13/6848/3760']);
  // A box across the z12 border takes the child on one side and the whole tile on the other.
  expect(tilesFor(index, [121.0235, 14.585, 121.026, 14.59]).sort()).toEqual(['12/3425/1880', '13/6849/3760']);
  expect(tilesFor(index, [125, 10, 125.01, 10.01])).toEqual([]);
});
