# Decision log — LANDAS (landas2)

> Design decisions, why, with sources, and what was rejected. Newest first.
> Architecture decisions are summarised here and detailed in `ARCHITECTURE.md` / `docs/adr/`.

## 2026-12-13

**Neon wired up: three branches, one per environment; PostGIS on.** The maintainer created Neon project
`frosty-wind-97575905` (Singapore, Postgres 18.7, database `neondb`). Branches: `production` (default, used only by
Vercel Production), `preview` (Vercel Preview deploys) and `dev` (local development and tests), so test deploys and
local work never touch real data. Connection strings went from the Neon CLI straight into Vercel env vars
(`DATABASE_URL` pooled, `DATABASE_URL_UNPOOLED` direct; Production/Preview stored as write-only secrets) and reach
local dev through `vercel env pull`; they were never printed or pasted. PostGIS 3.6.4 enabled on all three branches
(migrations also run `CREATE EXTENSION IF NOT EXISTS postgis`). Neon CLI (`neonctl`, via npx) signed in by the
owner's browser click; its login lives in the git-ignored `apps/landas2/.neon/`. *Rejected:* the Neon MCP connector
(needs its own OAuth in a separate client and a session restart; the CLI does the same work), the Neon–Vercel integration
(adds a Marketplace link we don't need; env vars are already set per environment).

**Community backend: Vercel Functions (Singapore `sin1`) + Neon Postgres/PostGIS Free (Singapore), signed up
directly by the maintainer; photos on Vercel Blob; Hatid positions end-to-end encrypted.** From research track D
(`docs/research/D-community-backend.md`, ~56 sources). Why Neon: PostGIS on the free plan (needed for proximity-checked
confirmations, nearest-segment snapping and k-anonymous grid aggregation in SQL), Singapore region, compute suspends
but the project is never paused, plain Postgres (portable). Direct sign-up rather than the Vercel Marketplace button:
Neon's own docs say the Marketplace install creates a Neon org that cannot be transferred out and is deleted on
uninstall. Hatid: the phone encrypts each position with AES-GCM; the key exists only in the contact link's URL
fragment, which browsers never send to servers, so the server stores ~130-character ciphertext it cannot read —
"no role can browse live sessions" holds by construction, not by policy. Overdue/arrival alerts via Web Push (VAPID
keys we generate, no account) triggered by delayed messages, with a GitHub Actions sweep as backup. Nostr ephemeral
events carry the same ciphertext as a no-server fallback transport (measured: 4 of 11 public relays accept and deliver
kind 20000 without auth). Sign-in: passkeys (no email/SMS provider needed); staff enrolled by invite code.
*Rejected:* Supabase as primary (free projects pause after one week idle; kept as the swap target — same SQL),
Cloudflare D1/Workers (no PostGIS, rewrite), Firebase (no Functions/Storage on the free plan, lock-in), Prisma Postgres
(200k ops/month), reports on Nostr (public and permanent, RA 10173 erasure impossible), plaintext positions in any
database (admins could read them), a Blob-JSON "demo mode" datastore (2,000 writes/month; not built since the maintainer
offered the sign-up). *Risks logged:* Neon's 100 CU-hours/month (monitored; Hatid can switch to Nostr transport),
Vercel Hobby "non-commercial" wording for LGU use (owner contact with Vercel later).

**Backend may use a free database service the maintainer signs up for.** Decision: don't limit the backend to
"no new account"; if a free service (e.g. Supabase, Neon) is better, pick the best and tell the maintainer exactly what
to create and connect. Research track D now compares free tiers on equal terms and ends with exact deployment
steps. Paid plans stay out.

**Deploys: Vercel, CI-gated, from GitHub Actions only.** The maintainer logged in to Vercel (afkden) and set
`VERCEL_TOKEN`. Project `afkdens-projects/landas2` is linked; `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID` are repo
secrets. `vercel link` also connected the repo for Vercel's own Git auto-deploys; those are turned off
(`vercel.json` → `git.deploymentEnabled: false`) because they would ship to production before CI passes.
`deploy.yml` builds with `vercel build` and deploys the exact commit CI tested (`workflow_run.head_sha`), not the
latest `main`; it skips cleanly until the app has a `package.json`. *Rejected:* Vercel Git integration alone (no
CI gate); deploying `main` HEAD after CI (races with later pushes). This supersedes the GitHub Pages plan for the
app itself; GitHub Pages remains the candidate host for large static map/graph data (track C: Vercel Hobby caps
uploads at 100 MB, GitHub Pages serves ranges with CORS).

**Project rules and deployment constraints.** Three adjustments:
1. *Deployment:* the maintainer allowed Vercel, but this machine has no Vercel login and creating a token is signing in
   (reserved). So the app is built static-first and deployed to **GitHub Pages** (free for public repos, no new
   account), with Vercel config kept ready for when the maintainer adds a `VERCEL_TOKEN`. Logged under "Pre-release checks".
2. *Keep researching:* every milestone gets a short `research.scan` task (new data, tools, skills, MCPs), not only
   the discovery stage.
3. *Keep improving after v1.0:* persona walkthroughs are tasks in the graph after each milestone, and an
   improvements backlog (`docs/IMPROVEMENTS.md`) is kept and worked from after release.
Nothing already built conflicted (only the spec and research had started).

**Full redo; the first build is archived, not continued.** The maintainer's brief (section 0) and the first build's
own independent review (`apps/landas/docs/REVIEW.md`) show why: a drawn backdrop instead of a map for most of the
build, a 54-node hand-typed network, a service worker that was never registered, offline pins never synced, no
voice clips, no blur model on disk, draft pin coordinates exposed publicly, and a dev-server loop that stopped the
page from loading at all while the review still marked most criteria "Met". *Done here:* `apps/landas` archived with
`archive-app --purge-deps`; GitHub `afkDen/landas` archived (read-only, reversible). Nothing from its code, plans or
development plan is reused.

**What the first build teaches this one (turned into rules):**
1. Map and real-data pipeline are the first tasks, before any feature.
2. A criterion is met only when seen in a browser at phone and desktop size, with evidence saved (SPEC AC27).
3. Exclude local tooling and generated indexes from the development server watch list.
4. Anything that must be "registered", "bundled" or "on disk" (service worker, icons, voice, models, data) gets its
   own verification line, not an assumption.
5. Public endpoints are reviewed for what they leak (draft pins), not only for what they return.
6. Hardcoded English and sub-44 px targets are checked automatically, not found by a reviewer at the end.

**Profile `balanced-saas`, plus a threat model and a security audit.** The profile fits a production web app;
LANDAS holds location data and runs a safety feature (Hatid), so the maintainer adds the security stages of
`hardened-prod` without its stricter Lighthouse SEO gate. *Rejected:* `hardened-prod` (drops the art-direction
stage, which this app needs for its calm feel), `craft-max` (motion-first, wrong priority).

**SPEC rewritten from the brief into 28 testable criteria.** The brief's 17 were merged and split so each can be
demonstrated on its own; added: OSM contribution export (AC19), rest stops and transit stops (AC22), measured
performance on a throttled phone (AC26), open-source deliverables (AC28). Numbers remain starting targets.

## Pre-release checks

- **Optional cleanup:** a harmless test variable `LANDAS_TEST_VAR` (value "hello") is left in the Vercel project's
  Development env; the Vercel CLI refuses to delete variables without interactive approval. Delete it in the Vercel
  dashboard → landas2 → Settings → Environment Variables whenever convenient.
- ~~Vercel token~~ — done by the maintainer on 2026-12-13.
- ~~**Neon sign-up**~~ — done by the maintainer on 2026-12-13; wired up during review. Original steps: neon.com → Sign up with GitHub (afkDen) → Free plan → project `landas2`, region
  AWS Asia Pacific (Singapore), database `landas`, leave PostGIS/Auth/Realtime off. From Connect, put the pooled
Store local settings in the ignored .env.local file. Set deployment secrets separately in Vercel and configure the read-only DATABASE_URL_SNAPSHOT role for GitHub Actions.
  syncs them to the app and to Vercel. If a card is requested, stop and tell the maintainer.
