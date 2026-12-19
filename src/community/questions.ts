/**
 * The guided street check (SPEC AC18): seven questions, asked one at a time. Shared by the browser (the checklist),
 * the server (answer validation, disagreement detection) and the export (src/community/export.ts).
 * Words live in messages/*.json (community_q_*); this file only holds ids and what each answer means.
 */

export const QUESTION_IDS = ['sidewalk', 'surface', 'curbs', 'ramps', 'crossings', 'lighting', 'obstacles'] as const;
export type QuestionId = (typeof QUESTION_IDS)[number];

/** Every question ends with "unsure": a volunteer is never pushed to guess. */
export const OPTIONS = {
  sidewalk: ['both', 'one_side', 'none', 'unsure'],
  surface: ['smooth', 'rough', 'loose', 'unsure'],
  curbs: ['ramped', 'high', 'no_curbs', 'unsure'],
  ramps: ['no_steps', 'ramp', 'no_ramp', 'unsure'],
  crossings: ['signal', 'marked', 'none', 'unsure'],
  lighting: ['lit', 'some', 'dark', 'unsure'],
  obstacles: ['none', 'fixed', 'moving', 'unsure'],
} as const satisfies Record<QuestionId, readonly string[]>;

/** The answer that means "I'm not sure": never verified, never exported. */
export const UNSURE = 'unsure';

export type Answer<Q extends QuestionId = QuestionId> = (typeof OPTIONS)[Q][number];
export type Answers = Partial<{ [Q in QuestionId]: Answer<Q> }>;

/** Graph edge kinds that are themselves a walkway: asking "is there a sidewalk?" makes no sense there. */
export const WALKWAY_KINDS: ReadonlySet<number> = new Set([1, 2, 4, 5]);

/** The questions for one street. Walkways skip the sidewalk question. */
export function questionsFor(kind: number): QuestionId[] {
  return QUESTION_IDS.filter((q) => q !== 'sidewalk' || !WALKWAY_KINDS.has(kind));
}

/** True when `value` is a known answer to question `q`. */
export function isAnswer(q: string, value: unknown): boolean {
  return (QUESTION_IDS as readonly string[]).includes(q) && (OPTIONS[q as QuestionId] as readonly unknown[]).includes(value);
}

/** Keeps only known question ids with known answers (anything else is dropped, never trusted). */
export function cleanAnswers(raw: unknown): Answers {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [q, v] of Object.entries(raw)) if (isAnswer(q, v)) out[q] = v as string;
  return out as Answers;
}
