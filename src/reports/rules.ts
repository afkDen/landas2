/**
 * The report lifecycle in one place (SPEC AC14-AC16, THREAT_MODEL R1-R3, R8). Pure functions, shared by the browser
 * (draft deadlines, post-trip questions) and the server (submission, votes, moderation). The numbers and their
 * sources are in docs/DECISIONS.md ("Report lifecycle numbers").
 */

export const HAZARDS = [
  'blocked_sidewalk',
  'broken_surface',
  'no_curb_ramp',
  'flooding',
  'construction',
  'light_out',
] as const;
export type Hazard = (typeof HAZARDS)[number];
export type TemporaryHazard = 'blocked_sidewalk' | 'flooding' | 'construction' | 'light_out';

/** Lasting conditions: they change the baseline map only after confirmation or a moderator's check. */
export const PERMANENT: ReadonlySet<Hazard> = new Set<Hazard>(['broken_surface', 'no_curb_ramp']);

/** How long a temporary problem stays live after it was seen, in hours. */
export const LIFESPAN_H: Readonly<Record<TemporaryHazard, number>> = {
  flooding: 3,
  blocked_sidewalk: 6,
  construction: 72,
  light_out: 24,
};
/** "Still there" can keep a temporary problem live for at most this many lifespans after it was first seen. */
export const EXTEND_LIMIT = 10;
/** A saved permanent pin can still be sent this long after it was seen. */
export const PERMANENT_SEND_DAYS = 30;

/** A vote or answer counts only from within this distance of the reported place. */
export const PROXIMITY_M = 50;
/** A new report this close to a live one of the same kind joins it instead of adding a pin. */
export const MERGE_M = { temporary: 25, permanent: 15 } as const;
/** Weighted "cleared" needed to close a temporary problem (two people when a trusted reporter made it). */
export const CLEAR_NEEDED = { reported: 1, trusted: 2 } as const;
/** Weighted "still there" that turns a report from a new account into a confirmed one. */
export const CONFIRM_NEEDED = 1;
/** Permanent conditions: weight and distinct people needed before the baseline changes. */
export const VERIFY_NEEDED = { weight: 2, voters: 2 } as const;
/** A new account gets no say for its first day (THREAT_MODEL R1). */
export const NEW_ACCOUNT_MS = 86_400_000;

const HOUR = 3_600_000;
const DAY = 86_400_000;

export function isHazard(value: unknown): value is Hazard {
  return typeof value === 'string' && (HAZARDS as readonly string[]).includes(value);
}

export function isPermanent(hazard: Hazard): boolean {
  return PERMANENT.has(hazard);
}

/** Lifespan of a temporary problem in milliseconds (0 for permanent conditions). */
export function lifespanMs(hazard: Hazard): number {
  return isPermanent(hazard) ? 0 : LIFESPAN_H[hazard as TemporaryHazard] * HOUR;
}

/** The last moment a pin seen at `observedMs` can be sent; temporary pins also stop being live at this time. */
export function sendDeadline(hazard: Hazard, observedMs: number): number {
  return observedMs + (isPermanent(hazard) ? PERMANENT_SEND_DAYS * DAY : lifespanMs(hazard));
}

/** Great-circle distance in meters (haversine, mean Earth radius). */
export function distanceM(a: { lon: number; lat: number }, b: { lon: number; lat: number }): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6_371_008.8 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * How much one person's vote counts (THREAT_MODEL R2, R3). Trust bands match server/moderation/alias.ts:
 * new (< 5) 0.5, known (5-49) 1, trusted (50+) 1.5. Accounts younger than a day and accounts with negative trust
 * count for nothing, so a fresh sybil farm cannot confirm or clear anything.
 */
export function voteWeight(voter: { trust: number; createdAt: Date | number }, now: number): number {
  const created = typeof voter.createdAt === 'number' ? voter.createdAt : voter.createdAt.getTime();
  if (now - created < NEW_ACCOUNT_MS || voter.trust < 0) return 0;
  if (voter.trust >= 50) return 1.5;
  if (voter.trust >= 5) return 1;
  return 0.5;
}

