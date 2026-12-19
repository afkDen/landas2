import { sql } from 'drizzle-orm';
import { auditInsert } from '../audit.js';
import type { Db } from '../db.js';
import { HttpError } from '../http/problem.js';
import { hit, LIMITS } from '../ratelimit.js';
import { markChanged } from '../reports/notify.js';
import {
  DUPLICATE_M, distanceM, eligibility, isHazard, nextState, trustDelta, voteWeight,
  type CountedVote, type ReportState, type Status, type VoteKind,
} from '../../src/reports/rules.js';

/**
 * A moderator merges a duplicate into the report they keep (AC15). The same rules as the automatic merge in
 * server/reports/routes.ts apply:
 *
 * - The duplicate becomes `merged` with `merged_into` = the kept report; pins that had joined the duplicate now point
 *   at the kept report too, so chains and loops cannot form (a report that is itself merged can never be kept).
 * - Votes follow, one per person: a person who already answered on the kept report keeps that answer, and the kept
 *   report's own reporter never gets a vote (the database trigger would refuse it anyway).
 * - The duplicate's reporter counts as one "still there" on the kept report, under the normal vote rules (their pin's
 *   place must be within 50 m, their account must have a say, never their own report).
 * - A report keeps one photo: an approved one wins over one waiting for review; otherwise the kept report's own photo
 *   stays. The photo that is not kept is marked rejected and its file deleted (the daily job retries a failed delete).
 * - The kept report's state is worked out again from its votes, the reporters are told, and the action is written to
 *   the audit log in the same transaction.
 */

type Row = {
  id: string; reporter_id: string | null; category: string; tier: 'temporary' | 'permanent'; status: Status;
  created_at: string | Date; expires_at: string | Date | null; trusted_origin: boolean; revision: number;
  merged_into: string | null; closed_at: string | Date | null; lon: number; lat: number;
  reporter_trust: number | null; reporter_created: string | Date | null;
};
type VoteRow = { report_id: string; user_id: string | null; kind: VoteKind; weight: number; distance_m: number | null; created_at: string | Date };
type PhotoRow = { id: string; report_id: string; status: 'pending' | 'approved'; private_key: string | null; public_url: string | null };

const ms = (v: string | Date | null) => (v === null ? null : new Date(v).getTime());
const OPEN: Status[] = ['open', 'unconfirmed', 'verified', 'pending', 'held'];

export type MergePlan = {
  moved: { user_id: string; kind: VoteKind; weight: number; distance_m: number | null }[];
  reporterVote: { user_id: string; kind: VoteKind; weight: number; distance_m: number } | null;
  photo: { move: string | null; drop: PhotoRow | null };
  next: ReturnType<typeof nextState> | null;
};

