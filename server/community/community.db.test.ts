import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, describe, expect, test } from 'vitest';
import { mapathons, roles, users } from '../../db/schema.js';
import { createSession } from '../auth/sessions.js';
import { newHandle } from '../crypto.js';
import { dispatch } from '../http/router.js';
import { communityRoutes as routes } from './routes.js';
import { apiRequest, appDb, hasDb } from '../test/env.js';

/**
 * Mapathons against the real database (SPEC AC18, AC19): who may start one, two people per street, a third person
 * refused, a lost reply replayed, a disagreement decided by a moderator, and the organiser's verified results.
 */
describe.skipIf(!hasDb)('mapathons and street checks (dev database)', () => {
  const db = hasDb ? appDb() : (undefined as never);
  const userIds: string[] = [];
  const mapathonIds: string[] = [];

  afterAll(async () => {
    if (mapathonIds.length) await db.delete(mapathons).where(inArray(mapathons.id, mapathonIds));
    if (userIds.length) await db.delete(users).where(inArray(users.id, userIds));
  });

  type Person = { id: string; cookie: string };
  async function person(role?: 'organiser' | 'moderator'): Promise<Person> {
    const [u] = await db.insert(users).values({ handle: newHandle() }).returning();
    userIds.push(u!.id);
    if (role) await db.insert(roles).values({ userId: u!.id, role });
    return { id: u!.id, cookie: (await createSession(db, u!.id)).cookie.split(';')[0]! };
  }
  const call = (who: Person | null, method: string, path: string, body?: unknown) =>
    dispatch(apiRequest(method, path, { cookie: who?.cookie, body }), routes, { db });

  const lon = 120.98 + Math.random() * 0.01;
  const bbox = [lon, 14.58, lon + 0.008, 14.588];
  const tasks = ['w1001:0-4', 'w1001:4-9', 'w1002:0-3'];

  test('only an organiser starts a mapathon, over a small box with valid street keys', async () => {
    const walker = await person();
    expect((await call(walker, 'POST', '/api/mapathons', { name: 'Ermita walk', bbox, tasks })).status).toBe(403);
    const org = await person('organiser');
    expect((await call(org, 'POST', '/api/mapathons', { name: 'Ermita walk', bbox: [lon, 14.5, lon + 0.1, 14.6], tasks })).status).toBe(422);
    expect((await call(org, 'POST', '/api/mapathons', { name: 'Ermita walk', bbox, tasks: ['node 5'] })).status).toBe(422);
    expect((await call(org, 'POST', '/api/mapathons', { name: 'Ermita walk', bbox, tasks: [tasks[0], tasks[0]] })).status).toBe(422);
  }, 30_000);

  test('two people per street; agreement, disagreement, a moderator decision and the organiser results', async () => {
    const org = await person('organiser');
    const created = await call(org, 'POST', '/api/mapathons', { name: '  Ermita\u202e walk ', bbox, tasks });
    expect(created.status).toBe(201);
    const { id } = (await created.json()) as { id: string };
    mapathonIds.push(id);

    const pub = (await (await call(null, 'GET', `/api/mapathons/${id}`)).json()) as {
      name: string; organiser: boolean; tasks: { id: string; key: string; status: string }[];
    };
    expect(pub.name).toBe('Ermita walk'); // bidi override and extra spaces removed
    expect(pub.organiser).toBe(false);
    expect(pub.tasks.map((t) => [t.key, t.status])).toEqual(tasks.map((k) => [k, 'open']));
    const [t1, t2] = pub.tasks;

    const [a, b, c] = [await person(), await person(), await person()];
    const send = (who: Person, task: string, answers: object, clientId = randomUUID()) =>
      call(who, 'POST', '/api/audits', { client_id: clientId, task_id: task, answers });

    expect((await call(null, 'POST', '/api/audits', { client_id: randomUUID(), task_id: t1!.id, answers: { lighting: 'lit' } })).status).toBe(401);
    expect((await send(a, t1!.id, { lighting: 'bright' })).status).toBe(422);

    // Street 1: both agree. A replay after a lost reply is the same check; a second, different check is refused.
    const cid = randomUUID();
    expect((await send(a, t1!.id, { sidewalk: 'none', lighting: 'dark' }, cid)).status).toBe(201);
    expect((await send(a, t1!.id, { sidewalk: 'none', lighting: 'dark' }, cid)).status).toBe(200);
    expect((await send(a, t1!.id, { sidewalk: 'both' })).status).toBe(409);
    const second = await send(b, t1!.id, { sidewalk: 'none', lighting: 'dark', curbs: 'unsure' });
    expect(await second.json()).toMatchObject({ status: 'agreed' });
    expect((await send(c, t1!.id, { sidewalk: 'none' })).status).toBe(409); // two people already checked it

    // Street 2: they disagree, so it waits for a moderator.
    await send(a, t2!.id, { sidewalk: 'both', lighting: 'lit' });
    expect(await (await send(b, t2!.id, { sidewalk: 'none', lighting: 'lit' })).json()).toMatchObject({ status: 'disputed' });

    const walkerView = (await (await call(a, 'GET', '/api/mapathons/' + id)).json()) as { tasks: { mine: boolean }[] };
    expect(walkerView.tasks.map((t) => t.mine)).toEqual([true, true, false]);
    expect((await call(a, 'GET', '/api/moderation/audits')).status).toBe(403);
    expect((await call(c, 'GET', `/api/mapathons/${id}/results`)).status).toBe(403);

    const mod = await person('moderator');
    const queue = (await (await call(mod, 'GET', '/api/moderation/audits')).json()) as {
      items: { taskId: string; conflicts: { question: string; first: string; second: string }[] }[];
    };
    const item = queue.items.find((i) => i.taskId === t2!.id)!;
    expect(item.conflicts).toEqual([{ question: 'sidewalk', first: 'both', second: 'none' }]);
    expect(JSON.stringify(queue)).not.toContain(a.id);
    expect((await call(mod, 'POST', `/api/moderation/audits/${t2!.id}`, { answers: { sidewalk: 'one_side' } })).status).toBe(422);
    expect((await call(mod, 'POST', `/api/moderation/audits/${t2!.id}`, { answers: { sidewalk: 'both' } })).status).toBe(200);
    expect((await call(mod, 'POST', `/api/moderation/audits/${t2!.id}`, { answers: { sidewalk: 'none' } })).status).toBe(409);

    // Another organiser cannot read these results; the owner gets verified answers only.
    const other = await person('organiser');
    expect((await call(other, 'GET', `/api/mapathons/${id}/results`)).status).toBe(404);
    const results = (await (await call(org, 'GET', `/api/mapathons/${id}/results`)).json()) as {
      tasks: { key: string; status: string; answers: object }[];
    };
    expect(results.tasks).toEqual([
      { key: 'w1001:0-4', status: 'agreed', answers: { sidewalk: 'none', lighting: 'dark' } },
      { key: 'w1001:4-9', status: 'resolved', answers: { sidewalk: 'both', lighting: 'lit' } },
      { key: 'w1002:0-3', status: 'open', answers: {} },
    ]);
    const owner = (await (await call(org, 'GET', '/api/mapathons/' + id)).json()) as { organiser: boolean };
    expect(owner.organiser).toBe(true);

    // A finished mapathon takes no more checks.
    await db.update(mapathons).set({ endsAt: new Date(Date.now() - 1000) }).where(eq(mapathons.id, id));
    expect((await send(c, pub.tasks[2]!.id, { lighting: 'lit' })).status).toBe(409);
  }, 60_000);
});
