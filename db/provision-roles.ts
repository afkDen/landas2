/**
 * Gives the runtime roles (app_rw, console_ro, snapshot_ro) a login and a fresh random password on one Neon
 * branch, and writes one connection string per role into an env file. Run after `db:migrate` (which creates
 * the roles). Nothing secret is printed: only variable NAMES appear on stdout.
 *
 *   npm run db:roles                                   # dev branch → .env.local
 *   npm run db:roles -- --owner-env OWNER_URL --pooled-env POOLED_URL --out ../preview.env.local
 *   add --rotate to replace passwords that already exist in the output file
 *
 * Also adds AUTH_SECRET and CRON_SECRET to the output file when they are missing.
 */
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { neon } from '@neondatabase/serverless';
import { loadLocalEnv, requireUrl } from './env.js';

const ROLES = [
  { role: 'app_rw', envName: 'DATABASE_URL_APP', pooled: true },
  { role: 'console_ro', envName: 'DATABASE_URL_CONSOLE', pooled: true },
  { role: 'snapshot_ro', envName: 'DATABASE_URL_SNAPSHOT', pooled: false },
] as const;

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(name);
  return i > -1 ? (process.argv[i + 1] ?? fallback) : fallback;
}

/** Replaces or appends KEY=value lines; keeps every other line (including managed blocks) as it is. */
export function upsertEnvLines(text: string, entries: Record<string, string>, heading: string): string {
  const lines = text.split(/\r?\n/);
  const pending = new Map(Object.entries(entries));
  const out = lines.map((line) => {
    const key = /^([A-Z0-9_]+)=/.exec(line)?.[1];
    if (key && pending.has(key)) {
      const value = pending.get(key) as string;
      pending.delete(key);
      return `${key}=${value}`;
    }
    return line;
  });
  if (pending.size) {
    while (out.length && out[out.length - 1] === '') out.pop();
    out.push('', heading);
    for (const [k, v] of pending) out.push(`${k}=${v}`);
  }
  return out.join('\n').replace(/\n*$/, '\n');
}

function hasKey(text: string, key: string): boolean {
  return new RegExp(`^${key}=.+`, 'm').test(text);
}

async function main() {
  loadLocalEnv();
  const ownerEnv = arg('--owner-env', 'DATABASE_URL_UNPOOLED');
  const pooledEnv = arg('--pooled-env', 'DATABASE_URL');
  const outFile = arg('--out', '.env.local');
  const rotate = process.argv.includes('--rotate');

  const ownerUrl = new URL(requireUrl(ownerEnv));
  const pooledUrl = new URL(requireUrl(pooledEnv));
  const sql = neon(ownerUrl.toString());
  const current = existsSync(outFile) ? readFileSync(outFile, 'utf8') : '';
  const updates: Record<string, string> = {};

  for (const { role, envName, pooled } of ROLES) {
    if (!rotate && hasKey(current, envName)) {
      console.log(`${envName}: kept (use --rotate to replace)`);
      continue;
    }
    const exists = await sql`select 1 from pg_roles where rolname = ${role}`;
    if (!exists.length) throw new Error(`Role ${role} does not exist. Run db:migrate first.`);
    // base64url has no quote characters, so the literal is safe; Postgres cannot bind a password parameter.
    const password = randomBytes(32).toString('base64url');
    await sql.query(`ALTER ROLE ${role} WITH LOGIN PASSWORD '${password}' CONNECTION LIMIT 50`);
    const url = new URL((pooled ? pooledUrl : ownerUrl).toString());
    url.username = role;
    url.password = password;
    updates[envName] = url.toString();
    console.log(`${envName}: written to ${outFile}`);
  }
  for (const secret of ['AUTH_SECRET', 'CRON_SECRET']) {
    if (!hasKey(current, secret)) {
      updates[secret] = randomBytes(32).toString('base64url');
      console.log(`${secret}: generated into ${outFile}`);
    }
  }
  if (Object.keys(updates).length) {
    writeFileSync(outFile, upsertEnvLines(current, updates, '# account runtime roles and server secrets (npm run db:roles)'));
  }
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('db/provision-roles.ts')) {
  await main();
}
