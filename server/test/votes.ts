import { rawAs } from './env.js';

/** Sends an answer and says whether it counted. The API never tells: the stored answer does. */
export async function sentVote(reportId: string, userId: string, send: () => Promise<Response>) {
  const stored = async () =>
    (await rawAs('DATABASE_URL_APP')`select created_at::text as at from report_votes where report_id = ${reportId} and user_id = ${userId}`)[0]?.at;
  const before = await stored();
  const res = await send();
  const body = (await res.json()) as { received?: boolean };
  return { status: res.status, ...body, counted: (await stored()) !== before };
}
