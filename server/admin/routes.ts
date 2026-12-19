import { and, eq, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { ROLE_NAMES, roles, sessions, users } from '../../db/schema.js';
import { auditInsert } from '../audit.js';
import { HttpError, json } from '../http/problem.js';
import type { Route } from '../http/router.js';
import { route } from '../http/router.js';
import { LIMITS } from '../ratelimit.js';

const grantBody = z
  .object({
    handle: z.string().regex(/^[a-z0-9_]{3,24}$/),
    role: z.enum(ROLE_NAMES),
    psgcCode: z.string().regex(/^\d{10}$/).nullable(),
  })
  .strict()
  .refine((b) => (b.role === 'admin') === (b.psgcCode === null), { message: 'scope' });

async function findUser(db: Parameters<Route['handler']>[0]['db'], handle: string) {
  const [u] = await db.select({ id: users.id }).from(users).where(and(eq(users.handle, handle), isNull(users.deletedAt)));
  if (!u) throw new HttpError(404, 'not_found');
  return u.id;
}

/**
 * Role grants and revokes (THREAT_MODEL C7): admin only, fresh passkey assertion, never to oneself, audited in
 * the same transaction, and the target's sessions end so their next sign-in gets staff timeouts (id rotation).
 * The first admin is created by `npm run db:bootstrap-admin` with the owner role, never through a web route.
 */
export const adminRoutes: Route[] = [
  route({
    method: 'POST',
    path: '/api/admin/roles',
    policy: { kind: 'role', roles: ['admin'], fresh: true },
    limits: [LIMITS.adminRoles],
    body: grantBody,
    handler: async (ctx) => {
      const actor = ctx.auth!.user.id;
      const target = await findUser(ctx.db, ctx.body.handle);
      if (target === actor) throw new HttpError(403, 'not_allowed');
      const { role, psgcCode } = ctx.body;
      await ctx.db.batch([
        ctx.db.insert(roles).values({ userId: target, role, psgcCode, grantedBy: actor }).onConflictDoNothing(),
        ctx.db.delete(sessions).where(eq(sessions.userId, target)),
        auditInsert(ctx.db, { actorId: actor, role: 'admin', action: 'role.grant', target: `user:${target}`, details: { role, psgcCode } }),
      ]);
      return json({ ok: true }, { status: 201 });
    },
  }),
  route({
    method: 'DELETE',
    path: '/api/admin/roles',
    policy: { kind: 'role', roles: ['admin'], fresh: true },
    limits: [LIMITS.adminRoles],
    body: grantBody,
    handler: async (ctx) => {
      const actor = ctx.auth!.user.id;
      const target = await findUser(ctx.db, ctx.body.handle);
      const { role, psgcCode } = ctx.body;
      const [removed] = await ctx.db.batch([
        ctx.db
          .delete(roles)
          .where(
            and(
              eq(roles.userId, target),
              eq(roles.role, role),
              psgcCode === null ? isNull(roles.psgcCode) : eq(roles.psgcCode, psgcCode),
            ),
          )
          .returning({ id: roles.id }),
        ctx.db.delete(sessions).where(eq(sessions.userId, target)),
        auditInsert(ctx.db, { actorId: actor, role: 'admin', action: 'role.revoke', target: `user:${target}`, details: { role, psgcCode } }),
      ]);
      if (!removed.length) throw new HttpError(404, 'not_found');
      return json({ ok: true });
    },
  }),
  // The admin screen's lists. Staff handles only: walkers never hold a role, so no walker appears here.
  route({
    method: 'GET',
    path: '/api/admin/roles',
    policy: { kind: 'role', roles: ['admin'] },
    limits: [LIMITS.consoleRead],
    handler: async (ctx) => {
      const rows = await ctx.db.execute<{ handle: string; role: string; psgc_code: string | null; area: string | null; demo: boolean | null }>(sql`
        select u.handle, r.role, r.psgc_code, j.name as area, j.is_demo as demo
        from roles r join users u on u.id = r.user_id left join jurisdictions j on j.psgc_code = r.psgc_code
        where u.deleted_at is null order by r.role, u.handle limit 500`);
      return json({
        grants: rows.rows.map((r) => ({ handle: r.handle, role: r.role, psgcCode: r.psgc_code, area: r.area, demo: !!r.demo })),
      });
    },
  }),
  route({
    method: 'GET',
    path: '/api/admin/jurisdictions',
    policy: { kind: 'role', roles: ['admin'] },
    limits: [LIMITS.consoleRead],
    handler: async (ctx) => {
      const q = (ctx.url.searchParams.get('q') ?? '').normalize('NFC').replace(/[%_\\\p{Cc}]/gu, '').trim().slice(0, 60);
      const rows = await ctx.db.execute<{ code: string; name: string; level: string; demo: boolean; mapped: boolean; parent: string | null }>(sql`
        select j.psgc_code as code, j.name, j.level, j.is_demo as demo, j.geom is not null as mapped, p.name as parent
        from jurisdictions j left join jurisdictions p on p.psgc_code = j.parent
        where ${q ? sql`j.name ilike ${'%' + q + '%'}` : sql`j.is_demo or j.parent is null`}
        order by j.is_demo desc, j.name limit 50`);
      return json({ areas: rows.rows });
    },
  }),
  route({
    method: 'GET',
    path: '/api/admin/audit-log',
    policy: { kind: 'role', roles: ['admin'] },
    limits: [LIMITS.consoleRead],
    handler: async (ctx) => {
      const before = ctx.url.searchParams.get('before');
      const beforeId = before && /^\d{1,18}$/.test(before) ? before : null;
      const rows = await ctx.db.execute(sql`select * from audit_log_page(${beforeId}::bigint, 50)`);
      const broken = await ctx.db.execute<{ id: string | null }>(sql`select audit_log_verify() as id`);
      return json({ entries: rows.rows, chainIntact: broken.rows[0]?.id == null });
    },
  }),
];