/** Pure planning step, so the rules above can be read (and tested) apart from the SQL. */
export function planMerge(keep: Row, dup: Row, votes: VoteRow[], photos: PhotoRow[], now: number): MergePlan {
  const keepVoters = new Set(votes.filter((v) => v.report_id === keep.id && v.user_id).map((v) => v.user_id!));
  const moved = votes
    .filter((v) => v.report_id === dup.id && v.user_id && v.user_id !== keep.reporter_id && !keepVoters.has(v.user_id))
    .map((v) => ({ user_id: v.user_id!, kind: v.kind, weight: Number(v.weight), distance_m: v.distance_m, at: ms(v.created_at)! }));

  const report: ReportState = {
    category: keep.category as ReportState['category'], tier: keep.tier, status: keep.status, createdAt: ms(keep.created_at)!,
    expiresAt: ms(keep.expires_at), trustedOrigin: keep.trusted_origin,
  };
  const keepAt = { lon: Number(keep.lon), lat: Number(keep.lat) };
  const dupAt = { lon: Number(dup.lon), lat: Number(dup.lat) };
  let reporterVote: MergePlan['reporterVote'] = null;
  const r = dup.reporter_id;
  if (r && r !== keep.reporter_id && !keepVoters.has(r) && !moved.some((v) => v.user_id === r) && dup.reporter_created) {
    const weight = voteWeight({ trust: Number(dup.reporter_trust ?? 0), createdAt: new Date(dup.reporter_created) }, now);
    const reason = eligibility({ report, reportAt: keepAt, reporterId: keep.reporter_id, voterId: r, voterAt: dupAt, weight, now });
    if (reason === 'counted') {
      reporterVote = { user_id: r, kind: keep.tier === 'permanent' ? 'confirm' : 'still_there', weight, distance_m: Math.round(distanceM(keepAt, dupAt)) };
    }
  }

  const all: CountedVote[] = votes
    .filter((v) => v.report_id === keep.id)
    .map((v) => ({ kind: v.kind, weight: Number(v.weight), at: ms(v.created_at)! }));
  for (const v of moved) all.push({ kind: v.kind, weight: v.weight, at: v.at });
  let latest: CountedVote | undefined;
  if (reporterVote) {
    latest = { kind: reporterVote.kind, weight: reporterVote.weight, at: now };
    all.push(latest);
  } else if (moved.length) {
    const newest = moved.reduce((a, b) => (b.at > a.at ? b : a));
    latest = { kind: newest.kind, weight: newest.weight, at: newest.at };
  }
  const next = latest ? nextState(report, all, latest, now) : null;

  const keepPhoto = photos.find((p) => p.report_id === keep.id) ?? null;
  const dupPhoto = photos.find((p) => p.report_id === dup.id) ?? null;
  let photo: MergePlan['photo'] = { move: null, drop: null };
  if (dupPhoto && !keepPhoto) photo = { move: dupPhoto.id, drop: null };
  else if (dupPhoto && keepPhoto) {
    photo = keepPhoto.status === 'pending' && dupPhoto.status === 'approved'
      ? { move: dupPhoto.id, drop: keepPhoto }
      : { move: null, drop: dupPhoto };
  }
  return {
    moved: moved.map((v) => ({ user_id: v.user_id, kind: v.kind, weight: v.weight, distance_m: v.distance_m })),
    reporterVote, photo, next,
  };
}

async function read(db: Db, keepId: string, dupId: string) {
  const ids = [keepId, dupId];
  const [reports, votes, photos] = await db.batch([
    db.execute<Row>(sql`
      select r.id, r.reporter_id, r.category, r.tier, r.status, r.created_at, r.expires_at, r.trusted_origin, r.revision,
        r.merged_into, r.closed_at, st_x(r.geom) as lon, st_y(r.geom) as lat,
        u.trust as reporter_trust, u.created_at as reporter_created
      from reports r left join users u on u.id = r.reporter_id
      where r.id in (${keepId}, ${dupId})`),
    db.execute<VoteRow>(sql`select report_id, user_id, kind, weight, distance_m, created_at from report_votes
      where report_id in (${keepId}, ${dupId})`),
    db.execute<PhotoRow>(sql`select id, report_id, status, private_key, public_url from photos
      where report_id in (${keepId}, ${dupId}) and status <> 'rejected'`),
  ]);
  const keep = reports.rows.find((r) => r.id === ids[0]);
  const dup = reports.rows.find((r) => r.id === ids[1]);
  return { keep, dup, votes: votes.rows, photos: photos.rows };
}

export type MergeResult = { votes: number; photo: 'moved' | 'kept' | 'none'; status: Status; dropped: PhotoRow | null };

