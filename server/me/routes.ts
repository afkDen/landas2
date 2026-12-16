import { and, count, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { passkeys, recoveryCodes } from '../../db/schema.js';
import { clearSessionCookie } from '../http/cookies.js';
import { HttpError, json } from '../http/problem.js';
import type { Route } from '../http/router.js';
import { route } from '../http/router.js';
import { deletePhotoBlobs } from '../photos/blobs.js';
import { LIMITS } from '../ratelimit.js';
import { deleteAccount, exportAccount } from './data.js';

export const meRoutes: Route[] = [
  route({
    method: 'GET',
    path: '/api/me',
    policy: { kind: 'user', allowRecovery: true },
    handler: async (ctx) => {
      const auth = ctx.auth!;
      const [codes] = await ctx.db
        .select({ n: count() })
        .from(recoveryCodes)
        .where(and(eq(recoveryCodes.userId, auth.user.id), isNull(recoveryCodes.usedAt)));
      const [keys] = await ctx.db.select({ n: count() }).from(passkeys).where(eq(passkeys.userId, auth.user.id));
      return json({
        handle: auth.user.handle,
        needsPasskey: auth.recovery,
        recoveryCodesLeft: codes?.n ?? 0,
        passkeys: keys?.n ?? 0,
        roles: auth.grants,
      });
    },
  }),
  route({
    method: 'GET',
    path: '/api/me/export',
    policy: { kind: 'user', fresh: true },
    limits: [LIMITS.export],
    handler: async (ctx) => {
      const data = await exportAccount(ctx.db, ctx.auth!.user.id);
      if (!data) throw new HttpError(404, 'not_found');
      return json(data, {
        headers: { 'Content-Disposition': 'attachment; filename="landas-my-data.json"' },
      });
    },
  }),
  route({
    method: 'DELETE',
    path: '/api/me',
    policy: { kind: 'user', fresh: true },
    body: z.object({}).strict(),
    handler: async (ctx) => {
      const summary = await deleteAccount(ctx.db, ctx.auth!.user.id, deletePhotoBlobs);
      ctx.cookies.push(clearSessionCookie());
      return json(summary);
    },
  }),
];
