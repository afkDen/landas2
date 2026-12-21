import { send } from '@vercel/queue';
import { sql } from 'drizzle-orm';
import { HATID, nextDue } from '../../src/hatid/rules.js';
import type { Db } from '../db.js';
import { TIMING_COLUMNS, act, expireShares, timingOf, type TimingRow } from './sweep.js';

/**
 * A share wakes itself. When it starts, and whenever its times change, it leaves a delayed message for the next moment
 * something can fall due. The message comes back to api/queues/hatid.ts, which sends what is due and leaves the next
 * one. A walker whose phone died and a contact with nothing open are then still told on time.
 *
 * The message holds the share's id and nothing else. A message that arrives early (the walker added time) or twice
 * does no harm: act() claims each notice in the database before sending it.
 */
export const TOPIC = 'hatid-due';
export type Wake = { sid: string };

type Waker = (sid: string, at: number, now: number) => Promise<void>;

const queueWaker: Waker = async (sid, at, now) => {
  if (!process.env.VERCEL) return;
  // A second late, so the times compared in the database have passed for sure.
  const delaySeconds = Math.max(0, Math.ceil((at - now) / 1000)) + 1;
  await send<Wake>(TOPIC, { sid }, {
    delaySeconds,
    retentionSeconds: delaySeconds + 3600,
    idempotencyKey: `${sid}:${Math.floor(at / 1000)}`,
  });
};

let waker = queueWaker;
/** Tests only. */
export function useWaker(next: Waker | null): void {
  waker = next ?? queueWaker;
}

/** Leaves a message for this share's next due moment. Never throws: the walk goes on, and the sweep still covers it. */
export async function wakeWhenDue(row: TimingRow, now = Date.now()): Promise<void> {
  try {
    await waker(row.id, nextDue(timingOf(row), Number(row.expires_ms), now), now);
  } catch (err) {
    console.error('[hatid] wake not set:', err instanceof Error ? err.name : 'unknown');
  }
}

/** The phone just began to stand still: a new moment to ask, even if this was its last update. */
export async function wakeIfStill(row: TimingRow, now = Date.now()): Promise<void> {
  const since = timingOf(row).stillSince;
  if (since !== null && now - since < 2 * HATID.stillReportMs) await wakeWhenDue(row, now);
}

/** What the message does when it comes back. */
export async function onWake(db: Db, sid: string, now = Date.now()): Promise<void> {
  const res = await db.execute<TimingRow>(sql`select ${TIMING_COLUMNS} from hatid_sessions where id = ${sid}`);
  const row = res.rows[0] as TimingRow | undefined;
  if (!row) return; // arrived or stopped: nothing left to watch
  await act(db, row, now);
  if (Number(row.expires_ms) <= now) await expireShares(db);
  else await wakeWhenDue(row, now);
}
