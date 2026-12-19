import { describe, expect, test } from 'vitest';
import {
  CLEAR_NEEDED, EXTEND_LIMIT, PROXIMITY_M, distanceM, eligibility, extendedExpiry, isLive, changesBaseline,
  flagWeight, lifespanMs, nextState, publicState, sendDeadline, trustDelta, voteWeight, type CountedVote, type ReportState,
} from './rules';

const H = 3_600_000;
const D = 24 * H;
const now = Date.UTC(2026, 11, 19, 8);
const at = { lon: 120.9842, lat: 14.5995 };
/** About `m` meters north of `at`. */
const north = (m: number) => ({ lon: at.lon, lat: at.lat + m / 111_195 });

const temp = (over: Partial<ReportState> = {}): ReportState => ({
  category: 'blocked_sidewalk', tier: 'temporary', status: 'open', createdAt: now - H,
  expiresAt: now + 5 * H, trustedOrigin: false, ...over,
});
const perm = (over: Partial<ReportState> = {}): ReportState => ({
  category: 'no_curb_ramp', tier: 'permanent', status: 'pending', createdAt: now - D,
  expiresAt: null, trustedOrigin: false, ...over,
});
const vote = (kind: CountedVote['kind'], weight = 1, when = now): CountedVote => ({ kind, weight, at: when });

describe('lifespans and deadlines by category', () => {
  test('temporary problems expire by category; permanent ones have no lifespan', () => {
    expect(lifespanMs('flooding')).toBe(3 * H);
    expect(lifespanMs('blocked_sidewalk')).toBe(6 * H);
    expect(lifespanMs('light_out')).toBe(24 * H);
    expect(lifespanMs('construction')).toBe(72 * H);
    expect(lifespanMs('no_curb_ramp')).toBe(0);
    expect(sendDeadline('flooding', now)).toBe(now + 3 * H);
    expect(sendDeadline('broken_surface', now)).toBe(now + 30 * D);
  });

  test('a temporary problem is live until it expires, then never again', () => {
    expect(isLive(temp(), now)).toBe(true);
    expect(isLive(temp({ status: 'unconfirmed' }), now)).toBe(true);
    expect(isLive(temp({ expiresAt: now }), now)).toBe(false);
    for (const status of ['held', 'cleared', 'rejected', 'merged'] as const) expect(isLive(temp({ status }), now)).toBe(false);
  });

  test('only a verified permanent condition changes the baseline', () => {
    expect(changesBaseline(perm())).toBe(false);
    expect(changesBaseline(perm({ status: 'verified' }))).toBe(true);
    expect(changesBaseline(temp({ status: 'verified' }))).toBe(false);
  });
});

describe('trust weighting', () => {
  test('new accounts and negative trust count for nothing; bands weigh 0.5, 1 and 1.5', () => {
    const old = now - 3 * D;
    expect(voteWeight({ trust: 100, createdAt: now - H }, now)).toBe(0);
    expect(voteWeight({ trust: -1, createdAt: old }, now)).toBe(0);
    expect(voteWeight({ trust: 0, createdAt: old }, now)).toBe(0.5);
    expect(voteWeight({ trust: 4, createdAt: new Date(old) }, now)).toBe(0.5);
    expect(voteWeight({ trust: 5, createdAt: old }, now)).toBe(1);
    expect(voteWeight({ trust: 50, createdAt: old }, now)).toBe(1.5);
  });
});

describe('who may vote (proximity and self-confirmation)', () => {
  const base = { report: temp(), reportAt: at, reporterId: 'r', voterId: 'v', voterAt: north(10), weight: 1, now };

  test('distance is measured on the ground', () => {
    expect(distanceM(at, north(100))).toBeCloseTo(100, 0);
  });

  test('a reporter can never confirm or clear their own report, even from the spot', () => {
    expect(eligibility({ ...base, voterId: 'r', voterAt: at })).toBe('own');
  });

  test('answers from farther than the threshold are ignored', () => {
    expect(eligibility({ ...base, voterAt: north(PROXIMITY_M - 1) })).toBe('counted');
    expect(eligibility({ ...base, voterAt: north(PROXIMITY_M + 5) })).toBe('far');
    expect(eligibility({ ...base, voterAt: { lon: Number.NaN, lat: 14 } })).toBe('far');
  });

  test('closed reports and accounts without a say are ignored', () => {
    expect(eligibility({ ...base, report: temp({ status: 'cleared' }) })).toBe('closed');
    expect(eligibility({ ...base, report: temp({ status: 'held' }) })).toBe('closed');
    expect(eligibility({ ...base, weight: 0 })).toBe('no_say');
    // A reporter whose account was deleted leaves reporter_id empty; nobody matches it.
    expect(eligibility({ ...base, reporterId: null })).toBe('counted');
  });
});

