import { describe, expect, test } from 'vitest';
import { BASE_PROFILES } from '../routing/profiles';
import { DEFAULT_PLACE, ageOf, applyModes, routeConditions, floodClosures, manualNight, manualRain, resolveModes, type ModeInputs } from './modes';
import type { WeatherReport } from './weather-types';

const pht = (iso: string) => new Date(`${iso}+08:00`);
const report = (over: Partial<WeatherReport> = {}): WeatherReport => ({
  cell: '145_1209', rain: false, heavy: false, source: 'weather', observedAt: pht('2026-12-14T12:00:00').toISOString(),
  override: null, floods: [], ...over,
});
const inputs = (over: Partial<ModeInputs> = {}): ModeInputs => ({
  now: pht('2026-12-14T12:05:00'), place: DEFAULT_PLACE, weather: null, manual: { night: null, rain: null }, ...over,
});

test('a later start uses local night and preserves both personal and reported closures',()=>{
  const input=inputs({weather:report({floods:[DEFAULT_PLACE]})});
  const value=routeConditions(BASE_PROFILES.standard,resolveModes(input),pht('2026-12-14T20:13:00'),[{way:9,seq:1}],DEFAULT_PLACE);
  expect(value.profile.prefs).toMatchObject({night:true,hoursAt:{day:0,minute:1213},passage:{closedWays:[]}});
  expect(value.avoid).toEqual([...floodClosures([DEFAULT_PLACE]),{type:'segment',way:9,seq:1}]);
});

test('a dry daytime route still respects reported closures and personal limits', () => {
  const flood = { lat: 14.58, lon: 120.98 };
  const input = inputs({ weather: report({ floods: [flood] }) });
  const base = BASE_PROFILES.wheelchair;
  const { profile, avoid } = routeConditions(base, resolveModes(input), input.now);
  expect(profile.limits).toEqual(base.limits);
  expect(profile.prefs).toMatchObject({ rain: false, night: false, hoursAt: { minute: 725 }, passage: { closedWays: [] } });
  expect(avoid).toEqual(floodClosures([flood]));
  expect(avoid).toHaveLength(1);
});

describe('night mode', () => {
  test('turns on at local sunset and off at sunrise', () => {
    expect(resolveModes(inputs({ now: pht('2026-12-14T12:00:00') })).night).toMatchObject({ on: false, source: 'sun' });
    expect(resolveModes(inputs({ now: pht('2026-12-14T17:45:00') })).night).toMatchObject({ on: true, source: 'sun' });
    expect(resolveModes(inputs({ now: pht('2026-12-15T05:30:00') })).night.on).toBe(true);
    expect(resolveModes(inputs({ now: pht('2026-12-15T06:30:00') })).night.on).toBe(false);
  });

  test('the walker can switch it on by day; the switch lasts until the next sunset or sunrise', () => {
    const noon = resolveModes(inputs());
    const choice = manualNight(true, noon);
    expect(resolveModes(inputs({ manual: { night: choice, rain: null } })).night).toMatchObject({ on: true, source: 'manual' });
    // After sunset the switch has run out and the clock decides again (on anyway).
    const evening = resolveModes(inputs({ now: pht('2026-12-14T19:00:00'), manual: { night: choice, rain: null } }));
    expect(evening.night.source).toBe('sun');
  });

  test('switched off at night, routing stays as by day until sunrise', () => {
    const night = resolveModes(inputs({ now: pht('2026-12-14T20:00:00') }));
    const off = manualNight(false, night);
    expect(resolveModes(inputs({ now: pht('2026-12-14T23:00:00'), manual: { night: off, rain: null } })).night.on).toBe(false);
    expect(resolveModes(inputs({ now: pht('2026-12-15T07:00:00'), manual: { night: off, rain: null } })).night.source).toBe('sun');
  });
});

describe('rain mode', () => {
  test('on from a rain reading, with the age of the reading in plain steps', () => {
    const r = resolveModes(inputs({ weather: report({ rain: true }) })).rain;
    expect(r).toMatchObject({ on: true, source: 'weather', age: 'minutes' });
  });

  test('off when dry, and off (not guessed) when there is no reading', () => {
    expect(resolveModes(inputs({ weather: report() })).rain).toMatchObject({ on: false, source: 'weather' });
    expect(resolveModes(inputs({ weather: report({ rain: null, source: 'none', observedAt: null }) })).rain).toMatchObject({ on: false, source: 'none' });
    expect(resolveModes(inputs()).rain).toMatchObject({ on: false, source: 'none' });
  });

  test('a reading more than three hours old no longer decides', () => {
    const old = report({ rain: true, observedAt: pht('2026-12-14T08:00:00').toISOString() });
    expect(resolveModes(inputs({ weather: old })).rain).toMatchObject({ on: false, source: 'none' });
  });

  test('an LGU or moderator override turns it on until it ends', () => {
    const o = report({ rain: true, source: 'override', heavy: true, override: { mode: 'typhoon', by: 'lgu', until: pht('2026-12-14T18:00:00').toISOString() } });
    expect(resolveModes(inputs({ weather: o })).rain).toMatchObject({ on: true, source: 'override', heavy: true, override: { by: 'lgu' } });
    expect(resolveModes(inputs({ now: pht('2026-12-14T18:30:00'), weather: o })).rain.on).toBe(false);
  });

  test("the walker's switch wins for three hours", () => {
    const now = pht('2026-12-14T12:05:00');
    const off = manualRain(false, now);
    expect(resolveModes(inputs({ weather: report({ rain: true }), manual: { night: null, rain: off } })).rain).toMatchObject({ on: false, source: 'manual' });
    const later = resolveModes(inputs({ now: pht('2026-12-14T15:10:00'), weather: report({ rain: true, observedAt: pht('2026-12-14T15:00:00').toISOString() }), manual: { night: null, rain: off } }));
    expect(later.rain).toMatchObject({ on: true, source: 'weather' });
  });

  test('age ladder', () => {
    expect(ageOf(60_000)).toBe('just_now');
    expect(ageOf(5 * 60_000)).toBe('minutes');
    expect(ageOf(40 * 60_000)).toBe('hour');
    expect(ageOf(2 * 3600_000)).toBe('old');
  });
});

describe('what the modes change in routing', () => {
  test('night and rain go into the profile the router sees; the stored profile is untouched', () => {
    const now = pht('2026-12-14T20:07:00');
    const modes = resolveModes(inputs({ now, weather: report({ rain: true, observedAt: pht('2026-12-14T20:00:00').toISOString() }) }));
    const p = applyModes(BASE_PROFILES.wheelchair, modes, now);
    expect(p.prefs).toMatchObject({ night: true, rain: true, hoursAt: { day: 0, minute: 20 * 60 } });
    expect(BASE_PROFILES.wheelchair.prefs.night).toBe(false);
    expect(BASE_PROFILES.wheelchair.prefs.rain).toBeUndefined();
  });

  test('the night profile stays a night profile by day', () => {
    const modes = resolveModes(inputs());
    expect(applyModes(BASE_PROFILES.ligtas_night, modes, pht('2026-12-14T12:05:00')).prefs.night).toBe(true);
  });

  test('reported floods become closures for every profile', () => {
    expect(floodClosures([{ lon: 120.9832, lat: 14.5791 }])).toEqual([
      { type: 'closure', cause: 'flood', x: 1209832000, y: 145791000, radiusM: 40 },
    ]);
  });
});
