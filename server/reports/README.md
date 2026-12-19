# Saved pins and flood closures

Saving a quick pin writes a local draft. The Send action calls
`publishOutbox(rows.map(row => row.id))` for the visible selection only.
Startup, sign-in and reconnect may call `flushOutbox()`. They cannot approve drafts.
On an explicit send, GET /api/reports/publisher checks the passkey session without
receiving coordinates. The outbox binds each selected pin to this account before
POST /api/reports. A switched account cannot retry it. The header
`X-Report-Publisher` is an account check, not an authentication credential.

HTTP 201 means the insert committed (or the pin joined a matching live report
nearby). HTTP 200 means an identical submission was already committed for this
account. Both return `{ stored: true, client_id, id }`, where `id` is the report
the pin now belongs to.
Neither promises publication. Mismatched retries return 409. Invalid or expired
pins return 422. All failures leave the pin on the device until the 30-day purge
on outbox access. Creation quotas count accepted rows over rolling intervals.
Flood, obstruction, construction and lighting alerts last 3, 6, 72 and 24 hours
from observation respectively. Permanent barrier submissions await review.

## Lifecycle, votes and photos

The numbers live in `src/reports/rules.ts` and are explained in docs/DECISIONS.md
(2026-12-19). A pin within 25 m (temporary) or 15 m (lasting) of a live report of
the same kind merges into it and counts as a confirmation. POST
/api/reports/:id/votes takes `{ answer: yes|no, lon, lat }` and always answers
`{ received: true, counted }`. Votes from the reporter, from more than 50 m away,
from accounts without a say or on closed reports are not stored. State changes
use the report's `revision` inside one Neon batch, retried up to three times.

PUT /api/reports/:clientId/photo takes the raw JPEG or WebP the phone made. The
server refuses metadata, trailing bytes, other types, more than 300 KB and edges
outside 64 to 1600 px, then writes to the private Blob store only
(`BLOB_PRIVATE_READ_WRITE_TOKEN`; 503 `photos_unavailable` without it). A report keeps one
photo: a repeat of the pin's own upload gets 409 `bad_request` (the phone counts it as sent), a
photo for a report that already holds someone else's gets 409 `photo_exists` (the phone says it
was not kept). Moderators approve
or reject through `server/moderation/routes.ts`. GET /api/me/reports lists the
reporter's own reports in plain states for the My reports screen.

GET /api/reports?cell= also returns `reports`: live reports of every kind with
id, kind, whether they are lasting or confirmed, and a place snapped to a 0.0002
degree grid. Never the reporter, the note or the exact place.

GET /api/reports?cell=145_1209 and the weather endpoint share the same flood
query. It exposes only active open or verified temporary flood points snapped
to a fixed grid. The maximum displacement is below the 40 m closure radius.
A new account or one without positive trust cannot cause an automatic closure.
Independent corroboration and segment snapping require additional data.

## The report loop

GET /api/reports/:id answers one report by its exact id: kind, whether it is lasting, a plain state
(`reported`, `confirmed`, `checking`, `ended`), a place snapped to the same 0.0002 degree grid, the approved photo
unless flags hid it, and `yours` when the signed-in person sent it or a pin that joined it. Held and rejected reports
are 404; a merged one returns `{ moved_to }`. Nothing lists reports. The page at `/report/:id` sends its "Still there"
and "Cleared" answers to the existing votes endpoint, so the proximity, trust-weight and no-self-vote rules apply.

Whenever a report's state changes (a counted vote, a moderator decision, a photo decision, a merge),
`notify.ts` sets `update_unseen` on it and every pin merged into it, and sends a fixed Web Push payload
(`{"v":1,"type":"report"}`) to reporters who opted in through POST /api/me/report-push, at most six a day per person.
POST /api/me/reports/seen clears the markers after My reports was shown.

POST /api/photos/:id/flags (`flags.ts`) takes `{ reason }` from anyone and always answers 202. A flag weighs 1 from an
account at least a day old with trust not below 0, 0.5 otherwise; at weight 2 from two or more flaggers the photo is
hidden and the hiding is audited. Moderators keep it (flags cleared) or take it down (public file deleted) through
`server/moderation/routes.ts`. Merging a duplicate is `server/moderation/merge.ts`; its rules are in that file and in
docs/DECISIONS.md (2026-12-19, "Moderator merge").

## Local SQL regression

Run from the app root in PowerShell with Node 24 and the app dependencies
installed (including Vitest, tsx and Drizzle). The normal targeted run is
`node node_modules/vitest/vitest.mjs run server/reports src/offline`.
It skips the optional database test. To enable it, prepare the two pinned
WebAssembly packages below. This needs npm registry access and tar for setup.
The files stay under the ignored node_modules folder. No manifest edits,
Docker, database credentials or external database are needed.

```powershell
New-Item -ItemType Directory -Force node_modules/.report-test | Out-Null
Push-Location node_modules/.report-test
try {
  foreach ($pkg in 'pglite@0.6.3','pglite-postgis@0.3.3') {
    $archive = npm pack "@electric-sql/$pkg" --ignore-scripts --silent --cache ./cache
    if ($LASTEXITCODE -ne 0) { throw 'Package download failed' }
    $folder = 'node_modules/@electric-sql/' + $pkg.Split('@')[0]
    New-Item -ItemType Directory -Force $folder | Out-Null
    tar -xf $archive -C $folder --strip-components=1
    if ($LASTEXITCODE -ne 0) { throw 'Package extraction failed' }
  }
} finally { Pop-Location }
$env:REPORTS_LOCAL_DB = '1'
try { node node_modules/vitest/vitest.mjs run server/reports src/offline }
finally { Remove-Item Env:REPORTS_LOCAL_DB }
```

Vitest runs postgis.mjs in a separate process for WASM isolation. It creates
an in-memory PostgreSQL instance with PostGIS, applies only the table definitions
and report migration, then runs the production SQL through a local transaction
adapter. The test covers replay, conflict, account isolation, trust, expiry,
visibility, burst and daily quotas, the area hold and permanent submissions.
It does not exercise deployed privileges, the Neon transport, or contention
between independent PostgreSQL connections.
