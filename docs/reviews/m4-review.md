# Milestone 4 Audit Review

- **Scope:** Commits `736b9e5..a7630ef` (`apps/landas2`) covering venue hours & graph format, offline precache & SW routing, guidance hazard pins & saved places, interactive planner sheet & scrubbable `HabiStrip`, non-visual map twin & Around me mode, Filipino localization & voice fallback, and the Capacitor 8 Android shell, foreground service, and CI APK build.
- **Audit Mode:** Read-only code, security, privacy, accessibility, plain-language, and test verification audit. Only this report file was created.

---

## Verification Commands Observed

All verification commands below were executed against `apps/landas2` at commit `a7630ef` (with an isolated build output for Playwright using `E2E_DIST` and `E2E_PORT=4174`):

| Check | Outcome | Observed Counts & Details |
|---|---|---|
| `npm run verify` (`eslint .`, `i18n:compile`, `tsc --noEmit`, `tsc --noEmit -p tsconfig.sw.json`, `vitest run`) | Passed | 57 test files passed, 1 skipped (`server/reports/postgis.test.ts`); 489 tests passed, 1 skipped (490 total). |
| `npm run android:check` | Passed | `node scripts/android-check.mjs` exited `0` (verified Capacitor config, manifest, native service/plugin, Gradle signing, CI workflow, and web notice). |
| `npm run pipeline:test` | Partial error (Windows temp ACL) | 165 passed, 4 setup `PermissionError` (`[WinError 5]` on `Local\Temp\pytest-of-...`) in `pipeline/tests/test_maptiles_mvt.py`. |
| `pipeline\.venv\Scripts\python.exe -m pytest pipeline\tests --basetemp=<scratch>` | Passed | 169 passed in `12.76s` with writable basetemp. |
| `npx playwright test tests/e2e/android-notice.spec.ts` | Passed | 4 passed (`9.0s`, phone and desktop). |
| `npx playwright test tests/e2e/a11y.spec.ts tests/e2e/plan-map.spec.ts tests/e2e/filipino.spec.ts tests/e2e/offline-walk.spec.ts tests/e2e/walk-and-places.spec.ts` | **Failed (2 failures)** | **28 passed, 2 skipped** (expected viewport skips in `plan-map.spec.ts`), **2 failed** in `tests/e2e/offline-walk.spec.ts:271` (`[phone]` and `[desktop]`: `pateros: full reload across /, /offline, /plan, /go and low-data mode work offline`, failing at `tests/e2e/offline-walk.spec.ts:431` on `http://localhost:4174/data/basemap.pmtiles (net::ERR_FAILED)`). |

---

## Critical

### 1. Venue-inherited `opening_hours` blocks open indoor passages during active hours

- **Files & Lines:**
  - `apps/landas2/pipeline/graph/venues.py:152-154` (edge propagation), `:230-267` (node propagation), `:310-325` (skywalk propagation)
  - `apps/landas2/src/routing/cost.ts:203-218` (`hoursCheck`), `:282-308` (`assessNode`)
  - `apps/landas2/src/modes/modes.ts:124-127` (`routeConditions`)
  - `apps/landas2/src/routing/engine.ts:89-102`, `:142-145`, `:228-232`
- **What fails and why:**
  1. `pipeline/graph/venues.py:152-154` inherits a mall or station's `opening_hours` onto enclosed walkways, corridors, and elevators while tagging slot `opening_hours` provenance as `INFERRED_HIGH` (`3`):
     ```python
     if new_oh is not None and a.opening_hours is None:
         changes["opening_hours"] = new_oh
         p = _set_prov(p, "opening_hours", A.INFERRED_HIGH)
     ```
  2. In `src/routing/cost.ts:206-214`, `hoursCheck` rejects **any** non-zero provenance (`provenanceOf(a.provenance, 'openingHours') !== 0`):
     ```ts
     if (p.prefs.passage && (a.kind === EdgeKind.corridor || a.structure === Structure.indoor || a.openingHours !== null)
       && (provenanceOf(a.provenance, 'openingHours') !== 0 || isOpenAt(a.openingHours, at) === null)) {
       b.unknown('hours');
       b.blocked = true;
       b.blockedByUnknown = true;
       return;
     }
     if (a.openingHours === null) return;
     const open = provenanceOf(a.provenance, 'openingHours') !== 0 ? null : isOpenAt(a.openingHours, at);
     ```
  3. Because `routeConditions` (`src/modes/modes.ts:127`) unconditionally initializes `active.prefs.passage = { closedWays: [] }`, `hoursCheck` sets `b.blocked = true` on **every** corridor, indoor footway, or way carrying venue-inherited `opening_hours` (`provenance === 3`)—even during open operating hours. When `prefs.passage` is unset, line `214` treats `provenance !== 0` as `null` (`unknown`), ignoring venue opening hours completely.
  4. In addition, `assessNode` (`src/routing/cost.ts:282-308`) never evaluates `rec.openingHours` even though `venues.py:230-267` propagates hours onto entrance/elevator nodes; `engine.ts:142-145` stops looking for alternative routes if `usableCandidates` has even a single non-blocked candidate (e.g., returning only 1 route if `shortest` dodges a closing venue while `best` walks through it) and returns `passage_unverified` after 3 loop rounds; and `venues.py:310-325` spreads one venue's hours across all segments sharing a `way_id`, even where a skywalk connects two venues with different schedules or descends to street stairs.
