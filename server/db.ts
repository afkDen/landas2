import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import * as schema from '../db/schema.js';

export type Db = ReturnType<typeof makeDb>;
let cached: Db | undefined;

function makeDb(url: string) {
  return drizzle({ client: neon(url), schema });
}

/**
 * Lazy Neon client for the API, connected as the `app_rw` role (`DATABASE_URL_APP`).
 * Nothing connects at import time, so the health check and every static-first feature keep working when the
 * database is unreachable. There is deliberately no fallback to `DATABASE_URL`: that string is the Neon owner
 * role, and using it at runtime would make every grant decorative (ARCHITECTURE §11.8).
 */
export function getDb(): Db {
  if (cached) return cached;
  const url = process.env.DATABASE_URL_APP;
  if (!url) throw new Error('DATABASE_URL_APP is not set');
  cached = makeDb(url);
  return cached;
}
