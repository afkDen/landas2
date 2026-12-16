# Milestone 3 Independent Review ("Live and honest")

- **Verdict:** `PASS WITH FINDINGS`
- **Reviewed revision:** `d490425627a78b14d0540194e7720fb3c8215477` (local `main`, ahead of `origin/main` at `acbd34fcccfc0d7620209e762fa24127490efaf3`, which is the live build on `https://landas2.vercel.app`)
- **Static data host verified:** `https://afkden.github.io/landas2/` (`data/v202612161313/`)
- **Diff scope inspected:** `1f40da4..d490425` (58 files, +4,181 / -438 lines), plus Milestone 3 baseline docs, workflows, schemas, migrations, tests, and all 18 saved screenshots under `docs/evidence/live-m3/` and `docs/evidence/clear-device/`.
- **Working-tree state observed:** `git status --short` was not clean at review start (`M .env.example`, `M package.json`, `M package-lock.json` adding `neonctl` `9.16.2`, plus untracked `docs/REVIEW.md`). No source, config, test, or manifest files were modified by this review.

---

## Blocking findings

None. No blocking runtime, security, data-loss, or plain-language regression was found in the Milestone 3 code changes (`1f40da4..HEAD`), and all automated checks, live read-only API probes, static-data range checks, and live production browser smoke checks passed.

---

## Important findings

### 1. Public repository lacks branch protection, a `production` deploy environment gate, and GitHub secret scanning (maintainer-reserved)
- **Where:** `.github/workflows/deploy.yml:69-81`, `docs/ROADMAP.md:30`, `docs/OPERATIONS.md:12-13`, `docs/THREAT_MODEL.md:195,198`.
- **Verification:** Queried GitHub repository metadata directly via `gh api`:
  - `visibility` is already `"public"`.
  - `repos/afkDen/landas2/branches/main/protection` returned `404 Branch not protected`.
  - `repos/afkDen/landas2/environments` lists only `github-pages`; there is no `production` environment gate, and `.github/workflows/deploy.yml:69-81` deploys directly on `push` to `main` (after CI) or via `workflow_dispatch` on `main` (which bypasses the CI success condition, as noted in `docs/OPERATIONS.md:13`).
  - `security_and_analysis` shows `secret_scanning: disabled`, `secret_scanning_push_protection: disabled`, and `dependabot_security_updates: disabled`.
- **Impact:** While the fork-PR `workflow_run` deployment vulnerability (`THREAT_MODEL.md` I1) IS already guarded in `.github/workflows/deploy.yml:74-78`, a direct push or manual dispatch on `main` has no branch-protection or environment-approval barrier, and secret-scanning push protection is not enabled on a public repository. Marked maintainer-reserved in `docs/ROADMAP.md:30`.

### 2. Hosted production cron (`retention.daily`) and production `BLOB_PRIVATE_TOKEN` are not yet confirmed on Vercel Production
- **Where:** `vercel.json:13-18`, `server/retention.ts:40-73`, `server/photos/blobs.ts:21-29`, `docs/OPERATIONS.md:65,74,99,136-146`, `docs/RELEASE.md:52`.
- **Verification:** Unit tests (`server/retention.test.ts`, `server/photos/blobs.test.ts`) and live Neon `dev`-branch DB tests (`server/retention.db.test.ts`) verify fail-closed Blob deletion and all 13 retention rules, and production `GET /api/cron/retention` returns `401` when unauthenticated. However, production `audit_log` has not yet been inspected for a scheduled `retention.daily` invocation at `18:00 UTC`, and `docs/OPERATIONS.md:65,74` does not list `BLOB_PRIVATE_TOKEN` as configured on Vercel Production.
- **Impact:** Safe in Milestone 3 because photo uploads ship in Milestone 5 (`photos` has 0 production rows today, so `deletePhotoBlobs` returns early), and `deletePhotoBlobs` correctly refuses to drop DB rows if private keys exist without `BLOB_PRIVATE_TOKEN`. Both the first hosted cron execution and `BLOB_PRIVATE_TOKEN` provisioning must be verified before Milestone 5 enables photo uploads.

