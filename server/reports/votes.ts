import { sql } from 'drizzle-orm';
import type { AuthState } from '../auth/sessions.js';
import type { Db } from '../db.js';
import { HttpError } from '../http/problem.js';
import { hit, LIMITS } from '../ratelimit.js';
import { markChanged, tellReporters } from './notify.js';
import {
  distanceM, eligibility, isHazard, nextState, trustDelta, voteWeight,
  type CountedVote, type Eligibility, type ReportState, type Status, type VoteKind,
} from '../../src/reports/rules.js';

/**
 * Votes on a report: "still there" / "cleared" from someone near it, and post-trip answers from someone who walked
 * past it (AC15, AC16). Only counted votes are stored; ignored ones (the reporter, too far away, an account without a
 * say, a closed report) leave no row, so an ignored answer is not a trace of where someone walked (THREAT_MODEL R8).
 *
 * State changes use the report's `revision`: the update succeeds only on the revision it read, otherwise the whole
 * batch rolls back and the vote is read and applied again. Neon's HTTP driver runs a batch as one transaction.
 */

type Row = {
  id: string; reporter_id: string | null; category: string; tier: 'temporary' | 'permanent'; status: Status;
  created_at: string | Date; expires_at: string | Date | null; verified_at: string | Date | null; trusted_origin: boolean;
  revision: number; lon: number; lat: number;
};
type VoteRow = { user_id: string | null; kind: VoteKind; weight: number; created_at: string | Date };

const ms = (v: string | Date | null) => (v === null ? null : new Date(v).getTime());

export type VoteResult = { counted: boolean; reason: Eligibility; status?: Status };

export async function castVote(
  db: Db,
  user: AuthState['user'],
  reportId: string,
  input: { answer: 'yes' | 'no'; lon: number; lat: number },
  now = Date.now(),
): Promise<VoteResult> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const [reports, votes] = await db.batch([
      db.execute<Row>(sql`
        select id, reporter_id, category, tier, status, created_at, expires_at, verified_at, trusted_origin, revision,
          st_x(geom) as lon, st_y(geom) as lat
        from reports where id = ${reportId} and merged_into is null`),
      // After an officer says a repair is done, only answers given since then count (server/console/routes.ts).
      db.execute<VoteRow>(sql`select user_id, kind, weight, created_at from report_votes where report_id = ${reportId}
        and created_at >= coalesce((select max(updated_at) from repairs where report_id = ${reportId}), '-infinity'::timestamptz)`),
    ]);
    const row = reports.rows[0];
    if (!row || !isHazard(row.category)) throw new HttpError(404, 'not_found');
    const report: ReportState = {
      category: row.category, tier: row.tier, status: row.status, createdAt: ms(row.created_at)!,
      expiresAt: ms(row.expires_at), trustedOrigin: row.trusted_origin,
    };
    const weight = voteWeight(user, now);
    const voterAt = { lon: input.lon, lat: input.lat };
    const reportAt = { lon: Number(row.lon), lat: Number(row.lat) };
    const reason = eligibility({ report, reportAt, reporterId: row.reporter_id, voterId: user.id, voterAt, weight, now });
    if (reason !== 'counted') return { counted: false, reason };

    const kind: VoteKind = input.answer === 'no' ? 'cleared' : report.tier === 'permanent' ? 'confirm' : 'still_there';
    const latest: CountedVote = { kind, weight, at: now };
    const others = votes.rows
      .filter((v) => v.user_id !== user.id)
      .map((v) => ({ kind: v.kind, weight: Number(v.weight), at: ms(v.created_at)! }));
    const next = nextState(report, [...others, latest], latest, now);
    // A barrier walkers confirm again after an officer's "done" (status back to verified) already earned its reporter
    // the verification bonus the first time: the trust gain is paid once per report, never per re-confirmation.
    const reconfirmed = next.status === 'verified' && row.verified_at !== null;
    const delta = row.reporter_id && !reconfirmed ? trustDelta(report.status, next.status, 'community') : 0;
    const gain = delta > 0 && row.reporter_id ? (await hit(db, LIMITS.trustGain, row.reporter_id)).ok : true;
    const distance = Math.round(distanceM(reportAt, voterAt));
    const changed = next.status !== row.status;
    const expires = next.expiresAt === null ? null : new Date(next.expiresAt).toISOString();
    try {
      await db.batch([
        db.execute(sql`select pg_advisory_xact_lock(3, hashtext(${reportId}))`),
        // Fails the whole batch (division by zero) when someone else changed the report since it was read.
        db.execute(sql`
          with changed as (
            update reports set status = ${next.status}, expires_at = ${expires}::timestamptz,
              closed_at = case when ${next.closed}::boolean then statement_timestamp() else closed_at end,
              verified_at = case when ${next.verified}::boolean then statement_timestamp() else verified_at end,
              revision = revision + 1
            where id = ${reportId} and revision = ${row.revision}
            returning id)
          select 1 / (select count(*)::int from changed) as ok`),
        db.execute(sql`
          insert into report_votes (report_id, user_id, kind, distance_m, weight)
          values (${reportId}, ${user.id}, ${kind}, ${distance}, ${weight})
          on conflict (report_id, user_id) do update
            set kind = excluded.kind, distance_m = excluded.distance_m, weight = excluded.weight, created_at = now()`),
        db.execute(sql`update users set trust = trust + ${gain ? delta : 0} where id = ${row.reporter_id} and ${delta !== 0}::boolean`),
        // Walkers confirmed a repaired barrier is gone: the officer's repair becomes resolved (AC21).
        ...(next.closed && next.status === 'cleared'
          ? [db.execute(sql`update repairs set status = 'resolved', updated_at = statement_timestamp()
              where report_id = ${reportId} and status = 'scheduled'`)]
          : []),
        // The reporter (and anyone whose pin joined this one) sees "Updated" when the state moved.
        ...(changed ? [markChanged(db, reportId)] : []),
      ]);
      if (changed) await tellReporters(db, reportId);
      return { counted: true, reason, status: next.status };
    } catch (error) {
      if (attempt === 2) throw error;
    }
  }
  throw new HttpError(503, 'server');
}
