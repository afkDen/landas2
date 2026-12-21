# THREAT MODEL: landas2 (LANDAS v1.0)

> Pre-implementation risk assessment, 2026-12-13.
> Starts from: `SPEC.md`, `ARCHITECTURE.md`, `docs/research/A-users-accessibility-law-comparables.md`
> (RA 10173, NPC), `docs/research/D-community-backend.md` (backend, Hatid), `docs/DECISIONS.md`, and the current
> `.github/workflows/*.yml` and `vercel.json`.
> For each trust boundary, list assets and apply STRIDE. Identify abuse cases and assign each mitigation to a component. Section 4 flags unenforced assumptions. Section 9 contains the security review checklist.

**Legend.** Likelihood (L) and impact (I): **H** high, **M** medium, **L** low. **B** = the mitigation blocks acceptance:
the feature and security review both require it. Other mitigations are expected but can be logged as
accepted risk in `docs/SECURITY_REVIEW.md` with a reason.

**Language (scope change, 2026-12-13).** v1.0 ships in English only. Every user-facing text this model requires
(privacy notice, safety and Hatid notices, consent screens, voice prompts, push templates, export footers) is written
in English **and lives in the message files**, never hardcoded, so other languages can be added later without code
changes. Any wording rule here (for example G1) applies to every catalogue added later.

---

## 1. Assets and how sensitive they are

