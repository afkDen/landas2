# Decision log — LANDAS (landas2)

> Design decisions, why, with sources, and what was rejected. Newest first.
> Architecture decisions are summarised here and detailed in `ARCHITECTURE.md` / `docs/adr/`.

## 2026-12-13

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

- ~~Vercel token~~ — done by the maintainer on 2026-12-13.
- **Database sign-up:** exact steps follow once research track D picks the service.
