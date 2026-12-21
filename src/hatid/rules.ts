/**
 * Hatid check-in timing (SPEC AC20, docs/VOICE.md §9.3, THREAT_MODEL H7). Pure functions shared by the server
 * (which decides when to send messages) and the viewer (which shows lateness even if no message went out).
 *
 * The walker is always asked first. Contacts hear about it only if the walker does not answer in time:
 *
 *   stop:    still for 10 min  → ask the walker → 5 min without "I'm OK" → tell contacts
 *   overdue: arrival time + grace (10 min by default) → ask the walker → 5 min → tell contacts
 *
 * "I'm OK" snoozes both for 15 minutes and restarts the stillness count; "Add 15 minutes" also moves the arrival
 * time. A long red light (2 to 3 min) never reaches 10 minutes, and a GPS gap is never counted as stopping: the
 * phone reports stillness only while it has fresh positions. Lateness still covers a phone that goes quiet.
 *
 * Each "told" time is compared with the start of the current cycle, so a message goes out once per cycle without
 * any flag to reset: snoozing moves the cycle start past the old "told" time.
 */

export const HATID = {
  /** Still this long before the walker is asked "Are you OK?". */
  stopAskMs: 10 * 60_000,
  /** Time the walker has to answer before contacts are told. */
  answerMs: 5 * 60_000,
  /** "I'm OK" and "Add 15 minutes". */
  snoozeMs: 15 * 60_000,
  /** Default grace after the expected arrival. */
  graceS: 600,
  /** Longest share, whatever the walk ("Until you arrive (up to 6 hours)"). */
  maxShareMs: 6 * 3_600_000,
  /** The share ends this long after the arrival time plus grace, unless the walker adds time. */
  afterArrivalMs: 60 * 60_000,
  /** Stillness under this is not reported at all (crossings, red lights). */
  stillReportMs: 2 * 60_000,
  /** Moving less than this from where the phone stopped still counts as standing still. */
  stillRadiusM: 30,
} as const;

export type Kind = 'stop' | 'overdue';

export type Timing = {
  deadlineAt: number;
  graceS: number;
  snoozeUntil: number | null;
  stillSince: number | null;
  checkinPushAt: number | null;
  stopToldAt: number | null;
  overdueToldAt: number | null;
};

export type Plan = {
  /** What the walker is being asked about now, if anything. */
  ask: Kind | null;
  /** When contacts will be told if the walker does not answer. */
  tellAt: number | null;
  /** What contacts should see now. */
  alert: Kind | null;
  /** Messages that are due and not sent yet in this cycle. */
  send: Array<'checkin' | Kind>;
};

const told = (at: number | null, cycle: number) => at !== null && at >= cycle;

export function cycles(t: Timing): { stop: number | null; overdue: number } {
  const snooze = t.snoozeUntil ?? 0;
  return {
    stop: t.stillSince === null ? null : Math.max(t.stillSince + HATID.stopAskMs, snooze),
    overdue: Math.max(t.deadlineAt + t.graceS * 1000, snooze),
  };
}

export function plan(t: Timing, now: number): Plan {
  const c = cycles(t);
  const overdueAsk = now >= c.overdue;
  const stopAsk = c.stop !== null && now >= c.stop;
  const overdueTold = told(t.overdueToldAt, c.overdue);
  const stopTold = c.stop !== null && told(t.stopToldAt, c.stop);
  const ask: Kind | null = overdueAsk ? 'overdue' : stopAsk ? 'stop' : null;
  const cycle = ask === 'overdue' ? c.overdue : ask === 'stop' ? c.stop! : null;
  const send: Plan['send'] = [];
  if (cycle !== null && !told(t.checkinPushAt, cycle)) send.push('checkin');
  if (stopAsk && !stopTold && now >= c.stop! + HATID.answerMs) send.push('stop');
  if (overdueAsk && !overdueTold && now >= c.overdue + HATID.answerMs) send.push('overdue');
  const overdueAlert = overdueAsk && (overdueTold || now >= c.overdue + HATID.answerMs);
  const stopAlert = stopAsk && (stopTold || now >= c.stop! + HATID.answerMs);
  return {
    ask,
    tellAt: cycle === null ? null : cycle + HATID.answerMs,
    alert: overdueAlert ? 'overdue' : stopAlert ? 'stop' : null,
    send,
  };
}

/** The next moment something can fall due: asking the walker, telling the contacts, or the end of the share. */
export function nextDue(t: Timing, expiresAt: number, now: number): number {
  const c = cycles(t);
  const times = [c.overdue, c.overdue + HATID.answerMs];
  if (c.stop !== null) times.push(c.stop, c.stop + HATID.answerMs);
  return Math.min(expiresAt, ...times.filter((at) => at > now));
}

/** When the share stops being visible: arrival time + grace + an hour, never more than 6 hours after it began. */
export function expiryFor(createdAt: number, deadlineAt: number, graceS: number): number {
  return Math.min(createdAt + HATID.maxShareMs, deadlineAt + graceS * 1000 + HATID.afterArrivalMs);
}

/** How fresh the last position is, in the three plain phrases of docs/VOICE.md §9.3. */
export function freshness(positionAt: number, now: number): 'now' | 'minutes' | 'old' {
  const age = now - positionAt;
  if (age < 2 * 60_000) return 'now';
  if (age <= 5 * 60_000) return 'minutes';
  return 'old';
}

function metersBetween(a: { lon: number; lat: number }, b: { lon: number; lat: number }): number {
  const r = 6_371_000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const x = dLon * Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180);
  return Math.sqrt(x * x + dLat * dLat) * r;
}

/**
 * Tracks whether the walker's phone has stood still. Feed it fixes; ask it how long the phone has been still.
 * Without a fresh fix the answer is "unknown" (null), never "still", so a GPS gap cannot raise an alarm.
 */
export class Stillness {
  private anchor: { lon: number; lat: number; t: number } | null = null;
  private last = -Infinity;

  fix(p: { lon: number; lat: number; t: number }): void {
    this.last = p.t;
    if (!this.anchor || metersBetween(this.anchor, p) > HATID.stillRadiusM) this.anchor = { ...p };
  }

  /** Seconds the phone has been still (0 while moving or under two minutes), or null without a fresh fix. */
  stillS(now: number): number | null {
    if (!this.anchor || now - this.last > 60_000) return null;
    const ms = now - this.anchor.t;
    return ms >= HATID.stillReportMs ? Math.min(3600, Math.floor(ms / 1000)) : 0;
  }
}

/** Remaining distance along the shared line from the point nearest to `at` (meters). */
export function remainingAlong(line: ReadonlyArray<readonly [number, number]>, at: { lon: number; lat: number }): number {
  if (line.length < 2) return 0;
  let rest = 0;
  for (let i = nearestOnLine(line, at); i < line.length - 1; i++) {
    rest += metersBetween({ lon: line[i]![0], lat: line[i]![1] }, { lon: line[i + 1]![0], lat: line[i + 1]![1] });
  }
  return rest;
}

/** The index of the point of the line closest to a position. */
export function nearestOnLine(line: ReadonlyArray<readonly [number, number]>, at: { lon: number; lat: number }): number {
  let best = Infinity;
  let bestIndex = 0;
  for (let i = 0; i < line.length; i++) {
    const d = metersBetween({ lon: line[i]![0], lat: line[i]![1] }, at);
    if (d < best) {
      best = d;
      bestIndex = i;
    }
  }
  return bestIndex;
}
