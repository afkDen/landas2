# Milestone 4 Walkthrough — Real-Browser Journeys (Manila & Cebu City)

Real Chromium journeys driven against the local production build (`http://127.0.0.1:4175`) at phone (`390x844`, touch enabled) and desktop (`1440x900`) viewports across **Manila** and **Cebu City**. Automated checks and captures are orchestrated by [run.mjs](./run.mjs) and recorded in [walkthrough-results.json](./walkthrough-results.json).

## 5-Second Visual Impression

- **Phone (`390x844`):** High contrast, Night, Filipino, Offline, and Wheelchair screens fit cleanly inside one viewport with at most one primary solid button visible at a time and zero horizontal document overflow.
- **Desktop (`1440x900`):** Two-column layout keeps the street map and route breakdown balanced side by side, including at `200%` text scaling (`32px` root) and in Night/high-contrast themes.
- **Two layout glitches spotted by eye:**
  1. At `200%` text on `390x844`, `"Show more"` in the bottom-sheet handle bar clips to `"Show mor..."` while the header wraps its settings action to a second row ([05-senior-phone-manila-200pct.png](./05-senior-phone-manila-200pct.png)).
  2. On `/offline` at `1440x900`, the `300 px` heading column breaks `"Downloaded areas"` mid-word as `"Downloade"` / `"d areas"` because `.folio` applies `overflow-wrap: anywhere` ([12-offline-desktop-manila-lowdata.png](./12-offline-desktop-manila-lowdata.png)).

## Cross-Cutting Check Summary (`40` Screen Checks across `12` Runs)

| Check | Result | Notes |
|---|---|---|
| Horizontal overflow (`scrollWidth <= innerWidth`) | `40 / 40` clean | `overflow: false` on every phone and desktop screen. |
| Primary action budget (`.btn-primary:visible <= 1`) | `40 / 40` clean | `0` or `1` visible primary button on every screen. |
| English banned jargon (`src/i18n/banned-terms.json`) | `34 / 34` clean | Zero hits across all 34 English screen checks; 6 Filipino screens excluded from the English list. |
| Automated accessibility (`@axe-core/playwright`) | `34 / 40` clean | 6 checks hit `color-contrast` (`serious`) on `.plc-sub`, `.btn-quiet > span`, or `.folio-heading > p` right after navigation/reload (during the `220 ms` `.folio-heading` opacity fade or secondary place label styling). |

## Persona Journeys

### 1. Wheelchair & Stroller

- **Manila:** Planned a step-free route via MacArthur Bridge (`"Easiest Avoids stairs Via MacArthur Bridge 1 crossing has no traffic light recorded. 25 min 1.5 km"`). Scrubbing HabiStrip updated the readout from `"20 m on Padre Burgos Avenue. Slope and surface not checked yet."` to `"100 m on Padre Burgos Avenue. Slope and surface not checked yet."` with arrow keys, then `"1.0 km on MacArthur Bridge. Slope and surface not checked yet."` on pointer drag, keeping the map focus marker synced at `14.598206,120.980678`. Inspected `/place/w27086772`, showing the hollow unknown badge `"Accessible entrance not known yet."`.
- **Cebu City:** Planned via P. Burgos Street (`"Easiest Avoids gates and barriers Via P. Burgos Street 9 min 550 m"`) with HabiStrip synced to `10.293523,123.902036`, inspected `/place/w226499154` (`"Accessible entrance not known yet."`), started `/go`, and dropped a mid-walk barrier pin: `"Problem saved on this device. Finish it after your walk."` (`outboxCount: 1`).
- **Axe checks:** `/place/w27086772` flagged `color-contrast` on `[".plc-sub"]` (phone & desktop); `/place/w226499154` flagged `[".plc-sub"]` (phone) and `[".btn-quiet > span", ".plc-sub"]` (desktop).
- **Captures:** [01-wheelchair-phone-manila-habi.png](./01-wheelchair-phone-manila-habi.png) · [02-wheelchair-desktop-cebu-pin.png](./02-wheelchair-desktop-cebu-pin.png)