export async function mergeReports(
  db: Db,
  actor: { id: string; role: string },
  dupId: string,
  keepId: string,
  now = Date.now(),
): Promise<MergeResult> {
  if (dupId === keepId) throw new HttpError(422, 'bad_request');
  for (let attempt = 0; attempt < 3; attempt++) {
    const { keep, dup, votes, photos } = await read(db, keepId, dupId);
    if (!keep || !dup) throw new HttpError(404, 'not_found');
    // Only live, unmerged reports of the same kind close together: no chains, no loops, nothing closed reopened.
    for (const r of [keep, dup]) {
      if (r.merged_into || r.closed_at || !OPEN.includes(r.status) || !isHazard(r.category)) throw new HttpError(409, 'bad_request');
    }
    if (keep.category !== dup.category) throw new HttpError(422, 'bad_request');
    if (distanceM({ lon: Number(keep.lon), lat: Number(keep.lat) }, { lon: Number(dup.lon), lat: Number(dup.lat) }) > DUPLICATE_M) {
      throw new HttpError(422, 'bad_request');
    }

    const plan = planMerge(keep, dup, votes, photos, now);
    const next = plan.next;
    const toStatus = next?.status ?? keep.status;
    const delta = keep.reporter_id && next ? trustDelta(keep.status, toStatus, 'community') : 0;
    const gain = delta > 0 && keep.reporter_id ? (await hit(db, LIMITS.trustGain, keep.reporter_id)).ok : true;
    const expires = next ? (next.expiresAt === null ? null : new Date(next.expiresAt).toISOString()) : null;
    const inserts = [...plan.moved, ...(plan.reporterVote ? [plan.reporterVote] : [])];
    const [first, second] = [keepId, dupId].sort();
    try {
      await db.batch([
        db.execute(sql`select pg_advisory_xact_lock(3, hashtext(${first}))`),
        db.execute(sql`select pg_advisory_xact_lock(3, hashtext(${second}))`),
        // Both rows must still be what was read (division by zero rolls the whole batch back).
        db.execute(sql`
          with changed as (
            update reports set status = 'merged', merged_into = ${keepId}, note = null, revision = revision + 1,
              update_unseen = reporter_id is not null
            where id = ${dupId} and revision = ${dup.revision} and merged_into is null and closed_at is null
            returning id)
          select 1 / (select count(*)::int from changed) as ok`),
        db.execute(sql`update reports set merged_into = ${keepId} where merged_into = ${dupId}`),
        db.execute(sql`delete from report_votes where report_id = ${dupId}`),
        ...inserts.map((v) =>
          db.execute(sql`insert into report_votes (report_id, user_id, kind, distance_m, weight)
            values (${keepId}, ${v.user_id}, ${v.kind}, ${v.distance_m}, ${v.weight})
            on conflict (report_id, user_id) do nothing`),
        ),
        db.execute(sql`
          with changed as (
            update reports set revision = revision + 1,
              status = case when ${!!next}::boolean then ${toStatus} else status end,
              expires_at = case when ${!!next}::boolean then ${expires}::timestamptz else expires_at end,
              closed_at = case when ${!!next?.closed}::boolean then statement_timestamp() else closed_at end,
              verified_at = case when ${!!next?.verified}::boolean then statement_timestamp() else verified_at end
            where id = ${keepId} and revision = ${keep.revision} and merged_into is null
            returning id)
          select 1 / (select count(*)::int from changed) as ok`),
        db.execute(sql`update users set trust = trust + ${gain ? delta : 0} where id = ${keep.reporter_id} and ${delta !== 0}::boolean`),
        // The photo that is not kept first, so the one-photo-per-report index never sees two.
        db.execute(sql`update photos set status = 'rejected' where id = ${plan.photo.drop?.id ?? null}::uuid`),
        db.execute(sql`update photos set report_id = ${keepId} where id = ${plan.photo.move}::uuid`),
        markChanged(db, keepId),
        auditInsert(db, {
          actorId: actor.id, role: actor.role, target: `report:${dupId}`, action: 'moderation.report_merge',
          details: { into: keepId, votes: inserts.length, photo: plan.photo.move ? 'moved' : plan.photo.drop ? 'dropped' : 'none' },
        }),
      ]);
      return {
        votes: inserts.length,
        photo: plan.photo.move ? 'moved' : photos.some((p) => p.report_id === keepId) ? 'kept' : 'none',
        status: toStatus,
        dropped: plan.photo.drop,
      };
    } catch (error) {
      if (attempt === 2) throw error;
    }
  }
  throw new HttpError(503, 'server');
}
