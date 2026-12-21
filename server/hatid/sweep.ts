import { sql, type SQL } from 'drizzle-orm';
import { HATID, cycles, plan, type Kind, type Timing } from '../../src/hatid/rules.js';
import type { Db } from '../db.js';
import { fanOut } from './push.js';

/**
 * Check-in messages for Hatid (SPEC AC20). Four triggers run the same idempotent step, so a missed one is covered
 * by the next (THREAT_MODEL H7, docs/DECISIONS.md "Hatid check-ins wake themselves"):
 * 1. every share leaves itself a delayed message for its next due moment (wake.ts), so nobody has to be online;
 * 2. every walker update and every viewer poll checks its own session at once;
 * 3. those same requests sweep every due session, at most once a minute per server instance;
 * 4. a GitHub Actions schedule calls GET /api/cron/hatid. It is meant for every five minutes and can run hours late.
 * Each message is claimed with a conditional UPDATE before it is sent, so two triggers never both send it.
 */

/** Session timing as epoch milliseconds, the shape every Hatid query returns. */
export const TIMING_COLUMNS: SQL = sql`id,
  (extract(epoch from deadline_at) * 1000)::float8 as deadline_ms,
  grace_s,
  (extract(epoch from snooze_until) * 1000)::float8 as snooze_ms,
  (extract(epoch from still_since) * 1000)::float8 as still_ms,
  (extract(epoch from checkin_push_at) * 1000)::float8 as checkin_ms,
  (extract(epoch from stop_told_at) * 1000)::float8 as stop_ms,
  (extract(epoch from overdue_told_at) * 1000)::float8 as overdue_ms,
  (extract(epoch from beat_at) * 1000)::float8 as beat_ms,
  (extract(epoch from expires_at) * 1000)::float8 as expires_ms,
  cardinality(viewers)::int as viewers,
  last_seq`;

export type TimingRow = {
  id: string;
  deadline_ms: number | null;
  grace_s: number;
  snooze_ms: number | null;
  still_ms: number | null;
  checkin_ms: number | null;
  stop_ms: number | null;
  overdue_ms: number | null;
  beat_ms: number | null;
  expires_ms: number;
  viewers: number;
  last_seq: number;
};

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export function timingOf(row: TimingRow): Timing {
  return {
    deadlineAt: num(row.deadline_ms) ?? Number(row.expires_ms),
    graceS: Number(row.grace_s),
    snoozeUntil: num(row.snooze_ms),
    stillSince: num(row.still_ms),
    checkinPushAt: num(row.checkin_ms),
    stopToldAt: num(row.stop_ms),
    overdueToldAt: num(row.overdue_ms),
  };
}

/** A share that ran out this recently can still tell its contacts, if every trigger was late. */
const LATE_TELL = sql`interval '6 hours'`;

const COLUMN = { checkin: sql`checkin_push_at`, stop: sql`stop_told_at`, overdue: sql`overdue_told_at` } as const;

/** Claims one message for this cycle. True only for the one caller that should send it. */
async function claim(db: Db, id: string, what: 'checkin' | Kind, cycleStart: number, now: number): Promise<boolean> {
  const col = COLUMN[what];
  const res = await db.execute(sql`update hatid_sessions set ${col} = ${new Date(now).toISOString()}::timestamptz
    where id = ${id} and expires_at > now() - ${LATE_TELL}
      and (${col} is null or ${col} < ${new Date(cycleStart).toISOString()}::timestamptz)
    returning id`);
  return res.rows.length === 1;
}

/** Sends whatever is due for one session. Returns how many messages the push services accepted. */
export async function act(db: Db, row: TimingRow, now = Date.now()): Promise<number> {
  const timing = timingOf(row);
  const due = plan(timing, now);
  if (!due.send.length) return 0;
  const c = cycles(timing);
  let sent = 0;
  for (const what of due.send) {
    const start = what === 'stop' ? c.stop! : what === 'overdue' ? c.overdue : due.ask === 'stop' ? c.stop! : c.overdue;
    if (!(await claim(db, row.id, what, start, now))) continue;
    sent += await fanOut(db, { v: 1, sid: row.id, kind: what, beatAt: num(row.beat_ms), deadlineAt: timing.deadlineAt });
  }
  return sent;
}

/** Contacts asked by the walker ("Tell Ana now"): sends the current kind at once and marks it told. */
export async function tellNow(db: Db, row: TimingRow, kind: Kind, now = Date.now()): Promise<number> {
  await db.execute(sql`update hatid_sessions set ${COLUMN[kind]} = ${new Date(now).toISOString()}::timestamptz where id = ${row.id}`);
  const timing = timingOf(row);
  return fanOut(db, { v: 1, sid: row.id, kind, beatAt: num(row.beat_ms), deadlineAt: timing.deadlineAt });
}

/**
 * Removes expired shares, leaving a note that they ran out of time (no position; kept 24 hours like an arrival), and
 * the notes whose time is up.
 */
export async function expireShares(db: Db): Promise<{ expired: number; purged: number }> {
  const expired = await db.execute(sql`with gone as (
      delete from hatid_sessions where expires_at <= now() returning id, expires_at, name_ciphertext
    ), noted as (
      insert into hatid_ended (id, reason, ended_at, name_ciphertext, purge_at)
      select id, 'expired', expires_at, name_ciphertext, expires_at + interval '24 hours' from gone
      where expires_at + interval '24 hours' > now()
      on conflict (id) do nothing
    )
    select 1 from gone`);
  const purged = await db.execute(sql`delete from hatid_ended where purge_at <= now() returning 1`);
  return { expired: expired.rows.length, purged: purged.rows.length };
}

/** Every session with something possibly due, then the expired ones removed: telling comes before deleting. */
export async function sweep(db: Db, now = Date.now()): Promise<{ checked: number; sent: number; expired: number; purged: number }> {
  const stopMs = HATID.stopAskMs;
  const res = await db.execute<TimingRow>(sql`select ${TIMING_COLUMNS} from hatid_sessions
    where expires_at > now() - ${LATE_TELL}
      and (snooze_until is null or snooze_until <= now())
      and (deadline_at + make_interval(secs => grace_s) <= now()
        or still_since + make_interval(secs => ${stopMs / 1000}) <= now())
    limit 200`);
  let sent = 0;
  for (const row of res.rows as TimingRow[]) sent += await act(db, row, now);
  const { expired, purged } = await expireShares(db);
  return { checked: res.rows.length, sent, expired, purged };
}

let lastSweep = 0;
/** The opportunistic sweep on Hatid traffic: at most once a minute per server instance. Never throws. */
export async function maybeSweep(db: Db, now = Date.now()): Promise<void> {
  if (now - lastSweep < 60_000) return;
  lastSweep = now;
  try {
    await sweep(db, now);
  } catch (err) {
    console.error('[hatid] sweep failed:', err instanceof Error ? err.name : 'unknown');
  }
}
export function resetSweepClock(): void {
  lastSweep = 0;
}