### 3. Local `HEAD` (`d490425`) is ahead of `origin/main` (`acbd34f`) and the local checkout has uncommitted dependency/env edits
- **Where:** `apps/landas2` working tree (`M .env.example`, `M package.json`, `M package-lock.json`), `git log` (`d490425` vs `origin/main` `acbd34f`), GitHub Actions (`ci.yml` run `49811744245` on `acbd34f`).
- **Impact:** The evidence commit `d490425` has not yet been pushed to `origin/main` or executed through GitHub Actions CI, and local verification ran alongside uncommitted `neonctl` additions in `package.json` / `package-lock.json` and a line reorder in `.env.example`. Per standing project workflow, revert or resolve uncommitted edits, push clean commits, and confirm green CI on the resulting `main` commit before moving on.

### 4. Production browser smoke checks do not verify the Cebu street layer loaded or guard against `map_no_detail_body` / 404 part reads
- **Where:** `scripts/smoke-prod.mjs:51-69,71-130,208-246`, `src/map/MapView.tsx:152-160`, `src/map/HomePage.tsx:256`.
- **Detail:** `checkMapRoute` enforces `requirePedestrian206: true` only on `[phone] Manila` (`scripts/smoke-prod.mjs:213`) and sets `requirePedestrian206: false` on `[desktop] Cebu City` (`233`) and `[desktop] Manila` (`241`). In addition, `attachContextListeners` (`51-68`) only records `status >= 500` or `x-vercel-error` failures. Because `coverage.json` loads independently of `pedestrian.pmtiles`, `[desktop] Cebu City` would pass `waitForFunction` (`Cebu City · Not checked yet`) even if Cebu pedestrian tile parts returned `404` or `MapView` rendered `"Street details are not ready for this area yet"`. (`scripts/data-check.mjs` mitigates archive-level availability by verifying all 20 parts of `pedestrian.pmtiles.gz` return `206`, and visual inspection of `cebu-phone.png` and `cebu-desktop.png` confirms street-fit lines and lamp dots rendered.)

