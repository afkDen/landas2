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
import { applyChanges, giveConsent, syncRequest, syncStatus, turnOff } from './sync.js';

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
  // Backup of needs and saved places (SPEC AC5). Off until the person says yes on the backup screen; never by sign-in.
  route({
    method: 'GET',
    path: '/api/me/sync',
    policy: { kind: 'user' },
    limits: [LIMITS.sync],
    handler: async (ctx) => {
      const s = await syncStatus(ctx.db, ctx.auth!.user.id);
      return json({ on: s.on, handle: ctx.auth!.user.handle });
    },
  }),
  route({
    method: 'POST',
    path: '/api/me/sync/consent',
    policy: { kind: 'user' },
    limits: [LIMITS.sync],
    body: z.strictObject({ version: z.string().max(20), handle: z.string().max(24) }),
    handler: async (ctx) => {
      if (ctx.body.handle !== ctx.auth!.user.handle) throw new HttpError(409, 'other_account');
      const s = await giveConsent(ctx.db, ctx.auth!.user.id, ctx.body.version);
      return json({ on: s.on });
    },
  }),
  route({
    method: 'POST',
    path: '/api/me/sync',
    policy: { kind: 'user' },
    limits: [LIMITS.sync],
    body: syncRequest,
    handler: async (ctx) => {
      if (ctx.body.handle !== ctx.auth!.user.handle) throw new HttpError(409, 'other_account');
      return json(await applyChanges(ctx.db, ctx.auth!.user.id, ctx.body.changes));
    },
  }),
  route({
    method: 'DELETE',
    path: '/api/me/sync',
    policy: { kind: 'user' },
    body: z.strictObject({}),
    handler: async (ctx) => json({ on: false, ...(await turnOff(ctx.db, ctx.auth!.user.id)) }),
  }),
];
