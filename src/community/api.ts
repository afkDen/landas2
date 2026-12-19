/** Calls to the mapathon API (server/community/routes.ts). */
import { api } from '../account/api';
import type { TaskStatus } from './agree';
import type { Answers, QuestionId } from './questions';
import type { BBox } from './split';

export type Counts = { total: number; open: number; one: number; agreed: number; disputed: number; resolved: number };
export type MapathonSummary = { id: string; name: string; bbox: BBox; endsAt: string | null; counts: Counts };
export type TaskRow = { id: string; key: string; status: TaskStatus; mine: boolean };
export type Mapathon = {
  id: string; name: string; bbox: BBox; endsAt: string | null; ended: boolean; organiser: boolean; signedIn: boolean;
  tasks: TaskRow[];
};
export type Results = { name: string; bbox: BBox; tasks: Array<{ key: string; status: TaskStatus; answers: Answers }> };
export type Disputed = {
  taskId: string; key: string; mapathonId: string; mapathon: string; bbox: BBox;
  conflicts: Array<{ question: QuestionId; first: string; second: string }>;
};

export const listMapathons = () => api<{ mapathons: MapathonSummary[] }>('GET', '/api/mapathons').then((r) => r.mapathons);
export const getMapathon = (id: string) => api<Mapathon>('GET', `/api/mapathons/${encodeURIComponent(id)}`);
export const getResults = (id: string) => api<Results>('GET', `/api/mapathons/${encodeURIComponent(id)}/results`);
export const createMapathon = (body: { name: string; bbox: BBox; ends_at: string; tasks: string[] }) =>
  api<{ id: string }>('POST', '/api/mapathons', body);
export const listDisputed = () => api<{ items: Disputed[] }>('GET', '/api/moderation/audits').then((r) => r.items);
export const decide = (taskId: string, answers: Answers) =>
  api<{ ok: true }>('POST', `/api/moderation/audits/${encodeURIComponent(taskId)}`, { answers });

/** The street a volunteer should check next: one waiting for a second person first (so pairs finish), then a new one. */
export function nextTask(tasks: TaskRow[]): TaskRow | null {
  const free = tasks.filter((t) => !t.mine);
  return free.find((t) => t.status === 'one') ?? free.find((t) => t.status === 'open') ?? null;
}

export function leftToCheck(counts: Pick<Counts, 'open' | 'one'>): number {
  return counts.open + counts.one;
}

export function countsOf(tasks: TaskRow[]): Counts {
  const c: Counts = { total: tasks.length, open: 0, one: 0, agreed: 0, disputed: 0, resolved: 0 };
  for (const t of tasks) c[t.status]++;
  return c;
}