| # | Asset | Where it lives | Class | Why it matters |
|---|---|---|---|---|
| A1 | **Mobility profiles** (wheelchair, cane/senior, blind/low vision, limits, speed) | Device only (IndexedDB); exported as a file | **Sensitive PI** (RA 10173 §3(l): health, age) | Reveals disability and age. Never sent to the server in v1.0 |
| A2 | **Live position** during navigation | Device memory; Capacitor foreground service | PI, safety-critical | A trace shows where a person is and where they live |
| A3 | **Hatid session**: key (URL fragment), ciphertext, route, deadline, status, contact push subscriptions, write token | Key: walker device + contacts' links. Server: ciphertext and metadata in `hatid_sessions`/`hatid_push` | PI; the key is a **bearer secret for someone's location** | Leaked link = live stalking. Server metadata shows when a user walks |
| A4 | **Home, work and saved places** | Device only | PI | Home address; routes start or end there |
| A5 | **Photos** (faces, plates, EXIF GPS, device model) | Device → `landas2-private` Blob → `landas2-photos` after approval | PI (bystanders) until blurred; EXIF = location | Bystander privacy; EXIF can place the reporter at home |
| A6 | **Report and vote locations and times**, post-trip `segment_checks` | Neon `reports`, `report_votes`, `segment_checks`, `audits` | PI when linked to a user (a time-stamped point is a trace) | One pseudonym's reports and checks form a movement history |
| A7 | **Reporter identity**: user id, handle, trust, IP at request time | Neon `users`; Vercel logs | PI | De-anonymising reporters invites retaliation (reporting a barangay official's obstruction) |
| A8 | **Passkeys, sessions, recovery codes, staff invite codes** | Neon (`passkeys`, hashed `sessions` and `recovery_codes`), cookie, user's authenticator | Credentials | Takeover of officer, moderator or admin accounts |
| A9 | **Roles and jurisdiction scope** (`roles.psgc_code`) | Neon | Authorisation data | A wrong scope shows one LGU another's data; an admin grant is total control |
| A10 | **Audit log** | Neon `audit_log` | Accountability record; holds staff ids | Tampering hides misuse; it must not itself leak subjects' data |
| A11 | **Server secrets**: `DATABASE_URL*`, `BLOB_*`, `AUTH_SECRET`, `VAPID_PRIVATE_KEY`, `HATID_SIGNING_SECRET`, `CRON_SECRET`; CI secrets `VERCEL_TOKEN`, APK signing keystore | Vercel env, GitHub Actions secrets, `.env.local` | Secret | Full data access, push impersonation, deploying arbitrary code, signing a malicious APK |
| A12 | **Static navigation data**: basemap, `pedestrian.pmtiles`, graph tiles, search shards, `coverage.json`, `stations.json`, `standards.json`, pack manifests | GitHub Pages `data/v{n}/`; OPFS on devices | Public, but **integrity is safety-critical** | A poisoned graph can send a wheelchair user to steps or a blind walker to an unsignalised crossing |
| A13 | **Live facility status** (lifts, escalators), venue hours, weather overrides | Neon | Public, integrity safety-critical | A stale "lift working" strands a wheelchair user |
| A14 | **Console outputs**: heatmaps, verified barriers, repair records, CSV/PDF exports | Neon views; officers' downloads | Aggregated; PI if k-anonymity fails | Exports leave our control forever |
| A15 | **Availability of the backend** (Vercel Hobby quotas, Neon 100 CU-h/month, Blob 2,000 advanced ops/month) | Vendors | Operational | Quota exhaustion takes Hatid and reporting down (ADR-1 keeps navigation up) |
| A16 | **App code and the build pipeline** (Vercel deploy, Pages deploy, APK release) | GitHub (public AGPL repo from AC28) | Integrity | Whoever controls CI controls what millions of tiles and every user's app say |

## 2. Actors

| Actor | Trust | Wants / can |
|---|---|---|
| Walker (guest or signed-in) | Trusted for their own data only | Navigate, report, share Hatid |
| Trusted contact (Hatid viewer) | Holds a bearer link; no account | See one walker's live position until expiry |
| Moderator, venue manager, organiser | Partly trusted, scoped | Review reports and photos, edit stations and venues, run mapathons |
| LGU/PDAO officer, barangay official | Partly trusted, jurisdiction-scoped, **may be the subject of a report** | Heatmaps, repairs, exports |
| Admin | Highly trusted, few people | Roles, jurisdictions, categories, audit log |
| Owner / operator (personal information controller under RA 10173) | Trusted; holds Neon and Vercel owner access | Can read every row directly in the Neon console |
| Abusive partner or family member | Hostile insider with physical access to the walker's phone | Coerce a Hatid share, read the device, start a share to themselves |
| Stalker or harasser | Hostile outsider | Obtain a Hatid link, profile a reporter's movements |
| Brigader, spammer, sybil farm | Hostile, many cheap accounts | Fake hazards, fake "cleared" votes, flood moderation, inflate trust |
| Local actor hostile to a report (e.g. an obstructing business or official) | Hostile; may hold an officer role | Identify and pressure the reporter, bury the report |
| OSM vandal or careless mapper | Untrusted upstream data | Wrong tags enter the weekly build |
| Supply-chain attacker | Compromised npm or PyPI package, GitHub Action, or download mirror | Run code in CI or in the browser |
| Fork-PR author (public repo) | Untrusted code in CI | Reach secrets through workflow mistakes |
| Third parties that see traffic: GitHub (Pages), Vercel, Neon, push services (Google FCM, Mozilla, Apple, Microsoft), Open-Meteo | Processors or recipients; honest but curious | See IPs, tile areas, push endpoints, request timing |
| Thief with a lost or stolen phone | Hostile, physical | Use open sessions, read on-device data |

## 3. Trust boundaries

```
                                  ┌──────────────────── GitHub (public repo, Actions, Pages) ───────────────────┐
  Geofabrik PBF ─┐  [TB8 untrusted │  pipeline job (contents:read) ──► artifact ──► deploy-pages job            │
  Protomaps    ──┼── upstream data]│  (pages:write, id-token:write only here)        │                          │
  NOAH, PSGC   ──┘                 │  CI job (fork PRs: no secrets) · deploy job (VERCEL_TOKEN) · APK job (keystore)│
                                  └───────────────┬───────────────────────────────┬──────────────────────────────┘
                                                  │ [TB7 static data, public, integrity]│ [TB9 CI → Vercel / Releases]
                                                  ▼                                  ▼
 ┌──────────────── Walker device (TB1: the person's own device; physical-access threats) ─────────────────────┐
 │ React UI ── MapLibre ── Router worker ── Search worker ── Guidance                                          │
 │ Service worker (shell + static data cache) · OPFS (area packs) · IndexedDB (profiles A1, places A4, pins)  │
 │ Capacitor shell (TB6: native ↔ WebView bridge, foreground service, Keystore)                               │
 └───────────────┬─────────────────────────────────────────────────┬─────────────────────────────────────────┘
   [TB2 HTTPS, │ cookie or native bearer, zod at the edge]            │ Hatid link with #k=key (out of band: SMS, chat)
                ▼                                                     ▼
 ┌──── Vercel Functions sin1 /api/* (TB3) ────┐          ┌── Contact's browser: /h/:id viewer (TB5) ──┐
 │ auth · RBAC · rate limits · audit log      │◄─────────┤ polls ciphertext, decrypts locally,       │
 │ app_rw ─┐ console_ro ─┐ (TB4: DB roles)    │          │ registers Web Push                         │
 └─────────┼─────────────┼───────┬────────────┘          └────────────────────────────────────────────┘
           ▼             ▼       │ fixed host, coarse cell           ▲ generic push text only
      Neon Postgres + PostGIS    ├──────────► Open-Meteo             │
      (production / preview / dev)├──────────► Vercel Blob (private | public)
                                  └──────────► Push services (FCM, autopush, APNs web, WNS) ──┘
 GitHub Actions sweep (CRON_SECRET) ──► /api/cron/hatid       snapshot job (snapshot_ro) ──► k≥5 aggregates
```

| Boundary | What crosses it | Main rule |
|---|---|---|
| TB1 device | Everything personal (A1, A2, A4) stays here | Nothing personal leaves without a user action and a stated purpose |
| TB2 device ↔ API | Reports, votes, photos, auth, Hatid ciphertext | Authenticate, authorise per resource, validate with zod, rate-limit, reject cross-origin writes |
| TB3 API ↔ vendors | DB queries, Blob, push, weather | Least-privilege credentials; host allowlists for outbound calls |
| TB4 DB roles | `app_rw`, `console_ro`, `snapshot_ro`, owner (migrations only) | The console role cannot reach base tables; nothing at runtime uses the owner role |
| TB5 Hatid viewer | Bearer link; ciphertext; push subscription | Possessing the link is the whole authorisation, so the link must expire, be revocable and never leak |
| TB6 Capacitor bridge | Native location, TTS, storage | No unverified deep links, no WebView debugging in release, no cloud backup of WebView storage |
| TB7 static data host | Tiles, graph, search, manifests | Integrity from hashes and an immutable versioned layout; no code is ever loaded from Pages |
| TB8 upstream data | OSM extract, Protomaps build, NOAH, PSGC | Untrusted input: checksums, pinned tools, anomaly checks between builds |
| TB9 CI and release | Code to production, data to Pages, APK to Releases | Code from forks never sees secrets; actions pinned by SHA; least-privilege tokens |

**Assumptions that nothing enforces yet** (the build must enforce each; see the cited threats):
the client strips EXIF and blurs faces (R4); the GPS position sent with a vote is real (R2); the Hatid viewer is the
person the walker meant (H1); a Neon preview branch holds no production personal data (I6); Pages serves the bytes
the pipeline built (P2); `workflow_run` only fires after CI on our own `main` (I1, false today, see §7.1).

---

## 4. Threats, mitigations and owners

### 4.1 Hatid safe walk (AC20)

| ID | STRIDE | Threat or abuse case | L | I | Mitigation | Owner | B |
|---|---|---|---|---|---|---|---|
| H1 | I | **Link leakage**: a contact forwards the link, it lands in a group chat, browser sync, or a screenshot; whoever holds it watches the walker live and learns the destination (often home) | H | H | Expiry is mandatory: default = ETA + grace + 1 h, **hard cap 6 h**, never "until I stop". One-tap revoke deletes the row; for 24 hours the viewer then reads only how and when it ended ("Ana stopped sharing the walk at 8:02 pm"; see H8). The walker sees a live **viewer count** (distinct random viewer ids, no IPs stored). The start screen says who can see what, for how long, and that anyone with the link can see it. Viewer: `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex, nofollow`, `Cache-Control: no-store`, no third-party requests, `/h/*` excluded from analytics | Hatid | **B** |
| H2 | I | **Enumeration**: guessing or scraping session ids | M | H | 128-bit ids from `crypto.getRandomValues` (base64url, regex-validated). Unknown ids, and ended ones once their 24-hour note in `hatid_ended` is gone, return the **same** 404 body and similar timing. During those 24 hours an ended id answers with its reason (arrived, stopped, ran out of time) and time only; reaching that answer still needs the 128-bit id, and an ended id cannot be reused for a new share while its note exists. Per-IP limit on viewer GETs. **No endpoint, admin screen or DB role lists sessions**; `console_ro` and `snapshot_ro` have no grant on `hatid_*`. Negative tests prove it | Hatid, account | **B** |
| H3 | I | **Server or DB compromise** reads positions | M | H | E2E: AES-GCM-256 key created on the device and kept only in `#k=`. **Route and ETA are encrypted too** (the route reveals the destination); the server keeps only ciphertext, id, timing, deadline, status flags. Push payloads are fixed templates with no position and no name. Ciphertext, route and push rows are deleted at end; a sweep deletes anything past `expires_at`. The walker's name is also sealed on its own (label `name`) so a contact can still read it after the end; the server holds it only as ciphertext. Vercel logs never record bodies | Hatid | **B** |
| H4 | T, S | **Forged or replayed positions**: someone with the link (who holds the key) or a DB attacker writes a fake position or replays an old one, so the contact thinks the walker is safe or elsewhere | M | H | Writes need the walker's session **and** a per-session write token (random, stored only as an HMAC with `HATID_SIGNING_SECRET`), which is never in the link. The plaintext carries a monotonic `seq`, the device timestamp and the status; AAD = session id ‖ seq, so a ciphertext cannot move between sessions. The server rejects `seq` ≤ last; the viewer rejects non-increasing `seq` and always shows the **position age** taken from inside the ciphertext. Arrival ends the share and deletes the row, so the viewer sees the walk end rather than a stale "arrived". The "arrived" note a contact then reads can be written only by the owner's signed-in `DELETE` with reason `arrived`, never by a link holder | Hatid | **B** |
| H5 | E, I | **Coercion or domestic abuse**: an abuser makes the victim share every walk, or starts a share from the victim's phone to themselves | M | H | No recurring or automatic shares and no "always on". Every share is started by hand and needs a fresh passkey assertion. A persistent on-screen indicator (and the Android foreground notification) shows while sharing; The status line on every screen opens the share, and "Stop sharing on all my devices" (under More info) ends every share of the account. Stopping is one tap with a neutral viewer message. The hard 6 h cap applies. No trip history anywhere (device, server, viewer storage). The safety page explains how to check for active shares and links to help lines | Hatid, Android, trust | **B** |
| H6 | D, S | **Push spam and SSRF**: a link holder registers many endpoints, or a crafted endpoint URL makes our function call internal hosts | M | M | At most 5 subscriptions per session and 10 per hour per IP. **Endpoint host allowlist** (FCM, Mozilla autopush, Apple web push, Windows WNS), `https` only, no redirects. Fixed templates only, so no attacker text reaches anyone's lock screen. Each message kind is sent at most once per check-in cycle (claimed with a conditional UPDATE) | Hatid | **B** |
| H7 | D, R | **Missed overdue alert** (queue failure, Actions sweep hours late or disabled after 60 days of no activity, contact never subscribed), and the contact believes they would be told | M | H | Four paths: a delayed message each share leaves itself for its next due moment (Vercel Queues; the function that receives it is private and the message holds only the share id), a check on every walker update and viewer poll, an opportunistic global sweep at most once a minute per instance, and the Actions sweep, meant for every 5 minutes (authenticated with `CRON_SECRET`, constant-time compare), plus overdue computed in the open viewer itself. The UI says plainly that alerts are best effort, that contacts must turn on notifications, and that LANDAS is not an emergency service (911). A failed sweep run fails the workflow, which GitHub reports to the repository owner | Hatid, trust | **B** |
| H8 | I | **Metadata**: the server knows when user X walks and for how long | H | L | Minimal metadata. The row is deleted at end, so no history remains. `owner_id` exists only while the share is active. At the end a note in `hatid_ended` keeps the share id, the reason (arrived, stopped, expired), the end time and the sealed name for 24 hours, so contacts are not left guessing; it has **no owner, position, route or distance** and is deleted by the Hatid sweep (and the daily retention job) at `purge_at`, which the database caps at 24 hours. No positions in logs. Disclosed in the privacy notice | Hatid | |
| H9 | I | **Lost phone mid-share**: the share keeps running | L | M | The share can be revoked from another signed-in device or after recovery (`DELETE /api/hatid/:id` authorised by `owner_id`). "Sign out everywhere" also ends active shares | Hatid, account | |
| H10 | S | **Phishing look-alikes**: fake "Hatid" links that harvest contacts' details | L | M | The viewer never asks for any data. The safety page shows the real domain. Push permission is requested only after a tap | Hatid, trust | |

### 4.2 Reports, votes, photos, moderation (AC14 to AC16, AC25)

| ID | STRIDE | Threat or abuse case | L | I | Mitigation | Owner | B |
|---|---|---|---|---|---|---|---|
| R1 | T | **Fake hazards to reroute walkers into danger** (e.g. fake "flood" or "blocked" pins push night walkers onto an unlit road), or **fake "cleared" votes** to remove a real hazard | H | H | Publishing needs a passkey account. **Reports can only add cost or exclusions; they never open a segment the baseline marks known-bad**, and routing never breaks a profile's hard limits (enforced in the router, tested). A single report from a low-trust or new (< 24 h) account shows as "unconfirmed" and adds cost instead of a hard exclusion. The flood hard exclusion (AC9) needs one trusted report, two independent reports, or an official source. "Cleared" needs proximity plus trust, and two clears for a hazard that came from a trusted reporter. Velocity rule: more than 10 reports in about 1 km² in 10 minutes from low-trust accounts are held for a moderator. Read-only kill switch (§7.5) | reports, routing | **B** |
| R2 | S | **Spoofed proximity**: GPS is client-supplied, so confirmations can come from anywhere | H | M | Proximity is necessary, not sufficient. Weight by trust. Trust grows only from confirmations by independent higher-trust users or moderators, capped per day. Confirmations from accounts created together, from the same IP /24 or from the same device key count once. Reporters cannot vote on their own reports (unique index plus check) | reports | **B** |
| R3 | S, D | **Sybil farms** that inflate trust or k-anonymity counts | M | M | Per-IP-hash account creation limits. Trust starts at 0 and caps per day. Only accounts above a trust floor count toward k (C1) and toward permanent verification. Moderator tooling flags clusters | account, reports | |
| R4 | I | **Photo privacy bypass**: a modified client uploads un-blurred faces or plates, or keeps EXIF GPS | M | H | Upload tokens come from the function after auth and rate limits; they are scoped to the **private** store, `image/jpeg` or `image/webp` only, ≤ 300 KB, random path. After upload a pure-JS server check reads magic bytes, rejects any EXIF, XMP or GPS segment and bounds the dimensions. Moderators view private photos **only through an authenticated function proxy** (no public URL). The moderator screen re-runs face detection and blocks "approve" while an unblurred face is detected. Only approved photos are copied to the public store, under a new random name. Rejected photos are deleted at once; pending photos older than 14 days are deleted | reports | **B** |
| R5 | T, D | **Malicious uploads**: polyglots, SVG with script, decompression bombs, illegal content (including child sexual abuse material) | M | H | No SVG or HTML types. Content-type allowlist with magic-byte check. Size cap, decoded-pixel cap. Photos are served from the Blob origin (not ours) with `nosniff`. Nothing is public before moderation. A takedown and preservation procedure for illegal content (see open question Q5) | reports, trust | **B** |
| R6 | E, I | **Stored XSS** in report notes, handles, mapathon names, venue hours or OSM names, shown to moderators and officers (high-value sessions) | M | H | React escaping only. Lint **error** on `dangerouslySetInnerHTML`, `innerHTML`, `Map#setHTML` and `Popup#setHTML` (use `setDOMContent` or `setText`). Zod: NFC normalise, strip control characters and bidi overrides, length caps (note ≤ 500, handle 3–24 `[a-z0-9_]`). Links taken from data (OSM `website`) render only for `http(s)` with `rel="noopener noreferrer nofollow ugc"`. Strict CSP (§6.1) as the second layer. Free text is never auto-published: it waits for moderation | scaffold, reports, console | **B** |
| R7 | I | **Reporter de-anonymisation in public data**: the public report API exposes reporter handles or exact times; one pseudonym's reports trace their movements | M | H | Public `GET /api/reports` returns no reporter id or handle, times rounded to the hour, geometry snapped to the segment. "My reports" is visible only to the reporter. Moderators see a **per-report alias** plus a trust band by default; viewing a reporter's full history is a separate action that requires a reason and is written to the audit log (§7.4) | reports, account | **B** |
| R8 | I | **Trip traces in post-trip checks and votes**: `segment_checks` (user, segment, time) is a record of where someone walked | H | M | Checks are stored **without `user_id`**; deduplication uses a salted hash with a daily salt kept 30 days, times truncated to the day (§7.3). Votes keep `user_id` only until the report closes plus 30 days, then only tallies remain | reports | **B** |
| R9 | I | **Harassment content** naming people in free text (RA 11313 context) | M | M | Category-first reports; the note field carries a hint "describe the barrier, not people". Moderators remove personal details. No "danger zone" or crime layer (SPEC non-goal) | reports | |
| R10 | D | **Moderation flooding** | M | M | Per-user and per-area caps (§6.4), a queue priority by trust, bulk reject. The kill switch stops intake | reports | |
| R11 | I | **Offline queued pins** on a guest device are a location trail | M | L | Pins are kept on the device ≤ 30 days. They are never auto-published at sign-in: "You have 3 saved pins. Publish?" with a list | offline, reports | |
| R12 | D, T | **Photo flag abuse**: a brigade flags good photos to hide them, or a script uses the flag endpoint to find photos or learn who flagged | M | L | Hiding is the safe direction (a photo hides; nothing goes public). A photo hides only at weight 2 from 2+ flaggers: an account a day old with trust not below 0 counts 1, a signed-out browser (daily IP key) or new account 0.5, one flag per photo per flagger. 20 flags a day per IP key and per account. The endpoint answers 202 for every well-formed request (unknown, pending, repeat), has no GET and nothing lists photos or flags. Hiding is audited; a moderator keeps (flags cleared) or takes down (public file deleted). Residual: a URL someone already saw stays reachable until takedown; daily IP keys rotate, so one person can count twice across days | reports | |
| R13 | I, D | **Report messages leak or spam**: a push to someone who did not opt in, a lock screen showing a place, or a vote brigade turning into a message flood | M | L | `report_push` rows exist only after the reporter's tap; endpoints limited to known push services (same allow-list as Hatid, H6); a fixed payload with no id, place or text, the sentence saved on the phone; at most 6 messages a day per person; 404/410 endpoints removed; 5 sign-ups per account; rows deleted with the account | reports | |

### 4.3 LGU/PDAO console, moderator and admin (AC21, AC25)

| ID | STRIDE | Threat or abuse case | L | I | Mitigation | Owner | B |
|---|---|---|---|---|---|---|---|
| C1 | I | **k ≥ 5 bypass**: a narrow jurisdiction (a small barangay), category filters, short time windows, or a reporter who is one real person plus sybils | M | H | k counts **distinct reporters above the trust floor** plus independent sources, and it is applied **after every filter**. Fixed grid (one cell size and origin for everyone, no client-chosen grid), fixed time buckets (calendar month or quarter), a fixed category list. When a jurisdiction has fewer than k visible cells, it gets a jurisdiction-level count only, or "not enough reports" | console | **B** |
| C2 | I | **Differencing**: subtracting overlapping views (city vs barangay, two adjacent jurisdictions, totals minus visible cells, before and after a known report) | M | H | Every cell belongs to exactly one jurisdiction by its centroid; counts are never clipped. **No total includes suppressed cells**; show "N hidden cells", never their sum. Counts rounded to the nearest 5 above k. The console reads a **daily precomputed aggregate** (§7.2), not live tables, so a single new report cannot be watched appearing | console | **B** |
| C3 | I | **Repeated or scripted queries** to rebuild individual points | L | M | Precomputed aggregates make repetition pointless. Console read rate limit. Every console view and export is written to the audit log (actor, jurisdiction, filter) | console, account | |
| C4 | E | **Officer overreach**: an officer requests another jurisdiction, or widens scope through request parameters | M | H | Scope is derived on the server from `roles` (the `psgc_code` and its descendants). Request parameters can only narrow it. Every console query is joined to the jurisdiction geometry. Defence in depth: Postgres RLS on console views keyed by `set_config('app.psgc_scope', …)`. Negative tests: officer A gets 403 or empty results for B's cells, repairs and exports | account, console | **B** |
| C5 | I | **Officers see individuals**: individual records needed for repairs carry reporter data | M | H | Officers see individual **verified barriers only**: an infrastructure fact with segment, category, verification date, approved photos. Never reporter id, alias, handle, report times finer than the date, votes, notes that have not been moderated, trips or Hatid. `console_ro` is granted only these views. *Status 2026-12-20:* the console API exists (`server/console`); until the views migration lands its reads run on `app_rw` with aggregate-only SELECT lists, and tests check every console response and export for account ids and handles and the `console_ro` grant list (`server/console/console.db.test.ts`) | console, account | **B** |
| C6 | I, R | **Exports leak or get altered**: CSV formula injection, or a PDF passed off as a compliance certificate | M | M | CSV cells starting with `= + - @ \t \r` are prefixed with `'`. UTF-8 with BOM. Each export carries a footer: "BP 344 benchmark evidence (not a compliance certificate)", the data version, the generation time and an export id that the audit log records (watermark). Exports contain only C5 fields. *Status 2026-12-20:* done in `server/console/export.ts` (label at top and bottom of the CSV and on every PDF page, export number in the file name, footer and audit row; 10 exports a day) | console | **B** |
| C7 | E | **Role escalation**: admin grant abuse, invite-code reuse, "first user becomes admin" | L | H | The first admin is bootstrapped by a CLI script run with the maintainer DB role, never by a web route. Staff invite codes: single-use, ≤ 72 h, bound to a role and a `psgc_code`, stored hashed, audit-logged. Role grants and revokes need a fresh passkey assertion (≤ 5 min) and `userVerification: required`. Admins cannot grant admin to themselves. Demo accounts exist only in demo jurisdictions, are flagged `is_demo`, and the production seed creates no usable demo credentials | account | **B** |
| C8 | T, R | **Audit log tampering** or gaps | L | H | `app_rw` has INSERT only (no UPDATE, DELETE or TRUNCATE); a trigger rejects changes; the table is owned by the migration role. Each row carries `prev_hash` (a hash chain), checked by the security test and the monthly snapshot. It records actions on privileged writes, console reads, exports and reporter-history reveals. It stores no subject coordinates, no Hatid ids and no free text from reports | account | **B** |
| C9 | T | **Malicious weather or flood override** by a moderator or LGU account that reroutes everyone | L | M | Overrides are jurisdiction-scoped, limited to 72 h, labelled in the UI with source and expiry, and audit-logged. An admin can clear them | modes | |
| C10 | T | **Venue manager** sets false hours or lift status | L | M | Scoped to the venues assigned to them; changes logged; walker "still broken" reports raise a conflict flag | places | |

### 4.4 Authentication, sessions and the API

| ID | STRIDE | Threat | L | I | Mitigation | Owner | B |
|---|---|---|---|---|---|---|---|
| A1 | S | **Session theft** (XSS, a shared or stolen device) | M | H | Cookie `__Host-landas_sid`: `Secure; HttpOnly; SameSite=Lax; Path=/`, no `Domain`. 256-bit random id, only its SHA-256 stored. Walker sessions: 30 days sliding. **Staff sessions: 12 h absolute, 30 min idle**. The id rotates on login and on role change. Logout deletes the row. "Sign out everywhere". Never in `localStorage` | account | **B** |
| A2 | S | **CSRF** | M | H | SameSite=Lax, plus an `Origin` check against an allowlist on every non-GET request, plus `Content-Type: application/json` required. No state change on GET | account | **B** |
| A3 | S | **Credential stuffing or recovery-code brute force** | M | H | Passkeys are phishing-resistant. Recovery codes: 10 codes of 128 bits each, stored as SHA-256, 5 attempts per hour per account and 10 per hour per IP-hash. Using one revokes every session and requires a new passkey. Login and registration limits as in §6.4 | account | **B** |
| A4 | E | **IDOR and missing RBAC** on any handler | M | H | One `requireRole(role, scope)` / `requireOwner()` wrapper; a route table test fails the build when a handler has no policy. Default deny | account | **B** |
| A5 | T | **Injection** | L | H | Drizzle parameterised queries; raw SQL only through the tagged `sql` template; `sql.raw` banned by lint. Zod `.strict()` at every handler | account | **B** |
| A6 | I | **Error leakage** | M | L | RFC 9457 problem+json with generic `detail`; stack traces only in server logs, and those logs never contain bodies, cookies or coordinates | account | |
| A7 | D | **Economic DoS**: hammering endpoints to burn Vercel Hobby CPU, Neon CU-hours or Blob operations | M | M | A cheap per-instance pre-filter before the DB limiter. Cached public GETs (`s-maxage` on report tiles, the Hatid viewer is not cached, because each poll counts its viewer; it is limited to 60 polls a minute per IP). Body cap 16 KB. Kill switch and read-only mode in Edge Config. ADR-1 keeps navigation working. Vercel Firewall rate-limit rules where Hobby allows them (check the current allowance) | account, modes | |
| A8 | S | **Passkeys inside the Capacitor WebView** fail, or tempt a weaker fallback | H | M | See §7.6: the app shows the live site, so the RP ID and the cookie are the site's own; `assetlinks.json` names the app by its certificate and the server accepts that one app origin. Without WebView support, sign in in the browser. Never a password, never a token in `localStorage` | Android, account | **B** |

### 4.5 Device, offline and Android

| ID | STRIDE | Threat | L | I | Mitigation | Owner | B |
|---|---|---|---|---|---|---|---|
| D1 | I | **Lost or shared phone** exposes profiles (A1), home and work (A4), pins | M | M | Rely on the device lock. "Clear all LANDAS data on this device" in settings (IndexedDB, OPFS, caches, service worker). No server copy exists to leak. Profiles never in URLs | profiles, offline | |
| D2 | I | **Android cloud or ADB backup** copies WebView storage (profiles) to Google Drive | M | M | `android:allowBackup="false"` (or data-extraction rules excluding the WebView), `usesCleartextTraffic="false"`, WebView debugging off in release, `server.url` is the live HTTPS site only, no `allowNavigation` (`scripts/android-check.mjs`) | Android | **B** |
| D3 | E | **Deep-link hijack**: a Hatid link or a sign-in code captured by another app | L | H | No custom URL scheme and no link filters: the app takes no links or sign-in codes. Hatid links open in the browser viewer | Android | **B** |
| D4 | I | **Service worker caches personal API responses** | M | M | Runtime caching only for the shell and for Pages data. `/api/*` and `/h/*` are `NetworkOnly`. Authenticated responses are `Cache-Control: no-store` | offline | **B** |
| D5 | I | **Third parties learn locations from tile requests**: GitHub sees IP plus z15 tiles, which follow a walker's route | H | L | Requests to Pages carry no cookies (`credentials: 'omit'`) and no referrer path. Prefer downloaded packs during navigation. Disclosed in the privacy notice (GitHub listed as a recipient) | map, offline, trust | |
| D6 | I | **Analytics leaks** ids or paths | M | M | Only cookieless, aggregate analytics. `/h/*` excluded; ids stripped from paths; no coordinates in events | scaffold, trust | **B** |
| D7 | T | **Malicious APK** (signing key stolen, or a look-alike APK) | L | H | Keystore only in a protected `release` environment of GitHub Actions, used only by tag builds from `main`. SHA-256 of the APK and the signing-certificate fingerprint published on `/about` and in the release notes. Permissions: fine location plus the foreground-service location type only, no background location | Android | **B** |

### 4.6 Static data pipeline and publishing (A12)

| ID | STRIDE | Threat | L | I | Mitigation | Owner | B |
|---|---|---|---|---|---|---|---|
| P1 | T | **OSM vandalism or bad tags**: steps retagged as a ramp, an unsignalised crossing tagged `traffic_signals` | M | H | Per-area diff against the previous build. When safety-critical attributes (steps, kerb, crossing, elevator, incline) change for more than a set share of edges in a city, or more than a fixed number of edges in a z12 tile, the publish stops for review (logged in the run summary). Raw values keep `source` and extract date. UI and voice never claim "safe". Freshness is shown | graph, publishing | **B** |
| P2 | T | **Tampered or corrupted data on Pages or in OPFS** | L | H | `data/v{n}/manifest.json` lists the SHA-256 and size of every file. The client verifies **area packs and graph tiles in packs** before use offline and rejects a mismatch. Online graph tiles carry a per-tile CRC or hash in the manifest. Published versions are immutable; `latest.json` only moves forward (the client refuses a lower `n`) | publishing, offline, graph | **B** |
| P3 | T | **Upstream supply chain**: Geofabrik PBF, Protomaps build, Planetiler JAR, NOAH mirror, PyPI | L | H | Geofabrik `.md5` checked. Planetiler pinned by version and SHA-256. `pip install --require-hashes` from a lock file. `pmtiles` CLI pinned by checksum. Downloads only over HTTPS from named hosts | graph, tiles | **B** |
| P4 | E | **Pages deploy token misuse** | L | H | Build job: `contents: read`. Only the deploy job has `pages: write, id-token: write`, inside the `github-pages` environment restricted to `main` | publishing | **B** |
| P5 | T | **Stale data treated as live**: old packs, old lift status (A13), stale weather | H | H | See G2 and G3 | offline, places, modes | **B** |

### 4.7 CI, repository and secrets (A11, A16)

| ID | STRIDE | Threat | L | I | Mitigation | Owner | B |
|---|---|---|---|---|---|---|---|
| I1 | E | **Fork PR deploys to production** through `deploy.yml`. Today it triggers on `workflow_run` with only `branches: [main]`, which matches the **head branch name**, so a fork PR from a branch called `main` passes, then the production job checks out `workflow_run.head_sha` (the fork's code) and runs `vercel build` with `VERCEL_TOKEN` | M once the repo is public | **H** | Guard the production job with `github.event.workflow_run.event == 'push'` **and** `github.event.workflow_run.head_repository.full_name == github.repository` **and** `head_branch == 'main'`. Put `VERCEL_TOKEN` in a `production` environment restricted to `main`. Must be fixed **before the repo is made public** (§7.1) | scaffold (release re-checks) | **B** |
| I2 | T | **Unpinned actions and tools**: `actions/*@v4`, `npx --yes vercel@latest`, `npx --yes impeccable`, `@lhci/cli@0.16` | M | H | Pin every action by full commit SHA (Dependabot keeps them current). Make Vercel CLI, impeccable and LHCI exact-pinned devDependencies run from the lockfile | scaffold, release | **B** |
| I3 | T | **Install scripts in CI** run with `VERCEL_TOKEN` in the job environment (job-level `env:` today) | M | H | `npm ci --ignore-scripts` plus an explicit allowlist of rebuilds. Secrets scoped to the one step that needs them, not the job | scaffold, release | **B** |
| I4 | I | **Secrets committed or printed** in a public repo, or `VITE_`-prefixed secrets shipped to the client bundle | M | H | gitleaks in CI on the diff and on `dist/`. GitHub secret scanning with push protection turned on when the repo goes public (owner setting). A build check fails when any env name starting with `VITE_` matches a secret name. Never `echo` env values; `set +x` around Vercel CLI. Artifacts never include `.vercel/` | scaffold, release | **B** |
| I5 | E | **Over-broad tokens**: `pull-requests: write` at workflow level | L | M | `permissions: {}` at the top, granted per job. `pull_request_target` banned | release | |
| I6 | I | **Neon preview or dev branches copied from production** hold real personal data, and preview deployments are public URLs | M | H | Preview and dev branches come from a schema-plus-seed parent, never from `production` (§7.7). Vercel Deployment Protection on previews | account, release | **B** |
| I7 | I | **Vulnerable or malicious dependencies** | M | H | `npm audit` and `npm audit signatures` in CI. Review of the lockfile diff for new packages. Renovate or Dependabot with a release-age delay. No CDN scripts: everything self-hosted (MediaPipe WASM and models included) | scaffold, security | |
| I8 | R | **AGPL obligations**: users of the hosted service must be able to get the exact source | L | L | `/about` links the deployed commit SHA | trust | |

### 4.8 Safety-critical wrong guidance

| ID | Threat | L | I | Mitigation | Owner | B |
|---|---|---|---|---|---|---|
| G1 | A prompt implies "safe to cross" or claims a signal works | M | H | Voice and text describe facts only ("signalised crossing, signal state unknown"). A test bans the word "safe" next to a crossing in the English message catalogue (and in any catalogue added later) | guidance, profiles | **B** |
| G2 | **Stale lift or escalator status** strands a wheelchair user | H | H | Each status has a TTL (e.g. 24 h for "working", 7 days for a planned outage window). After the TTL it degrades to **Unknown** with a route caution (AC17). Routing treats Unknown per the profile's cautious or optimistic setting. The time since the last update is shown and spoken | places, routing | **B** |
| G3 | **Stale offline pack or stale hazards** while offline | M | H | The pack age is shown on the route and in guidance. Above 30 days: a warning; temporary hazards cached offline show their age and drop after their lifespan even offline | offline | **B** |
| G4 | A sparse area is presented as fully mapped | M | H | Coverage and confidence labels (AC3), and the passability summary lists unknowns (AC6) | graph, routing, planning | **B** |
| G5 | Users treat Hatid or LANDAS as an emergency service | M | H | Safety notice in onboarding, on Hatid start and on `/safety`: "navigation aid, not an emergency service; call 911" | trust, Hatid | **B** |
| G6 | GPS drift near crossings or junctions causes wrong turns | H | M | Position filtering, prompts timed by speed, "confirm your side of the road" at complex crossings. Not security, recorded here because the harm is physical | guidance | |

---

## 5. Privacy requirements for the build (RA 10173)

### 5.1 Data minimisation (the rules)

1. Profiles, saved places, routes, searches and trips **never leave the device** in v1.0. Routing and search are local.
2. The server holds a user as: random id, a pseudonymous handle (randomly generated by default, with a warning not to use a real name), locale, trust. No name, email, phone, birth date or age.
3. **Accounts are for adults (18+)**, affirmed at sign-up; a caregiver can keep a profile for a child on their own device (research A, open risk 7).
4. Coordinates are never in URLs or query strings (except the 0.1° weather cell), and never in logs.
5. IPs are never stored; rate-limit keys use an HMAC of the IP with a daily rotating salt.
6. The weather proxy sends Open-Meteo only the 0.1° cell, never a user IP or position.
7. Analytics are cookieless and aggregate only, with no ids, no coordinates and no `/h/*`.

### 5.2 Retention per table and store

The daily Vercel cron (`server/retention.ts`) enforces all operational retention rules below (sessions, recovery
codes, auth challenges, rate limits, expired Hatid sessions, weather overrides, stale photos with fail-closed
Blob deletion across both stores, expired or closed temporary reports, closed report votes, permanent report
timestamp truncation, segment checks, and mapathon audits older than 1 year) and writes counts to the audit
log after the cleanup batch. Hatid has its own sweep (`GET /api/cron/hatid`, every 5 minutes from
`.github/workflows/hatid-sweep.yml`, plus a check on every Hatid request). Only 2-year
`audit_log` pruning (due 2028; needs the migration role) remain future work. See [operations](OPERATIONS.md)
for monitoring and verification.

| Store | Kept | Then |
|---|---|---|
| `users` | Until confirmed deletion | The request removes the live account and credentials immediately. There is no undo window. Backup history expires separately. |
| `passkeys` | While the account exists | Deleted with the account or on revoke |
| `sessions` | 30 days sliding (walker), 12 h (staff) | Expired rows purged daily |
| `recovery_codes` | Until used or regenerated | Used codes purged daily |
| `roles` | While granted | Revoked rows deleted; the history stays in `audit_log` |
| `reports` (temporary) | Category lifespan | Deleted 30 days after expiry or clearing (after any attached photo Blobs and rows are removed) |
| `reports` (permanent) | As an infrastructure record | `reporter_id` set to NULL when the account is deleted; exact `created_at` truncated to the date after 30 days; unmoderated notes deleted at verification |
| `report_votes` | Until the report closes, plus 30 days | Rows deleted daily 30 days after `closed_at`; report tallies arrive with the voting feature |
| `photos` | Pending ≤ 14 days; rejected: deleted; approved: with the report | Pending > 14 days, rejected rows, and temporary-report photos 30 days after expiry or clearing have Blob objects deleted (fail-closed across both stores) before row deletion in the daily job; immediate deletion on rejection arrives with moderation |
| `segment_checks` | No `user_id` at all (§7.3); dedup hash kept 30 days | Aggregated into segment confidence; rows deleted after 90 days |
| `repairs` | As a civic record | `officer_id` kept (accountability, disclosed) |
| `audits` (mapathon) | Mapathon end + 1 year | `auditor_id` set to NULL daily when `mapathons.ends_at` is over 1 year past; answers kept |
| `photo_flags` | Until a moderator reviews the photo, or with the photo | Deleted on review (keep or takedown) and with the photo row |
| `report_push` | While the reporter keeps messages on | Deleted on "Stop these messages", when the push service says the endpoint is gone, and with the account |
| `hatid_sessions`, `hatid_push` | Active share only; hard cap 6 h | Deleted on arrival, revoke or expiry; a sweep every 5 min (and on Hatid requests, at most once a minute) removes anything past `expires_at` |
| `hatid_ended` | 24 h after a share ends (database check) | Share id, reason, end time and sealed name only. Deleted at `purge_at` by the Hatid sweep and the daily retention job; never linked to an account |
| `weather_overrides` | `until` + 30 days | Deleted |
| `rate_limits` | Current windows | Rows older than 24 h deleted |
| `sync_consents`, `synced_items` (backup of needs and places) | While backup is on and used | Deleted at once when backup is turned off (cascade) or the account is deleted; a backup no device used for 13 months is deleted daily; deletion markers after 90 days. Bodies are AES-256-GCM ciphertext |
| `audit_log` | 2 years (subject to review; log the decision) | Deleted in whole months, hash chain re-anchored |
| Vercel logs | Vendor retention (short on Hobby; confirm) | No bodies, cookies or coordinates are ever logged |
| Neon point-in-time history | Vendor restore window on the free plan (confirm) | Disclosed: deleted data can survive in backups for that window |
| Device: queued pins | ≤ 30 days | Purged on the device |

### 5.3 Consent and notice points

| Moment | What the user is told or asked |
|---|---|
| First run | Short privacy summary: what stays on the device (everything by default), link to `/privacy` |
| Before the OS location prompt | Why, and that location stays on the device |
| Choosing a mobility profile | "This stays on your phone. It describes health or age, so we never upload it" |
| Creating an account | Notice: pseudonymous handle, what is stored, 18+ affirmation, link to the notice |
| Publishing a report | "The place and time (rounded) become public; moderators see a pseudonym" |
| Adding a photo | Blur review screen; "make sure no face or plate is visible"; consent that the photo is published after review |
| Starting Hatid (each time) | What is shared (position, route, ETA, status), for how long, that anyone with the link can see it, how to stop it |
| Contact turns on notifications | What we keep (the push subscription) and that it is deleted when the share ends |
| Post-trip questions | Opt-in the first time; can be turned off |
| Staff enrolment | Confidentiality undertaking and permitted use of console data, recorded with the role grant |
| Turning on backup of needs and places (`/account/backup`, per device) | Separate, specific, explicit consent for sensitive PI (AC5): names what is kept (needs and limits, saved places, home and work) and what never is, that it is health information, who can see it, how to turn it off (which deletes the copy). Signing in never turns it on |

### 5.4 Export and deletion (AC25)

- `GET /api/me/export` (fresh passkey assertion, 3 per day): JSON with the user row, passkey metadata (no keys),
  sessions, roles, reports, votes, photo links, mapathon audits, active Hatid metadata. Device data export
  (profiles, places) is a local file from settings; when backup is on, the export also lists the backed-up needs,
  places and home/work (decrypted), and deletion removes them.
- `DELETE /api/me` requires fresh authentication. The request removes the live user row, credentials, sessions,
  pending sign-ins, grants, Hatid shares, votes, photo rows and unverified reports immediately, without an undo
  period or a scheduled purge. Verified reports lose their reporter link and note. Mapathon audits lose
  `auditor_id`. Staff actions stay in the audit log for accountability. The response describes retained records.
  Both Blob stores are deleted first via `deletePhotoBlobs`, failing closed if any required token
  (`BLOB_READ_WRITE_TOKEN` or `BLOB_PRIVATE_READ_WRITE_TOKEN`) is missing or a Blob API call fails, before the
  database batch runs (returning 500 without clearing the session cookie on failure). Because Blob storage
  and Postgres are not cross-system atomic, a database error after Blob removal leaves rows intact for retry;
  verify both stores independently if an error occurs mid-deletion. Backup history can
  outlive the live row until the provider's restore window expires.
- "Clear this device" removes IndexedDB, OPFS, caches and the service worker.

### 5.5 Breach handling (NPC)

- NPC Circular 16-03: when a breach involves sensitive PI or data that could enable identity fraud and is likely
  to cause serious harm, notify the **NPC and the affected people within 72 hours** of knowing about it. (Research A
  could not open privacy.gov.ph; trust checks for later amendments.)
- trust writes `docs/INCIDENT_RESPONSE.md`: who decides (the maintainer as controller), contain (kill switch, rotate
  secrets in Vercel and GitHub, revoke sessions), assess (which tables; Hatid ciphertext without keys counts as
  unreadable), notify (NPC template, user notice in-app), log (keep an incident record even when notification is
  not required).
- Secrets rotation runbook: `AUTH_SECRET`, `HATID_SIGNING_SECRET` (ends active shares), VAPID (contacts must
  resubscribe), Blob tokens, DB role passwords, `VERCEL_TOKEN`, APK keystore (cannot rotate; protect).

### 5.6 Privacy notice outline (`/privacy`, English for v1.0, trust)

1. Who we are: the controller (operator identity, Q1), the data protection officer contact.
2. What stays on your device (profiles, places, routes, trips) and why we never see it.
3. What we collect when you sign in, report, vote, upload a photo, answer post-trip questions, or use Hatid: the
   fields, the purpose, the legal basis (consent; legitimate interest for safety moderation), and the retention (§5.2).
4. Sensitive personal information: profiles are health or age data, which is why they stay on the device.
5. Who else sees data: moderators (pseudonym), LGU officers (k ≥ 5 aggregates and verified barriers only), the
   public (reports without identity), processors and recipients (Vercel and Neon in Singapore, GitHub for static
   data in the US, push services, Open-Meteo receives only a coarse grid cell). Cross-border transfer noted.
6. Hatid: end-to-end encryption, what the server can and cannot see, link safety, no history.
7. Your rights: access, export, correction (handle), deletion, objection, complaint to the NPC; how to use each in-app.
8. Security measures in plain words; breach notification commitment.
9. Children: accounts are 18+.
10. Changes to this notice, the date, and the version.

---

## 6. Security baseline for the build

### 6.1 Headers (Vercel, `vercel.json` `headers`, set in scaffold)

Every response:

```
Strict-Transport-Security: max-age=63072000; includeSubDomains
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
X-Frame-Options: DENY
Cross-Origin-Opener-Policy: same-origin
Permissions-Policy: geolocation=(self), camera=(self), microphone=(self), payment=(), usb=(), serial=(), bluetooth=(), interest-cohort=()
Content-Security-Policy:
  default-src 'self';
  script-src 'self' 'wasm-unsafe-eval';
  worker-src 'self' blob:;
  connect-src 'self' https://afkden.github.io https://*.public.blob.vercel-storage.com;
  img-src 'self' data: blob: https://*.public.blob.vercel-storage.com;
  font-src 'self'; style-src 'self'; manifest-src 'self'; media-src 'self';
  object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none';
  upgrade-insecure-requests
Content-Security-Policy-Report-Only: require-trusted-types-for 'script'
```

- No `'unsafe-inline'` or `'unsafe-eval'` for scripts. Add `'unsafe-inline'` to `style-src` only when a measured need
  appears, and log it in DECISIONS. `'wasm-unsafe-eval'` is for MediaPipe; `blob:` workers are for MapLibre (or use
  MapLibre's CSP build and drop `blob:`). Replace the Blob wildcard with the exact store host once it is known.
- `/h/*`: additionally `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex, nofollow`, `Cache-Control: no-store`.
- `/api/*`: `Cache-Control: no-store` unless an explicit public cache is set; `Cross-Origin-Resource-Policy: same-origin`.
- GitHub Pages cannot set headers. It serves only data, never code the app executes.

### 6.2 Cookies

Session cookie `__Host-landas_sid`, `Secure; HttpOnly; SameSite=Lax; Path=/`, no `Domain`, `Max-Age` per §4.4 A1.
No other cookies. No consent banner is needed because nothing non-essential is set.

### 6.3 CORS

The API is same-origin: no `Access-Control-Allow-Origin` header, also for the Android app, which shows the site itself (§7.6).
Never `*` on `/api/*`. Pages serving `*` for public data is fine.

### 6.4 Rate limits (Postgres token bucket; keys are HMAC(IP, daily salt) or the user id)

| Endpoint | Limit |
|---|---|
| `auth/register` | 5 per hour per IP-hash |
| `auth/login` | 10 per 15 min per IP-hash and per credential id |
| `auth/recovery` | 5 per hour per account, 10 per hour per IP-hash |
| `reports` create | 5 per 10 min and 20 per day per user; 5 per day for accounts < 24 h old; area velocity hold (R1) |
| `reports/:id/votes` | 1 per report per user; 100 per day per user |
| `photos/:id/flags` | 20 per day per IP-hash and 20 per day per account; 1 per photo per flagger |
| `me/report-push` | 10 sign-ups per hour, 5 per account; 6 messages a day per account |
| `photos` upload token | 10 per day per user |
| `checks` | 2 per trip, 20 per day per user |
| `hatid` create | 10 per day per user; 2 active at once |
| `hatid/:id/pos` | 1 per 3 s per session; body ≤ 2 KB (route upload ≤ 32 KB once) |
| `hatid/:id` viewer GET | 30 per min per IP-hash per session; cached 5 s |
| `hatid/:id/push` | 5 subscriptions per session; 10 per hour per IP-hash |
| `weather` | 60 per min per IP-hash; cached 15 min per cell |
| `console/*` reads | 120 per min per user; exports 10 per day per user |
| `me/export` | 3 per day per user |
| `admin/roles` | 20 per day per admin |
| Everything else | 300 per min per IP-hash |

### 6.5 Input validation and output encoding

- Zod `.strict()` schemas at every handler; downstream code uses only the parsed value. 422 with problem+json.
- Strings: NFC normalise, strip C0/C1 control characters and bidi override characters, length caps.
- Coordinates: finite numbers inside the Philippines bounding box (lon 114 to 127, lat 4 to 21.5); bbox queries capped
  in area; pagination capped.
- Ids: uuid or 22-character base64url (Hatid); enums for category, tier, role, status.
- Hatid ciphertext: base64url, bounded length; `seq` a positive integer.
- Body size ≤ 16 KB (JSON) except the bounded Hatid route upload.
- Output: React escaping; lint bans listed in R6; CSV escaping per C6; the PDF generator draws text only (no HTML
  rendering); URLs from data are `http(s)` only.

### 6.6 Dependencies and CI

- Actions pinned by commit SHA; `permissions: {}` at workflow level, granted per job; no `pull_request_target`; fork
  PRs never reach secrets; deploy, Pages and release jobs run in protected environments restricted to `main` or tags.
- `npm ci --ignore-scripts` with an allowlist; exact-pinned CLIs from the lockfile (no `@latest`, no unpinned `npx --yes`).
- `npm audit --omit=dev` (runtime), `npm audit signatures`, gitleaks, and a bundle scan for secrets on every CI run.
- `pip install --require-hashes` in `pipeline/`; checksums for every downloaded tool and dataset.
- Dependabot or Renovate for npm, pip and actions, with a minimum release age.
- `SECURITY.md` with GitHub private vulnerability reporting; secret scanning push protection on (owner).

### 6.7 Postgres roles and grants (account migration, tested)

| Role | Used by | Grants |
|---|---|---|
| `landas_owner` (Neon owner role) | Migrations in CI and the admin bootstrap script only, via `DATABASE_URL_UNPOOLED` | Owns every object. **Never used by runtime functions** |
| `app_rw` | All API handlers except console reads | SELECT, INSERT, UPDATE, DELETE on operational tables; **INSERT only** on `audit_log` (plus USAGE on its sequence); no TRUNCATE, no DDL, no `CREATE` on schema |
| `console_ro` | Console read handlers | No grant on `sync_consents` or `synced_items` (backup of needs and places, tested). SELECT only on `console_barriers_v` (verified barriers with their latest repair, no reporter fields) and `jurisdictions`; EXECUTE on `console_heatmap()` (definer function returning only k ≥ 5 squares, rounded, fixed window) and `console_scope()`. **No grant** on `users`, `reports`, `report_votes`, `segment_checks`, `photos` (base), `sessions`, `passkeys`, `recovery_codes`, `hatid_*`, `rate_limits`, `audit_log`. Rows limited to the officer's areas by `app.psgc_scope` inside the view and the function; missing scope returns nothing (migration 0009, tested with two demo jurisdictions) |
| `snapshot_ro` | Monthly snapshot job in GitHub Actions (secret in a protected environment) | SELECT only on the snapshot views (k ≥ 5 aggregates, verified barriers) |

Also: `REVOKE ALL ON SCHEMA public FROM PUBLIC`; default privileges set so new tables grant nothing automatically;
`SECURITY DEFINER` functions set `search_path = pg_catalog, public`; a test asserts that `console_ro` and `snapshot_ro`
get "permission denied" on `hatid_sessions`, `users` and `reports`.

---

## 7. Recommended architecture changes (for the maintainer; ARCHITECTURE.md not edited)

1. **Fix `deploy.yml` before the repo goes public (I1).** Add the `workflow_run.event == 'push'` and
   `head_repository.full_name == github.repository` guards, move `VERCEL_TOKEN` into a `production` environment
   and into the deploy step only, pin actions by SHA, pin the Vercel CLI. *Why:* as written, a fork PR from a branch
   named `main` can deploy its own code to production with our token. It is dormant only because the repo is private
   today and `package.json` does not exist yet.
2. **Console reads from a daily precomputed aggregate** (a table or materialised view refreshed by the daily job),
   with a fixed grid and origin, fixed time buckets, centroid assignment of cells to jurisdictions, rounding, and no
   totals over suppressed cells; and the officer's individual-record view is **verified barriers only**. *Why:* live
   k ≥ 5 queries over filters and overlapping jurisdictions can be differenced (C1, C2), and AC21's repair workflow
   needs individual records that must not be reports.
3. **`segment_checks` without `user_id`**, deduplicated by a salted daily hash, times truncated to the day; votes
   lose `user_id` 30 days after the report closes. *Why:* these rows are a trip history, which ADR-5 promises never
   to keep (R8).
4. **Moderators see per-report aliases**, with an audited "reveal reporter history" action. *Why:* AC25 says
   pseudonymous, but one stable pseudonym across all reports still reconstructs movements (R7).
5. **Kill switch and read-only mode in Edge Config** (research D proposed it; ARCHITECTURE omits it). *Why:* the
   answer to a brigading wave or a quota attack without a deploy (R1, A7).
6. **Android sign-in on the live site inside the app** (changed 2026-12-21; first planned as a Custom Tab with a one-time
   code). *Why:* the app now opens the site itself, so RP ID and cookie match (A8). The WebView asks for the passkey in the
   app's name, `assetlinks.json` ties the release certificate to the site, and the server accepts
   `android:apk-key-hash:` of that certificate beside the site's origin. *Added risk:* a script on the site could call the
   app's plugin (location while walking, voice, vibration, save a file the person places). CSP stays as strict as on the
   web, and no other origin gets the bridge.
7. **Hatid schema additions:** `write_token_hash`, `last_seq`, `route_ciphertext` (bounded), `viewer_count`, a hard
   `expires_at` ≤ start + 12 h; plaintext inside the envelope carries `seq`, device time and status, with AAD = id ‖ seq.
   *Why:* H1, H3, H4. The route reveals the destination and must be encrypted like the positions.
8. **Separate DB connection strings per role**: `DATABASE_URL_APP` (app_rw), `DATABASE_URL_CONSOLE` (console_ro),
   `DATABASE_URL_SNAPSHOT` (snapshot_ro, Actions only); the maintainer string only for migrations. Add them to §9.
   *Why:* Neon's default connection string is the owner role; using it at runtime makes every grant in §6.7 decorative.
9. **Neon preview and dev branches from a schema-plus-seed parent**, never branched from `production`. *Why:* Neon
   branches copy their parent's data, and preview deployments are reachable URLs (I6).
10. **Data manifest with SHA-256 per file** in `data/v{n}/`, verified by the client for packs and tiles used
    offline; versions immutable, the client refuses a lower version. *Why:* the tiles people navigate by are
    safety-critical and Pages offers no integrity headers (P2).
11. **A daily retention job** as a named component (Vercel Hobby cron is daily, which is enough), separate from the
    Hatid sweep. *Why:* §5.2 needs a place to live and an audit trail.
12. **Private photo access only through an authenticated function proxy**, server-side EXIF rejection in pure JS,
    and face re-detection on the moderator screen. *Why:* the client-side blur is an assumption nothing enforces (R4).

## 8. Open questions (for the maintainer; the reserved ones go to the maintainer)

- **Q1 (owner-reserved):** who is the personal information controller named in the privacy notice, and who is the
  data protection officer contact? RA 10173 requires both.
- **Q2 (owner-reserved):** NPC registration. Circular 2022-04 (from memory, not verified here) requires registration
  above thresholds that include processing sensitive PI of 1,000 or more people. Profiles stay on the device, so
  LANDAS may fall below it, but the maintainer should confirm, possibly through an NPC advisory opinion (research A).
- **Q3:** audit log retention: 2 years proposed. LGUs may want longer for repair accountability.
- **Q4:** Hatid with several contacts: one link for everyone (v1 proposal; revoking ends it for all) or per-contact
  links (revoking one contact keeps the others, at N encryptions per update)?
- **Q5 (owner):** legal duties for illegal content found in uploads (for example RA 11930 duties of online
  intermediaries) and who is the contact. reports needs the procedure; this model does not settle the law.
- **Q6:** the exact trust floor for counting toward k and toward permanent verification. reports proposes and logs it.
- **Q7:** Vercel Hobby log retention, Firewall rule allowance, and Neon free-plan restore window: confirm the
  current values in account and update §5.2 and §4.4 A7.

## 9. Verification checklist for the security audit

Each item needs evidence (test name, screenshot, header dump or command output) in `docs/SECURITY_REVIEW.md`.

- [ ] V1 Hatid: no route or role lists sessions; `console_ro` and `snapshot_ro` get permission denied on `hatid_*` (test).
- [ ] V2 Hatid: the DB row holds no plaintext position or route; push payloads are fixed templates; rows are gone after
      arrival, revoke and expiry (test with the clock advanced past 12 h).
- [ ] V3 Hatid: unknown ids, and ended ids after their 24-hour note, give identical 404s; during the note an ended id
      answers with reason and time only (`server/hatid/hatid.db.test.ts`); a write without the write token fails; a replayed
      `seq` is rejected by the server and the viewer.
- [ ] V4 Hatid viewer headers: `no-referrer`, `noindex`, `no-store`; no third-party requests (network log).
- [ ] V5 Push endpoint allowlist rejects a non-allowlisted and a private-IP host.
- [x] V6 Console (`server/console/console.db.test.ts`, `rules.test.ts`): an officer of jurisdiction A gets nothing for B (403 or empty); a cell with 4 distinct reporters is
      hidden; totals never include hidden cells; no reporter field appears in any console response or export.
- [x] V7 CSV export (`server/console/export.test.ts`): a note starting with `=HYPERLINK(` is escaped; the footer carries the disclaimer and export id.
- [ ] V8 Audit log: UPDATE and DELETE fail for `app_rw`; the hash chain verifies; console reads and exports are logged.
- [ ] V9 RBAC: the route-policy test passes (no handler without a policy); IDOR tests on reports, photos, repairs, Hatid.
- [ ] V10 Auth: cookie flags as in §6.2; staff idle and absolute timeouts; CSRF Origin check rejects a foreign origin;
      recovery and login rate limits fire.
- [ ] V11 Headers: CSP and the §6.1 set on `/`, `/h/x`, `/api/me`; no CSP violations in the e2e run.
- [ ] V12 XSS: a payload in a report note, handle, mapathon name and OSM name renders inert in the moderator queue,
      console and popups; lint bans are active.
- [ ] V13 Photos: an upload with EXIF GPS is rejected; SVG and HTML are rejected; private photos have no public URL;
      approve is blocked when the detector finds an unblurred face.
- [ ] V14 Reports: a reporter cannot vote on their own report; a new-account report does not hard-exclude a segment;
      routing never opens a known-bad segment because of a report (router test).
- [ ] V15 Data minimisation: `segment_checks` has no `user_id`; the retention job deletes per §5.2 (test with fixtures);
      logs and analytics contain no coordinates or Hatid ids (grep of a captured log sample).
- [ ] V16 Export and deletion work end to end, including Blob objects; the response lists what was kept and why.
- [ ] V17 DB roles: runtime uses `app_rw` and `console_ro` connection strings, not the owner role; preview branch has no
      production rows.
- [ ] V18 Static data: the manifest hash check rejects a tampered pack; the anomaly gate stops a publish when a fixture
      flips steps to ramps; `latest.json` downgrade is refused.
- [ ] V19 CI: actions pinned by SHA; `deploy.yml` guards from §7.1 present; no job-level secrets; `npm ci --ignore-scripts`;
      gitleaks and `npm audit` clean or triaged; no `VITE_` secret names; bundle scan clean.
- [ ] V20 Android: `allowBackup=false`, no cleartext, WebView debugging off in release, no custom scheme, no
      link filters, APK hash and certificate fingerprint published; no background-location permission.
- [ ] V21 Safety wording: no "safe" next to a crossing in the English catalogue; stale lift status shows Unknown
      after the TTL; the offline pack age warning appears above 30 days; the 911 notice is on Hatid start and `/safety`.
- [ ] V22 Privacy notice covers §5.6 in English, its text lives in the message files; consent points in §5.3 exist in the UI (screenshots).
