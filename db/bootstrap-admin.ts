/**
 * Makes an existing account the first admin (THREAT_MODEL C7: never through a web route).
 * Runs with the owner role; the person must already have made an account in the app.
 *   npm run db:bootstrap-admin -- walker_k7q2m9                 # dev branch
 *   npm run db:bootstrap-admin -- walker_k7q2m9 --url-env NAME  # another branch
 * Writes the grant to the audit log.
 */
import { neon } from '@neondatabase/serverless';
import { loadLocalEnv, requireUrl } from './env.js';

loadLocalEnv();
const handle = process.argv[2] ?? '';
if (!/^[a-z0-9_]{3,24}$/.test(handle)) throw new Error('Usage: db:bootstrap-admin -- <handle>');
const flag = process.argv.indexOf('--url-env');
const sql = neon(requireUrl(flag > -1 ? (process.argv[flag + 1] ?? '') : 'DATABASE_URL_UNPOOLED'));

const [user] = await sql`select id from users where handle = ${handle} and deleted_at is null`;
if (!user) throw new Error(`No account with the handle ${handle}`);
await sql.transaction([
  sql`insert into roles (user_id, role, psgc_code) values (${user.id}, 'admin', null) on conflict do nothing`,
  sql`delete from sessions where user_id = ${user.id}`,
  sql`insert into audit_log (actor_id, role, action, target, details)
      values (null, 'owner', 'role.bootstrap_admin', ${'user:' + user.id}, '{"via":"cli"}')`,
]);
console.log(`${handle} is now an admin. They must sign in again.`);