export type Tier = 'temporary' | 'permanent';
export type Status =
  | 'open'
  | 'unconfirmed'
  | 'held'
  | 'pending'
  | 'verified'
  | 'cleared'
  | 'rejected'
  | 'merged';
export type VoteKind = 'still_there' | 'cleared' | 'confirm';

export interface ReportState {
  category: Hazard;
  tier: Tier;
  status: Status;
  createdAt: number;
  expiresAt: number | null;
  /** The reporter was trusted when they sent it (it went live as "open"). */
  trustedOrigin: boolean;
}
export interface CountedVote {
  kind: VoteKind;
  weight: number;
  at: number;
}

/** Live for walkers right now: shown, asked about and (for temporary problems) avoided. */
export function isLive(r: Pick<ReportState, 'status' | 'tier' | 'expiresAt'>, now: number): boolean {
  if (r.tier === 'permanent') return r.status === 'pending' || r.status === 'verified';
  return (r.status === 'open' || r.status === 'unconfirmed' || r.status === 'verified') && (r.expiresAt ?? 0) > now;
}

/** Changes the routing baseline: a permanent condition only after verification (AC15). */
export function changesBaseline(r: Pick<ReportState, 'status' | 'tier'>): boolean {
  return r.tier === 'permanent' && r.status === 'verified';
}

export type Eligibility = 'counted' | 'own' | 'far' | 'closed' | 'no_say';

/**
 * Whether a vote or a post-trip answer counts (AC15, AC16). Reporters never confirm their own report, answers from
 * farther than PROXIMITY_M are ignored, and accounts without a say are ignored. Proximity is necessary, not
 * sufficient: the position is the phone's own claim, so weight still depends on trust (THREAT_MODEL R2).
 */
export function eligibility(input: {
  report: Pick<ReportState, 'status' | 'tier' | 'expiresAt'>;
  reportAt: { lon: number; lat: number };
  reporterId: string | null;
  voterId: string;
  voterAt: { lon: number; lat: number };
  weight: number;
  now: number;
}): Eligibility {
  if (input.reporterId !== null && input.reporterId === input.voterId) return 'own';
  if (!isLive(input.report, input.now)) return 'closed';
  if (!(distanceM(input.reportAt, input.voterAt) <= PROXIMITY_M)) return 'far';
  if (input.weight <= 0) return 'no_say';
  return 'counted';
}

/** Expiry after a counted "still there": one more lifespan from now, never past EXTEND_LIMIT lifespans. */
export function extendedExpiry(r: Pick<ReportState, 'category' | 'createdAt' | 'expiresAt'>, at: number): number {
  const life = lifespanMs(r.category);
  const cap = r.createdAt + EXTEND_LIMIT * life;
  return Math.min(Math.max(r.expiresAt ?? 0, at + life), cap);
}

export interface Tally {
  yes: number;
  no: number;
  yesVoters: number;
  noVoters: number;
  /** "Still there" weight from the last lifespan only: an old confirmation cannot outvote a fresh "cleared". */
  yesRecent: number;
}

export function tally(votes: readonly CountedVote[], now: number, lifespan: number): Tally {
  const t: Tally = { yes: 0, no: 0, yesVoters: 0, noVoters: 0, yesRecent: 0 };
  for (const v of votes) {
    if (v.weight <= 0) continue;
    if (v.kind === 'cleared') {
      t.no += v.weight;
      t.noVoters++;
    } else {
      t.yes += v.weight;
      t.yesVoters++;
      if (!lifespan || now - v.at <= lifespan) t.yesRecent += v.weight;
    }
  }
  return t;
}

export interface Next {
  status: Status;
  expiresAt: number | null;
  closed: boolean;
  verified: boolean;
}