- **Concrete Evidence:** Direct inspection of `venues.py:152-154`, `cost.ts:203-218`, `modes.ts:124-127`, and `engine.ts:89-145`.
- **Exact Fix Needed:**
  - Accept `provenance <= INFERRED_HIGH` (or distinguish venue-inherited provenance `3` from missing/unverified assumptions) in `hoursCheck` (`src/routing/cost.ts:207, 214`) so `isOpenAt(a.openingHours, at)` governs open/closed behavior on venue-inherited ways, while keeping missing (`null`) or unverified hours unknown-blocked under `prefs.passage`.
  - Add an `openingHours` check to `assessNode` (`src/routing/cost.ts:282-308`).
  - In `src/routing/engine.ts:89-145`, recompute the candidate set with accumulated `closedWays` whenever any candidate fails passage verification instead of truncating alternatives.
  - Scope skywalk `way_id` inheritance in `pipeline/graph/venues.py:310-325` to segments lying within or directly entering the matching venue geometry, and add unit/integration tests verifying open vs closed venue pass-through routing with `INFERRED_HIGH` hours.

### 2. Offline `/plan` reload and Low-data mode fail `offline-walk.spec.ts` on out-of-area `basemap.pmtiles` reads

- **Files & Lines:**
  - `apps/landas2/tests/e2e/offline-walk.spec.ts:271`, `:336-346`, `:390-405`, `:431`
  - `apps/landas2/src/routing/PlanPage.tsx` (renders `RouteMapInset` unconditionally when routes/endpoints load, ignoring Low-data mode)
  - `apps/landas2/src/routing/inset.ts` (full-pane MapLibre viewport & fit padding)
  - `apps/landas2/src/sw.ts` (falls back to network `fetch(request)` when PMTiles range lookup misses downloaded blocks)
- **What fails and why:**
  - Running `tests/e2e/offline-walk.spec.ts` against a current build (`HEAD` `a7630ef`) fails `pateros: full reload across /, /offline, /plan, /go and low-data mode work offline` on **both** `phone` (`25` failed `/data/basemap.pmtiles` requests) and `desktop` (`45` failed `/data/basemap.pmtiles` requests) at `tests/e2e/offline-walk.spec.ts:431`.
  - Commit `bd4c201` rebuilt `/plan` with a full-pane interactive MapLibre canvas (`RouteMapInset` in `PlanPage.tsx` and `inset.ts`). On reload of `/plan?profile=standard` (and again after enabling Low-data mode `html[data-low-data]` in step 6), `RouteMapInset` mounts full MapLibre GL and requests vector tile byte ranges around the viewport padding (e.g., `bytes=266789765-266974745`, `bytes=103093052-103192536`, `bytes=46613628-46702519` observed in Playwright trace `1-trace.network`) outside Pateros's tight downloaded bounding box.
  - Because `resolveRead` returns `null` for out-of-box tile ranges, `src/sw.ts` falls back to `fetch(request)` while offline, emitting `net::ERR_FAILED`. In addition, `/plan` ignores active Low-data mode (`[data-low-data]`) and continues loading MapLibre vector tiles instead of falling back to the lightweight `RouteSketch` SVG view.
