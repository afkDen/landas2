import { expect, test } from 'vitest';
import { placeFromQuery, placeLink } from './links';

const place = { id: 'n1', name: 'Robinsons Manila', kind: 'mall', lon: 120.98432, lat: 14.57612, area: 'Ermita, Manila' };
const read = (link: string) => {
  const url = new URL(link, 'https://landas.test');
  return placeFromQuery('n1', url.searchParams);
};

test('a shared link opens the same place on a phone that has never seen it', () => {
  expect(read(placeLink(place))).toEqual(place);
  expect(read(placeLink(place, 'yes'))).toMatchObject({ stepFree: 'yes' });
});

test('a link with no spot, no name or a spot outside the country opens nothing', () => {
  expect(read('/place/n1')).toBeUndefined();
  expect(read('/place/n1?name=X&at=91,200')).toBeUndefined();
  expect(read('/place/n1?name=X&at=48.85,2.35')).toBeUndefined();
  expect(read('/place/n1?at=14.5,121')).toBeUndefined();
  expect(read('/place/n1?name=X&at=14.5,121&step=safe')?.stepFree).toBeUndefined();
});
