import { describe, expect, test } from 'vitest';
import { FRESH_MS, type FacilityStatus, needsCaution, readStatus, upcomingRepair } from './status';

const now = new Date('2026-12-14T08:00:00+08:00');
const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
const later = (ms: number) => new Date(now.getTime() + ms).toISOString();
const row = (s: Partial<FacilityStatus>): FacilityStatus => ({
  status: 'working', updatedAt: ago(60_000), plannedFrom: null, plannedUntil: null, source: 'walker', ...s,
});

describe('facility status (VOICE §7.3)', () => {
  test('nothing reported is unknown, not stale', () => {
    expect(readStatus(undefined, now)).toEqual({ state: 'unknown', stale: false });
    expect(readStatus(row({ status: 'unknown' }), now)).toEqual({ state: 'unknown', stale: false });
  });

  test('a fresh report is believed', () => {
    expect(readStatus(row({}), now)).toEqual({ state: 'working' });
    expect(readStatus(row({ status: 'out_of_order' }), now)).toEqual({ state: 'not_working' });
    expect(readStatus(row({ updatedAt: ago(FRESH_MS) }), now)).toEqual({ state: 'working' });
  });

  test('a report older than 24 hours degrades to unknown, with a caution', () => {
    const s = readStatus(row({ updatedAt: ago(FRESH_MS + 1000) }), now);
    expect(s).toEqual({ state: 'unknown', stale: true });
    expect(needsCaution(s)).toBe(true);
    expect(readStatus(row({ status: 'out_of_order', updatedAt: ago(3 * FRESH_MS) }), now)).toEqual({ state: 'unknown', stale: true });
  });

  test('planned repairs close it while the window lasts, then the last report decides', () => {
    const closed = readStatus(row({ plannedFrom: ago(3600_000), plannedUntil: later(3600_000) }), now);
    expect(closed.state).toBe('closed');
    expect(needsCaution(closed)).toBe(true);
    expect(readStatus(row({ plannedFrom: ago(7200_000), plannedUntil: ago(3600_000) }), now)).toEqual({ state: 'working' });
    const soon = row({ plannedFrom: later(86400_000), plannedUntil: later(2 * 86400_000) });
    expect(readStatus(soon, now)).toEqual({ state: 'working' });
    expect(upcomingRepair(soon, now)?.from.toISOString()).toBe(soon.plannedFrom);
  });

  test('only a fresh "working" needs no caution', () => {
    expect(needsCaution({ state: 'working' })).toBe(false);
    expect(needsCaution({ state: 'unknown', stale: false })).toBe(true);
    expect(needsCaution({ state: 'not_working' })).toBe(true);
  });
});