- **Concrete Evidence:** Observed directly in `npx playwright test tests/e2e/offline-walk.spec.ts` output (`tests/e2e/offline-walk.spec.ts:431`, `error-context.md`, and Playwright trace `1-trace.network` showing `Referer: http://localhost:4174/plan?profile=standard` and `Referer: http://localhost:4174/plan`).
- **Exact Fix Needed:**
  - Respect Low-data mode (`data-low-data` / `readAppearance().lowData`) in `src/routing/PlanPage.tsx` by keeping the `RouteSketch` lightweight preview without mounting MapLibre GL tiles.
  - When offline (`!navigator.onLine`) or inside a saved area on `/plan`, either clamp `RouteMapInset` bounds/zoom to the downloaded area's bbox or handle offline out-of-area `pmtiles` range misses cleanly in `src/offline/serve.ts` / `src/sw.ts` instead of firing uncatchable network `fetch()` errors. Re-verify `tests/e2e/offline-walk.spec.ts` passes across all phone and desktop scenarios.

---

## Important

### 3. Native Android TTS silently reads Filipino prompts using an English voice when `fil-PH` is missing

- **Files & Lines:**
  - `apps/landas2/android/app/src/main/java/ph/landas/app/LandasGuidanceService.java:317-343`, `:461-485`
  - `apps/landas2/android/app/src/main/java/ph/landas/app/LandasGuidancePlugin.java:245-268`
  - `apps/landas2/src/guidance/alerts.ts:193-204`
- **What fails and why:**
  - In `src/guidance/alerts.ts:193-204`, when `isNativeAndroid()` is true and locale is `'fil'`, `alerts.ts` calls `speakNative({ text, lang: 'fil-PH', ... })` and only triggers the honest earcon/vibration fallback (`recording()`) when `speakNative` resolves `false`.
  - However, `LandasGuidanceService.configureLocale` (`LandasGuidanceService.java:468-484`) populates fallback locales unconditionally:
    ```java
    Locale[] candidates = new Locale[] {
        requested,
        Locale.forLanguageTag("en-PH"),
        Locale.US,
        Locale.ENGLISH,
        Locale.getDefault(),
    };
    ```
  - If a phone lacks a `fil-PH` TTS voice, `configureLocale("fil-PH")` falls back to `en-PH` or `Locale.US`, speaks Tagalog directions in an English accent/pronunciation, and `speak()` returns `true`. `alerts.ts` then skips `recording()` and never notifies the user that Filipino voice is unavailable. It also omits probing `tl-PH` (`tl`), unlike web `alerts.ts`.
- **Concrete Evidence:** Direct reading of `LandasGuidanceService.java:331-340, 461-485` and `src/guidance/alerts.ts:193-204`, contrasted with `docs/VOICE.md` and `docs/evidence/m4-filipino/guide-fil-fallback-phone.png`.
- **Exact Fix Needed:**
  - In `LandasGuidanceService.configureLocale`, when the requested language is Filipino (`fil` / `tl`), only accept `fil-PH`, `fil`, `tl-PH`, or `tl` voices (`availability >= TextToSpeech.LANG_AVAILABLE`); return `false` from `speak()` if none is installed so `alerts.ts` announces `guide_fil_no_voice()` and falls back cleanly to earcons and vibration. Also add a native/bridge capability check (`hasFilipinoVoice` or equivalent) so `/go` shows the fallback notice up front before starting directions.

### 4. Map text twin `speakCallout` hardcodes `en-PH` and skips local-voice checks

- **Files & Lines:**
  - `apps/landas2/src/map/a11y/MapTextTwin.tsx:89-100`
- **What fails and why:**
  - `speakCallout(text)` hardcodes `utterance.lang = 'en-PH'` (`line 95`) and immediately calls `window.speechSynthesis.speak(utterance)` without checking `getAppLocale()` or verifying that a `fil-PH`/`tl-PH` voice exists on the device:
    ```ts
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'en-PH';
    window.speechSynthesis.speak(utterance);
    ```
  - When Filipino is selected, Filipino callouts from the non-visual map twin are sent to an `en-PH` speech synthesizer instead of using a verified Filipino voice or staying silent/text-only when no Filipino voice is installed.
- **Concrete Evidence:** Verbatim code in `src/map/a11y/MapTextTwin.tsx:89-100`.
- **Exact Fix Needed:**
  - Read `getAppLocale()` and pick `fil-PH`/`tl-PH` voice via the shared voice lookup (`localVoice()` in `src/guidance/alerts.ts`) when `locale === 'fil'`, skipping `speechSynthesis.speak()` (or honoring user audio settings) if no matching voice exists.

