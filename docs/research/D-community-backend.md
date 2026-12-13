# Research track D: community backend (reports, confirmations, Hatid, moderation, console, photos)

> Research date: 2026-12-13
> Siblings: A (users, law), B (data), C (map, routing, offline tech; its §2.8 proposed the Vercel Functions + Marketplace Postgres dynamic plane and flagged the account question; this file settles it).
> Method: Confidence tags as in track C: **[V]** verified directly (curl, node, npm, GitHub API, a page I opened and read), **[S]** stated by an opened source, **[E]** my estimate, method shown, **[M]** memory, NOT verified (a starting point only). Nothing tagged [E] or [M] may become a spec number without the spike named beside it.
> **Revised hosting constraint:** "no new account" is no longer a hard limit. The maintainer will sign up to one free service themselves if it is the better choice. Still binding: no paid plans, privacy by default, the Hatid design (no role can browse live sessions, positions deleted at session end). So this file compares free tiers on equal terms and ends with an exact deployment checklist (§5).

## 0. Decision questions

| # | Question (the answer changes the stack, the spec or the schedule) | Answered in |
|---|---|---|
| Q1 | What storage exists inside the existing Vercel account, and is it enough for reports, Hatid and moderation on its own? | F1, F8 |
| Q2 | Does a Vercel Marketplace install create an account at the provider? Does it count as "creating an account"? | F2 |
| Q3 | Which free database/backend tier is the best fit on equal terms (PostGIS, realtime, auth, photos, Singapore region, pausing, caps, open-source story)? | F3 |
| Q4 | How do we do Hatid live positions so that no role can browse them, and how do overdue/arrival alerts reach a contact whose viewer page is closed? | F4 |
| Q5 | Where do reports, confirmations and moderation state live; what about GitHub-backed and Nostr-backed stores; where do ~150 kB blurred photos live? | F5, F6 |
| Q6 | How do users sign in with no SMS provider and (by default) no email sender? | F7 |
| Q7 | Is Vercel Hobby acceptable for an open-source civic app, what happens at the limits, and what does a small pilot consume? | F9, F10 |

## 1. Recommendation on one screen

| Layer | Primary | Fallback | Pre-release checks |
|---|---|---|---|
| Compute | Vercel Functions on the existing Hobby account, region `sin1` (Singapore), handlers written as Web-standard `Request`/`Response` (portable) | Same handlers on Cloudflare Workers or Node/Docker | nothing |
| Database (reports, confirmations, moderation, audit log, jurisdictions, credentials) | **Neon Postgres + PostGIS, Free plan, AWS Singapore (`aws-ap-southeast-1`)**, direct sign-up with the maintainer's GitHub login | Supabase Free (plain Postgres + PostGIS, same SQL, same driver); keep migrations vendor-neutral so the swap is a connection string | one sign-up (≈10 min) |
| Photos (blurred on device) | Vercel Blob public store, client uploads, random-suffix paths | Cloudflare R2 (10 GB, free egress) once a Cloudflare account exists; also the better home for PMTiles | nothing (Blob); optional later |
| Hatid positions | **Blind ciphertext mailbox**: the walker's phone encrypts every position with AES-GCM using a key that lives only in the contact link's URL fragment; our server stores and serves only ~130-character ciphertext, never the key, deleted at session end | **Nostr ephemeral events (kind 2xxxx), same ciphertext**, published to 3 public relays; a client-side switch, no server needed | nothing |
| Overdue / arrival alerts | Server holds only timestamps and the contact's Web Push subscription (VAPID keys we generate, no account); a delayed message (Vercel Queues, Beta) or Workflow `sleep` wakes a handler that checks the walker's last check-in time | GitHub Actions `schedule` (every ≥ 5 min, best effort) calling an authenticated endpoint; lazy check when anyone polls | nothing |
| Sign-in | Passkeys (WebAuthn via `@simplewebauthn/server` 14.2.0) for walkers; invite-code-enrolled passkeys for officers/moderators; GitHub OAuth only for maintainers/demo staff; a non-extractable device key for pseudonymous pre-login actions | Email magic link through a custom SMTP (Resend free) if the maintainer adds it | none for passkeys; OAuth app or SMTP later |
| Rate limits, spam | Per device-key and per IP limits in the database, hashcash-style proof of work on anonymous writes, proximity checks, Vercel WAF (Hobby: 3 custom rules, 10 IP blocks [S]) | — | nothing |
| Day one with only Vercel + GitHub (no new account) | "Vercel-only mode": Blob private store as a small JSON datastore (`ifMatch` ETag writes), Queues for timers, Nostr for positions, Web Push. Demo/pilot-grade only: Blob Hobby allows 2,000 advanced operations per month in total [S] | — | nothing |

Three findings that change the plan most: (1) Vercel's Marketplace databases **do** create a provider-side account or organisation (Neon and Supabase say so on their own pages), so "install via Vercel" is not an account-free path, but it is now allowed; (2) Hatid does not need to store readable positions anywhere: the E2E blind mailbox gives the spec's "no role can browse live sessions" by construction, and Nostr ephemeral events work as a no-server fallback (measured: 3 of the 4 reachable relays that accepted kind 20000 also kept the event for later readers, see F4); (3) the only Vercel-native store that can act as a database on Hobby (Blob) allows only 2,000 writes/lists per month, so a real community backend needs one external Postgres, and Neon is the best fit on equal terms (PostGIS on free, Singapore, project never auto-paused, Apache-2.0).

## 2. Findings

### F1. What lives inside the existing Vercel account (Q1)

| Product | Hobby numbers (page date) | Usable as | Verdict |
|---|---|---|---|
| **Blob** | 1 GB storage; 10,000 simple ops; **2,000 advanced ops** (upload, copy, list, TTL set); 10 GB transfer; ops rate 1,200/min simple, 900/min advanced; over limit "you will not be able to access Vercel Blob … wait until 30 days have passed" (2026-09-23) [S] | Photos; a JSON blob store with conditional writes | Photos yes. Datastore only for a demo-scale pilot |
| Blob conditional writes | `put(..., {allowOverwrite:true, ifMatch: etag})` throws `BlobPreconditionFailedError` on mismatch; `head()` and `put()` return `etag`; private stores read through a Function; reads via CDN can be stale up to 60 s unless `useCache:false` (docs read 2026-12-13) [S] | Optimistic concurrency per file | Works, but the page does not say how `allowOverwrite` and `ifMatch` interact: test before relying on it [S/U] |
| **Global Config** (formerly Edge Config) | 1 store, 1 MB, 10,000 items, **250 writes/month**, 50,000 reads, write propagation up to 10 s (2026-07-29) [S] | Feature flags, per-area weather overrides edited by hand | Not a report store |
| **Vercel KV** | npm `@vercel/kv` 3.0.0 is marked deprecated: "Vercel KV is deprecated … moved to Upstash Redis … install a Redis integration from Vercel Marketplace" [V, npm registry 2026-12-13] | — | Gone; Redis now comes only through the Marketplace |
| **Runtime Cache** | Regional, ephemeral cache with TTL and tags, all plans (2026-09-03) [S] | Caching read results | Not durable; not a store |
| **Queues** | Beta, all plans; 1,000,000 operations on Hobby; delay up to 7 days, retention 60 s to 7 days, 4 KiB metering chunks (2026-08-12) [S] | Delayed "is the walker overdue?" messages, batching report writes | Usable, but Beta |
| **Workflow** | Hobby: 50,000 events/month, 1 GB data written; no data-retained allowance on Hobby; `sleep` has no max duration and costs no compute while suspended; one `sleep()` = 2 events, a successful step = 3, a run = 3 (2026-09-16) [S] | Durable timers per Hatid session | ≈ 12 events per session [E] ≈ 4,000 sessions/month before the cap; maturity unknown |
| Marketplace storage | Neon, Prisma Postgres, Supabase, AWS Aurora Postgres; Redis / Upstash for Redis (2026-09-17) [S] | Real database | See F2 |
| Vercel Postgres | "deprecated" per Neon's integration page (2026-12-13) [S] | — | Not available |

