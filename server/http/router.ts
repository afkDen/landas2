import type { z } from 'zod';
import type { RoleName } from '../../db/schema.js';
import type { AuthState } from '../auth/sessions.js';
import { isFresh, resolveSession, tokenFrom } from '../auth/sessions.js';
import { allowedOrigins, cronSecret } from '../config.js';
import { ipKey, safeEqual } from '../crypto.js';
import type { Db } from '../db.js';
import { getConsoleDb, getDb } from '../db.js';
import type { Limit } from '../ratelimit.js';
import { LIMITS, hit } from '../ratelimit.js';
import { HttpError, problem } from './problem.js';

/**
 * Every route declares a policy; there is no default (THREAT_MODEL A4). The route-table test fails the build
 * when a route has none, and checks that each non-public route refuses an anonymous request.
 */
export type Policy =
  | { kind: 'public' }
  /** Signed in. `allowRecovery`: also a recovery-code session that has not added a passkey yet. */
  | { kind: 'user'; fresh?: boolean; allowRecovery?: boolean }
  /** Holds one of the roles (any scope; handlers narrow by psgc scope). `fresh`: passkey assertion ≤ 5 min. */
  | { kind: 'role'; roles: RoleName[]; fresh?: boolean }
  /** Scheduled job: `Authorization: Bearer CRON_SECRET`, constant-time compare. */
  | { kind: 'cron' };

export type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';

export type Ctx<B = unknown> = {
  req: Request;
  url: URL;
  params: Record<string, string>;
  body: B;
  db: Db;
  /** The console's read-only connection (console_ro), opened on first use; only console read handlers call it. */
  consoleDb: () => Db;
  ip: string;
  ipKey: string;
  origin: string | null;
  auth: AuthState | null;
  /** Set-Cookie values to add to the response. */
  cookies: string[];
  /** Counts one hit against a limit; throws a 429 when over. */
  limit: (limit: Limit, subject?: string) => Promise<void>;
  /** The request bytes, for routes that declare `raw` (photo uploads). */
  raw?: Uint8Array;
  /** The declared content type of a `raw` body. */
  rawType?: string;
};

export type Route<S extends z.ZodType = z.ZodType> = {
  method: Method;
  path: string;
  policy: Policy;
  /** Checked before the handler runs. */
  limits?: Limit[];
  body?: S;
  /**
   * A binary body instead of JSON (photo uploads): only these content types, at most `maxBytes`. The same Origin
   * check as JSON writes applies; the bytes are read before the handler and never logged.
   */
  raw?: { types: readonly string[]; maxBytes: number };
  handler: (ctx: Ctx<z.infer<S>>) => Promise<Response> | Response;
};

/** Helper that keeps the body type tied to its schema. */
export function route<S extends z.ZodType>(r: Route<S>): Route {
  return r as unknown as Route;
}

const MAX_BODY_BYTES = 16 * 1024;

function match(pattern: string, path: string): Record<string, string> | null {
  const a = pattern.split('/').filter(Boolean);
  const b = path.split('/').filter(Boolean);
  if (a.length !== b.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < a.length; i++) {
    const seg = a[i]!;
    if (seg.startsWith(':')) params[seg.slice(1)] = decodeURIComponent(b[i]!);
    else if (seg !== b[i]) return null;
  }
  return params;
}