/**
 * The state after a counted vote. `votes` are every counted vote on the report including the new one (one per
 * person; a person who changes their mind replaces their earlier vote). Held, rejected, merged and closed reports
 * never move on votes alone.
 */
export function nextState(r: ReportState, votes: readonly CountedVote[], latest: CountedVote, now: number): Next {
  const same: Next = { status: r.status, expiresAt: r.expiresAt, closed: false, verified: false };
  if (!isLive(r, now)) return same;
  const t = tally(votes, now, lifespanMs(r.category));
  if (r.tier === 'permanent') {
    if (r.status === 'pending' && t.yes >= VERIFY_NEEDED.weight && t.yesVoters >= VERIFY_NEEDED.voters) {
      return { status: 'verified', expiresAt: null, closed: false, verified: true };
    }
    // Only a moderator removes a verified condition from the baseline.
    if (r.status === 'pending' && t.no >= VERIFY_NEEDED.weight && t.noVoters >= VERIFY_NEEDED.voters && t.no > t.yes) {
      return { status: 'cleared', expiresAt: null, closed: true, verified: false };
    }
    return same;
  }
  const needed = r.trustedOrigin || r.status === 'verified' ? CLEAR_NEEDED.trusted : CLEAR_NEEDED.reported;
  if (latest.kind === 'cleared' && t.no >= needed && t.no > t.yesRecent) {
    return { status: 'cleared', expiresAt: r.expiresAt, closed: true, verified: false };
  }
  if (latest.kind === 'cleared') return same;
  const expiresAt = extendedExpiry(r, latest.at);
  const status = r.status === 'unconfirmed' && t.yes >= CONFIRM_NEEDED ? 'open' : r.status;
  return { status, expiresAt, closed: false, verified: false };
}

/**
 * Trust change for the reporter when their report changes state. Trust grows only from other people's
 * confirmations or a moderator (THREAT_MODEL R2); the server caps daily gains.
 */
export function trustDelta(from: Status, to: Status, by: 'community' | 'moderator'): number {
  if (from === to) return 0;
  if (to === 'rejected') return by === 'moderator' ? -5 : 0;
  if (to === 'verified') return by === 'moderator' ? 3 : 2;
  if (from === 'unconfirmed' && to === 'open') return 1;
  return 0;
}

/** A moderator may merge two live reports of the same kind up to this far apart (the automatic merge is 25 m / 15 m). */
export const DUPLICATE_M = 60;

/**
 * "Report this photo" (THREAT_MODEL R12). A flag from an established account (a day old, trust not negative) weighs
 * 1; a flag from a signed-out browser or a brand-new account weighs 0.5. A photo is hidden from the public page once
 * the flags reach FLAG_HIDE_WEIGHT from at least two different flaggers (server/reports/flags.ts), until a moderator keeps it or takes it down. Hiding is the safe direction, so a
 * low bar is fine; it still needs at least two different people.
 */
export const FLAG_HIDE_WEIGHT = 2;
export const FLAG_REASONS = ['person', 'private', 'unrelated', 'offensive'] as const;
export type FlagReason = (typeof FLAG_REASONS)[number];

export function flagWeight(flagger: { trust: number; createdAt: Date | number } | null, now: number): number {
  if (!flagger) return 0.5;
  const created = typeof flagger.createdAt === 'number' ? flagger.createdAt : flagger.createdAt.getTime();
  return now - created < NEW_ACCOUNT_MS || flagger.trust < 0 ? 0.5 : 1;
}

/** What anyone may read about one report, in plain states (the public report page). */
export type PublicState = 'reported' | 'confirmed' | 'checking' | 'ended';

export function publicState(r: Pick<ReportState, 'status' | 'tier' | 'expiresAt'>, now: number): PublicState | null {
  if (r.status === 'held' || r.status === 'rejected') return null;
  if (!isLive(r, now)) return 'ended';
  if (r.tier === 'permanent') return r.status === 'verified' ? 'confirmed' : 'checking';
  return r.status === 'unconfirmed' ? 'reported' : 'confirmed';
}
