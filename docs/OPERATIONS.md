# LANDAS operations

How to change, watch and repair the live site. [RELEASE.md](RELEASE.md) says what is finished and how to make a release.

## Before a merge

1. Work on a branch and open a pull request. CI runs lint, types, unit and pipeline tests, the build, four browser
   smoke tests and Lighthouse. A merge to `main` deploys by itself once CI is green on `main`.
2. CI does not run the database tests or the full browser suite. When a change touches `server/`, `db/` or a main
   screen, run `npm run verify` and `npm run test:e2e` on your computer. The tests read `.env.local` and write
   records, so point it at the Neon `dev` branch and never at production. Look for skipped database tests.
3. If the change adds a migration, apply it to `preview` and `production` before the merge.
4. If the change touches `src/app/theme.ts`, `src/app/opening.ts` or `index.html`, run
   `node scripts/check-csp.mjs --fix` after the build. Otherwise the browser blocks the opening script.

## API load check and live smoke

Two checks guard the API functions. They read nothing secret and write no data.

- **Before merge** (CI, `quality` job): `node scripts/check-functions.mjs` compiles every file each `api/` entry
  reaches, one file at a time as Vercel does, and imports each entry with plain Node ESM. It fails when an import
  cannot load, for example a relative import without `.js`. Run it locally the same way; it takes about a second.
- **Before deploy** (Deploy workflow, both jobs): `node scripts/check-functions.mjs --vercel-output` imports every
  Node function in `.vercel/output` exactly as `vercel build` produced it.
