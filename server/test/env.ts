import { existsSync } from 'node:fs';
import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import * as schema from '../../db/schema.js';

/**
 * Database tests run against the Neon dev branch when .env.local (or CI env) provides the role strings,
 * and are skipped otherwise. They never print connection strings.
 */
if (!process.env.DATABASE_URL_APP && existsSync('.env.local')) process.loadEnvFile('.env.local');
process.env.AUTH_SECRET ??= 'test-only-auth-secret-0123456789abcdef';
process.env.APP_ORIGINS ??= 'http://localhost:4173';

export const hasDb = !!process.env.DATABASE_URL_APP;
export const hasOwner = hasDb && !!process.env.DATABASE_URL_UNPOOLED;

export function appDb() {
  return drizzle({ client: neon(process.env.DATABASE_URL_APP!), schema });
}
export function rawAs(envName: 'DATABASE_URL_APP' | 'DATABASE_URL_CONSOLE' | 'DATABASE_URL_SNAPSHOT' | 'DATABASE_URL_UNPOOLED') {
  return neon(process.env[envName]!);
}

/** A request as the browser would send it to the local API. */
export function apiRequest(
  method: string,
  path: string,
  opts: { body?: unknown; cookie?: string; origin?: string | null; ip?: string; headers?: Record<string, string> } = {},
): Request {
  const headers: Record<string, string> = { 'x-real-ip': opts.ip ?? `10.${rand()}.${rand()}.${rand()}`, ...opts.headers };
  if (opts.origin !== null) headers.origin = opts.origin ?? 'http://localhost:4173';
  if (method !== 'GET') headers['content-type'] = 'application/json';
  if (opts.cookie) headers.cookie = opts.cookie;
  return new Request(`http://localhost:4173${path}`, {
    method,
    headers,
    body: method === 'GET' ? undefined : JSON.stringify(opts.body ?? {}),
  });
}

function rand() {
  return Math.floor(Math.random() * 250) + 1;
}

/** "name=value" from a Set-Cookie header, for sending back. */
export function cookieFrom(res: Response): string | undefined {
  const set = res.headers.get('set-cookie');
  return set?.split(';')[0];
}
