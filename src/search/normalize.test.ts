import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { nfc, searchKey, tokenize } from './normalize';

// The same cases pipeline/tests/test_search.py checks against graph.text.search_key: both sides must agree.
const { cases } = JSON.parse(readFileSync('tests/fixtures/search/normalize-cases.json', 'utf8')) as { cases: { input: string; key: string }[] };

test.each(cases.map((c) => [c.input, c.key]))('searchKey(%j) = %j, as in the pipeline', (input, key) => {
  expect(searchKey(input)).toBe(key);
});

test('accents and ñ fold; display names stay NFC', () => {
  expect(searchKey('Parañaque')).toBe(searchKey('Paranaque'));
  expect(nfc('Las Piñas')).toBe('Las Piñas');
});

test('tokenize splits on punctuation and drops dots and apostrophes', () => {
  expect(tokenize("LRT-1 People's Park, Sto. Niño")).toEqual(['lrt', '1', 'peoples', 'park', 'sto', 'nino']);
});
