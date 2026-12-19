/**
 * Two people check every street (SPEC AC18). This decides what their answers mean together, on the server when the
 * second check arrives and in the export:
 * - both gave the same answer: it is verified;
 * - one was unsure: that question stays unverified, and nobody needs to decide;
 * - they gave different answers: the street goes to a moderator, who picks one answer or leaves it unverified.
 */
import { QUESTION_IDS, type Answers, type QuestionId } from './questions.js';

/** open: nobody yet; one: waiting for a second person; agreed / resolved: done; disputed: waiting for a moderator. */
export const TASK_STATUSES = ['open', 'one', 'agreed', 'disputed', 'resolved'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export const DONE: ReadonlySet<TaskStatus> = new Set(['agreed', 'resolved']);

export interface Comparison {
  /** Questions where two definite answers differ. */
  conflicts: QuestionId[];
  /** Questions both people answered the same way (unsure excluded). */
  agreed: Answers;
}

export function compare(a: Answers, b: Answers): Comparison {
  const conflicts: QuestionId[] = [];
  const agreed: Record<string, string> = {};
  for (const q of QUESTION_IDS) {
    const x = a[q];
    const y = b[q];
    if (!x || !y || x === 'unsure' || y === 'unsure') continue;
    if (x === y) agreed[q] = x;
    else conflicts.push(q);
  }
  return { conflicts, agreed: agreed as Answers };
}

/** The status a street has after `checks` (volunteer answers, oldest first). Only the first two count. */
export function statusAfter(checks: Answers[], decided = false): TaskStatus {
  if (decided) return 'resolved';
  if (checks.length === 0) return 'open';
  if (checks.length === 1) return 'one';
  return compare(checks[0]!, checks[1]!).conflicts.length ? 'disputed' : 'agreed';
}

/**
 * The verified answers for a street: what both people agreed on, plus the moderator's choice for each question they
 * disagreed on. A moderator may only pick one of the two answers given, or "unsure" to leave it unverified.
 */
export function finalAnswers(checks: Answers[], decision?: Answers): Answers {
  if (checks.length < 2) return {};
  const { agreed, conflicts } = compare(checks[0]!, checks[1]!);
  const out: Record<string, string> = { ...agreed };
  if (decision) {
    for (const q of conflicts) {
      const pick = decision[q];
      if (pick && pick !== 'unsure' && (pick === checks[0]![q] || pick === checks[1]![q])) out[q] = pick;
    }
  }
  return out as Answers;
}

/** True when a moderator's decision answers exactly the disputed questions with one of the two given answers. */
export function decisionFits(checks: Answers[], decision: Answers): boolean {
  if (checks.length < 2) return false;
  const { conflicts } = compare(checks[0]!, checks[1]!);
  if (!conflicts.length) return false;
  const keys = Object.keys(decision);
  if (keys.length !== conflicts.length || !keys.every((k) => conflicts.includes(k as QuestionId))) return false;
  return conflicts.every((q) => {
    const pick = decision[q];
    return pick === 'unsure' || pick === checks[0]![q] || pick === checks[1]![q];
  });
}