describe('temporary problems: extend on "still there", clear on "cleared"', () => {
  test('"still there" adds one lifespan from the vote, capped at the extension limit', () => {
    const r = temp({ createdAt: now - H, expiresAt: now + H });
    expect(extendedExpiry(r, now)).toBe(now + 6 * H);
    const old = temp({ createdAt: now - 58 * H, expiresAt: now + H });
    expect(extendedExpiry(old, now)).toBe(old.createdAt + EXTEND_LIMIT * 6 * H);
    // Never shortens a later expiry.
    expect(extendedExpiry(temp({ expiresAt: now + 20 * H }), now)).toBe(now + 20 * H);
  });

  test('a report from a new account turns confirmed once someone else says it is there', () => {
    const r = temp({ status: 'unconfirmed' });
    expect(nextState(r, [vote('still_there', 0.5)], vote('still_there', 0.5), now).status).toBe('unconfirmed');
    const next = nextState(r, [vote('still_there', 0.5), vote('confirm', 0.5)], vote('confirm', 0.5), now);
    expect(next.status).toBe('open');
    expect(next.expiresAt).toBe(now + 6 * H);
  });

  test('one "cleared" closes an ordinary report; a trusted reporter needs two people', () => {
    expect(nextState(temp(), [vote('cleared')], vote('cleared'), now)).toMatchObject({ status: 'cleared', closed: true });
    const trusted = temp({ trustedOrigin: true });
    expect(nextState(trusted, [vote('cleared')], vote('cleared'), now).closed).toBe(false);
    expect(nextState(trusted, [vote('cleared'), vote('cleared')], vote('cleared'), now).closed).toBe(true);
    expect(CLEAR_NEEDED.trusted).toBeGreaterThan(CLEAR_NEEDED.reported);
  });

  test('fresh "still there" outweighs a lone "cleared"; stale confirmations do not', () => {
    const fresh = [vote('still_there', 1.5), vote('cleared', 1)];
    expect(nextState(temp(), fresh, vote('cleared'), now).closed).toBe(false);
    const stale = [vote('still_there', 1.5, now - 7 * H), vote('cleared', 1)];
    expect(nextState(temp(), stale, vote('cleared'), now).closed).toBe(true);
  });

  test('votes never revive an expired or closed report', () => {
    const expired = temp({ expiresAt: now - 1 });
    expect(nextState(expired, [vote('still_there')], vote('still_there'), now)).toMatchObject({ status: 'open', expiresAt: now - 1 });
  });
});

describe('permanent conditions: confirmation before the baseline changes', () => {
  test('needs weight 2 from at least two people; one trusted person is not enough', () => {
    expect(nextState(perm(), [vote('confirm', 1.5)], vote('confirm', 1.5), now).status).toBe('pending');
    expect(nextState(perm(), [vote('confirm', 1), vote('confirm', 0.5)], vote('confirm', 0.5), now).status).toBe('pending');
    const done = nextState(perm(), [vote('confirm', 1), vote('confirm', 1)], vote('confirm'), now);
    expect(done).toMatchObject({ status: 'verified', verified: true });
  });

  test('people nearby can retire a wrong permanent report before it is verified, never after', () => {
    const two = [vote('cleared'), vote('cleared')];
    expect(nextState(perm(), two, vote('cleared'), now).status).toBe('cleared');
    expect(nextState(perm({ status: 'verified' }), two, vote('cleared'), now).status).toBe('verified');
  });
});

describe('reporter trust follows other people, not the reporter', () => {
  test('confirmations raise trust, moderator rejections lower it, nothing else moves it', () => {
    expect(trustDelta('unconfirmed', 'open', 'community')).toBe(1);
    expect(trustDelta('pending', 'verified', 'community')).toBe(2);
    expect(trustDelta('pending', 'verified', 'moderator')).toBe(3);
    expect(trustDelta('open', 'rejected', 'moderator')).toBe(-5);
    expect(trustDelta('open', 'cleared', 'community')).toBe(0);
    expect(trustDelta('open', 'open', 'community')).toBe(0);
  });
});

describe('report loop rules', () => {
  const noon = Date.UTC(2026, 11, 19, 12);
  test('a flag from an established account weighs 1; signed-out browsers and new accounts weigh 0.5', () => {
    expect(flagWeight(null, noon)).toBe(0.5);
    expect(flagWeight({ trust: 0, createdAt: noon - 3600_000 }, noon)).toBe(0.5);
    expect(flagWeight({ trust: -1, createdAt: noon - 30 * 86_400_000 }, noon)).toBe(0.5);
    expect(flagWeight({ trust: 0, createdAt: noon - 2 * 86_400_000 }, noon)).toBe(1);
  });
  test('the public page says plain states and never shows held or rejected reports', () => {
    const later = noon + 3600_000;
    expect(publicState({ tier: 'temporary', status: 'unconfirmed', expiresAt: later }, noon)).toBe('reported');
    expect(publicState({ tier: 'temporary', status: 'open', expiresAt: later }, noon)).toBe('confirmed');
    expect(publicState({ tier: 'temporary', status: 'open', expiresAt: noon - 1 }, noon)).toBe('ended');
    expect(publicState({ tier: 'temporary', status: 'cleared', expiresAt: later }, noon)).toBe('ended');
    expect(publicState({ tier: 'permanent', status: 'pending', expiresAt: null }, noon)).toBe('checking');
    expect(publicState({ tier: 'permanent', status: 'verified', expiresAt: null }, noon)).toBe('confirmed');
    expect(publicState({ tier: 'temporary', status: 'held', expiresAt: later }, noon)).toBeNull();
    expect(publicState({ tier: 'permanent', status: 'rejected', expiresAt: null }, noon)).toBeNull();
  });
});
