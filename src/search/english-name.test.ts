import { expect, test } from 'vitest';
import { englishName } from './english-name';

test.each([
  ['Parkeng Rizal', 'Luneta Park|Luneta|Rizal Park', 'Rizal Park'],
  ['Gusali ng Lunsod ng Maynila', 'Manila City Hall', 'Manila City Hall'],
  ['Liwasang Bonifacio', 'Bonifacio Square|Plaza del Fortín', 'Bonifacio Square'],
  // No English name in the data, or an English name already.
  ['Pamantasan ng Lungsod', 'PLM', 'Pamantasan ng Lungsod'],
  ['Lakas ng Bayan Park', 'Bayan Park', 'Lakas ng Bayan Park'],
  ['Quiapo Church', 'Simbahan ng Quiapo', 'Quiapo Church'],
])('%s, also %s, is %s in English', (name, others, want) => {
  expect(englishName(name, others.split('|'))).toBe(want);
});