Blob as a datastore, worked through: one append-only JSON shard per area per day, updated with `ifMatch`, is 1 advanced op per write. With 2,000 advanced ops per month for **everything** (photo uploads, shard writes, `list` calls, dashboard browsing "counts as Advanced Operations" [S]), that is on the order of 1,000 reports + confirmations per month after photos [E], and the failure mode is a 30-day lockout of Blob for the team, photos included. Batching through Queues can cut writes by 5 to 10 times [E] but adds latency and a Beta dependency.
Consequence: use Blob for photos always, and as a **day-one, demo-scale datastore only** ("Vercel-only mode", §4.4). A real pilot needs a database. Hand-edited operational flags (area weather override, kill switch) fit Global Config's 250 writes/month.

### F2. Does a Marketplace install create a provider account? (Q2)

What the sources say, verbatim where it matters:
- Vercel (provider-facing doc): native integrations let customers subscribe to third-party products from the Vercel dashboard; users "**do not** need to create an account on your site" and "Billing is managed through their Vercel account" (native-integration, 2026-09-17) [S].
- Neon (own doc): "Installing the integration creates a Neon account and project for you if you don't already have one. If you're already a Neon user, it adds a new organization named `Vercel: <team-name>` to your account." Limits: a project **cannot be moved out** of a Vercel-managed organisation (no transfer; export with `pg_dump` and re-import); `neon login` CLI does not work; Postgres version cannot be chosen; "Uninstalling the integration deletes the Neon organization and all its data" (7-day recovery) (neon.com/docs/guides/vercel-native-integration, read 2026-12-13) [S].
- Supabase (own doc): installing through Vercel "creates a Supabase organization that matches your Vercel team. New users get a Supabase account tied to their primary email"; sign-in is with the Vercel account; "Vercel bills you for your Supabase usage"; projects can only be created from the Vercel dashboard; custom domains unsupported (supabase.com/docs/guides/integrations/vercel-marketplace, read 2026-12-13) [S].
- Vercel Terms §20.2: Marketplace products are "Non-Vercel Services"; use is "solely between you and the applicable third-party provider", governed by that provider's terms and privacy notice; Vercel makes no warranties for them (vercel.com/legal/terms, read 2026-12-13) [S].
- Free plan through the Marketplace: the Vercel docs example `vercel install neon --name my-database --billing-plan free` exists [S]; the Neon page does not state whether the free plan is offered there [U]; Supabase's page does not cover plans [U].

