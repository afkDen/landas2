import { expect, test } from 'vitest';
import { planMerge } from './merge.js';

// The merge rules apart from SQL: votes follow one per person, nobody votes on their own report, one photo is kept.
const now = Date.UTC(2026, 11, 19, 8);
const day = 86_400_000;
const report = (id: string, reporter: string, north = 0) => ({
  id, reporter_id: reporter, category: 'flooding', tier: 'temporary' as const, status: 'unconfirmed' as const,
  created_at: new Date(now - 3600_000), expires_at: new Date(now + 3600_000), trusted_origin: false, revision: 1,
  merged_into: null, closed_at: null, lon: 120.98, lat: 14.6 + north / 111_195, reporter_trust: 10,
  reporter_created: new Date(now - 30 * day),
});
const vote = (report_id: string, user_id: string, kind: 'still_there' | 'cleared' = 'still_there') =>
  ({ report_id, user_id, kind, weight: 1, distance_m: 5, created_at: new Date(now - 60_000) });

test('votes move once per person and never onto the kept report by its own reporter', () => {
  const keep = report('K', 'alice'), dup = report('D', 'bob', 40);
  const plan = planMerge(keep, dup, [vote('D', 'carol'), vote('D', 'alice'), vote('K', 'dan'), vote('D', 'dan', 'cleared')], [], now);
  expect(plan.moved.map((v) => v.user_id)).toEqual(['carol']);
  expect(plan.reporterVote).toMatchObject({ user_id: 'bob', kind: 'still_there', weight: 1 });
  expect(plan.next?.status).toBe('open');
});

test('the duplicate reporter counts only under the normal rules (near enough, a say, not their own)', () => {
  expect(planMerge(report('K', 'alice'), report('D', 'bob', 58), [], [], now).reporterVote).toBeNull(); // 58 m: too far
  expect(planMerge(report('K', 'alice'), report('D', 'alice', 30), [], [], now).reporterVote).toBeNull(); // same person
  const fresh = { ...report('D', 'bob', 30), reporter_created: new Date(now - 3600_000) };
  expect(planMerge(report('K', 'alice'), fresh, [], [], now).reporterVote).toBeNull(); // no say yet
  expect(planMerge(report('K', 'alice'), fresh, [], [], now).next).toBeNull(); // nothing moved: state unchanged
});

test('one photo is kept: an approved one wins over one waiting for review', () => {
  const keep = report('K', 'alice'), dup = report('D', 'bob', 30);
  const p = (id: string, report_id: string, status: 'pending' | 'approved') =>
    ({ id, report_id, status, private_key: status === 'pending' ? 'k' : null, public_url: status === 'approved' ? 'u' : null });
  expect(planMerge(keep, dup, [], [p('d', 'D', 'pending')], now).photo).toEqual({ move: 'd', drop: null });
  expect(planMerge(keep, dup, [], [p('k', 'K', 'pending'), p('d', 'D', 'approved')], now).photo).toMatchObject({ move: 'd', drop: { id: 'k' } });
  expect(planMerge(keep, dup, [], [p('k', 'K', 'approved'), p('d', 'D', 'approved')], now).photo).toMatchObject({ move: null, drop: { id: 'd' } });
  expect(planMerge(keep, dup, [], [p('k', 'K', 'pending')], now).photo).toEqual({ move: null, drop: null });
});