### 5. Filipino plural rule bug in `settings_clear_unsent` for counts `2, 3, 5, 7, 8, 10+`

- **Files & Lines:**
  - `apps/landas2/messages/fil.json:1308-1322`
- **What fails and why:**
  - `settings_clear_unsent` selects on `local countPlural = count: plural` with singular `"Ipadala muna ito o mawawala ito."` under `countPlural=one` (`line 1318`) and plural `"Ipadala muna ito o mawawala ang mga ito."` under `countPlural=other` (`line 1319`).
  - Under CLDR Tagalog/Filipino rules (`new Intl.PluralRules('fil').select(n)`), integers `0, 1, 2, 3, 5, 7, 8, 10, 11, 12, 13, 15...` all return `'one'`, while only numbers ending in `4, 6, 9` (like `4, 6, 9, 14`) return `'other'`. As a result, `2`, `3`, `5`, `7`, or `8` unsent reports display the singular phrasing (`mawawala ito`).
- **Concrete Evidence:** Confirmed directly in `messages/fil.json:1308-1322` and verified via Node `Intl.PluralRules('fil').select(0..15)`. All other 17 plural keys in `messages/fil.json` either use identical templates or already converted to `countExact` (`offline_outbox_sent`, `guide_pin_saved`).
- **Exact Fix Needed:**
  - Change `settings_clear_unsent` in `messages/fil.json:1308-1322` to `local countExact = count: string` with `countExact=1` and `countExact=*`, and add unit tests asserting Filipino plural phrasing for counts `1, 2, 3, 4, 5, 7, 8, 10` in `tests/unit/plain-language.test.ts`.

### 6. Cross-tab locale changes update header/nav only and leave `<Outlet />` page body stale; hardcoded `'en-PH'` formatters

- **Files & Lines:**
  - `apps/landas2/src/app/Layout.tsx:6-52`
  - `apps/landas2/node_modules/react-router/dist/development/lib/hooks.js:391-394` (`useOutlet`)
  - `apps/landas2/src/places/StationPage.tsx:23-34` (`dayMonth`, `sourceDate`)
  - `apps/landas2/src/reports/Queue.tsx:10` (`pinTime`)
  - `apps/landas2/src/trust/CoveragePage.tsx:22` (`percent`)
- **What fails and why:**
  - Only `src/app/Layout.tsx:7` and `src/profiles/SettingsPage.tsx:17` call `useLocale()`.
  - When a `storage` event updates `PARAGLIDE_LOCALE` (e.g., switching language or running `Clear this device` in another tab), `Layout` re-renders header/nav and updates `<html lang>`. However, `react-router`'s `Outlet` (`hooks.js:391-394`) memoizes `[outlet, context]`: because both `RouteContext.outlet` and `context` (`undefined`) keep the exact same object references, React bails out of re-rendering the active page component inside `<Outlet />`. Any open route (`/`, `/plan`, `/go`, `/place/:id`, etc.) displays mixed languages (new locale in header/nav, old locale in `<main>`).
  - Additionally, `StationPage.tsx:24, 31`, `Queue.tsx:10`, and `CoveragePage.tsx:22` hardcode `Intl.DateTimeFormat('en-PH', ...)` / `Intl.NumberFormat('en-PH', ...)` (two of them at module load) instead of formatting in the active app locale (`fil-PH` vs `en-PH`).
- **Concrete Evidence:** Direct `rg` check across `src/` showing only 2 `useLocale()` subscribers (`Layout.tsx:7`, `SettingsPage.tsx:17`), verbatim `useOutlet` implementation (`hooks.js:391-394`), and verbatim `Intl` calls in `StationPage.tsx:23-34`, `Queue.tsx:10`, and `CoveragePage.tsx:22`.
- **Exact Fix Needed:**
  - Subscribe route pages/components that call `m.*()` to `useLocale()` (or wrap `<Outlet />` / route context via a thin `useLocale()` consumer / shared locale hook so changing locale re-renders active screens without dropping map camera state where preserved), and move `StationPage.tsx`, `Queue.tsx`, and `CoveragePage.tsx` `Intl` formatters onto dynamic active-locale helpers (`src/i18n/format.ts`).

### 7. Service cache precache omits map sprite JSONs and glyph `.pbf` files

- **Files & Lines:**
  - `apps/landas2/vite.config.ts:63`
