# LANDAS operations

**Release on hold.** [Release evidence](RELEASE.md) is incomplete. Require the quality and security reviews
(`docs/QUALITY.md` and `docs/SECURITY_REVIEW.md`), resolution of blocking findings and evidence for every
[SPEC](../SPEC.md) criterion before launch. The schedule added after the release review is local configuration.
No hosted run, database state, credential validity or successful deployment is established by this document.

## Before a push or promotion

1. Record the candidate SHA, last healthy deployment ID, data manifest version and checksums, database
   migration head and verified restore window. A push to main can publish automatically. Keep the candidate
   off main until all gates pass. Require protected main and production approvals before public access.
   The current deploy job has no production environment gate. Manual dispatch on main skips the CI condition.
2. In an isolated Node 22 checkout run `npm ci`, `npm run verify`, `npm run build`, `node scripts/check-csp.mjs`,
   `npm run pipeline:test`, `npm run test:e2e` and `npm run lhci`. Check DB test skips explicitly.
   Tests can load `.env.local` and write records. Use only a disposable seeded database and isolated storage.
   Require [CI](../.github/workflows/ci.yml) including Impeccable and Lighthouse scores of at least 90 performance,
   95 accessibility, 95 best practices and 90 SEO. Inspect
   `gh run list --workflow ci.yml --branch main --event push --limit 5 --json headSha,conclusion,url`
   and match the exact SHA for production. A green smoke subset alone is insufficient.
3. Save redacted phone (390×844) and desktop (1440×900) browser captures, results, skips, revision and data
   version under `docs/evidence/`. Exercise Manila and a second city, route and map, offline reload and recovery,
   passkey sign-in, forbidden access, export and immediate deletion with synthetic accounts. Identify mocked
   responses. Check a real Android device for installation, screen-off guidance and reconnection.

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
   - No VAPID names are read by `server/` today, so none are set. Generate production ones with `web-push` when
     push alerts ship; never reuse the local development pair.
5. Delete the temporary files. Existing `DATABASE_URL`, `DATABASE_URL_UNPOOLED` (owner strings, used by migrations
   only) and `BLOB_READ_WRITE_TOKEN` stay as they are.
6. Redeploy: `gh workflow run deploy.yml --ref main` (the Deploy workflow has `workflow_dispatch`), then
   `gh run watch <id> --exit-status`. Variables only reach deployments created after they were added.
7. Check signed out: `/api/health` 200, `/api/me` 401, `/api/weather?cell=<id>` 200, `/api/reports?cell=<id>` 200,
   `/api/stations/<slug>/status` 200. A 500 with `FUNCTION_INVOCATION_FAILED` means read
   `npx --yes vercel@69.1.0 logs --deployment <url>` before suspecting configuration.

## Database and storage

- Match Vercel development, preview and production to Neon dev, preview and production respectively.
  Confirm project, branch and endpoint in provider metadata before connecting. Create test environments from
  schema and synthetic seed only. Protect previews and isolate both Blob stores. Never copy production into tests.
- Compare `db/migrations/meta/_journal.json` to ordered SQL files (currently 0000 through 0003).
  Compare each file's SHA-256 and journal timestamp to `SELECT hash, created_at FROM drizzle.__drizzle_migrations
  ORDER BY created_at;` on the intended branch with authorized read access. Stop on drift, missing history
  in an existing database or unexpected migrations. Review locks, destructive changes and compatibility
  with the previous app. Rehearse from empty and previous schemas, then repeat to check for a no-op.
- Deployment does not migrate. In a separately authorized migration session, use the branch-specific direct
  owner connection with `npm run db:migrate -- --url-env DATABASE_URL_UNPOOLED`. Keep owner URLs out of
  Vercel runtime and normal CI. Recheck history, PostGIS availability, table counts and station status reads.
  On first setup review `db/provision-roles.ts` before provisioning because it changes passwords and writes
  local configuration. Never rotate credentials as part of a routine deploy.
- Use pooled `DATABASE_URL_APP` for app_rw. Verify the login and run grant tests with synthetic records.
  Require denied DDL and denied audit updates/deletes, append-only audit writes, and restricted views for
  `DATABASE_URL_CONSOLE` and `DATABASE_URL_SNAPSHOT`. Inspect [Neon pooling guidance](https://neon.com/docs/connect/connection-pooling).
- Verify both `BLOB_PRIVATE_READ_WRITE_TOKEN` and `BLOB_READ_WRITE_TOKEN` against their correct stores. With fresh
  passkey confirmation on preview, prove session invalidation, removal of both objects, account removal
  and anonymization of verified reports. Deletion fails closed before database cleanup when either
  required token is missing or a Blob delete fails, leaving the session cookie and database intact and
  returning 500. Because Blob storage and Postgres are not cross-system atomic, reconcile any SQL failure
  after Blob removal before closing a deletion request. There is no undo period.

## Delivery and data

- [Deploy](../.github/workflows/deploy.yml) uses read-only repository permissions, same-repository PR previews,
  and prebuilt Vercel artifacts. Review trusted PR code before exposing preview settings. Verify GitHub secret
  names `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`, `VERCEL_TOKEN` and the intended project. Confirm Git auto-deploy
  remains disabled. Keep credentials out of logs, artifacts and all client variables.
- Check exact `APP_ORIGINS`, passkey host, distinct strong `AUTH_SECRET` and `CRON_SECRET`, and no fixture
  weather override. Validate Hatid signing and VAPID configuration before enabling sharing or push.
  Confirm the public `VITE_DATA_BASE_URL` points to the correct Pages release.
- Check [data publication](../.github/workflows/data.yml) independently. Verify the weekly extract date,
  checksum and build result. Run `node scripts/data-check.mjs --url https://afkden.github.io/landas2/`
  against the approved publication. Inspect latest.json, CORS, HTTP 206 byte ranges, archive hashes,
  graph compatibility, attribution and downloadable packs across all 17 Metro Manila LGUs and sparse areas.
  Block promotion on a stale or mixed release.
