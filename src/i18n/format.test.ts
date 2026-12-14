import { describe, expect, test } from 'vitest';
import {
  formatArrival, formatClock, formatDistance, formatFreshness, formatLongDate, formatWalkTime, freshnessStep,
  speakDistance, speakWalkTime,
} from './format';

describe('walking time (VOICE §6.1)', () => {
  test.each([
    [0.4, 'Less than 1 min'],
    [1, '1 min'],
    [4.4, '4 min'],
    [9.6, '10 min'],
    [11.6, '10 min'],
    [23, '25 min'],
    [60, '1 hr'],
    [80, '1 hr 20 min'],
    [137, '2 hr 15 min'],
  ])('%s minutes on screen is "%s"', (min, text) => expect(formatWalkTime(min)).toBe(text));

  test.each([
    [0.5, 'less than a minute'],
    [1, 'about 1 minute'],
    [4, 'about 4 minutes'],
    [80, 'about 1 hour 20 minutes'],
    [120, 'about 2 hours'],
    [150, 'about 2 hours 30 minutes'],
  ])('%s minutes spoken is "%s"', (min, text) => expect(speakWalkTime(min)).toBe(text));
});

describe('distance (VOICE §6.2)', () => {
  test.each([
    [3, '10 m'],
    [47, '50 m'],
    [94, '90 m'],
    [97, '100 m'],
    [340, '350 m'],
    [960, '950 m'],
    [990, '1.0 km'],
    [1234, '1.2 km'],
    [12_460, '12.5 km'],
  ])('%s m on screen is "%s"', (d, text) => expect(formatDistance(d)).toBe(text));

  test('spoken distances use the full words', () => {
    expect(speakDistance(47)).toBe('about 50 meters');
    expect(speakDistance(1234)).toBe('about 1.2 kilometers');
  });
});

describe('clock and dates', () => {
  test('arrival uses a 12-hour clock with lowercase am/pm', () => {
    const t = new Date('2026-12-14T11:52:00Z'); // 7:52 pm in Manila
    expect(formatClock(t)).toBe('7:52 pm');
    expect(formatArrival(t)).toBe('Arrive 7:52 pm');
    expect(formatClock(new Date('2026-12-14T00:05:00Z'))).toBe('8:05 am');
  });
  test('More info dates are written out', () => {
    expect(formatLongDate(new Date('2026-12-12T00:00:00Z'))).toBe('12 December 2026');
  });
});

describe('freshness ladder (VOICE §6.3)', () => {
  const now = new Date('2026-12-14T12:00:00Z');
  const ago = (days: number) => new Date(now.getTime() - days * 86_400_000);
  test.each([
    [0.2, 'today', 'Checked today'],
    [1.2, 'yesterday', 'Checked yesterday'],
    [3, 'this_week', 'Checked this week'],
    [8, 'last_week', 'Checked last week'],
    [20, 'few_weeks', 'Checked a few weeks ago'],
    [44, 'few_weeks', 'Checked a few weeks ago'],
    [45, 'few_months', 'Checked a few months ago'],
    [300, 'few_months', 'Checked a few months ago'],
    [366, 'over_year', 'Checked over a year ago'],
  ])('%s days ago is %s', (days, step, text) => {
    expect(freshnessStep(ago(days), now)).toBe(step);
    expect(formatFreshness(ago(days), 'checked', now)).toBe(text);
  });
  test('unknown ages say so', () => {
    expect(formatFreshness(null)).toBe("We don't know when this was last checked.");
    expect(formatFreshness(new Date('nope'), 'reported')).toBe("We don't know when this was reported.");
  });
  test('reports use the same ladder', () => {
    expect(formatFreshness(ago(3), 'reported', now)).toBe('Reported this week');
  });
});
