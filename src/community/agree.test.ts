import { expect, test } from 'vitest';
import { compare, decisionFits, finalAnswers, statusAfter } from './agree';
import { cleanAnswers, questionsFor } from './questions';

const a = { sidewalk: 'both', surface: 'smooth', lighting: 'lit', crossings: 'unsure' } as const;

test('same answers agree; unsure on either side is neither verified nor a disagreement', () => {
  const b = { sidewalk: 'both', surface: 'smooth', lighting: 'lit', crossings: 'signal' } as const;
  expect(compare(a, b)).toEqual({ conflicts: [], agreed: { sidewalk: 'both', surface: 'smooth', lighting: 'lit' } });
  expect(statusAfter([a, b])).toBe('agreed');
});

test('two different definite answers on the same street go to a moderator', () => {
  const b = { sidewalk: 'none', surface: 'smooth', lighting: 'dark' } as const;
  expect(compare(a, b).conflicts).toEqual(['sidewalk', 'lighting']);
  expect(statusAfter([])).toBe('open');
  expect(statusAfter([a])).toBe('one');
  expect(statusAfter([a, b])).toBe('disputed');
  // A third person's answers never change the outcome: only the first two count.
  expect(statusAfter([a, b, a])).toBe('disputed');
  expect(statusAfter([a, b], true)).toBe('resolved');
});

test("a moderator picks one of the two answers per disagreement, or leaves it unverified", () => {
  const b = { sidewalk: 'none', surface: 'smooth', lighting: 'dark' } as const;
  expect(decisionFits([a, b], { sidewalk: 'none', lighting: 'unsure' })).toBe(true);
  expect(decisionFits([a, b], { sidewalk: 'one_side', lighting: 'lit' })).toBe(false); // not an answer anyone gave
  expect(decisionFits([a, b], { sidewalk: 'none' })).toBe(false); // must decide every disagreement
  expect(decisionFits([a, b], { sidewalk: 'none', lighting: 'lit', surface: 'rough' })).toBe(false); // nothing else
  expect(decisionFits([a, a], { sidewalk: 'both' })).toBe(false); // nothing to decide
  expect(finalAnswers([a, b], { sidewalk: 'none', lighting: 'unsure' })).toEqual({ surface: 'smooth', sidewalk: 'none' });
  expect(finalAnswers([a])).toEqual({});
});

test('answers are cleaned to known questions and choices; walkways are not asked about sidewalks', () => {
  expect(cleanAnswers({ sidewalk: 'both', lighting: 'bright', other: 'x', curbs: 3 })).toEqual({ sidewalk: 'both' });
  expect(cleanAnswers(null)).toEqual({});
  expect(cleanAnswers(['both'])).toEqual({});
  expect(questionsFor(1)).not.toContain('sidewalk');
  expect(questionsFor(12)).toEqual(['sidewalk', 'surface', 'curbs', 'ramps', 'crossings', 'lighting', 'obstacles']);
});
