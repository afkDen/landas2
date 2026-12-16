import { expect, test } from 'vitest';
import { Crossing, PROVENANCE_SLOTS, Tri } from './graph-format';
import { crossingFacts } from './crossing-facts';

const raw = { crossing: Crossing.marked, audibleSignal: Tri.unknown, provenance: 0 };

test('road markings alone give no evidence of a signal or its phase', () => {
  expect(crossingFacts(raw)).toEqual({ markings: 'marked' });
  expect(crossingFacts({ ...raw, crossing: Crossing.unmarked })).toEqual({ markings: 'unmarked' });
  expect(crossingFacts({ ...raw, crossing: Crossing.traffic_signals, audibleSignal: Tri.no })).toEqual({ signal: 'traffic' });
});

test('inferences never become confirmed crossing details', () => {
  const provenance = 1 << (2 * PROVENANCE_SLOTS.indexOf('crossing'));
  expect(crossingFacts({ ...raw, provenance })).toBeUndefined();
  expect(crossingFacts({ ...raw, crossing: Crossing.none })).toBeUndefined();
  expect(crossingFacts({ ...raw, crossing: 0 })).toBeUndefined();
  expect(crossingFacts({ ...raw, audibleSignal: Tri.yes })).toEqual({ markings: 'marked', signal: 'audible' });
});
