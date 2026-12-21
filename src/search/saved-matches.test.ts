import { expect, test } from 'vitest';
import type { SearchResult } from './engine';
import { savedMatches, withSaved } from './saved-matches';

const place = (id: string, name: string, lon = 120.98): SearchResult => ({ id, name, kind: 'pin', area: '', lon, lat: 14.58, fromDevice: false, approx: false });
const home = place('saved-1', 'Lola’s house');
const park = place('w1', 'Rizal Park');
const own = [{ place: home, label: 'Home' }, { place: park }];

test('a saved place is found by the start of its words or by Home', () => {
  expect(savedMatches('riz', own)).toEqual([park]);
  expect(savedMatches('home', own)).toEqual([home]);
  expect(savedMatches('lola house', own)).toEqual([home]);
  expect(savedMatches('park hotel', own)).toEqual([]);
  expect(savedMatches(' ', own)).toEqual([]);
});

test('saved places come first and are listed once', () => {
  const found = [place('w9', 'Rizal Park Hotel'), park, place('w8', 'Rizal Park', 121.2)];
  expect(withSaved([park], found).map((p) => p.id)).toEqual(['w1', 'w9', 'w8']);
});
