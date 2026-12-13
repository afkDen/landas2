# Decision log — LANDAS (landas2)

> What was chosen while the owner was away, why, with sources, and what was rejected. Newest first.
> Architecture decisions are summarised here and detailed in `ARCHITECTURE.md` / `docs/adr/`.

## 2026-12-13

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

- (none yet)