### 5. Milestone 3 persona walkthroughs have not been re-run across the 6 personas, and baseline Station page still shows two walk actions
- **Where:** `docs/walkthroughs/m1/`, `docs/evidence/live-m3/station-phone.png`, `docs/evidence/live-m3/station-desktop.png`, `src/places/StationPage.tsx:209-210`, `docs/ROADMAP.md:111`.
- **Detail:** `docs/research/osm-features.md` satisfies the milestone research scan, and `docs/evidence/live-m3/` provides phone/desktop evidence for Manila, Cebu, search, station, synthetic account lifecycle, and device wipe. However, no Milestone 3 persona walkthrough log exists under `docs/walkthroughs/` for the six personas across Manila and Cebu. Separately (pre-existing from Milestone 2, noted in `docs/research/audit-m2.md` §3 #9), `StationPage.tsx:209-210` still renders both `Plan a walk here` and primary `Walk here` consecutively (`station-phone.png`), which remains scheduled for Milestone 4/7 polish.

---

## Minor / advisory notes

1. **`server/photos/blobs.ts:18-19` URL-prefix heuristic:** `deletePhotoBlobs` splits public vs. private objects via `r.startsWith('https://')` rather than accepting separate `publicUrls` and `privateKeys` arrays from `photos.publicUrl` and `photos.privateKey`. Works with the documented schema (`privateKey` = pathname, `publicUrl` = `https://...`), though passing separate column lists in Milestone 5 would prevent misrouting if a private Blob URL is ever stored.
2. **`server/retention.ts:27` session-timezone assumption:** `date_trunc('day', created_at)` relies on the Postgres connection timezone being UTC (true on Neon, verified in `server/retention.db.test.ts:298-300`); `date_trunc('day', created_at, 'UTC')` would guarantee UTC truncation regardless of session timezone.
3. **`server/me/data.ts:132-166` and `server/retention.ts:56-71` cross-system deletion order:** Both delete Blob objects before running the Postgres `db.batch(...)` so a Blob failure never leaves orphaned files behind deleted DB rows (`THREAT_MODEL.md` §5.4, `docs/OPERATIONS.md:103-104`). A rare Postgres failure immediately after Blob deletion leaves DB rows intact for manual retry/reconciliation, which is documented and preferable to silently leaking Blob files.
4. **`src/profiles/SettingsPage.tsx:38-45` cross-tab dialog state:** If a second tab broadcasts `DEVICE_CLEARED` while the confirmation `<dialog>` is open in the first tab, `listenDeviceClear` updates `clearStatus` behind the open modal without closing it; harmless, as confirming again is idempotent.
5. **`src/app/clear-device.ts:246-256` partial state when IndexedDB is blocked:** Because `clearWebStorage()`, `unregisterServiceWorkers()`, `clearOpfs()`, and `clearCaches()` run around `deleteOfflineDatabase()`, a multi-tab `onblocked` failure leaves IndexedDB `outbox` pins intact for safety while local preferences/OPFS/caches are cleared until the user closes the other tab and retries (tested end-to-end in `tests/e2e/clear-device.spec.ts:253-313`).
6. **Pre-existing CI `npm ci` flags:** `.github/workflows/ci.yml:30,55,98` and `.github/workflows/smoke.yml:37` run `npm ci` without `--ignore-scripts` (`docs/THREAT_MODEL.md` §6.6 / I3); pre-existing baseline configuration.
7. **Screenshot and copy inspection (`docs/evidence/live-m3/*.png` and `docs/evidence/clear-device/*.png`):** Inspected all 18 PNGs directly. Manila and Cebu captures (`390×844` and `1440×900`) clearly show detailed z14 building outlines, indigo street-fit lines, amber lit-street dots, transit stops, attribution, and honest city coverage notes (`Manila · Partly checked`, `Cebu City · Not checked yet`). Search (`Quiapo` -> `Quiapo Church`), station (`Fernando Poe Jr.`), synthetic account (`AccountPage` + `SignInPage` after deletion), and `Settings` (`Clear this device` warning dialog with unsent-report warning + post-wipe state resetting to `Automatic` / `Usual`) show clean contrast, zero horizontal overflow, single primary actions in dialogs, and plain Grade 4–6 wording with zero banned jargon.

---

## Milestone 3 exit-criteria audit (`docs/ROADMAP.md` lines 21–31)

| Criterion / Milestone 3 item | Status | Verified evidence / remaining gap |
|---|---|---|
| Live map shows street layer & coverage note for Manila and Cebu City (phone & desktop) | **Verified** | `smoke-prod.mjs` passed live (`Manila · Partly checked`, `6 pedestrian 206`, `Cebu City · Not checked yet`); `data-check.mjs` passed all 56 basemap / 20 pedestrian / 10 flood parts; inspected `manila-*.png` & `cebu-*.png`. |
| Synthetic passkey sign-in, `/account`, `GET /api/me/export`, `DELETE /api/me` on production | **Verified (prior live run + saved evidence; signed-out checks verified now)** | Saved screenshots (`account-*.png`, `deleted-*.png`) and `docs/evidence/live-m3/README.md` document virtual-authenticator registration, export (`0` key fields), and immediate deletion; read-only review verified signed-out `GET /api/me` & `GET /api/me/export` return `401` and DB tests pass (`server/me/data.db.test.ts`, `server/auth/flows.db.test.ts`). |
| Station status loads on production | **Verified** | `smoke-api.mjs` & `smoke-prod.mjs` passed (`GET /api/stations/lrt1-fernando-poe-jr/status` `200`, unknown `404`, `Fernando Poe Jr.` renders live without offline fallback); inspected `station-*.png`. |
| Weather answers on production | **Verified** | Live `GET /api/weather?cell=145_1209` returned `200` with fresh Open-Meteo data (`observedAt: 2026-12-16T14:00:00.000Z`); invalid cell returned `422`. |
| Every public API returns correct status (`401` signed out, never `500`) | **Verified** | Live read-only probe across all 16 GET paths on `https://landas2.vercel.app` returned `200` (4), `401` (6), `404` (4), `422` (2), with zero `5xx` and zero `x-vercel-error`; `server/routes.test.ts` enforces non-public auth policies. |
| Scheduled smoke check fails build on any `5xx` | **Verified** | `.github/workflows/smoke.yml` (run `49812757513` green), `.github/workflows/deploy.yml` post-deploy `smoke-api.mjs` (run `49812438909` green), and `smoke-prod.mjs` / `smoke-api.mjs` verified live (see Important #4 on Cebu street-layer check depth). |
| Production database connected, migrations run, env set, roles & grants verified | **Partly (verified via live API + dev DB grants; prod DB direct audit unavailable locally)** | Production endpoints succeed with zero `500`s and `server/db-grants.test.ts` (8 passed) passes on `dev` DB; direct Neon `production` schema/grants audit cannot run from local read-only env, `BLOB_PRIVATE_TOKEN` is deferred to M5, and first hosted `retention.daily` cron `audit_log` row is pending `18:00 UTC` schedule (Important #2). |
| Deletion & retention gaps closed across DB/storage; clear local device data action added | **Verified (code/tests/UI/screenshots; hosted cron execution pending)** | `server/photos/blobs.ts` (`5` tests), `server/retention.ts` (`15` unit + `2` dev DB tests), `server/me/data.ts` (`8` dev DB tests), `src/app/clear-device.ts`, `src/profiles/SettingsPage.tsx`, `tests/e2e/clear-device.spec.ts`, and `clear-device*.png` / `dialog-*.png` / `cleared-*.png`. |
| Protected `main` branch & `production` gate on deploy job (**Maintainer-reserved**) | **Open (Maintainer-reserved)** | `gh api` confirmed `main` has no branch protection (`404`), no `production` GitHub environment exists on `.github/workflows/deploy.yml`, and GitHub secret scanning / push protection is disabled on this now-public repo (Important #1). |
| Local server serves data index files for offline size preview | **Verified** | `server/dev/data-files.ts` serves `/data/packs/index.json` and data files with Range/HEAD/traversal enforcement; `server/dev/data-files.test.ts` (`9/9` passed against real local `data/build/tiles/packs/index.json`). |
| Evidence and results saved | **Verified** | Saved under `docs/evidence/live-m3/` (14 PNGs + `README.md`) and `docs/evidence/clear-device/` (4 PNGs). |

---

## Checks observed

All commands below were executed directly during this review against `d490425` (local) and live `https://landas2.vercel.app` / `https://afkden.github.io/landas2/`:

| Check | Outcome | Observed detail |
|---|---|---|
| `npm run verify` | **Passed** | `eslint .` clean; `paraglide-js compile` clean; `tsc --noEmit` & `tsc --noEmit -p tsconfig.sw.json` clean; Vitest: `51 passed \| 1 skipped (52)` files, `439 passed \| 1 skipped (440)` tests (`server/reports/postgis.test.ts` intentionally skipped without `TEST_POSTGIS`). Includes `server/photos/blobs.test.ts` (5), `server/retention.test.ts` (15), `server/retention.db.test.ts` (2), `server/me/data.db.test.ts` (8), `server/dev/data-files.test.ts` (9), `src/map/archives.test.ts` (14), `tests/unit/publish-site.test.ts` (2), `tests/unit/plain-language.test.ts` (11). |
| `node scripts/check-functions.mjs` | **Passed** | Compiled `33` files reached from `2` `api/` entries; `ok api/health.ts (GET)` and `ok api/[...path].ts (GET, POST, PUT, DELETE)`. |
| `node scripts/check-csp.mjs` | **Passed** | `check-csp: ok (1 inline style, 0 inline script allowed by hash)`. |
| `node scripts/smoke-api.mjs https://landas2.vercel.app` | **Passed** | `6/6` checks passed (`200` health, `401` `/api/me`, `200` weather, `200` flood reports, `200` station status, `404` unknown station). |
| Read-only live probe of all 16 GET routes on `https://landas2.vercel.app` | **Passed** | `200` on `/api/health`, `/api/weather?cell=145_1209`, `/api/reports?cell=145_1209`, `/api/stations/lrt1-fernando-poe-jr/status`; `401` (`application/problem+json`) on `/api/me`, `/api/me/export`, `/api/reports/publisher`, `/api/weather/overrides`, `/api/admin/audit-log`, `/api/cron/retention`; `404` on `/api/stations/no-such-station/status`, `/api/venues/n1`, `/api/venues/invalid`, `/api/unknown`; `422` on invalid `cell` params; zero `5xx` or `x-vercel-error`. |
| `node scripts/data-check.mjs --url https://afkden.github.io/landas2/` | **Passed** | `data/v202612161313/` (`202612161313`): 56 basemap parts, 20 pedestrian parts, 10 flood parts (all 206 + CORS), 36 packs, 4,417 graph tiles, 22,125 stops, 209 search shards, `coverage.json`, and `coverage-areas.json` valid. |
| `node scripts/smoke-prod.mjs https://landas2.vercel.app` | **Passed** | `6/6` checks passed (`[phone]` Manila map + `6 pedestrian 206`, Search `Quiapo -> Quiapo Church`, Station `Fernando Poe Jr.` 200; `[desktop]` Cebu City map, Manila returning session; `0` HTTP `>= 500`, `x-vercel-error`, `pageerror`, or `console.error`). |
| `gh run list` & `gh api` repo inspection | **Observed** | `CI` (`49811744245`), `Deploy` (`49812438909`), and `Smoke` (`49812757513`) green on `acbd34f`; `Data` (`49801841966`) green on `31eeda7`. Repo `visibility: public`, `main` branch protection `404`, no `production` environment, secret scanning `disabled`. |

---

## Resolution

- **Important Finding #4 (Resolved):** Updated `scripts/smoke-prod.mjs` so `attachContextListeners` records any HTTP `>= 400` response matching the data host (`/^https:\/\/afkden\.github\.io\/landas2\/|\/data\//`) in `serverFailures`, and `checkMapRoute` waits for `[data-testid="map"][data-idle="true"]`, rejects `"Street details are not ready for this area yet."` (`NO_DETAIL_FALLBACK`), and enforces `requirePedestrian206: true` on both `[phone] Manila` and cold `[desktop] Cebu City` (keeping `requirePedestrian206: false` on same-context `[desktop] Manila returning session` to avoid cache-reuse false positives). Verified live with `node scripts/smoke-prod.mjs https://landas2.vercel.app` (`6/6` passed: `[phone]` Manila `6 pedestrian 206`, `[desktop]` Cebu City `11 pedestrian 206`, `0` HTTP `>= 500`, data HTTP `>= 400`, `x-vercel-error`, `pageerror`, or `console.error`).
- **Important Finding #1:** Maintainer-reserved GitHub repository settings (`main` branch protection, `production` deploy environment gate, secret scanning, and push protection) remain highlighted for the repository maintainer to apply.
- **Important Finding #2:** Awaiting the first scheduled `18:00 UTC` Vercel cron execution (`retention.daily` in production `audit_log`) and Milestone 5 provisioning of `BLOB_PRIVATE_TOKEN` before photo uploads ship.
- **Important Finding #3:** Handled with the milestone gate (pushing clean commits to `origin/main` and verifying green CI).
- **Important Finding #5:** Six-persona walkthroughs across Manila and Cebu and consolidating `StationPage` walk actions (`Plan a walk here` / `Walk here`) are scheduled in Milestone 4.
