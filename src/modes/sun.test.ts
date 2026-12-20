import { describe, expect, test } from 'vitest';
import { isNight, nextSunChange, sunPosition, sunTimes, sunTimesOn } from './sun';

// Rizal Park, Manila. Reference times: timeanddate.com, Manila sun tables for June and December 2026 (PHT, UTC+8).
const MANILA = { lat: 14.5826, lon: 120.9787 };
const pht = (iso: string) => new Date(`${iso}+08:00`);
const minutesApart = (a: Date, b: Date) => Math.abs(a.getTime() - b.getTime()) / 60_000;

describe('sunrise and sunset (NOAA general solar position)', () => {
  test.each([
    ['2026-12-01', '06:04', '17:24'],
    ['2026-12-14', '06:12', '17:28'],
    ['2026-12-21', '06:16', '17:32'],
    ['2026-06-01', '05:25', '18:21'],
    ['2026-06-21', '05:28', '18:27'],
  ])('Manila on %s: sunrise %s, sunset %s (within 2 minutes)', (day, rise, set) => {
    const [y, m, d] = day.split('-').map(Number) as [number, number, number];
    const s = sunTimesOn(y, m - 1, d, MANILA.lat, MANILA.lon)!;
    expect(minutesApart(s.sunrise, pht(`${day}T${rise}:00`))).toBeLessThanOrEqual(2);
    expect(minutesApart(s.sunset, pht(`${day}T${set}:00`))).toBeLessThanOrEqual(2);
  });

  test('the local day is used, not the UTC day (00:30 PHT is still that local date)', () => {
    const s = sunTimes(pht('2026-12-14T00:30:00'), MANILA.lat, MANILA.lon)!;
    expect(minutesApart(s.sunrise, pht('2026-12-14T06:12:00'))).toBeLessThanOrEqual(2);
  });

  test('night is before sunrise and from sunset on', () => {
    expect(isNight(pht('2026-12-14T05:00:00'), MANILA.lat, MANILA.lon)).toBe(true);
    expect(isNight(pht('2026-12-14T12:00:00'), MANILA.lat, MANILA.lon)).toBe(false);
    expect(isNight(pht('2026-12-14T17:40:00'), MANILA.lat, MANILA.lon)).toBe(true);
    expect(isNight(pht('2026-12-14T23:59:00'), MANILA.lat, MANILA.lon)).toBe(true);
  });

  test('a city further east sees the sun set earlier (Davao vs Manila)', () => {
    const day = pht('2026-12-14T12:00:00');
    const manila = sunTimes(day, MANILA.lat, MANILA.lon)!;
    const davao = sunTimes(day, 7.07, 125.61)!;
    expect(davao.sunset.getTime()).toBeLessThan(manila.sunset.getTime());
  });

  test('the next change is the next sunrise or sunset', () => {
    const noon = nextSunChange(pht('2026-12-14T12:00:00'), MANILA.lat, MANILA.lon);
    expect(minutesApart(noon, pht('2026-12-14T17:28:00'))).toBeLessThanOrEqual(2);
    const evening = nextSunChange(pht('2026-12-14T20:00:00'), MANILA.lat, MANILA.lon);
    expect(minutesApart(evening, pht('2026-12-15T06:12:00'))).toBeLessThanOrEqual(3);
  });
});

describe('sun position for the map light', () => {
  // Manila, 20 December 2026: sunrise about 06:15, sunset about 17:30 (UTC+8).
  const at = (hhmm: string) => new Date(`2026-12-20T${hhmm}:00+08:00`);
  test('high at noon, dusk near sunset, night after dark', () => {
    expect(sunPosition(120.98, 14.6, at('12:00')).phase).toBe('day');
    expect(sunPosition(120.98, 14.6, at('12:00')).altitude).toBeGreaterThan(45);
    expect(sunPosition(120.98, 14.6, at('17:35')).phase).toBe('dusk');
    expect(sunPosition(120.98, 14.6, at('21:00')).phase).toBe('night');
  });
  test('the morning sun is in the east, the afternoon sun in the west', () => {
    const morning = sunPosition(120.98, 14.6, at('08:00')).azimuth;
    const afternoon = sunPosition(120.98, 14.6, at('16:00')).azimuth;
    expect(morning).toBeGreaterThan(90);
    expect(morning).toBeLessThan(180);
    expect(afternoon).toBeGreaterThan(180);
    expect(afternoon).toBeLessThan(270);
  });
});