**Verdict: yes, it counts as creating an account** (a provider account or organisation exists, with provider terms the maintainer accepts, and an identity linked to the maintainer's Vercel login), even though there is no separate password and the dashboard is opened by SSO. It is therefore on the maintainer-reserved list; with the scope change it is permitted, but only through the maintainer. Prefer a **direct** sign-up: same effort, full portability (project transferable, CLI works, version choice), and no "uninstall deletes the org" trap.
Consequence: log "one provider account created by the maintainer: Neon" in `docs/DECISIONS.md`; never script a sign-up; keep a no-account Vercel-only mode so the product still demos without it.

### F3. Free tiers compared on equal terms (Q3)

All numbers from each vendor's own pricing/limits page read 2026-12-13 unless noted [S]. "U" = the page did not say.

| | **Neon** Free | **Supabase** Free | **Cloudflare** (Workers+D1+R2+DO) Free | **Turso** Free | **Upstash Redis** Free | **Prisma Postgres** Free | **Firebase** Spark | **Xata** |
|---|---|---|---|---|---|---|---|---|
| Engine | Postgres | Postgres | SQLite (D1), object (R2) | libSQL (SQLite) | Redis | Postgres | Firestore / RTDB | Postgres |
| PostGIS | **Yes**: "PostGIS among the Postgres extensions available on all plans, including Free" | Extension is documented, enable in dashboard; the page does not state plan gating, search results show none [S/M] | No (D1: geohash or H3 cells in SQL) | U (R-tree/geohash only) | No | U | No | U |
| Database size | 1 GB/project, 20 GB total; writes blocked at the cap | 500 MB/project | D1 5 GB, 10 DBs | 5 GB | 250 MB | 2 GB | Firestore 1 GiB | **no free plan visible**: pricing page shows no numbers, "working on our joint offering" with ClickHouse |
| Compute / ops cap | 100 CU-hours/project/month; autosuspend after 5 min "cannot be turned off"; cold start "typically a few hundred ms" | none stated beyond egress | D1 5 M rows read and 100 k written per day; Workers 100 k requests/day, 10 ms CPU | 500 M reads, 10 M writes/month | 500 k commands/month, 10 GB bandwidth | **200 k operations/month**, then queries stop | Firestore 50 k reads, 20 k writes/day | — |
| Egress | 5 GB/project/month | 5 GB + 5 GB cached | R2: **free egress** | U | 10 GB | U | 10 GiB/month (Firestore) | — |
| Inactivity | Compute suspends; project not paused | **"Free projects are paused after 1 week of inactivity"**; 2 active projects | U | U | U | U ("no time limit") | — | — |
| Singapore | Yes `aws-ap-southeast-1` | Yes `ap-southeast-1`, cannot be changed later | edge global; D1 location hints U | U | U | U | no-cost storage buckets only in US regions | — |
| Realtime | Neon lists "Realtime" as a product (details U) | Realtime Broadcast/Presence: 200 connections, 2 M messages/month, 100 msg/s, 256 KB payload | Durable Objects free (SQLite-backed): 100 k requests/day, WebSocket hibernation not billed | — | Redis pub/sub not covered on page [U] | — | RTDB 100 connections | — |
| Auth | Managed Better Auth (email+password confirmed; OAuth/passkeys U) | Auth: 50,000 MAU, GitHub OAuth, **passkeys experimental** ("API may change without notice"; anonymous users cannot register passkeys) | none built in | none | none | none | 50 k MAU; phone auth not on Spark | — |
| Email sender included | no | **No**: built-in SMTP delivers only to project team members, 2 messages/hour on every plan; custom SMTP lifts it (dashboard cap 30/h) | no | no | no | no | via Auth (limits U) | — |
| File storage | Object Storage 5 GB/project (mentioned) | 1 GB | R2 10 GB, 1 M Class A, 10 M Class B ops/month; needs an "R2 subscription" (card requirement U) | — | — | — | **not on Spark** ("Not applicable") | — |
| Functions | — | Edge Functions (not assessed) | Workers (free, 10 ms CPU) | — | — | — | **not on Spark** | — |
| Open-source / self-host | Apache-2.0, 23.5 k stars [V] (storage engine open; hosted control plane is Neon's) | Apache-2.0, 115.9 k stars, full self-host [V] | `workerd` Apache-2.0 [V]; platform proprietary | libSQL MIT [V] | proprietary (Redis-compatible) | proprietary (Postgres inside) | proprietary | — |
| Vercel Marketplace | Yes | Yes | no | no | Yes | Yes | no | — |
| Lock-in | low (plain Postgres) | low (plain Postgres; Auth/Realtime SDK use raises it) | **high** (Workers/D1/DO APIs) | medium | low | low | **high** | — |

Fit against LANDAS needs:
- *k-anonymous grid aggregation and nearest-segment snapping*: need real spatial SQL (`ST_SnapToGrid`/H3-like cells, `ST_DWithin`, KNN `<->` on a GiST index). Only Postgres + PostGIS gives it; D1/Turso would push this into application code. Neon, Supabase (and likely Prisma Postgres, U) qualify.
- *Pausing*: a reporting app with quiet weeks must not die. Supabase's one-week pause is a pilot risk (keep-alive pings work around it but are a policy grey zone, U). Neon only suspends compute and wakes in a few hundred ms.
- *Neon compute budget*: 100 CU-hours a month. Constant traffic keeps compute awake; at an assumed 0.25 CU minimum (U, plan page not read) that is ≈ 180 CU-hours for 730 hours awake, so a pilot must keep traffic bursty. Mitigation in F4: keep Hatid positions off Neon or write them rarely.
- *Prisma Postgres* is out: 200 k operations/month is below even a modest pilot's report reads. *Firebase* is out: no Functions or Storage on Spark, US-only free buckets, high lock-in, a foreign-tech data processor for location data. *Xata* is out: no visible free plan. *Cloudflare D1/DO* would force a rewrite from Vercel Functions to Workers and cannot do PostGIS, but see F6 for R2.
- *Upstash Redis*: good for rate limiting and counters, but 500 k commands per month is ≈ 700 Hatid walker-hours at 10 s updates [E]; not needed if Neon plus ciphertext mailbox is used.
- *Data region and law*: RA 10173 §21 makes the controller "responsible for personal information under its control or custody, including information that have been transferred to a third party for processing, whether domestically or internationally, subject to cross-border arrangement and cooperation", and requires "contractual or other reasonable means" for comparable protection (lawphil, read 2026-12-13) [S]. The Act as read does not prohibit offshore processing; Singapore is the nearest region (Vercel `sin1` and Neon both offer it [S]). Consequence: list Neon and Vercel as processors in the privacy notice, rely on their DPAs (not read: [U]), name the accountable person (§21(b)).

Consequence: **Primary: Neon Postgres + PostGIS (Singapore).** Fallback: Supabase Free, reached only by changing `DATABASE_URL` because all SQL, migrations and drivers (`@neondatabase/serverless` 1.2.2 or `postgres` 4.3.0 [V]) are vendor-neutral; never depend on Supabase-only SDKs for core paths. Do not adopt a second database. Record the CU-hour burn as a monitored metric.

### F4. Hatid realtime without stored readable positions (Q4)

Requirement from SPEC AC20: live positions deleted at session end and **no role can browse live sessions**. A database row of plaintext coordinates fails that on principle (any Neon/Vercel/DB admin can read it, and so can a SQL-injection or a leaked connection string). Design the data so the server cannot read it.

**Envelope (measured here, [V]):** the walker's phone generates a 256-bit AES-GCM key per session; the contact link is `https://<host>/h/<sessionId>#k=<43-char base64url key>`. URL fragments are not sent to servers (browser behaviour; set `Referrer-Policy: no-referrer`, `noindex`). A position `{t,la,lo,a,s,b}` of 71 bytes becomes 99 bytes with the IV and tag, **132 base64 characters**; a Nostr event carrying it is ≈ 400 bytes with signature [E]. The server never receives the key.

Transports compared:

| | (a) Blind mailbox on our Vercel Functions + Neon | (b) Nostr ephemeral events, E2E | (c) Public MQTT brokers | (d) WebRTC with public signalling | (e) Plain DB rows (position in plaintext) |
|---|---|---|---|---|---|
| Who can read positions | nobody server-side (ciphertext only) | nobody (ciphertext); relay sees IP, timing, session tag | same as (b) if encrypted, but brokers are "test only" | peers only; signalling sees IPs/SDP | **DB admins, Vercel admins, anyone with a leaked URL string** |
| Operator exposure | LANDAS holds ciphertext and metadata (session id, start/expiry) | no LANDAS-run server at all | third parties | third parties | LANDAS holds PII |
| Reliability | ours: Vercel/Neon uptime; Hobby pause risk | public relays: of 11 probed, **3 clean accepts + delivery** (primal, nostr.mom, relay.nostr.net) plus nos.lol on retry; 1 accepted-but-not-stored (snort memlay); 2 refused kind 20000 (purplepag.es "blocked", nostr.wine "restricted: sign up"); damus.io and offchain.pub failed from my client, relay.nostr.band timed out, wellorder 503 [V, 2026-12-13] | no SLA for public brokers [M] | needs both ends online at once; mobile NAT needs TURN (paid or none) | ours |
| Battery / data | one HTTPS POST per update (≈ 1 KB), keep-alive reuse | one WebSocket held open; per-update frame ≈ 0.5 KB | similar to Nostr | continuous P2P stream | like (a) |
| Overdue alerts when the viewer page is closed | needs a server timer + Web Push | **cannot**: relays do not wake anyone; still needs the server timer + Push | no | no | server timer |
| Spam / abuse | our rate limits | open relays: anyone can write to any tag; but without the key, junk fails AEAD decryption (viewer discards); PoW (NIP-13) available | open | open | ours |
| Legal footprint | we are the controller of metadata | offshore relay operators receive metadata; no contract | same | same | full RA 10173 personal data of walkers |
| Verdict | **Primary** | **Fallback** (and the no-account day-one path) | reject | reject for v1 | reject (violates AC20 by design) |

Nostr facts [S/V]: NIP-01 defines 20000–29999 as ephemeral, "not expected to be stored by relays" (read 2026-12-13); the spec says nothing requiring relays to *drop* them. **Measured: relays running strfry (`relay.primal.net`, `nostr.mom`, `relay.nostr.net`, `nos.lol`) returned the ephemeral event to a *late* subscriber** (storedForLate = true), i.e. they hold it for a short time (I recall about 5 minutes in strfry's config: [M], not verified); memlay (`relay.snort.social`) answered "ephemeral: will not be stored" and delivered live only. Practical consequence: with E2E encryption retention does no harm to confidentiality, but it means a delayed viewer can fetch the last few positions, which is a feature for "last known position". No tested relay required NIP-42 auth or NIP-13 PoW (NIP-11 `min_pow_difficulty` 0 where stated; `auth_required:false` on purplepag.es and nostr.wine); nostr.wine required payment, purplepag.es blocks the kind. Rate limits of public relays are undocumented in the NIP-11 documents I fetched, and I did **not** stress-test them (not polite on shared infrastructure): [U], settle with a 1 event/10 s soak against two relays during the spike. Library: `nostr-tools` 2.26.1 (2026-11-15); a bundle with `pure` + `pool` is **16.5 kB gzip** (esbuild, measured [V]) so it is cheap, and I would only need `finalizeEvent`, a throwaway key per session and a `REQ` filter on a hashed session tag. NIP-44 (Cure53-audited in Dec 2023 [S], no forward secrecy) is unnecessary: the symmetric key in the fragment with WebCrypto AES-GCM is simpler and needs no secp256k1 beyond signing the event envelope.
Prior art: `ntrack`, an MIT Android app that shares live location with a group over Nostr, NIP-44 encrypted from a throwaway sender key (kind 3434 per a search-result listing; the listing page was blocked, 403, so details are [S via search] only); an open RoadFlare discussion asks the same ephemeral-vs-WebRTC question and is not a shipped design; the bitchat spec uses kind 20000 for geohash chat (search results 2026-12-13). Thin but real.

**Cost of (a) on the free tiers.** Each walker update is one upsert of the latest ciphertext into an unlogged table keyed by session id (no history), viewers poll with `s-maxage=5` so many viewers collapse into few origin hits (Hobby: 1 M CDN requests, 1 M function invocations [S]). One 30-minute session at 10 s updates = 180 writes; a viewer polling at 10 s = 180 reads. At 20 sessions a day with 1.5 viewers: ≈ 108 k writes + 162 k reads a month ≈ 270 k invocations [E], inside the 1 M cap, and Neon compute is awake only during sessions: ≈ 10 awake-hours a day worst case, i.e. ≈ 75 CU-hours a month at 0.25 CU [E, minimum CU unverified], which together with the rest of the app is **too close to the 100 CU-hour cap**. Therefore: send updates every 15–20 s when the walker moves slowly, and make the transport a client-side switch. If the CU burn passes ~70 % mid-month, flip Hatid to (b) Nostr (no server load at all) without changing the viewer.

**Alerts with the viewer page closed.** Web Push is account-free: VAPID lets an application server identify itself with no prior registration (RFC 8292 [S]); `web-push` 4.0.0 [V] generates keys locally with `generateVAPIDKeys()` and encrypts payloads; a Vercel Function can send it (Node runtime, no long-lived process needed) [E/S]. The contact must (1) open the link, (2) tap "Notify me" (a user gesture), (3) grant permission. Android Chrome then delivers while the tab is closed. iOS needs iOS/iPadOS 16.4 and the site saved to the Home Screen first (WebKit, read 2026-12-13 [S]). The server stores per session: a hashed session id, expiry, `last_checkin_at`, the contact push subscription (endpoint + keys; it is personal data, delete at session end), **no positions, no walker name**. Event-driven overdue: at session start the server enqueues a delayed message for `expected_arrival + grace` (Queues: delay up to 7 days [S]); the handler reads `last_checkin_at` and either pushes "check in overdue" or re-enqueues. Hobby cron is daily only (track C), so cron is only garbage collection. Backups for the timer: GitHub Actions `schedule`, shortest interval **5 minutes**, may be delayed at high load, and **disabled after 60 days without repository activity** (Actions docs, read 2026-12-13 [S]), calling an authenticated sweep endpoint; plus a lazy check whenever the viewer polls. Honest limit for the spec: if the contact never subscribed, there is nothing to push to; say so in the Hatid start screen and offer "share by SMS/WhatsApp link" only.

Threat/abuse note: (a) risks are DB compromise (ciphertext + metadata only), session-id enumeration (use 128-bit random ids, constant-time 404s), write hijack (writer holds a separate write token; HMAC each POST), contact-link leakage (anyone with the full URL sees positions: expiry, revocation, "view count" shown to the walker). (b) adds: relays log IPs; relay operators can correlate timing with the sender's IP; spoofed or replayed events (include a signed counter inside the ciphertext); no deletion guarantee (NIP-09 says relays "SHOULD" delete [S]), so rely on ephemeral kinds and never put identity in tags.
Consequence: Hatid design = E2E envelope + transport interface with two implementations (mailbox, Nostr), server-side timers and Web Push that never see positions, `Referrer-Policy: no-referrer` and `noindex` on the viewer, admin tooling with no "list sessions" endpoint (a DB role for the console that cannot read the Hatid tables). Amend AC20 text: "overdue alerts reach contacts who enabled notifications".

### F5. Reports, confirmations, moderation store (Q5)

| Option | Fit | Cost under Hobby/free | Privacy / law | Verdict |
|---|---|---|---|---|
| **(a) Vercel Functions + Blob as datastore** | OK for a demo: append-only daily JSON shards, `ifMatch` for races | 2,000 advanced ops/month for all uses; 30-day lockout if exceeded | data private in a private store; no SQL, no spatial queries, no k-anonymity aggregation without loading shards | **Day-one mode only** |
| **(b) Nostr regular events tagged by geohash** with moderator-signed verification events and NIP-13 PoW, monthly snapshot into the static repo | Spam deterrent exists (PoW) and moderator signatures are verifiable; no server | free | **Public and permanent by design**: relays are not obliged to delete (NIP-09 "SHOULD", "impossible to delete events from all relays" [S]); a reporter's right to erasure under RA 10173 cannot be honoured; photos do not fit; relays may drop kinds or rate-limit [U] | **Reject for reports**; keep Nostr for ephemeral Hatid only |
| **(c) GitHub-backed** (a Function writes to a repo or Issues; or `repository_dispatch` → Action commits) | Gives audit history and a free public-data pipeline | GitHub REST: content-creating requests ≤ 80/min and 500/hour; `GITHUB_TOKEN` 1,000 requests/hour/repo; app installs from 5,000/hour; `repository_dispatch` payload < 64 KB, top-level properties ≤ 10 [S] | Public repo = public data (not acceptable for raw reports); a private repo works but the Function needs a token the **owner must create** (`GITHUB_TOKEN` exists only inside Actions; the repo's `VERCEL_TOKEN` secret cannot write to GitHub; `repository_dispatch` needs a PAT/App with repo scope [S: "need the repo scope"]) | **Use only for the monthly snapshot** (read-only DB role in an Actions secret → verified, k-anonymised aggregates committed to the static repo); not as the write path |
| (d) SQLite on a Vercel Function | Filesystem is ephemeral per instance [M] | free | data loss | **Reject** (Turso/D1 are the hosted-SQLite options and lack PostGIS) |
| **(e) Neon Postgres + PostGIS** | Full: `ST_DWithin` for proximity-checked confirmations (AC15/AC16), KNN for nearest-segment snapping, grid aggregation with `HAVING count(distinct reporter) >= k` (A §4.6, default k = 5), row-level security by jurisdiction, append-only audit table via triggers and `REVOKE UPDATE, DELETE` | 1 GB; ≈ 1 KB per report [E] = ~1 M rows before the cap; compute caps in F3 | Personal data in a controlled store, retention jobs, erasure by `DELETE`, pseudonymous reporter ids in console views; Singapore | **Primary** |
| (f) Supabase Postgres | Same as (e) plus RLS helpers | 500 MB; pauses after one week idle | same | Fallback |
| (g) Anything else without an account | none found | — | — | Blob is the only one |

Moderation/audit specifics for (e): keep three roles in Postgres (`app_rw` used by Functions, `console_ro` for aggregated views only, `snapshot_ro` for the monthly Action), no role with `SELECT` on Hatid tables, audit log append-only, reporter identity stored as a salted hash per jurisdiction so LGU views cannot join across areas.
Threat/abuse note: spam and sybil attacks are cheap with passkey-less anonymous writes, so (1) require a signed-in passkey user for publishing (SPEC already says accounts are required for publishing), (2) per-user and per-IP daily caps in the DB, (3) proof-of-work on any anonymous endpoint, (4) a "reporter cannot confirm own report" constraint (unique index), (5) proximity check server-side from the client's reported position (spoofable, so weight by trust, A §7.2), (6) free-text moderation queue, no auto-publishing of free text, (7) photo uploads gated through the Function-issued upload token.
Consequence: schema and RLS design belongs in the architecture; build a `reports` module behind a repository interface with two adapters (Postgres, Blob-JSON) so day-one mode and the pilot share a code path.

### F6. Photos (≈ 150 kB, blurred on device) (Q5)

Vercel Blob public store, client uploads (no data-transfer charge for uploads; `addRandomSuffix` recommended by Vercel) [S]: 1 GB ≈ 6,600 photos at 150 kB [E]; 10 GB/month Blob transfer; each upload is one advanced op out of 2,000 per month [S], so the photo ceiling is ≈ 1,500 uploads a month if shards and the console also use Blob [E]. Public delivery is free of Function charges (the browser fetches the CDN URL directly) but anyone with the URL can read it: use unguessable paths and publish the URL to others only after moderation; keep the raw upload private until the on-device blur is verified server-side by metadata checks (EXIF absent, dimensions bounded, content-type allowlist; file ≤ 300 kB). Photos for deleted reports are deleted with `del` (deletes are free).
Cloudflare R2 is the better long-term home for photos **and for the 1 GB+ PMTiles** track C wants to host: 10 GB-month, 1 M Class A, 10 M Class B ops per month, and egress "free" (Cloudflare docs read 2026-12-13 [S]). Caveats: needs a Cloudflare account and an "R2 subscription" (whether a card is required was not stated on the page I read [U]); public access and CORS settings not verified. **Note for the maintainer:** if the maintainer makes a Cloudflare account anyway, R2 removes the GitHub Pages 1 GB / 100 GB-month soft limits from the tile plan. This file does not require it.
Threat note: image decoder attacks (re-encode via canvas in the client and re-check size/type at the Function), SVG/HTML uploads (allowlist JPEG/WebP only), face/plate false negatives (track C U6) which is why the app must show a manual blur step and a moderator-visible "unblurred risk" flag.
Consequence: Blob public store for photos in all tiers; budget one advanced op per photo; add a monthly dashboard of Blob ops; R2 as an upgrade path.

### F7. Authentication with no email or SMS provider (Q6)

| Method | Needs | Works on Android Chrome | Notes | Verdict |
|---|---|---|---|---|
| **Passkeys / WebAuthn** | A server library and a credentials table; **no external provider** | Google: Chrome on Android 9+ supports passkeys, synced by Google Password Manager, E2E encrypted; users can also scan a QR from another device (Google Identity docs, read 2026-12-13) [S] | `@simplewebauthn/server` 14.2.0 (2026-12-08) [V]; relying-party id is bound to the domain, so a **stable domain** is needed (changing `*.vercel.app` ↔ custom domain strands credentials); recovery needs second passkey or one-time recovery codes | **Primary** for walkers and staff |
| Better Auth (`better-auth` 1.7.30, `@better-auth/passkey` 1.7.30 [V]) | library on our Functions + Postgres; MIT, 31 k stars [V] | same | Includes GitHub OAuth, sessions, rate limiting; maturity of the passkey plugin not assessed [U] | Candidate to avoid hand-rolling sessions; architect to spike beside SimpleWebAuthn |
| Supabase Auth | Supabase account | OAuth, email OTP; **passkeys experimental**; built-in email only to team members, 2/hour | needs custom SMTP for the public | Not chosen |
| Magic link | an SMTP sender | yes | Free no-account senders: **none found**. Resend Free: 3,000/month, 100/day, 3 domains (pricing page) [S] but needs an account (and likely a domain you control: [U]) | Optional later (owner) |
| SMS OTP | paid SMS gateway | — | Firebase phone auth is "Not applicable" on Spark [S] | Reject |
| Sign in with GitHub | an OAuth App created by the maintainer (free; counts as creating an access key) | yes | Wrong audience for walkers; right for maintainers/demo staff | Staff-only, owner step later |
| Device keypair (non-extractable ECDSA in IndexedDB) | nothing | yes | Gives a pseudonymous id for rate limits and offline queue signing; sybil-cheap (clearing storage = new identity) | Pre-login identity only, never for publishing |

Consequence: passkeys for publishing, Hatid start and roles; officers and moderators enrolled by an invite code from an admin and then a passkey (no email needed); device key for anonymous rate limits and queued pins; magic link left as an owner-enabled upgrade. Pick the domain **before** the first passkey is created.

### F8. Vercel Hobby fair use, pause behaviour and pilot consumption (Q7)

- Terms: "You shall only use the Services under a Hobby plan for your personal or non-commercial use." The ToS does not define either term; Vercel "may shut down and terminate projects or deployments using the Hobby plan without notice" and may change Hobby conditions (vercel.com/legal/terms §4, read 2026-12-13) [S]. The Fair Use page: "Vercel can pause a Hobby team that exceeds its included usage limits … must wait until 30 days … a paused Hobby team doesn't resume on its own" (updated 2026-11-12) [S]. "Circumventing or otherwise misusing Vercel's limits … is a violation." Open-source or civic status gives no exemption in the text I read. An open-source, free, non-monetised app run by an individual is within the plain reading; an LGU using the console in its official work is a grey zone [M], and a paused open-source project was reported on the Vercel community forum (track C F8.2, snippet only [M]).
- Included usage (Hobby page, 2026-11-12) [S]: 1 M function invocations, 4 CPU-hours active CPU, 360 GB-hours memory, 100 GB Fast Data Transfer, 10 GB Fast Origin Transfer, 1 M CDN requests, 100 deployments/day, Runtime Logs 1 hour, WAF 3 custom rules and 10 IP blocks; some limits pause the team for 30 days (Web Analytics 7 days).
- Pilot load estimate [E, assumptions explicit]: 200 daily active walkers, 30 new reports/day, 100 confirmations/day, 20 Hatid sessions/day (30 min). Invocations ≈ 900 + 3,000 + 108,000 + 162,000 + auth/misc 30,000 ≈ **305 k/month** (30 % of the cap). Active CPU: ~20 ms per request [E] × 305 k ≈ 1.7 CPU-hours (43 % of 4 h): the **tightest Vercel number**; keep handlers light, cache viewer reads for 5 s, do crypto on the client. Blob: ≤ 1,500 advanced ops. Neon: see F3/F4.
- Failure behaviour: if Vercel pauses the team or Neon exhausts compute, the static plane (GitHub Pages) keeps navigating, offline packs keep working, queued pins wait on the device (track C requirement). Show a status banner "community features paused".
Consequence: put a **usage guard** in the plan: a daily job (GitHub Actions) that reads the Vercel usage via the maintainer's existing `VERCEL_TOKEN` is *not* verified to exist [U]; at minimum, log invocation counts in the audit table and alert at 60 %. Write to Vercel support once the pilot has an LGU partner (owner contact, reserved). Keep handlers portable (Web `Request`/`Response`) so a move costs a day, not a rewrite.

## 3. Option comparison for the dynamic plane (as wholes)

| Stack | Day one with no new account | Real pilot capability | Hatid privacy | Moderation / console / PostGIS | Lock-in | Owner effort | Risk |
|---|---|---|---|---|---|---|---|
| **A. Vercel Functions + Neon (Postgres/PostGIS, SG) + Blob + E2E mailbox (+ Nostr fallback)** | partial (Vercel-only mode) | **high** | **strong** | full | low | one sign-up | Neon CU-hours; Hobby ToS |
| B. Vercel Functions + Supabase | partial | high | strong (E2E same) | full | low–medium | one sign-up | one-week pause; passkeys experimental |
| C. Vercel-only (Blob + Queues + Nostr) | **yes** | demo only (2,000 adv ops/month) | strong | no PostGIS, no k-anonymous SQL | low | none | 30-day Blob lockout |
| D. Cloudflare Workers + D1 + R2 + DO | no | medium | strong | no PostGIS | **high** | one sign-up + rewrite | rewrite cost |
| E. Firebase | no | medium | weak (plaintext in Firestore unless E2E) | no PostGIS | **high** | one sign-up | no Functions/Storage on Spark |
| F. Nostr-only (reports on relays) | yes | low | n/a | no moderation by design, public forever | n/a | none | RA 10173 erasure impossible |

Recommendation: **A** primary, **B** as the swap target, **C** as the day-one mode, never D/E/F. Per-option threat notes sit in F4–F7; the cross-cutting ones: secrets only in Vercel env and `.env.local`; Postgres roles per function; no service-role key in the browser; a kill switch in Global Config (250 writes/month is plenty); a "read-only mode" flag so a flood or abuse wave can be answered without a deploy.

## 4. Architecture for the dynamic plane (for the architect)

### 4.1 Components
Static plane (GitHub Pages, from track C) and one Vercel project `landas2-api` with `functions.region = sin1`:
- `/api/auth/*` (passkey register/login, sessions in a signed cookie + DB table, recovery codes, invite-code enrolment)
- `/api/reports/*` (create, confirm/clear, list by tile or bbox, my reports, moderation actions)
- `/api/photos/upload-token` (issues a Blob client-upload token after auth + rate limit)
- `/api/hatid/*` (start: creates session id + write token + expiry, returns link template; `pos` upsert ciphertext; `get`; `push-subscribe`; `checkin`; `end`), **no list endpoint**
- `/api/console/*` (aggregates from read-only views, CSV/PDF export jobs)
- `/api/cron/gc` (daily Hobby cron: delete expired Hatid rows, expire temporary reports)
- A delayed-message consumer for overdue checks (Queues Beta) with a GitHub Actions sweep as backup
- GitHub Action (monthly, with the data pipeline): read-only Postgres role → verified reports with k ≥ 5 → committed to the static repo as GeoJSON for the next tile build (AC19 export)

### 4.2 Data rules
Expire Hatid rows at session end plus 1 hour; temporary reports by category lifespan (compute at read time, GC daily); no row anywhere stores a walker's GPS trace; the console reads only views that already apply the k-threshold; audit log append-only.

### 4.3 What works with the maintainer doing nothing more than today
Static plane, offline navigation, device-only profiles, queued pins, **Hatid via Nostr ephemeral events** (no server needed for the positions), Web Push via Vercel Function + Blob for session metadata, Queues for timers, photos on Blob, a Blob-JSON `reports` adapter and a seeded demo console. Passkeys also work if credentials live in a private Blob (single file per user) at a handful of users.

### 4.4 Vercel-only mode limits (be honest in the UI)
≈ 2,000 advanced Blob ops/month total; no spatial queries (filter by tile key and `geohash` prefix in application code); no concurrent-write guarantee beyond `ifMatch` retry; Queues is Beta. Label the instance "demo".

### 4.5 Upgrade path (cheapest first)
1. Owner creates the Neon project (§5): unlocks everything above.
2. Owner adds Resend + a domain for magic links (still free): email sign-in, notifications to officers.
3. Owner creates a Cloudflare account: R2 for photos and PMTiles (free egress).
4. If Hatid CU-hours bite: move mailbox to Upstash Redis (free 500 k commands/month) or fully to Nostr.
5. Beyond free: Vercel Pro (US$20/seat/month [S]) only when an LGU depends on the console; reserved (money).

## 5. What the maintainer must do (exact)

Everything below is **free**; stop at any step you do not want to do, the product still demos in Vercel-only mode.

**Step 1 — Neon (recommended direct sign-up, not the Vercel Marketplace button)**
1. Go to `https://neon.com`, choose **Sign up → Continue with GitHub** (use the `afkDen` account). Plan: **Free**. No card is asked for the Free plan as far as the pricing page shows [U on card]; if a card is requested, stop and tell the maintainer.
2. Create a project: name **`landas2`**; Postgres version: the default offered; cloud/region: **AWS Asia Pacific (Singapore) `aws-ap-southeast-1`**; database name **`landas`**; keep the default role. (Do not enable Neon Auth or Realtime: they are not used.)
3. PostGIS: **leave it off in the UI**; the first migration runs `CREATE EXTENSION IF NOT EXISTS postgis;` (Neon lists PostGIS on every plan including Free [S]).
4. From the project's **Connect** dialog copy two connection strings and put **only the names** below into the places listed (never paste values in chat):
   - `DATABASE_URL` = the **pooled** string (host contains `-pooler`), used by Functions.
   - `DATABASE_URL_UNPOOLED` = the **direct** string, used by migrations.
Store local settings in the ignored .env.local file. Set deployment secrets separately in Vercel and configure the read-only DATABASE_URL_SNAPSHOT role for GitHub Actions.

*If you prefer the Vercel Marketplace route:* `vercel install neon --billing-plan free` (or Dashboard → Storage → Neon) is one click and injects the env vars for you, **but** it creates the Neon organization under Vercel, the project cannot be transferred out, `neon login` does not work, and uninstalling deletes the database (all [S], F2). Whether the Free plan is offered there is not stated on Neon's page [U]. Choose it only if you value one-click over portability.

**Step 2 — Vercel (existing account, no new account)**
1. Project Settings → **Functions → Function Region: `sin1` (Singapore)**.
2. Project → **Storage → Create → Blob**: store name **`landas2-photos`**, access **Public**; connect to the project for all environments. This adds `BLOB_READ_WRITE_TOKEN` (or OIDC) automatically; the repo then shows it in `vercel env pull`. Create a second store **`landas2-private`**, access **Private**, for the Vercel-only mode and credentials fallback.
3. Pick the **final public hostname now** (custom domain if you have one, otherwise accept `*.vercel.app` knowing passkeys are tied to it, F7) and tell the maintainer.
4. No Marketplace install, no Pro trial, no Spend Management needed.

**Step 3 — Things the maintainer will generate (no owner action, listed so you know the names)**: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (a mailto or https contact URL you approve), `AUTH_SECRET`, `HATID_SIGNING_SECRET`, `CRON_SECRET`; stored in Vercel env and `.env.local` the same way.

**Later, only if you want them:** Resend (email sign-in; vars `RESEND_API_KEY`, `MAIL_FROM`), a GitHub OAuth App for staff sign-in (callback `https://<host>/api/auth/callback/github`; vars `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`), Cloudflare R2 (vars `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`).

## 6. Options rejected (and why)

| Option | Reason |
|---|---|
| Plaintext Hatid positions in any database | Violates AC20 by design: admins can browse sessions |
| Public MQTT brokers | Test-only, no SLA, third-party metadata exposure |
| WebRTC with public signalling | Both parties must be online; mobile NAT without TURN fails; no alerts when page is closed |
| Reports on Nostr relays | Public, permanent, deletion not guaranteed (NIP-09 "SHOULD"), erasure under RA 10173 impossible, no photos |
| GitHub as write path | 80/500 content-creation limits, public-data risk, needs an owner-created token; used only for read-only snapshot |
| SQLite in a Function | Ephemeral filesystem |
| Vercel KV | Deprecated; replaced by Marketplace Redis |
| Global Config as store | 250 writes/month |
| Firebase | No Functions or Storage on Spark, US-only free buckets, lock-in, no PostGIS |
| Prisma Postgres Free | 200 k operations/month |
| Xata | No visible free plan |
| Cloudflare D1/Workers as the backend | No PostGIS and a rewrite away from Vercel Functions; kept only as R2 upgrade |
| Turso | No evidence of spatial support, region list not published on the page |
| Supabase as primary | One-week inactivity pause, 500 MB, passkeys experimental, built-in email unusable; still the fallback |
| SMS OTP | Paid; unavailable on Firebase Spark |

## 7. Consequences for spec, design and architecture (actionable list)

1. **SPEC assumption** "No paid services and no new third-party accounts" → amend: "one free provider account (Neon, created by the maintainer) is allowed; the product runs in a labelled demo mode without it"; log in `docs/DECISIONS.md`.
2. **AC20**: add "overdue/arrival alerts reach contacts who turned on notifications (Web Push); iOS contacts must add the page to the Home Screen". Add: "positions are end-to-end encrypted; the key is only in the link fragment; the server cannot read them".
3. **AC25/AC20 check**: a test that no console role and no API endpoint can enumerate Hatid sessions; a DB role test (`console_ro` cannot `SELECT` Hatid tables).
4. **Architecture**: transport interface for Hatid (mailbox, Nostr); repository interface for reports (Postgres, Blob JSON); Web-standard handlers; `functions.region = sin1`; Postgres roles; append-only audit log.
5. **Security task**: threat model uses the per-option notes here; add proof-of-work and per-device rate limits; passkey recovery flow; stable domain decision before launch.
6. **Pipeline**: add the monthly "verified reports → static repo" Action using `DATABASE_URL_SNAPSHOT`; k ≥ 5 enforced in the SQL view.
7. **Capabilities**: check `@simplewebauthn/server` 14.2.0, `better-auth` 1.7.30 (+ passkey plugin), `web-push` 4.0.0, `nostr-tools` 2.26.1, `@neondatabase/serverless` 1.2.2, `@vercel/blob` 2.9.0, `@vercel/queue` 0.12.0, `workflow` 5.10.1 (versions from npm 2026-12-13; I did not check install scripts or licences beyond the GitHub licence for Better Auth/Neon/Supabase).
8. **Design/copy**: honest banners: "Community features are paused" (Hobby pause or CU exhaustion), "Contact has not enabled notifications", demo-mode label.
9. **Deployment (tile hosting)**: R2 free egress would relax track C's GitHub Pages limits if the maintainer makes a Cloudflare account; not required.

## 8. Evidence table

| # | Claim | Source (URL) | Date | Conf |
|---|---|---|---|---|
| 1 | Blob Hobby: 1 GB, 10 k simple ops, 2 k advanced ops, 10 GB transfer; no access after limit for 30 days; rate limits; dashboard use counts as ops | https://vercel.com/docs/vercel-blob/usage-and-pricing | 2026-09-23 | S |
| 2 | Blob `put` options `allowOverwrite`, `ifMatch`, `addRandomSuffix`, `cacheControlMaxAge` ≥ 60 s; `head()` returns `etag` | https://vercel.com/docs/vercel-blob/using-blob-sdk | read 2026-12-13 | S |
| 3 | Private Blob stores: access through Function/SDK; reads can be stale up to 60 s; `useCache:false` | https://vercel.com/docs/vercel-blob/private-storage | 2026-09-15 | S |
| 4 | Global Config (ex Edge Config): 1 store, 1 MB, 250 writes, 50 k reads, 10 s propagation | https://vercel.com/docs/global-config/global-config-limits | 2026-07-29 | S |
| 5 | Storage overview: Blob, Global Config, Runtime Cache, Marketplace | https://vercel.com/docs/storage | 2026-09-03 | S |
| 6 | `@vercel/kv` 3.0.0 deprecated, points to Marketplace Redis | npm registry (`npm view @vercel/kv`) | 2026-12-13 | V |
| 7 | Marketplace storage: Neon, Prisma Postgres, Supabase, Aurora, Redis/Upstash; `vercel install neon --billing-plan free` example | https://vercel.com/docs/marketplace-storage | 2026-09-17 | S |
| 8 | Native integration: users do not create an account on provider's site; Vercel billing; team-scoped; SSO to provider | https://vercel.com/docs/integrations/create-integration/native-integration ; https://vercel.com/docs/integrations/install-an-integration/product-integration | 2026-09-17 | S |
| 9 | Neon via Vercel: creates a Neon account/org; cannot transfer out; uninstall deletes; no `neon login`; no version choice | https://neon.com/docs/guides/vercel-native-integration | read 2026-12-13 | S |
| 10 | Supabase via Vercel: creates Supabase org/account; Vercel SSO; Vercel bills; limitations | https://supabase.com/docs/guides/integrations/vercel-marketplace | read 2026-12-13 | S |
| 11 | Vercel ToS: Hobby personal/non-commercial; may terminate Hobby without notice; Non-Vercel Services governed by provider terms | https://vercel.com/legal/terms | read 2026-12-13 | S |
| 12 | Hobby included usage, WAF limits, Workflow events 50 k | https://vercel.com/docs/plans/hobby | 2026-11-12 | S |
| 13 | Fair-use guidelines; pause after exceeding; 30 days; no auto resume | https://vercel.com/docs/limits/fair-use-guidelines | 2026-11-12 | S |
| 14 | Workflow: Hobby 50 k events, sleep unlimited, events per step/sleep | https://vercel.com/docs/workflows/pricing | 2026-09-16 | S |
| 15 | Queues: Beta, all plans, delay ≤ 7 days, 1 M ops on Hobby | https://vercel.com/docs/queues ; https://vercel.com/docs/queues/pricing | 2026-09-03 / 2026-08-12 | S |
| 16 | Vercel regions: `sin1` Singapore; default function region `iad1` | https://vercel.com/docs/regions | 2026-08-11 | S |
| 17 | Neon Free: 1 GB/project, 100 CU-hours, autosuspend 5 min, 5 GB egress, PostGIS on all plans | https://neon.com/pricing | read 2026-12-13 | S |
| 18 | Neon regions include `aws-ap-southeast-1` Singapore | https://neon.com/docs/introduction/regions | read 2026-12-13 | S |
| 19 | Neon Auth = managed Better Auth; email+password confirmed | https://neon.com/docs/guides/neon-auth | read 2026-12-13 | S (thin) |
| 20 | Supabase Free: 500 MB, 5 GB egress, 1 GB storage, 50 k MAU, 200 Realtime connections, 2 M messages, 2 projects, paused after 1 week inactivity | https://supabase.com/pricing | read 2026-12-13 | S |
| 21 | Supabase regions include Singapore `ap-southeast-1`, immutable per project | https://supabase.com/docs/guides/platform/regions | read 2026-12-13 | S |
| 22 | Supabase built-in SMTP: team members only, 2/hour; custom SMTP 30/h | https://supabase.com/docs/guides/auth/auth-smtp | read 2026-12-13 | S |
| 23 | Supabase Realtime limits (200 conn, 100 msg/s, 256 KB) | https://supabase.com/docs/guides/realtime/limits | read 2026-12-13 | S |
| 24 | Supabase PostGIS enable steps (plan gating not stated) | https://supabase.com/docs/guides/database/extensions/postgis | read 2026-12-13 | S/M |
| 25 | Supabase passkeys experimental; anonymous users cannot register | https://supabase.com/docs/guides/auth/auth-passkeys | read 2026-12-13 | S |
| 26 | Supabase free projects limit and "paused projects do not count" | https://supabase.com/docs/guides/platform/billing-on-supabase | read 2026-12-13 | S |
| 27 | Upstash Redis Free: 500 k commands, 250 MB, 10 GB bandwidth | https://upstash.com/pricing/redis | read 2026-12-13 | S |
| 28 | Cloudflare D1 Free: 5 M reads/day, 100 k writes/day, 5 GB | https://developers.cloudflare.com/d1/platform/pricing/ | read 2026-12-13 | S |
| 29 | R2 Free: 10 GB-month, 1 M A, 10 M B, free egress | https://developers.cloudflare.com/r2/pricing/ | read 2026-12-13 | S |
| 30 | Workers Free: 100 k requests/day, 10 ms CPU, 50 subrequests | https://developers.cloudflare.com/workers/platform/limits/ | read 2026-12-13 | S |
| 31 | Durable Objects Free: SQLite-backed only, 100 k req/day, hibernation not billed | https://developers.cloudflare.com/durable-objects/platform/pricing/ | read 2026-12-13 | S |
| 32 | R2 requires an "R2 subscription"; card requirement not stated | https://developers.cloudflare.com/r2/get-started/ | read 2026-12-13 | S/U |
| 33 | Turso Free: 100 DBs, 5 GB, 500 M reads, 10 M writes | https://turso.tech/pricing | read 2026-12-13 | S |
| 34 | Prisma Postgres Free: 200 k operations, 2 GB, 50 DBs | https://www.prisma.io/pricing | read 2026-12-13 | S |
| 35 | Xata pricing page lists no numbers; "joint offering" with ClickHouse | https://xata.io/pricing | read 2026-12-13 | S (negative) |
| 36 | Firebase Spark: Firestore caps, no Cloud Storage/Functions, phone auth N/A, buckets only in US regions for no-cost | https://firebase.google.com/pricing | read 2026-12-13 | S |
| 37 | NIP-01: ephemeral kinds 20000–29999 not expected to be stored; single-letter tags indexed | https://raw.githubusercontent.com/nostr-protocol/nips/master/01.md | read 2026-12-13 | S |
| 38 | NIP-44 v2 algorithms, Cure53 audit Dec 2023, no forward secrecy | https://raw.githubusercontent.com/nostr-protocol/nips/master/44.md | read 2026-12-13 | S |
| 39 | NIP-13 PoW: leading zero bits, `nonce` tag | https://raw.githubusercontent.com/nostr-protocol/nips/master/13.md | read 2026-12-13 | S |
| 40 | NIP-09: relays "SHOULD" delete; cannot delete from all relays | https://raw.githubusercontent.com/nostr-protocol/nips/master/09.md | read 2026-12-13 | S |
| 41 | Relay probe: kind 20000 accepted/delivered on primal, nostr.mom, relay.nostr.net, nos.lol (retry); stored for late reader on those; memlay not stored; purplepag.es blocked; nostr.wine paid; others failed | `data/build/research-D/probe.mjs` run against the relays, plus NIP-11 documents fetched from each relay | 2026-12-13 | V (point-in-time) |
| 42 | AES-GCM envelope: 71 B → 99 B → 132 b64 chars; key 43 chars | `data/build/research-D/env.mjs` | 2026-12-13 | V |
| 43 | `nostr-tools` pure+pool bundle: 45.9 kB min, 16.5 kB gzip | esbuild in `data/build/research-D/` | 2026-12-13 | V |
| 44 | Nostr prior art: ntrack (MIT, NIP-44, throwaway key), RoadFlare discussion, bitchat kind 20000 | https://awesome.ecosyste.ms/projects/github.com%2Ff321x%2Fntrack (403 on fetch; from search listing) ; https://gh.r-mj.com/variablefate/roadflare-ios/issues/81 ; https://deepwiki.com/jackjackbits/bitchat/7.6-geohash-event-types | search 2026-12-13 | S (weak) |
| 45 | `web-push`: local VAPID keys, payload encryption, no GCM key needed | https://github.com/web-push-libs/web-push ; npm `web-push` 4.0.0 | 2026-12-13 | S/V |
| 46 | VAPID: no prior registration needed | https://datatracker.ietf.org/doc/html/rfc8292 | read 2026-12-13 | S |
| 47 | iOS Web Push: Home Screen web app, 16.4, user gesture, no developer account | https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/ | read 2026-12-13 | S |
| 48 | Passkeys on Chrome Android 9+, synced and E2E encrypted | https://developers.google.com/identity/passkeys/supported-environments | read 2026-12-13 | S |
| 49 | SimpleWebAuthn server/browser libraries | https://simplewebauthn.dev/docs/ ; npm `@simplewebauthn/server` 14.2.0 | 2026-12-08 | S/V |
| 50 | GitHub REST limits: GITHUB_TOKEN 1,000/h/repo; installs ≥ 5,000/h; content creation 80/min, 500/h; 900 points/min | https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api | read 2026-12-13 | S |
| 51 | Actions `schedule`: min 5 min, delayed under load, disabled after 60 days idle; Actions free for public repos | https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows ; https://docs.github.com/en/actions/administering-github-actions/usage-limits-billing-and-administration | read 2026-12-13 | S |
| 52 | `repository_dispatch`: payload < 64 KB, ≤ 10 top-level properties; PAT classic needs `repo` scope | https://docs.github.com/en/rest/repos/repos#create-a-repository-dispatch-event | read 2026-12-13 | S |
| 53 | Resend Free: 3,000/month, 100/day, 3 domains | https://resend.com/pricing | read 2026-12-13 | S |
| 54 | RA 10173 §21 accountability incl. international transfer; §11(e) retention | https://lawphil.net/statutes/repacts/ra2012/ra_10173_2012.html | read 2026-12-13 | S |
| 55 | Package versions: `@vercel/blob` 2.9.0, `nostr-tools` 2.26.1, `web-push` 4.0.0, `better-auth` 1.7.30, `@better-auth/passkey` 1.7.30, `@neondatabase/serverless` 1.2.2, `@supabase/supabase-js` 2.120.0, `@upstash/redis` 1.41.1, `@libsql/client` 0.18.0, `@vercel/queue` 0.12.0, `workflow` 5.10.1, `postgres` 4.3.0 | npm registry | 2026-12-13 | V |
| 56 | Licences/activity: Supabase Apache-2.0, Neon Apache-2.0, libSQL MIT, Better Auth MIT, workerd Apache-2.0, PGlite Apache-2.0 | GitHub API | 2026-12-13 | V |

## 9. Open risks and unknowns (cheapest way to settle each)

| # | Unknown | Cheapest check |
|---|---|---|
| U1 | Neon free-plan minimum CU and real CU-hours under the pilot write pattern | After Step 1, a 24-hour soak with synthetic Hatid writes; read the Neon usage page |
| U2 | Whether Neon via Vercel Marketplace offers the Free plan | Owner opens the install dialog and screenshots the plan list (do not confirm the install) |
| U3 | Public relay rate limits and long-run reliability (damus.io, offchain.pub failed from my client) | 1 event/10 s soak against 3 relays for an hour; record accept rate; add relay list to config with health checks |
| U4 | strfry ephemeral retention window (observed stored for a late reader; the number is [M]) | Probe with delayed readers at 1, 5, 10 min |
| U5 | Vercel Queues (Beta) and Workflow maturity and delivery delay accuracy for 15-minute timers | Spike: schedule 10 delayed messages, measure lateness; compare with GitHub Actions schedule jitter |
| U6 | Blob `allowOverwrite` + `ifMatch` interaction; real Blob store region choice | Tiny script against a throwaway store once the maintainer creates one (needs the store) |
| U7 | Vercel Hobby tolerance for LGU console use; DPA terms of Neon and Vercel for RA 10173 | Ask Vercel support when an LGU partner exists; read both DPAs (not fetched) |
| U8 | Supabase keep-alive policy (if Supabase becomes primary); PostGIS gating on Free | Supabase support or a test project |
| U9 | Passkey behaviour on low-end Android with no Google account/screen lock; domain-change recovery | Device test matrix on two phones; build recovery codes |
| U10 | R2 card requirement and public-bucket CORS/range behaviour for PMTiles | Owner opens R2 sign-up page and reports; or skip |
| U11 | Resend domain-verification requirement for arbitrary recipients | Read its docs when the maintainer opts in |
| U12 | Hobby active CPU hours at pilot (est. 43 %) | Measure per-handler CPU in the first week via logs; add a guard |
| U13 | Contact opt-in rate for Web Push, battery impact of 10–20 s POSTs on mid-range phones | Pilot telemetry (coarse, anonymous) and a device spike alongside track C's U3 |

## 10. Receipt

- Questions answered: 7 (Q1–Q7). Sources opened or measured: 56 evidence rows (about 45 distinct pages plus 4 measurements: relay probe, envelope size, bundle size, npm/GitHub API).
- Three findings that change the plan most: (1) a Marketplace install creates a provider-side account (Neon, Supabase say so) and Neon free is the best fit (PostGIS, Singapore, no project pause), so the maintainer does one direct sign-up; (2) Hatid uses an E2E blind mailbox (Nostr ephemeral as no-server fallback) so no role can browse positions, with Web Push and delayed messages for overdue alerts; (3) Vercel-native Blob can only run a demo-scale datastore (2,000 advanced ops/month), so the day-one mode is labelled demo and photos always use Blob.
- Unknowns left: U1–U13 above (compute budget, Queues maturity, relay limits, legal DPAs, Hobby tolerance for LGUs).
