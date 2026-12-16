/**
 * Applies db/migrations in one transaction per run, as the Neon owner role.
 *   npm run db:migrate                         # dev branch: DATABASE_URL_UNPOOLED from .env.local
 *   npm run db:migrate -- --url-env NAME       # any branch: the owner string in env var NAME
 * Never prints the connection string.
 */
import { Pool } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-serverless';
import { migrate } from 'drizzle-orm/neon-serverless/migrator';
import { loadLocalEnv, requireUrl } from './env.js';

loadLocalEnv();
const flag = process.argv.indexOf('--url-env');
const urlEnv = flag > -1 ? (process.argv[flag + 1] ?? '') : 'DATABASE_URL_UNPOOLED';
const pool = new Pool({ connectionString: requireUrl(urlEnv) });
try {
  await migrate(drizzle({ client: pool }), { migrationsFolder: './db/migrations' });
  const { rows } = await pool.query<{ n: number }>(
    `select count(*)::int as n from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' and table_name <> 'spatial_ref_sys'`,
  );
  console.log(`Migrations applied (${urlEnv}). Tables in public: ${rows[0]?.n ?? 0}.`);
} finally {
  await pool.end();
}