- **What fails and why:**
  - `vite.config.ts:63` restricts Workbox `injectManifest.globPatterns` to `['**/*.{js,mjs,css,html,svg,png,ico,webmanifest,woff2,mp3}']`.
  - Inspecting the production output shows `sprites/landas.json`, `sprites/landas@2x.json`, and all `12` font glyph `.pbf` files under `glyphs/Atkinson Hyperlegible Next */*.pbf` are omitted from the generated `sw.js` precache manifest (`has landas.json: false`, `has .pbf: false`, while `has landas.png: true`, `has .woff2: true`).
  - If a user visits `/offline` first to download an area and loses connectivity before dismissing the map preview on `/`, MapLibre never had a chance to runtime-cache sprite definitions or PBF street/label glyphs.
- **Concrete Evidence:** Direct build verification of `sw.js` precache manifest (`landas.json` absent, `.pbf` absent) vs built `sprites/` and `glyphs/` directories.
- **Exact Fix Needed:**
  - Include `pbf` and sprite JSON definitions in `vite.config.ts:63`: `globPatterns: ['**/*.{js,mjs,css,html,svg,png,ico,webmanifest,woff2,mp3,pbf}', 'sprites/*.json']`.

### 8. Idle planner map nests `role="note"` inside `role="img"`

- **Files & Lines:**
  - `apps/landas2/src/routing/PlanPage.tsx:233-245`
- **What fails and why:**
  - The `.trip-inset` container carries `role="img"` and `aria-label={label}` (`line 235-236`), while lines `240-244` render `<p className="plan-map-hint" role="note">{m.planner_map_idle_hint()}</p>` **inside** that element. Because `role="img"` marks descendants presentational in ARIA, assistive technology skips the idle hint note.
- **Concrete Evidence:** Verbatim JSX in `src/routing/PlanPage.tsx:233-245`.
- **Exact Fix Needed:**
  - Wrap the map box in a plain container (`<div>`) and render `<p className="plan-map-hint" role="note">` as a sibling after the `role="img"` element rather than a child.

### 9. `HabiStrip` displays all non-steps streets as "not checked yet" on 3 profiles

- **Files & Lines:**
  - `apps/landas2/src/routing/habi.ts:68-80`
  - `apps/landas2/src/routing/cost.ts:104`, `:163`
  - `apps/landas2/docs/evidence/m4-plan/plan-habi-scrub-phone.png`
- **What fails and why:**
  - `stepSteepness` (`src/routing/habi.ts:72`) only returns `'flat'` when `step.issues` contains `{ check: 'incline', state: 'ok', caution: false, inferred: false }`.
  - However, `inclineCheck` (`src/routing/cost.ts:104`) and `surfaceCheck` (`src/routing/cost.ts:163`) return early without pushing `ok` records for `standard`, `blind_low_vision`, and `ligtas_night`. Consequently, every flat/paved segment on those profiles renders as a dashed hollow cell in `HabiStrip` and announces `"Slope and surface not checked yet."` even when OSM attributes exist.
- **Concrete Evidence:** Directly observed in `docs/evidence/m4-plan/plan-habi-scrub-phone.png` (entire strip hollow dashed, readout `"1.4 km on Carlos Palanca Street. Slope and surface not checked yet."`) and verified against `habi.ts:68-80` and `cost.ts:104, 163`.
- **Exact Fix Needed:**
  - Populate `HabiStrip` steepness and surface indicators from underlying edge facts (or emit non-penalizing `ok` check facts for `HabiStrip` metadata) so checked flat/paved streets render accurately across all 4 profiles.

### 10. Android guidance service lacks audio focus handling, localized notification copy, `START_NOT_STICKY`, and Filipino/bridge tests

- **Files & Lines:**
  - `apps/landas2/android/app/src/main/java/ph/landas/app/LandasGuidanceService.java`
  - `apps/landas2/android/app/src/main/java/ph/landas/app/LandasGuidancePlugin.java`
  - `apps/landas2/android/app/src/androidTest/java/ph/landas/app/ScreenOffGuidanceInstrumentedTest.java`
- **What fails and why:**
  - `LandasGuidanceService` does not request transient ducking audio focus (`AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK`) around `TextToSpeech.speak()` or attach `AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE` to `TextToSpeech`, risking missed or overlapped prompts when media plays.
  - Default notification title/body and `"Stop guidance"` action text in `LandasGuidanceService` are hardcoded English instead of receiving localized strings from the JS caller when running in Filipino.
  - `onStartCommand` returns `START_STICKY`: if the OS kills and recreates the service with a null `Intent`, the WebView/JS `GuidanceSession` is gone, leaving a sticky notification without active navigation (`START_NOT_STICKY` avoids orphaned notifications).
  - `ScreenOffGuidanceInstrumentedTest.java` only exercises `"en-US"` directly on the Java service and omits Filipino voice rejection/fallback and `LandasGuidancePlugin` bridge round-trip assertions.
