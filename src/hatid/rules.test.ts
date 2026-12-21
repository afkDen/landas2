import { describe, expect, test } from 'vitest';
import { HATID, Stillness, expiryFor, freshness, nextDue, plan, remainingAlong, type Timing } from './rules';

const min = 60_000;
const t0 = Date.UTC(2026, 11, 19, 10, 0);
const base: Timing = {
  deadlineAt: t0 + 30 * min,
  graceS: 600,
  snoozeUntil: null,
  stillSince: null,
  checkinPushAt: null,
  stopToldAt: null,
  overdueToldAt: null,
};

describe('overdue', () => {
  test('nothing happens before the arrival time plus grace', () => {
    expect(plan(base, t0 + 39 * min)).toEqual({ ask: null, tellAt: null, alert: null, send: [] });
  });

  test('the walker is asked first, contacts are told only after five more minutes', () => {
    const asked = plan(base, t0 + 40 * min);
    expect(asked).toMatchObject({ ask: 'overdue', alert: null, send: ['checkin'], tellAt: t0 + 45 * min });
    const later = plan({ ...base, checkinPushAt: t0 + 40 * min }, t0 + 44 * min);
    expect(later.send).toEqual([]);
    const tell = plan({ ...base, checkinPushAt: t0 + 40 * min }, t0 + 45 * min);
    expect(tell).toMatchObject({ alert: 'overdue', send: ['overdue'] });
  });

  test('contacts are told once per cycle', () => {
    const done = { ...base, checkinPushAt: t0 + 40 * min, overdueToldAt: t0 + 45 * min };
    expect(plan(done, t0 + 60 * min)).toMatchObject({ alert: 'overdue', send: [] });
  });

  test("\"I'm OK\" snoozes for 15 minutes, then the cycle starts again", () => {
    const told = { ...base, checkinPushAt: t0 + 40 * min, overdueToldAt: t0 + 45 * min };
    const snoozed = { ...told, snoozeUntil: t0 + 61 * min };
    expect(plan(snoozed, t0 + 50 * min)).toEqual({ ask: null, tellAt: null, alert: null, send: [] });
    expect(plan(snoozed, t0 + 61 * min)).toMatchObject({ ask: 'overdue', alert: null, send: ['checkin'] });
    expect(plan(snoozed, t0 + 66 * min)).toMatchObject({ alert: 'overdue', send: ['checkin', 'overdue'] });
  });

  test('a longer grace period moves everything later', () => {
    expect(plan({ ...base, graceS: 1800 }, t0 + 50 * min).ask).toBeNull();
    expect(plan({ ...base, graceS: 1800 }, t0 + 60 * min).ask).toBe('overdue');
  });
});

test('the next due moment walks through asking, telling and the end of the share', () => {
  const late = base.deadlineAt + 10 * min;
  const end = late + 60 * min;
  expect(nextDue(base, end, t0)).toBe(late);
  expect(nextDue(base, end, late)).toBe(late + 5 * min);
  expect(nextDue(base, end, late + 5 * min)).toBe(end);
  // Standing still falls due earlier than the arrival time; "I'm OK" moves everything later.
  expect(nextDue({ ...base, stillSince: t0 }, end, t0)).toBe(t0 + 10 * min);
  expect(nextDue({ ...base, snoozeUntil: late + 15 * min }, end, late)).toBe(late + 15 * min);
});

describe('unexpected stop', () => {
  test('a long red light never counts', () => {
    expect(plan({ ...base, stillSince: t0 }, t0 + 4 * min).ask).toBeNull();
  });

  test('ten minutes still asks the walker, fifteen tells contacts', () => {
    const still = { ...base, stillSince: t0 };
    expect(plan(still, t0 + 10 * min)).toMatchObject({ ask: 'stop', alert: null, send: ['checkin'] });
    expect(plan({ ...still, checkinPushAt: t0 + 10 * min }, t0 + 15 * min)).toMatchObject({
      ask: 'stop',
      alert: 'stop',
      send: ['stop'],
    });
  });

  test('moving again (no stillness) clears the stop', () => {
    const moved = { ...base, stillSince: null, checkinPushAt: t0 + 10 * min, stopToldAt: t0 + 15 * min };
    expect(plan(moved, t0 + 16 * min)).toMatchObject({ ask: null, alert: null, send: [] });
  });

  test('overdue wins when both are due', () => {
    expect(plan({ ...base, stillSince: t0 }, t0 + 41 * min).ask).toBe('overdue');
  });
});

describe('the GPS never raises an alarm on its own', () => {
  test('stillness is unknown without a fresh fix', () => {
    const s = new Stillness();
    expect(s.stillS(t0)).toBeNull();
    s.fix({ lon: 121, lat: 14.6, t: t0 });
    expect(s.stillS(t0 + 30_000)).toBe(0);
    expect(s.stillS(t0 + 61_000)).toBeNull();
  });

  test('standing within 30 meters counts as still after two minutes; walking resets it', () => {
    const s = new Stillness();
    for (let i = 0; i <= 12; i++) s.fix({ lon: 121 + (i % 2) * 0.0001, lat: 14.6, t: t0 + i * 30_000 });
    expect(s.stillS(t0 + 6 * min)).toBe(360);
    s.fix({ lon: 121.001, lat: 14.6, t: t0 + 6 * min + 1000 });
    expect(s.stillS(t0 + 6 * min + 2000)).toBe(0);
  });
});

test('a share ends an hour after arrival plus grace, and never after six hours', () => {
  expect(expiryFor(t0, t0 + 30 * min, 600)).toBe(t0 + 100 * min);
  expect(expiryFor(t0, t0 + 10 * 60 * min, 600)).toBe(t0 + HATID.maxShareMs);
});

test('freshness uses three plain steps', () => {
  expect(freshness(t0, t0 + 90_000)).toBe('now');
  expect(freshness(t0, t0 + 4 * min)).toBe('minutes');
  expect(freshness(t0, t0 + 6 * min)).toBe('old');
});

test('remaining distance follows the line from the nearest point', () => {
  const line: Array<[number, number]> = [[121, 14.6], [121, 14.601], [121, 14.602]];
  expect(Math.round(remainingAlong(line, { lon: 121, lat: 14.6 }))).toBe(222);
  expect(Math.round(remainingAlong(line, { lon: 121.00001, lat: 14.6011 }))).toBe(111);
});