### 2. Blind & Low Vision

- **Manila:** Verified high-contrast theme, keyboard map panning (`"Moved east. Manila · Partly checked"`), `+` street zoom (`"Zoomed in to street view."`), `"Around this map"` twin summary (`"Manila. Partly checked. 12 stops nearby."`), and live `"Around me"` callouts (`"Manila City Hall, 10 m north. Bus stop, 40 m north. Manila City Hall, 60 m south. Bus stop, 60 m south. Manila City Hall, 80 m south."`).
- **Cebu City:** Verified keyboard south pan (`"Moved south. Cebu City · Not checked yet"`), twin summary (`"Cebu City. Not checked yet. 12 stops nearby."` with `12` nearby stops), and `/go` setup (`From Cebu City Hall` / `To Cebu Metropolitan Cathedral`, `9 min 500 m`) with `6` route steps.
- **Axe checks:** `0` violations across all `6` checks.
- **Captures:** [03-blind-phone-manila-hc-twin.png](./03-blind-phone-manila-hc-twin.png) · [04-blind-desktop-cebu-hc-steps.png](./04-blind-desktop-cebu-hc-steps.png)

### 3. Cane & Senior

- **Settings verified:** `200%` text scaling (`html` computed `font-size: "32px"`) and reduced animations (`data-motion="off"`).
- **Manila & Cebu City:** Manila `/plan` produced `"Easiest Parts are not checked yet Via Padre Burgos Avenue 1 crossing has no traffic light recorded. 1 set of steps on the way. 25 min 1.4 km"` (`"20 m on Path. Slope and surface not checked yet."`); Cebu City produced `"Easiest Avoids gates and barriers Via P. Burgos Street 10 min 500 m"`.
- **Visual finding:** On `390x844` phone at `32px`, `"Show more"` in the bottom-sheet handle bar clips right (`"Show mor..."`), the top bar wraps settings onto a second row, and `.trip-option` link cards show underlined text; desktop `1440x900` stays clean and scrollable. `0` axe violations across all `6` checks.
- **Captures:** [05-senior-phone-manila-200pct.png](./05-senior-phone-manila-200pct.png) · [06-senior-desktop-cebu-200pct.png](./06-senior-desktop-cebu-200pct.png)

### 4. Night / Ligtas Walker

- **Manila & Cebu City:** Activated `data-theme="night"`, confirming glowing amber streetlight dots along `Taft Avenue` and `Antonio Villegas Street` (Manila) and `Colon Street`, `Osmeña Boulevard`, `Magallanes Street`, and `Plaza Independencia` (Cebu City). Legend (`legendLit: true`) and plain-language note `"Dots show streets with lights"` appeared in both cities, alongside clean dark-mode `Map status` contrast (`Ligtas (night walking)`, `Rain mode`). `0` axe violations across all `4` checks.
- **Captures:** [07-night-phone-manila-lamps.png](./07-night-phone-manila-lamps.png) · [08-night-desktop-cebu-lamps.png](./08-night-desktop-cebu-lamps.png)

### 5. Filipino Walker

- **Language switch & `/go` (Manila):** Switched `Wika -> Filipino`, confirming `<html lang="fil">`. On `/go` (`"Ang lakad mo"`, `Manila City Hall` to `Quiapo Church`), the screen displayed `"Walang boses na Filipino dito. Teksto, tunog, at panginginig ang gamit."` with `"Simulan ang gabay"` and `0` `.mp3` requests (`mp3RequestsCount: 0`).
- **Cebu City `/plan` & device reset:** Cebu City `/plan` (`"Magplano ng lakad"`) rendered `"Pinakamadali Umiiwas sa mga gate at harang Sa Dionisio Jakosalem Street 7 min 500 m"`. Clearing device data in `/settings` produced `"Data cleared from this device. Your online account stays as it is."` and cleanly restored English. `0` axe violations across all `6` checks.
- **Captures:** [09-filipino-phone-manila-go.png](./09-filipino-phone-manila-go.png) · [10-filipino-desktop-cebu-plan.png](./10-filipino-desktop-cebu-plan.png)

