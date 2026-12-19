import { HAZARDS, type Hazard } from '../../src/reports/rules.js';

/**
 * The console's privacy and repair rules in one place (SPEC AC21; THREAT_MODEL C1, C2, C5). Pure functions: the
 * routes run the SQL, these decide what an officer may see and do.
 */

/** A grid square is shown only when at least this many different people support it (C1). */
export const MIN_PEOPLE = 5;
/** One fixed grid for everyone, about 270 m a side in Metro Manila: 0.0025° from (0, 0). Never chosen by the client. */
export const CELL_DEG = 0.0025;
/** Fixed time bucket: the twelve calendar months before this one, plus this month up to the start of today (C1, C2). */
export const WINDOW_MONTHS = 12;
/** Fixed category list (C1): the six hazard kinds walkers can report. */
export const CATEGORIES: readonly Hazard[] = HAZARDS;

/** One grid square as the database counts it, before any privacy rule runs. */
export type RawCell = {
  x: number;
  y: number;
  /** Different people who reported or confirmed a problem here, above the trust floor. */
  people: number;
  /** The most common problem kind here. */
  top: string;
  /** The barangay (or smallest known area) the square's centre falls in, if known. */
  place: string | null;
};

export type Cell = {
  id: string;
  /** [west, south, east, north] */
  bounds: [number, number, number, number];
  /** Rounded to the nearest 5, never below MIN_PEOPLE (C2). */
  people: number;
  /** 1 = some, 2 = many, 3 = a lot. Fixed cut-offs, so the shade means the same in every area. */
  level: 1 | 2 | 3;
  top: Hazard;
  place: string | null;
};

/** Nearest 5, never below the threshold: an exact small count could single someone out next to another view. */
export function roundPeople(n: number): number {
  return Math.max(MIN_PEOPLE, Math.round(n / 5) * 5);
}

export function levelOf(rounded: number): 1 | 2 | 3 {
  if (rounded >= 30) return 3;
  if (rounded >= 15) return 2;
  return 1;
}

export function cellBounds(x: number, y: number): [number, number, number, number] {
  const r = (v: number) => Math.round(v * 1e6) / 1e6;
  return [r(x * CELL_DEG), r(y * CELL_DEG), r((x + 1) * CELL_DEG), r((y + 1) * CELL_DEG)];
}

/**
 * Applies the threshold after every filter has run (C1). Squares under it are counted, never summed or described
 * (C2): the officer learns only how many squares were held back.
 */
export function publishCells(raw: readonly RawCell[]): { cells: Cell[]; hidden: number } {
  const cells: Cell[] = [];
  let hidden = 0;
  for (const c of raw) {
    if (!(c.people >= MIN_PEOPLE) || !(CATEGORIES as readonly string[]).includes(c.top)) {
      hidden++;
      continue;
    }
    const people = roundPeople(c.people);
    cells.push({ id: `${c.x}:${c.y}`, bounds: cellBounds(c.x, c.y), people, level: levelOf(people), top: c.top as Hazard, place: c.place });
  }
  cells.sort((a, b) => b.people - a.people || a.id.localeCompare(b.id));
  return { cells, hidden };
}

/** Start of the fixed window and the cut-off (start of today in Manila, UTC+8), so one new report can't be watched. */
export function windowFor(now: Date): { since: Date; until: Date } {
  const manila = new Date(now.getTime() + 8 * 3600_000);
  const until = new Date(Date.UTC(manila.getUTCFullYear(), manila.getUTCMonth(), manila.getUTCDate()) - 8 * 3600_000);
  const since = new Date(Date.UTC(manila.getUTCFullYear(), manila.getUTCMonth() - WINDOW_MONTHS, 1) - 8 * 3600_000);
  return { since, until };
}

// ---------------------------------------------------------------------------------------------- repairs

/**
 * Where a verified barrier is in its repair (AC21). Officers move it to "scheduled" and say the work is done; only
 * walkers can make it "resolved", by answering "It's fixed" near it after the work (server/reports/votes.ts).
 *
 * - open: confirmed by walkers, no repair planned yet
 * - scheduled: a repair is planned
 * - checking: the officer said the work is done; walkers are being asked
 * - still_there: after the officer's "done", walkers said it is still there
 * - resolved: walkers confirmed it is fixed
 */
export type Stage = 'open' | 'scheduled' | 'checking' | 'still_there' | 'resolved';
export type RepairAction = 'schedule' | 'done';

export function stageOf(input: {
  reportStatus: string;
  repairStatus: string | null;
  /** "Still there" answers from walkers since the officer's last change. */
  stillThereSince: number;
}): Stage | null {
  const { reportStatus, repairStatus } = input;
  if (repairStatus === 'resolved' || (repairStatus === 'scheduled' && reportStatus === 'cleared')) return 'resolved';
  if (reportStatus === 'rejected' || reportStatus === 'merged' || reportStatus === 'held') return null;
  if (repairStatus === null) return reportStatus === 'verified' ? 'open' : null;
  if (repairStatus !== 'scheduled') return null;
  if (reportStatus === 'pending') return 'checking';
  if (reportStatus === 'verified') return input.stillThereSince > 0 ? 'still_there' : 'scheduled';
  return null;
}

/** The only moves an officer can make. Nothing an officer does reaches "resolved". */
export function canAct(stage: Stage | null, action: RepairAction): boolean {
  if (action === 'schedule') return stage === 'open';
  return stage === 'scheduled' || stage === 'still_there';
}