- On protected preview check JSON from `GET /api/health` (liveness only), a seeded station status read
  through `/api/stations/:slug/status`, JSON 404 for an unknown nested API path, and 401 for unauthenticated
  `GET /api/cron/retention`. Confirm no HTML fallback or redirects, API no-store, CSP, service worker
  revalidation and direct navigation to a client route. Check the hosted catch-all explicitly.
- After approval, verify the successful main push CI SHA matches the deploy checkout and current intended
  release. Record the Actions URL, Vercel deployment ID and alias. Repeat read-only probes on production.

## Monitoring and retention

Check deployment errors, function latency, 401/429 spikes, Neon connections and compute, Blob operations
and Pages freshness at release, after 15 minutes and daily. Escalate immediately on privacy failures,
incorrect access or unsafe guidance. Investigate two consecutive failed probes or 5xx above 1% for five
minutes. Review free quotas at 80% and pause optional work before exhaustion. These are proposed operating
thresholds. Confirm alert delivery separately. Record times, status codes, counts and revision only.
Exclude coordinates, payloads, tokens, share links, cookies and personal identifiers.

[Configuration](../vercel.json) requests daily GET /api/cron/retention at 18:00 UTC (02:00 Manila next day).
Confirm the production schedule and bearer authentication in Vercel. Allow the
[Hobby scheduling window](https://vercel.com/docs/cron-jobs/usage-and-pricing).
By 03:15 Manila check invocation status and, with authorized read access, inspect
`SELECT at, details FROM audit_log WHERE action = 'retention.daily' ORDER BY at DESC LIMIT 2;`.
Compare all thirteen counts with seeded boundary tests. Investigate missing, duplicate or unusual runs.
Check routing, secret scope, timeout, grants and database availability. Blob deletion runs fail-closed before
the database cleanup batch commits, and cleanup commits before the separate audit insert. Reconcile affected
rows and exclude an overlapping run before any authorized retry. Never infer that no data changed from a
missing audit row. See [cron management](https://vercel.com/docs/cron-jobs/manage-cron-jobs).

Daily retention enforces fail-closed Blob and photo cleanup (`pending` older than 14 days, `rejected` rows,
and photos on temporary reports 30 days after expiry or clearing), deletes `report_votes` rows 30 days after
report close (report tallies arrive when voting ships), restricts timestamp truncation to `permanent` reports,
and unlinks `audits.auditor_id` 1 year after `mapathons.ends_at` while keeping answers. Outstanding
[retention requirements](THREAT_MODEL.md) remain two-year `audit_log` pruning (due 2028; needs the migration
role).

Hatid (safe walk) has its own sweep, because daily cleanup cannot meet a live arrival deadline.
[Hatid sweep](../.github/workflows/hatid-sweep.yml) calls `GET /api/cron/hatid` with `CRON_SECRET` every 5
minutes (repository secret `CRON_SECRET`, same value as Vercel). It sends due check-ins and deletes shares past
their end time; walker updates and viewer polls run the same check. GitHub disables scheduled workflows after 60
days without repository activity: re-enable it from the Actions tab if that happens. Hatid needs
`HATID_SIGNING_SECRET` (32+ characters) and, for messages, `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` (optional
`VAPID_SUBJECT`, a mailto: or https: contact). Without the VAPID pair, sharing works and the app says plainly that
messages are not set up. Rotating `HATID_SIGNING_SECRET` stops walkers updating active shares; rotating the VAPID
pair silently drops every saved message subscription.

## Rollback and recovery

1. Freeze promotion on regression. For a privacy incident restrict affected access immediately, preserve
   sanitized evidence and follow the incident procedure in [the threat model](THREAT_MODEL.md). Confirm
   write controls actually work before relying on them.
2. Check old code compatibility with current schema and packs. Restore the last healthy Vercel deployment
   through the authorized rollback control. Recheck alias, secrets, cron registration, API, CSP, offline
   cache updates and both browser sizes. Watch for queued deploys that could undo recovery.
3. For bad map data restore the last verified complete Pages artifact and matching manifest together.
   Recheck hashes, ranges, new downloads and existing offline packs. Vercel rollback leaves Pages and Neon unchanged.
4. For database errors stop writes and inspect applied history. Prefer a rehearsed forward correction.
   For data loss, obtain explicit authorization, restore to an isolated restricted recovery branch within
   the confirmed window, reconcile subsequent writes and deletions, and validate grants and integrity before
   cutover. Never overwrite the live branch or resurrect deleted accounts. Record recovery time, data gap,
   final versions and follow-up checks.