/** Client address as Vercel reports it. The local dev server overwrites these headers from the socket. */
export function clientIp(req: Request): string {
  return (
    req.headers.get('x-real-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? '0.0.0.0'
  );
}

function checkPolicy(policy: Policy, auth: AuthState | null, req: Request): void {
  switch (policy.kind) {
    case 'public':
      return;
    case 'cron': {
      const secret = cronSecret();
      const given = req.headers.get('authorization') ?? '';
      if (!secret || !safeEqual(given, `Bearer ${secret}`)) throw new HttpError(401, 'sign_in_needed');
      return;
    }
    case 'user':
    case 'role': {
      if (!auth) throw new HttpError(401, 'sign_in_needed');
      const allowRecovery = policy.kind === 'user' && policy.allowRecovery;
      if (auth.recovery && !allowRecovery) throw new HttpError(403, 'passkey_needed');
      if (policy.kind === 'role' && !auth.grants.some((g) => policy.roles.includes(g.role))) {
        throw new HttpError(403, 'not_allowed');
      }
      if (policy.fresh && !isFresh(auth.reauthAt)) throw new HttpError(403, 'confirm_needed');
      return;
    }
  }
}

export async function dispatch(req: Request, routes: Route[], opts: { db?: Db; consoleDb?: Db } = {}): Promise<Response> {
  const url = new URL(req.url);
  const method = req.method.toUpperCase();
  let found: { route: Route; params: Record<string, string> } | undefined;
  let pathMatched = false;
  for (const r of routes) {
    const params = match(r.path, url.pathname);
    if (!params) continue;
    pathMatched = true;
    if (r.method === method) {
      found = { route: r, params };
      break;
    }
  }
  if (!found) return problem(pathMatched ? 405 : 404, pathMatched ? 'bad_request' : 'not_found');
  const { route: r, params } = found;

  try {
    const credentials = tokenFrom(req);
    const origin = req.headers.get('origin');
    // CSRF (THREAT_MODEL A2): every non-GET request needs an allowed Origin and a JSON body type,
    // unless it carries a bearer token (not an ambient credential) or is a cron call.
    if (method !== 'GET' && r.policy.kind !== 'cron' && !credentials?.bearer) {
      if (!origin || !allowedOrigins().includes(origin)) throw new HttpError(403, 'other_site');
      const type = req.headers.get('content-type') ?? '';
      const expected = r.raw ? r.raw.types : ['application/json'];
      if (!expected.some((t) => type.toLowerCase().startsWith(t))) throw new HttpError(415, 'bad_request');
    }

    let text = '';
    let raw: Uint8Array | undefined;
    let rawType: string | undefined;
    if (method !== 'GET' && r.raw) {
      rawType = (req.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase();
      if (!r.raw.types.includes(rawType)) throw new HttpError(415, 'bad_request');
      const declared = Number(req.headers.get('content-length') ?? 0);
      if (declared > r.raw.maxBytes) throw new HttpError(413, 'bad_request');
      raw = new Uint8Array(await req.arrayBuffer());
      if (raw.byteLength > r.raw.maxBytes) throw new HttpError(413, 'bad_request');
    } else if (method !== 'GET') {
      text = await req.text();
      if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) throw new HttpError(413, 'bad_request');
    }

    // Who is asking, and may they? Checked before the body is parsed, so anonymous callers learn nothing.
    const db = opts.db ?? getDb();
    const ip = clientIp(req);
    const ipk = ipKey(ip);
    const auth = credentials ? await resolveSession(db, credentials.token) : null;
    checkPolicy(r.policy, auth, req);

    let body: unknown = undefined;
    if (method !== 'GET' && r.body && !r.raw) {
      let raw: unknown;
      try {
        raw = text ? JSON.parse(text) : {};
      } catch {
        throw new HttpError(422, 'bad_request');
      }
      const parsed = r.body.safeParse(raw);
      if (!parsed.success) throw new HttpError(422, 'bad_request');
      body = parsed.data;
    }

    const limit = async (l: Limit, subject?: string) => {
      const who = subject ?? (l.by === 'ip' ? ipk : auth?.user.id);
      if (!who) return;
      const res = await hit(db, l, who);
      if (!res.ok) throw new HttpError(429, 'too_many_tries', { 'Retry-After': String(res.retryAfterS) });
    };
    for (const l of r.limits ?? [LIMITS.default]) await limit(l);

    const consoleDb = () => opts.consoleDb ?? getConsoleDb();
    const ctx: Ctx = { req, url, params, body, db, consoleDb, ip, ipKey: ipk, origin, auth, cookies: [], limit, raw, rawType };
    const res = await r.handler(ctx);
    for (const c of ctx.cookies) res.headers.append('Set-Cookie', c);
    return res;
  } catch (err) {
    if (err instanceof HttpError) return problem(err.status, err.code, err.headers);
    // Log the error type and route only: never bodies, cookies or coordinates (A6).
    console.error(`[api] ${method} ${r.path} failed:`, err instanceof Error ? err.name + ': ' + err.message : 'unknown');
    return problem(500, 'server');
  }
}
