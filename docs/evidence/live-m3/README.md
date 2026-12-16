# Milestone 3 live production evidence

Live checks run against `https://landas2.vercel.app` (deployed from commit `acbd34fcccfc0d7620209e762fa24127490efaf3`) and `https://afkden.github.io/landas2/` (published data version `data/v202612161313/`).

## CI, Deploy, Data & Smoke Runs

- **CI (`ci.yml`):** Run `49811744245` (`https://github.com/afkDen/landas2/actions/runs/49811744245`) — passed (lint, types, 51 unit/DB test files / 439 tests + 1 intentional local-PostGIS opt-in skip, build, CSP, anti-slop, Python pipeline tests, Lighthouse CI, Playwright `@smoke`).
- **Deploy (`deploy.yml`):** Run `49812438909` (`https://github.com/afkDen/landas2/actions/runs/49812438909`) — passed on `acbd34f`, including `Live API smoke` (GET `/api/health` 200, `/api/me` 401, `/api/weather` 200, `/api/reports` 200, `/api/stations/lrt1-fernando-poe-jr/status` 200, unknown station 404).
- **Scheduled Production Smoke (`smoke.yml`):** Run `49812757513` (`https://github.com/afkDen/landas2/actions/runs/49812757513`) — passed (`smoke-api.mjs`, `data-check.mjs`, `smoke-prod.mjs`).
- **Data Publication (`data.yml`):** Run `49801841966` (`https://github.com/afkDen/landas2/actions/runs/49801841966`) — published `data/v202612161313/` (56 basemap parts, 20 pedestrian parts, 10 flood parts, 36 offline packs, 4,417 graph tiles, 22,125 stops, 209 search shards).

## Live Browser Matrix (390×844 Phone & 1440×900 Desktop)

| Check | Phone (`390×844`) | Desktop (`1440×900`) | Evidence |
|---|---|---|---|
| Signed-out `GET /api/me` | HTTP `401` | HTTP `401` | Read-only check |
| Manila street view (`/#16/14.5895/120.9819`) | `Manila · Partly checked`, buildings, fit lines, lights | `Manila · Partly checked`, buildings, fit lines, lights | [manila-phone.png](manila-phone.png), [manila-desktop.png](manila-desktop.png) |
| Cebu City view (`/#16/10.3157/123.8854`) | `Cebu City · Not checked yet` | `Cebu City · Not checked yet` | [cebu-phone.png](cebu-phone.png), [cebu-desktop.png](cebu-desktop.png) |
| Search (`/search` for `Quiapo`) | `Quiapo Church · Church · Quiapo, Manila` | `Quiapo Church · Church · Quiapo, Manila` | [search-phone.png](search-phone.png), [search-desktop.png](search-desktop.png) |
| Station (`/station/lrt1-fernando-poe-jr`) | `/status` HTTP `200`, elevator state rendered | `/status` HTTP `200`, elevator state rendered | [station-phone.png](station-phone.png), [station-desktop.png](station-desktop.png) |
| Synthetic passkey register -> `/account` -> export -> delete | Account created & exported (`200`, `0` key fields leaked), immediately deleted (`DELETE /api/me` `200`, `deleted.account=1`), `/api/me` afterwards `401` | Account created & exported (`200`, `0` key fields leaked), immediately deleted (`DELETE /api/me` `200`, `deleted.account=1`), `/api/me` afterwards `401` | [account-phone.png](account-phone.png), [account-desktop.png](account-desktop.png), [deleted-phone.png](deleted-phone.png), [deleted-desktop.png](deleted-desktop.png) |
| Local device wipe (`/settings` -> Clear this device) | Shows `1 unsent report` warning; confirms; clears localStorage to `0` keys & `landas-offline` DB; online account untouched | Shows `1 unsent report` warning; confirms; clears localStorage to `0` keys & `landas-offline` DB; online account untouched | [clear-device-phone.png](clear-device-phone.png), [clear-device-desktop.png](clear-device-desktop.png) |

## Redaction and Safety Notes

- Synthetic passkey checks used Chromium's virtual authenticator (`ctap2`, `internal`, resident key + user verification) and immediately deleted every test account after export verification; no test accounts, session cookies, tokens, or recovery codes were logged or committed.
- Raw recovery code screens were acknowledged in memory and never saved as screenshots.
- Runtime checks recorded zero HTTP `>= 500` responses, zero `x-vercel-error` headers, zero unexpected `/api/*` errors, and zero `pageerror` exceptions. The only browser console log emitted during the account flow was Chromium's standard 401 resource message when `/signin` checks `GET /api/me` while signed out.
- Re-running a third signup rapidly from one IP hit `LIMITS.register` (5 hits/hr across register options + verify), confirming server rate limiting on production.

## Local Offline Index & Privacy Gate Notes

- Local server `server/dev/serve.ts` verified serving `/data/packs/index.json` (`200`, 36 packs) and `/offline/new` city size preview (`Pateros: about 5.7 MB`) with zero external requests (`server/dev/data-files.test.ts`: 9 passed).
- Database retention and fail-closed Blob deletion boundaries verified in `server/photos/blobs.test.ts` (5 passed), `server/retention.test.ts` (15 passed), `server/retention.db.test.ts` (2 passed against live Neon dev branch), and `server/me/data.db.test.ts` (8 passed against live Neon dev branch).
- Client local wipe (`clearDeviceData`) verified across seeded wipe, multi-tab IndexedDB lock alert + recovery, and blocked-storage `SecurityError` handling in `tests/e2e/clear-device.spec.ts` (6 passed; captures in [../clear-device/](../clear-device/)).
