import { del } from '@vercel/blob';
import { and, count, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { passkeys, recoveryCodes } from '../../db/schema.js';
import { clearSessionCookie } from '../http/cookies.js';
import { HttpError, json } from '../http/problem.js';
import type { Route } from '../http/router.js';
import { route } from '../http/router.js';
import { LIMITS } from '../ratelimit.js';
import type { BlobDeleter } from './data.js';
import { deleteAccount, exportAccount } from './data.js';

/** Deletes Blob objects in both stores; skipped when no token is configured (local dev, tests). */
const blobDeleter: BlobDeleter = async (refs) => {
  const publicToken = process.env.BLOB_READ_WRITE_TOKEN;
  const privateToken = process.env.BLOB_PRIVATE_TOKEN;
  const urls = refs.filter((r) => r.startsWith('https://'));
  const keys = refs.filter((r) => !r.startsWith('https://'));
  if (urls.length && publicToken) await del(urls, { token: publicToken });
  if (keys.length && privateToken) await del(keys, { token: privateToken });
};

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
      const summary = await deleteAccount(ctx.db, ctx.auth!.user.id, blobDeleter);
      ctx.cookies.push(clearSessionCookie());
      return json(summary);
    },
  }),
];