### 6. Offline Walker

- **Saved areas & hard offline reload:** Inspected `/offline` with `Cebu City` (`9.16 MB` data / `13 MB` listed) and `Pateros` (`3.33 MB` data / `6.8 MB` listed; `20 MB` total), switched browser context offline (`setOffline(true)`), reloaded `/offline` (`"No signal. Your downloaded areas still work."`), and enabled `Low-data mode` (`"Low-data mode: text first, fewer pictures."`).
- **Offline Cebu walk & reroute:** Planned and ran guidance offline in Cebu City; moving onto `Urdaneta Street` (`123.90444, 10.29513`) triggered clean `"New route found."` (`sawNewWay: true`).
- **Axe & layout findings:** Reloading `/offline` offline hit `color-contrast` on `[".folio-heading > p"]` immediately after reload (during the `220 ms` `folio-open` opacity animation; `offline-phone-list` had `0` violations), and desktop `/offline` wrapped `"Downloaded areas"` mid-word.
- **Captures:** [11-offline-phone-cebu-reroute.png](./11-offline-phone-cebu-reroute.png) · [12-offline-desktop-manila-lowdata.png](./12-offline-desktop-manila-lowdata.png)

## Manila vs. Cebu City Comparison

- **Coverage & street twin cues:** Manila surfaces `Manila. Partly checked. 12 stops nearby.` with named local streets (`Padre Burgos Avenue`, `MacArthur Bridge`, `Taft Avenue`), whereas Cebu City defaults to `Cebu City. Not checked yet. 12 stops nearby.` and relies more on hollow unknown badges on places (`/place/w226499154`) and plain-language warning fallbacks, while routing cleanly along `P. Burgos Street`, `Dionisio Jakosalem Street`, `Colon Street`, `Osmeña Boulevard`, and `Magallanes Street`.
- **Streetlights & offline area packs:** Both cities display the Night streetlight layer and `"Dots show streets with lights"` legend consistently; `Cebu City` and `Pateros` area packs download cleanly for offline routing.

## Defects Found

1. **Moderate — Cebu off-route threshold rejects new route when starting > 18 m off a mapped street (`src/guidance/session.ts`, `src/guidance/engine/index.ts`):** Stepping `50 m` off `P. Burgos Street` onto `Plaza Sugbo` / `D. Jakosalem` caused the router to compute a valid route, yet `updateGuidance` returned `'drifting'` because the GPS point was `> 18 m` from the first snapped node, displaying `"Can’t find another way. Check the route or try again."` until stepping onto `Urdaneta Street`.
2. **Moderate — `200%` text scaling clips bottom-sheet handle on `390x844` (`05-senior-phone-manila-200pct.png`):** `"Show more"` truncates to `"Show mor..."` with its chevron cut off, the top header wraps onto a second row, and `.trip-option` link text shows default underlines.
3. **Minor — `/offline` heading breaks mid-word on desktop (`src/app/shell.css`, `12-offline-desktop-manila-lowdata.png`):** `.folio` sets `overflow-wrap: anywhere`, breaking `"Downloaded areas"` into `"Downloade"` / `"d areas"` inside the `300 px` heading column.
4. **Minor — Contrast flags right after navigation on secondary labels & animated `.folio-heading`:** Axe flagged `color-contrast` (`serious`) on `.plc-sub` and `.btn-quiet > span` in `/place/*`, and on `.folio-heading > p` on `/offline` when scanned within the `220 ms` `.folio-open` opacity transition.
