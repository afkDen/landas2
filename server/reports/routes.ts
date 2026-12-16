import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { parseCell, PH_BOX } from '../../src/modes/grid.js';
import type { AuthState } from '../auth/sessions.js';
import { sha256Hex } from '../crypto.js';
import type { Db } from '../db.js';
import { HttpError, json } from '../http/problem.js';
import { route } from '../http/router.js';
import { activeFloods } from '../weather/data.js';

const pin = z.strictObject({
  client_id: z.uuid(),
  kind: z.literal('quick_pin'),
  hazard: z.enum(['blocked_sidewalk', 'broken_surface', 'no_curb_ramp', 'flooding', 'construction', 'light_out']),
  lon: z.number().min(PH_BOX.west).max(PH_BOX.east),
  lat: z.number().min(PH_BOX.south).max(PH_BOX.north),
  created_at: z.iso.datetime({ precision: 3 }),
});

const hours = { flooding: 3, blocked_sidewalk: 6, construction: 72, light_out: 24 };
const day = 86_400_000;
const publisher = (id: string) => sha256Hex('outbox:' + id);

export async function submit(db: Db, user: AuthState['user'], body: z.infer<typeof pin>, now = Date.now()) {
  const { hazard, lon, lat, client_id } = body;
  const observed = Date.parse(body.created_at);
  if (!Number.isFinite(observed) || observed > now + 300_000) throw new HttpError(422, 'bad_request');
  const permanent = hazard === 'broken_surface' || hazard === 'no_curb_ramp';
  const deadline = observed + (permanent ? 30 * day : hours[hazard] * 3_600_000);
  const key = sha256Hex(user.id + ':' + client_id.toLowerCase());
  const hash = sha256Hex(JSON.stringify([key, hazard, lon, lat, observed]));
  const young = now - user.createdAt.getTime() < day;
  const trusted = !young && user.trust > 0;
  const x = Math.floor(lon * 100), y = Math.floor(lat * 100);
  // Neon HTTP batches commit together. Take locks in a fixed order, then count on a
  // fresh READ COMMITTED snapshot so simultaneous tabs cannot spend the same slot.
  const [, , result] = await db.batch([
    db.execute(sql`select pg_advisory_xact_lock(1, hashtext(${user.id}))`),
    db.execute(sql`select pg_advisory_xact_lock(2, ${x * 10000 + y}::int)`),
    db.execute<{ outcome: string }>(sql`
      with prior as (
        select submission_hash from reports where submission_key = ${key} and reporter_id = ${user.id}
      ), usage_counts as (
        select count(*) as daily, count(*) filter (where created_at > now() - interval '10 minutes') as recent
        from reports where reporter_id = ${user.id} and created_at > now() - interval '24 hours'
      ), decision as (
        select case
          when exists (select from prior where submission_hash = ${hash}) then 'replayed'
          when exists (select from prior) then 'conflict'
          when ${new Date(deadline).toISOString()}::timestamptz <= statement_timestamp() then 'expired'
          when daily >= ${young ? 5 : 20} then 'daily'
          when recent >= 5 then 'busy'
          when ${trusted}::boolean then ${permanent ? 'pending' : 'open'}::text
          when (select count(*) from reports where created_at > now() - interval '10 minutes'
            and status in ('unconfirmed','held')
            and geom && st_makeenvelope(${x / 100}, ${y / 100}, ${(x + 1) / 100}, ${(y + 1) / 100}, 4326)) >= 10 then 'held'
          else 'unconfirmed' end as outcome
        from usage_counts
      ), saved as (
        insert into reports (submission_key, submission_hash, reporter_id, category, tier, status, geom, expires_at)
        select ${key}, ${hash}, ${user.id}, ${hazard}, ${permanent ? 'permanent' : 'temporary'},
          outcome, st_setsrid(st_makepoint(${lon}, ${lat}),4326), ${permanent ? null : new Date(deadline).toISOString()}::timestamptz
        from decision where outcome in ('held','pending','open','unconfirmed')
        returning id
      )
      select case when exists (select from saved) then 'created' else outcome end as outcome from decision`),
  ]);
  const outcome = result.rows[0]?.outcome;
  if (outcome === 'expired') throw new HttpError(422, 'bad_request');
  if (outcome === 'conflict') throw new HttpError(409, 'bad_request');
  if (outcome === 'daily' || outcome === 'busy') {
    throw new HttpError(429, 'too_many_tries', { 'Retry-After': outcome === 'daily' ? '86400' : '600' });
  }
  if (outcome !== 'created' && outcome !== 'replayed') throw new HttpError(503, 'server');
  return json({ client_id, stored: true }, { status: outcome === 'created' ? 201 : 200 });
}

export const reportRoutes = [
  route({
    method: 'GET', path: '/api/reports/publisher', policy: { kind: 'user' },
    handler: ({ auth }) => json({ publisher: publisher(auth!.user.id) }),
  }),
  route({
    method: 'POST', path: '/api/reports', policy: { kind: 'user' }, body: pin,
    handler: async ({ db, req, auth, body }) => {
      const expected = req.headers.get('x-report-publisher');
      // Older clients auto-posted every draft on sign-in. Require the new account binding.
      if (expected !== publisher(auth!.user.id)) throw new HttpError(403, 'not_allowed');
      try {
        return await submit(db, auth!.user, body);
      } catch (error) {
        // Drizzle errors can include the SQL parameters, including a private location.
        throw error instanceof HttpError ? error : new HttpError(503, 'server');
      }
    },
  }),
  route({
    method: 'GET', path: '/api/reports', policy: { kind: 'public' },
    handler: async ({ db, url }) => {
      const cell = parseCell(url.searchParams.get('cell'));
      if (!cell) throw new HttpError(422, 'bad_request');
      return json({ cell: cell.id, floods: await activeFloods(db, cell) });
    },
  }),
];
