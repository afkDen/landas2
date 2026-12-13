import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';

type Db = ReturnType<typeof drizzle>;
let cached: Db | undefined;

/**
 * Lazy Neon client. Nothing connects at import time, so the health check and
 * every static-first feature keep working when the database is unreachable.
 * The app role string is `DATABASE_URL_APP`; `DATABASE_URL` is the fallback until the roles exist.
 */
export function getDb(): Db {
  if (cached) return cached;
  const url = process.env.DATABASE_URL_APP ?? process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL_APP (or DATABASE_URL) is not set');
  cached = drizzle(neon(url));
  return cached;
}
