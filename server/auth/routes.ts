import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';
import type {
  AuthenticationResponseJSON,
  RegistrationResponseJSON,
} from '@simplewebauthn/server';
import { and, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { hatidSessions, passkeys, recoveryCodes, sessions, users } from '../../db/schema.js';
import { RP_NAME, passkeyOrigins, rpIdFor } from '../config.js';
import { hashRecoveryCode, newHandle, newRecoveryCode, randomToken, sha256Hex } from '../crypto.js';
import type { Db } from '../db.js';
import { clearSessionCookie } from '../http/cookies.js';
import { HttpError, json } from '../http/problem.js';
import type { Ctx, Route } from '../http/router.js';
import { route } from '../http/router.js';
import { LIMITS } from '../ratelimit.js';
import { saveChallenge, takeChallenge, takeChallengeByValue } from './challenges.js';
import { type AuthState, createSession, endAllSessions, endSession, isFresh, markFresh } from './sessions.js';

export const RECOVERY_CODE_COUNT = 10;

// WebAuthn JSON from @simplewebauthn/browser. Top level strict; the nested parts are checked by the verifier.
const loose = z.object({}).catchall(z.unknown());
const credentialJson = z
  .object({
    id: z.string().min(1).max(1024),
    rawId: z.string().min(1).max(1024),
    type: z.literal('public-key'),
    response: loose,
    clientExtensionResults: loose,
    authenticatorAttachment: z.enum(['platform', 'cross-platform']).optional(),
  })
  .strict();
const ceremonyBody = z.object({ challengeId: z.uuid(), response: credentialJson }).strict();
const emptyBody = z.object({}).strict();

function rpId(ctx: Ctx): string {
  const id = rpIdFor(ctx.origin);
  if (!id) throw new HttpError(403, 'other_site');
  return id;
}

/** A new passkey is a new way in, so an old open session is not enough. A recovery sign-in exists to add one. */
function requireRecentSignIn(auth: AuthState): void {
  if (!auth.recovery && !isFresh(auth.reauthAt)) throw new HttpError(403, 'confirm_needed');
}

function newCodes(): string[] {
  return Array.from({ length: RECOVERY_CODE_COUNT }, newRecoveryCode);
}

async function userPasskeys(db: Db, userId: string) {
  return db
    .select({ id: passkeys.credentialId, transports: passkeys.transports })
    .from(passkeys)
    .where(eq(passkeys.userId, userId));
}

/** Ends a user's active Hatid shares (THREAT_MODEL H9: "sign out everywhere" and recovery end them too). */
export async function endHatidShares(db: Db, userId: string): Promise<number> {
  const gone = await db.delete(hatidSessions).where(eq(hatidSessions.ownerId, userId)).returning({ id: hatidSessions.id });
  return gone.length;
}

/** Verifies an assertion against the stored passkey and bumps its counter. Returns the owner's id. */
async function verifyAssertion(
  ctx: Ctx,
  challenge: string,
  response: AuthenticationResponseJSON,
  expectUserId?: string,
): Promise<string> {
  const [pk] = await ctx.db.select().from(passkeys).where(eq(passkeys.credentialId, response.id)).limit(1);
  if (!pk || (expectUserId && pk.userId !== expectUserId)) throw new HttpError(401, 'passkey_failed');
  let verified;
  try {
    verified = await verifyAuthenticationResponse({
      response,
      expectedChallenge: challenge,
      expectedOrigin: passkeyOrigins(ctx.origin),
      expectedRPID: rpId(ctx),
      requireUserVerification: true,
      credential: {
        id: pk.credentialId,
        publicKey: pk.publicKey as Uint8Array<ArrayBuffer>,
        counter: pk.counter,
        transports: pk.transports ?? undefined,
      },
    });
  } catch {
    throw new HttpError(401, 'passkey_failed');
  }
  if (!verified.verified) throw new HttpError(401, 'passkey_failed');
  await ctx.db
    .update(passkeys)
    .set({ counter: verified.authenticationInfo.newCounter, lastUsedAt: new Date() })
    .where(eq(passkeys.id, pk.id));
  return pk.userId;
}

async function verifyNewPasskey(ctx: Ctx, challenge: string, response: RegistrationResponseJSON) {
  try {
    const v = await verifyRegistrationResponse({
      response,
      expectedChallenge: challenge,
      expectedOrigin: passkeyOrigins(ctx.origin),
      expectedRPID: rpId(ctx),
      requireUserVerification: true,
    });
    if (!v.verified) throw new HttpError(401, 'passkey_failed');
    return v.registrationInfo;
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(401, 'passkey_failed');
  }
}

function passkeyRow(userId: string, info: Awaited<ReturnType<typeof verifyNewPasskey>>) {
  return {
    userId,
    credentialId: info.credential.id,
    publicKey: info.credential.publicKey,
    counter: info.credential.counter,
    transports: info.credential.transports ?? null,
    deviceType: info.credentialDeviceType,
    backedUp: info.credentialBackedUp,
  };
}

export const authRoutes: Route[] = [
  // ------------------------------------------------------------ make an account
  route({
    method: 'POST',
    path: '/api/auth/register/options',
    policy: { kind: 'public' },
    limits: [LIMITS.register],
    body: emptyBody,
    handler: async (ctx) => {
      const userId = crypto.randomUUID();
      const handle = newHandle();
      const options = await generateRegistrationOptions({
        rpName: RP_NAME,
        rpID: rpId(ctx),
        userName: handle,
        userDisplayName: handle,
        userID: new TextEncoder().encode(userId),
        attestationType: 'none',
        authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
      });
      const challengeId = await saveChallenge(ctx.db, 'register', options.challenge, { data: { userId, handle } });
      return json({ challengeId, options });
    },
  }),
  route({
    method: 'POST',
    path: '/api/auth/register/verify',
    policy: { kind: 'public' },
    limits: [LIMITS.register],
    body: ceremonyBody,
    handler: async (ctx) => {
      const ch = await takeChallenge(ctx.db, ctx.body.challengeId, 'register');
      if (!ch?.data) throw new HttpError(401, 'passkey_failed');
      const { userId, handle } = ch.data as { userId: string; handle: string };
      const info = await verifyNewPasskey(ctx, ch.challenge, ctx.body.response as unknown as RegistrationResponseJSON);
      const codes = newCodes();
      await ctx.db.batch([
        ctx.db.insert(users).values({ id: userId, handle }),
        ctx.db.insert(passkeys).values(passkeyRow(userId, info)),
        ctx.db.insert(recoveryCodes).values(codes.map((c) => ({ userId, codeHash: hashRecoveryCode(c) }))),
      ]);
      const { cookie } = await createSession(ctx.db, userId);
      ctx.cookies.push(cookie);
      return json({ handle, codes }, { status: 201 });
    },
  }),

  // ------------------------------------------------------------ sign in
  route({
    method: 'POST',
    path: '/api/auth/login/options',
    policy: { kind: 'public' },
    limits: [LIMITS.loginIp],
    body: emptyBody,
    handler: async (ctx) => {
      const options = await generateAuthenticationOptions({ rpID: rpId(ctx), userVerification: 'required' });
      const challengeId = await saveChallenge(ctx.db, 'login', options.challenge);
      return json({ challengeId, options });
    },
  }),
  route({
    method: 'POST',
    path: '/api/auth/login/verify',
    policy: { kind: 'public' },
    limits: [LIMITS.loginIp],
    body: ceremonyBody,
    handler: async (ctx) => {
      await ctx.limit(LIMITS.loginCredential, sha256Hex(ctx.body.response.id).slice(0, 32));
      const ch = await takeChallenge(ctx.db, ctx.body.challengeId, 'login');
      if (!ch) throw new HttpError(401, 'passkey_failed');
      const userId = await verifyAssertion(ctx, ch.challenge, ctx.body.response as unknown as AuthenticationResponseJSON);
      const [u] = await ctx.db.select({ handle: users.handle }).from(users).where(eq(users.id, userId));
      const { cookie } = await createSession(ctx.db, userId);
      ctx.cookies.push(cookie);
      return json({ handle: u?.handle });
    },
  }),

  // ------------------------------------------------------------ confirm it's you (fresh assertion)
  route({
    method: 'POST',
    path: '/api/auth/reauth/options',
    policy: { kind: 'user' },
    limits: [LIMITS.reauth],
    body: emptyBody,
    handler: async (ctx) => {
      const allow = await userPasskeys(ctx.db, ctx.auth!.user.id);
      const options = await generateAuthenticationOptions({
        rpID: rpId(ctx),
        userVerification: 'required',
        allowCredentials: allow.map((p) => ({ id: p.id, transports: p.transports ?? undefined })),
      });
      const challengeId = await saveChallenge(ctx.db, 'reauth', options.challenge, { userId: ctx.auth!.user.id });
      return json({ challengeId, options });
    },
  }),
  route({
    method: 'POST',
    path: '/api/auth/reauth/verify',
    policy: { kind: 'user' },
    limits: [LIMITS.reauth],
    body: ceremonyBody,
    handler: async (ctx) => {
      const ch = await takeChallenge(ctx.db, ctx.body.challengeId, 'reauth');
      if (!ch || ch.userId !== ctx.auth!.user.id) throw new HttpError(401, 'passkey_failed');
      await verifyAssertion(ctx, ch.challenge, ctx.body.response as unknown as AuthenticationResponseJSON, ctx.auth!.user.id);
      await markFresh(ctx.db, ctx.auth!.sessionHash);
      return json({ ok: true });
    },
  }),

  // ------------------------------------------------------------ add a passkey (also finishes a recovery sign-in)
  route({
    method: 'POST',
    path: '/api/auth/passkeys/options',
    policy: { kind: 'user', allowRecovery: true },
    limits: [LIMITS.reauth],
    body: emptyBody,
    handler: async (ctx) => {
      requireRecentSignIn(ctx.auth!);
      const user = ctx.auth!.user;
      const existing = await userPasskeys(ctx.db, user.id);
      const options = await generateRegistrationOptions({
        rpName: RP_NAME,
        rpID: rpId(ctx),
        userName: user.handle,
        userDisplayName: user.handle,
        userID: new TextEncoder().encode(user.id),
        attestationType: 'none',
        authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
        excludeCredentials: existing.map((p) => ({ id: p.id, transports: p.transports ?? undefined })),
      });
      const challengeId = await saveChallenge(ctx.db, 'add_passkey', options.challenge, { userId: user.id });
      return json({ challengeId, options });
    },
  }),
  route({
    method: 'POST',
    path: '/api/auth/passkeys/verify',
    policy: { kind: 'user', allowRecovery: true },
    limits: [LIMITS.reauth],
    body: ceremonyBody,
    handler: async (ctx) => {
      const auth = ctx.auth!;
      requireRecentSignIn(auth);
      const ch = await takeChallenge(ctx.db, ctx.body.challengeId, 'add_passkey');
      if (!ch || ch.userId !== auth.user.id) throw new HttpError(401, 'passkey_failed');
      const info = await verifyNewPasskey(ctx, ch.challenge, ctx.body.response as unknown as RegistrationResponseJSON);
      await ctx.db.batch([
        ctx.db.insert(passkeys).values(passkeyRow(auth.user.id, info)),
        ctx.db.update(sessions).set({ recovery: false, reauthAt: new Date() }).where(eq(sessions.idHash, auth.sessionHash)),
      ]);
      return json({ ok: true }, { status: 201 });
    },
  }),

  // ------------------------------------------------------------ recovery codes
  route({
    method: 'POST',
    path: '/api/auth/recovery',
    policy: { kind: 'public' },
    limits: [LIMITS.recoveryIp],
    body: z.object({ code: z.string().min(20).max(64) }).strict(),
    handler: async (ctx) => {
      const [row] = await ctx.db
        .select({ id: recoveryCodes.id, userId: recoveryCodes.userId })
        .from(recoveryCodes)
        .where(and(eq(recoveryCodes.codeHash, hashRecoveryCode(ctx.body.code)), isNull(recoveryCodes.usedAt)))
        .limit(1);
      if (!row) throw new HttpError(401, 'recovery_failed');
      await ctx.limit(LIMITS.recoveryAccount, row.userId);
      // Using a code ends every other session and share, and the new session can only add a passkey.
      await ctx.db.update(recoveryCodes).set({ usedAt: new Date() }).where(eq(recoveryCodes.id, row.id));
      await endAllSessions(ctx.db, row.userId);
      await endHatidShares(ctx.db, row.userId);
      const { cookie } = await createSession(ctx.db, row.userId, { recovery: true });
      ctx.cookies.push(cookie);
      return json({ needsPasskey: true });
    },
  }),
  route({
    method: 'POST',
    path: '/api/auth/recovery-codes',
    policy: { kind: 'user', fresh: true },
    limits: [LIMITS.recoveryCodes],
    body: emptyBody,
    handler: async (ctx) => {
      const userId = ctx.auth!.user.id;
      const codes = newCodes();
      await ctx.db.batch([
        ctx.db.delete(recoveryCodes).where(eq(recoveryCodes.userId, userId)),
        ctx.db.insert(recoveryCodes).values(codes.map((c) => ({ userId, codeHash: hashRecoveryCode(c) }))),
      ]);
      return json({ codes });
    },
  }),

  // ------------------------------------------------------------ sign out
  route({
    method: 'POST',
    path: '/api/auth/logout',
    policy: { kind: 'user', allowRecovery: true },
    body: emptyBody,
    handler: async (ctx) => {
      await endSession(ctx.db, ctx.auth!.sessionHash);
      ctx.cookies.push(clearSessionCookie());
      return json({ ok: true });
    },
  }),
  route({
    method: 'POST',
    path: '/api/auth/logout-all',
    policy: { kind: 'user' },
    body: emptyBody,
    handler: async (ctx) => {
      const userId = ctx.auth!.user.id;
      const ended = await endAllSessions(ctx.db, userId);
      const shares = await endHatidShares(ctx.db, userId);
      ctx.cookies.push(clearSessionCookie());
      return json({ ok: true, sessionsEnded: ended, sharesEnded: shares });
    },
  }),

  // ------------------------------------------------------------ Android: browser tab → App Link → bearer token
  route({
    method: 'POST',
    path: '/api/auth/native/code',
    policy: { kind: 'user' },
    limits: [LIMITS.nativeCode],
    body: emptyBody,
    handler: async (ctx) => {
      const code = randomToken();
      await saveChallenge(ctx.db, 'native', sha256Hex(`native:${code}`), { userId: ctx.auth!.user.id });
      return json({ code });
    },
  }),
  route({
    method: 'POST',
    path: '/api/auth/native/token',
    policy: { kind: 'public' },
    limits: [LIMITS.nativeCode],
    body: z.object({ code: z.string().regex(/^[A-Za-z0-9_-]{43}$/) }).strict(),
    handler: async (ctx) => {
      const ch = await takeChallengeByValue(ctx.db, sha256Hex(`native:${ctx.body.code}`), 'native');
      if (!ch?.userId) throw new HttpError(401, 'sign_in_needed');
      const { token } = await createSession(ctx.db, ch.userId, { kind: 'native' });
      return json({ token });
    },
  }),
];