- **Exact Fix Needed:**
  - Request/abandon `AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK` via `OnUtteranceProgressListener`, pass localized notification title/body/stop labels from `native.ts` to `startGuidance`, switch `onStartCommand` to `START_NOT_STICKY`, and add instrumented cases covering `fil-PH` missing-voice handling and `LandasGuidancePlugin`.

---

## Minor

1. **Missing `setLocating(false)` on geolocation success (`apps/landas2/src/routing/PlaceOptions.tsx:91-94`):**
   Currently masked because `PlanPage.tsx:83` keys `PlaceOptions` by `place?.id ?? side`. Adding `setLocating(false)` in the success callback prevents a stuck loading label if the component ever stays mounted across updates.
2. **Phone `/plan` peek sheet visual polish (`apps/landas2/docs/evidence/m4-plan/plan-phone-peek.png`, `src/routing/PlanPage.tsx`):**
   In `peek` state, the bottom sheet top bar partially clips the bottom of `© OpenStreetMap` attribution, and the left control renders a dimmed `Show map` label even though the map is already expanded. Adjust map bottom inset/attribution clearance in `peek` and hide or disable with clearer state labeling when already at map view.
3. **Duplicate unnamed stop entries in non-visual twin (`apps/landas2/docs/evidence/m4-a11y/twin-phone.png`):**
   Dense clusters of unnamed features render consecutive `"Toilet / 80 m east"` items. Adding nearest street/landmark disambiguation or deduplicated directional grouping improves screen-reader scanability.
4. **Windows sandbox `tmp_path` errors in `npm run pipeline:test` (`apps/landas2/scripts/pipeline-test.mjs:39`, `pipeline/tests/test_maptiles_mvt.py`):**
   Running `npm run pipeline:test` without `--basetemp` errors in 4 MVT tests when `Local\Temp\pytest-of-*` denies `os.scandir` (`[WinError 5]`); all 169 tests pass when `--basetemp` points to a writable directory.

---

## Verified Clean Areas

- **Device wipe (`src/app/clear-device.ts`):** `localStorage.clear()` clears `landas:plan:saved`, `landas:places:shortcuts.v1`, `landas:trips:recent.v1`, calls `resetAppLocale()` (`PARAGLIDE_LOCALE`), and broadcasts `'landas-saved'`.
- **Android manifest, WebView, & CI security (`android/app/src/main/AndroidManifest.xml`, `capacitor.config.ts`, `.github/workflows/android.yml`):** `android:allowBackup="false"`, `android:usesCleartextTraffic="false"`, `LandasGuidanceService` has `android:exported="false"` and `foregroundServiceType="location"` without `ACCESS_BACKGROUND_LOCATION`, `webContentsDebuggingEnabled: false`, `allowMixedContent: false`, and CI uses SHA-pinned GitHub Actions with `permissions: {}`.
- **Entrance honesty & accessibility UI (`src/places/PlacePage.tsx`, `src/places/data.ts`, `docs/evidence/m4-a11y/*`):** Runtime `stepFree` strictly normalizes `limited` (`2`) to `'no'` so unknown entrances never render as step-free; verified screenshots (`text-200-phone.png`, `high-contrast-phone.png`, `settings-fil-phone.png`, `guide-fil-fallback-phone.png`, `place-hollow-phone.png`, `station-clean-phone.png`) show clean 200% wrapping, strong contrast, single primary actions, and zero banned terms.

---

## Overall Assessment

**Fix before Milestone 4 close**

Core Milestone 4 security boundaries, plain-language copy, device reset, and WCAG/high-contrast UI are well built, but closing Milestone 4 requires resolving the two release-blocking bugs (**Critical 1**: venue-inherited `opening_hours` blocking open indoor routes under `prefs.passage`; **Critical 2**: reproducible `offline-walk.spec.ts` failures on `/plan` and Low-data mode offline) alongside the Filipino voice/plural/locale gaps (**Important 3–6**) and vector asset precache / `HabiStrip` / `role="img"` defects (**Important 7–10**).
