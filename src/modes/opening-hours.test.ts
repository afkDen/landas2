import { describe, expect, test } from 'vitest';
import { cellAt, parseCell } from './grid';
import { isOpenAt, parseOpeningHours, weekTime } from './opening-hours';

const at = (iso: string) => weekTime(new Date(`${iso}+08:00`));
// 2026-12-14 is a Monday.

describe('opening hours (the forms found on walking ways)', () => {
  test('24/7 is always open', () => {
    expect(isOpenAt('24/7', at('2026-12-14T03:00:00'))).toBe(true);
  });
  test('Mo-Su 05:00-23:00', () => {
    expect(isOpenAt('Mo-Su 05:00-23:00', at('2026-12-14T04:59:00'))).toBe(false);
    expect(isOpenAt('Mo-Su 05:00-23:00', at('2026-12-14T05:00:00'))).toBe(true);
    expect(isOpenAt('Mo-Su 05:00-23:00', at('2026-12-14T23:00:00'))).toBe(false);
  });
  test('a span past midnight with no days (19:00-8:00) stays open into the morning', () => {
    expect(isOpenAt('19:00-8:00', at('2026-12-14T07:30:00'))).toBe(true);
    expect(isOpenAt('19:00-8:00', at('2026-12-14T12:00:00'))).toBe(false);
    expect(isOpenAt('19:00-8:00', at('2026-12-14T22:00:00'))).toBe(true);
  });
  test('weekday and weekend rules, and later rules win', () => {
    const v = 'Mo-Fr 08:00-20:00; Sa 09:00-12:00; Su off';
    expect(isOpenAt(v, at('2026-12-14T19:00:00'))).toBe(true);
    expect(isOpenAt(v, at('2026-12-19T13:00:00'))).toBe(false); // Saturday afternoon
    expect(isOpenAt(v, at('2026-12-20T10:00:00'))).toBe(false); // Sunday
    expect(isOpenAt('Mo-Su 10:00-21:00; We off', at('2026-12-16T12:00:00'))).toBe(false);
  });
  test('Friday late hours carry into Saturday morning', () => {
    expect(isOpenAt('Fr 20:00-02:00', at('2026-12-19T01:00:00'))).toBe(true);
  });
  test('anything else is "we do not know", never a guess', () => {
    expect(parseOpeningHours('Jul-Feb closed; Mar-Jun Mo-Su')).toBeNull();
    expect(isOpenAt('Mo-Fr 08:00-17:00; PH off', at('2026-12-14T09:00:00'))).toBeNull();
    expect(isOpenAt('sunrise-sunset', at('2026-12-14T09:00:00'))).toBeNull();
    expect(isOpenAt(null, at('2026-12-14T09:00:00'))).toBeNull();
  });
});

describe('the coarse weather grid', () => {
  test('a position snaps to its 0.1° cell; only the cell id leaves the phone', () => {
    const c = cellAt(14.5826, 120.9787)!;
    expect(c.id).toBe('145_1209');
    expect(c.lat).toBe(14.55);
    expect(c.lon).toBe(120.95);
    expect(cellAt(14.5, 121)!.id).toBe('145_1210');
  });
  test('ids are validated and kept to the Philippines', () => {
    expect(parseCell('145_1209')?.bbox).toEqual([120.9, 14.5, 121, 14.6]);
    expect(parseCell('14.58,120.97')).toBeNull();
    expect(parseCell('515_0001')).toBeNull();
    expect(parseCell(null)).toBeNull();
    expect(cellAt(35.68, 139.76)).toBeNull();
  });
});
