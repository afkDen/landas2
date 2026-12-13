# Decision log — LANDAS (landas2)

> What was chosen while the owner was away, why, with sources, and what was rejected. Newest first.
> Architecture decisions are summarised here and detailed in `ARCHITECTURE.md` / `docs/adr/`.

## 2026-12-13

**Owner updated the brief: §0.4 Standing Rules are now binding.** Copied the new brief to `docs/BRIEF.md`, the
rules verbatim into `AGENTS.md` (read first by every session) with a pointer in `.factory/FIRST_READ.md`, and a
permanent handoff note. Plan checked against them; three adjustments:
1. *Deployment:* the owner allowed Vercel, but this machine has no Vercel login and creating a token is signing in
   (reserved). So the app is built static-first and deployed to **GitHub Pages** (free for public repos, no new
   account), with Vercel config kept ready for when the owner adds a `VERCEL_TOKEN`. Logged under "Needs the owner".
2. *Keep researching:* every milestone gets a short `research.scan` task (new data, tools, skills, MCPs), not only
   the discovery stage.
3. *Keep improving after v1.0:* persona walkthroughs are tasks in the graph after each milestone, and an
   improvements backlog (`docs/IMPROVEMENTS.md`) is kept and worked from after release.
Nothing already built conflicted (only the spec and research had started).

**Full redo; the first build is archived, not continued.** The owner's brief (section 0) and the first build's
own independent review (`apps/landas/docs/REVIEW.md`) show why: a drawn backdrop instead of a map for most of the
build, a 54-node hand-typed network, a service worker that was never registered, offline pins never synced, no
voice clips, no blur model on disk, draft pin coordinates exposed publicly, and a dev-server loop that stopped the
page from loading at all while the review still marked most criteria "Met". *Done here:* `apps/landas` archived with
`archive-app --purge-deps`; GitHub `afkDen/landas` archived (read-only, reversible). Nothing from its code, plans or
task graph is reused.

**What the first build teaches this one (turned into rules):**
1. Map and real-data pipeline are the first tasks, before any feature.
2. A criterion is met only when seen in a browser at phone and desktop size, with evidence saved (SPEC AC27).
3. A dev server must ignore the factory's own folders (`.factory/`, `graphify-out/`) — the old P0.
4. Anything that must be "registered", "bundled" or "on disk" (service worker, icons, voice, models, data) gets its
   own verification line, not an assumption.
5. Public endpoints are reviewed for what they leak (draft pins), not only for what they return.
6. Hardcoded English and sub-44 px targets are checked automatically, not found by a reviewer at the end.

**Profile `balanced-saas`, plus a threat model and a security audit.** The profile fits a production web app;
LANDAS holds location data and runs a safety feature (Hatid), so the project includes
`hardened-prod` without its stricter Lighthouse SEO gate. *Rejected:* `hardened-prod` (drops the art-direction
stage, which this app needs for its calm feel), `craft-max` (motion-first, wrong priority).

**SPEC rewritten from the brief into 28 testable criteria.** The brief's 17 were merged and split so each can be
demonstrated on its own; added: OSM contribution export (AC19), rest stops and transit stops (AC22), measured
performance on a throttled phone (AC26), open-source deliverables (AC28). Numbers remain starting targets.

## Needs the owner

- **Vercel (optional):** to also deploy on Vercel, create a token and add it as the `VERCEL_TOKEN` repo secret on
  `afkDen/landas2`. Until then the public build is on GitHub Pages.