- **After the production deploy**: `node scripts/smoke-api.mjs https://landas2.vercel.app` sends six GETs:
  `/api/health` (200), signed-out `/api/me` (401), `/api/weather?cell=145_1209` (200),
  `/api/reports?cell=145_1209` (200), `/api/stations/lrt1-fernando-poe-jr/status` (200) and an unknown station's
  status (the API's own 404). It fails on any 5xx, any other status or a response marked `x-vercel-error`, which
  means the request never reached a function. It retries server errors twice. The only side effect is the
  per-address rate-limit counter. A failed smoke run leaves the new deployment live: roll back as described in
  "Rollback and recovery", then fix forward.
- **Daily scheduled production smoke** ([Smoke workflow](../.github/workflows/smoke.yml)): runs daily at 22:30 UTC
  (06:30 Manila) and on manual dispatch. It runs `scripts/smoke-api.mjs`, verifies the live data host via
  `node scripts/data-check.mjs --url https://afkden.github.io/landas2/`, and runs read-only Chromium checks via
  `node scripts/smoke-prod.mjs https://landas2.vercel.app` across Manila and Cebu map street layers, live
  search, and station status without writes or sign-ups, failing on any 5xx, platform error, or console error.

## Connecting the database to preview and production

Names only; values never go in the repository, chat or logs. The Neon project has three branches that map to
Vercel environments: `production` to Production, `preview` to Preview, `dev` to local work (read only here).
Run from the app root, once per branch (`preview`, then `production`), and again whenever a role must be rotated.

1. Owner strings. `npx neonctl --config-dir .neon connection-string <branch> --project-id <project> --database-name neondb --role-name neondb_owner`
   (add `--pooled` for the pooled host). Redirect each into a temporary env file outside the repository, as
   `OWNER_URL` (direct) and `POOLED_URL` (pooled). Never print them. The Neon login lives in git-ignored `.neon/`.
2. Migrate: `node --env-file=<temp file> node_modules/tsx/dist/cli.mjs db/migrate.ts --url-env OWNER_URL`.
   (The strings contain `&`, so do not `source` the file in a shell; `npm run` is blocked by long Windows paths
   with spaces, so call `tsx` directly. On a normal checkout `npm run db:migrate -- --url-env OWNER_URL` is the same.)
3. Roles and secrets: `db/provision-roles.ts --owner-env OWNER_URL --pooled-env POOLED_URL --out <runtime file outside git>`
   writes `DATABASE_URL_APP`, `DATABASE_URL_CONSOLE`, `DATABASE_URL_SNAPSHOT`, `AUTH_SECRET` and `CRON_SECRET`
   (fresh random values per branch). Add `--rotate` to replace role passwords.
4. Vercel, per environment, value piped on stdin and marked sensitive:
   `npx --yes vercel@69.1.0 env add <NAME> production --sensitive` (Preview: `env add <NAME> preview "" --sensitive`).
   - Production: `DATABASE_URL_APP`, `DATABASE_URL_CONSOLE`, `AUTH_SECRET`, `CRON_SECRET`, `APP_ORIGINS`
     (`https://landas2.vercel.app`).
   - Preview: `DATABASE_URL_APP`, `DATABASE_URL_CONSOLE`, `AUTH_SECRET`, `CRON_SECRET`. No `APP_ORIGINS`:
     `server/config.ts` adds `VERCEL_URL`, `VERCEL_BRANCH_URL` and `VERCEL_PROJECT_PRODUCTION_URL` itself.
   - `DATABASE_URL_SNAPSHOT` is not a Vercel variable (the server never reads it); it belongs to the GitHub Actions
     `production` environment for the snapshot job.
   - Safe walks need more names on both environments. They are listed under "Safe walks (Hatid)" below.
5. Delete the temporary files. Existing `DATABASE_URL`, `DATABASE_URL_UNPOOLED` (owner strings, used by migrations
   only) and `BLOB_READ_WRITE_TOKEN` stay as they are.
6. Redeploy: `gh workflow run deploy.yml --ref main` (the Deploy workflow has `workflow_dispatch`), then
   `gh run watch <id> --exit-status`. Variables only reach deployments created after they were added.
7. Check signed out: `/api/health` 200, `/api/me` 401, `/api/weather?cell=<id>` 200, `/api/reports?cell=<id>` 200,
   `/api/stations/<slug>/status` 200. A 500 with `FUNCTION_INVOCATION_FAILED` means read
   `npx --yes vercel@69.1.0 logs --deployment <url>` before suspecting configuration.

## Database and storage

- Neon `dev`, `preview` and `production` belong to local work, Vercel Preview and Vercel Production. Never copy
  production data into the other two.
- Deploying does not migrate. Migrations are the ordered files in `db/migrations` (0000 to 0012 today). Apply them with
  step 2 of the section above, `preview` first. Running it again must change nothing. To compare, read
  `SELECT hash, created_at FROM drizzle.__drizzle_migrations ORDER BY created_at;` on the branch. Stop if history is
  missing or does not match.
- Write migrations the running version can live with, because the old code keeps serving until the deploy ends.
- The server signs in with the limited roles in `DATABASE_URL_APP` and `DATABASE_URL_CONSOLE`. The owner string is for
  migrations only. The database tests in `npm run verify` check that those roles cannot change tables or edit the audit log.
- Photos use two Blob stores, `BLOB_PRIVATE_READ_WRITE_TOKEN` and `BLOB_READ_WRITE_TOKEN`. Deleting an account removes
  the photos first and the records second. If a photo cannot be removed, the deletion stops with an error, nothing in
  the database changes, and the person can try again.

## Map data

The [data workflow](../.github/workflows/data.yml) builds the map every week and publishes it to GitHub Pages. It does
not depend on the site's deploys. Check a release with
`node scripts/data-check.mjs --url https://afkden.github.io/landas2/`. If a scheduled run fails because the source
server could not be reached, the last good map stays up. Start the workflow again by hand. GitHub Pages stops serving
if the repository becomes private on a free plan, and the site loses its map, so move the files first and change
`VITE_DATA_BASE_URL`.

## Safe walks (Hatid)

Each live share sets its own timer in Vercel Queues (topic `hatid-due`, handled by `api/queues/hatid.ts`). The timer
asks the walker about arrival when the time passes and tells the contact if nobody answers. The
[sweep workflow](../.github/workflows/hatid-sweep.yml) calls `GET /api/cron/hatid` as a second line and deletes shares
that have ended. GitHub often starts it late, so nothing should rely on it for timing. GitHub also turns off scheduled
workflows after 60 days without activity in the repository. Turn it on again from the Actions tab.

Hatid needs `HATID_SIGNING_SECRET` (32 characters or more). Messages also need `VAPID_PUBLIC_KEY` and
`VAPID_PRIVATE_KEY`, with `VAPID_SUBJECT` as an optional contact. Without the pair, sharing works and the app says that
messages are not set up. A new signing secret cuts off every live share. A new VAPID pair drops every saved message
subscription.

## Watching the site

- The [smoke workflow](../.github/workflows/smoke.yml) tests the live site each morning. A failure there is the first
  thing to read.
- Read function errors with `npx --yes vercel@69.1.0 logs --deployment <url>`. Look after every deploy.
- Vercel calls `GET /api/cron/retention` once a day, around 02:00 in Manila. It deletes old photos, votes and shares
  and trims old details. Check it with
  `SELECT at, details FROM audit_log WHERE action = 'retention.daily' ORDER BY at DESC LIMIT 2;`. If a day is missing,
  read the logs before you run it again, because the cleanup may have finished before the log line was written.
- Watch the free limits of Vercel, Neon and Blob in their dashboards.
- Never write coordinates, share links, tokens or personal details in notes, issues or logs.

## Rollback and recovery

1. For a privacy problem, close off the affected part first and follow the steps in
   [the threat model](THREAT_MODEL.md).
2. For a bad release, restore the last good deployment in Vercel, run both live checks, and revert the change on `main`
   so the next deploy does not bring it back. The old code must still fit the current database.
3. For bad map data, publish the last good Pages files again, all of them together with their manifest, and run the data
   check. A Vercel rollback changes neither the map nor the database.
4. For a database problem, prefer a new migration that repairs it. If data is lost, restore into a separate Neon branch,
   bring over what was written and deleted since, and only then switch. Never restore over the live branch, and never
   bring back deleted accounts.
