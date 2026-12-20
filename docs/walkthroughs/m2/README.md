# Milestone persona walkthroughs: Metro Manila and Cebu City

Six personas walked simulated trips in real Chromium against the production build served locally
(`npm run build`, then `npm run serve:local -- --port 3101`, which serves `dist/` and the API on the Neon dev branch).
Each persona ran at **phone size** (390x844, touch, 2x pixels) and **desktop size** (1440x900).
[run.mjs](./run.mjs) reproduces everything: `node docs/walkthroughs/m2/run.mjs [persona ...]`.
The measurements are in [walkthrough-results.json](./walkthrough-results.json).

How the trips were simulated:

- **Walking.** Positions follow the route the real on-device router returned, about one fix per meter. The router's reply is only observed, never replaced.
- **Losing signal.** The browser context goes offline (`setOffline(true)`) partway through the walk.
- **Hatid.** The contact opens the share link in a second browser context with no account.
- **LGU console.** It uses demo areas (area numbers starting 99, flagged as demo) laid over real streets in Manila and in Cebu City, with reports from test accounts.

The runner deletes every test account, report, role and demo area it makes when it finishes.

Each screen got the five-second test by eye (would a tired senior or a first-time user understand it?) and four
automatic checks: horizontal overflow, at most one primary button, banned terms (`src/i18n/banned-terms.json` through
`src/i18n/plain-language.ts`, with the brand-gloss rule from `docs/VOICE.md` §10 added), and axe.

## Personas and trips

| Persona | City | Sizes | What they did |
|---|---|---|---|
| Wheelchair user (Wheelchair and stroller profile) | Cebu City | phone, desktop | Planned from Cebu City Hall to Cebu Metropolitan Cathedral ("Easiest · Avoids high curbs · Via P. Burgos Street · 8 min · 450 m"). Started directions and walked the route. Prompts: "Curb ahead.", then "Get ready to turn left." with "350 m to go". Pinned a blocked sidewalk mid-walk ("Pinned. Finish it after you arrive."), and directions kept going. On arrival: "Finish your report", Blocked sidewalk, Skip photo, Send report, "Report sent". |
| Blind walker (Blind and low vision profile, high contrast) | Metro Manila | phone, desktop | Planned from Manila City Hall to Quiapo Church (1.6 km, 19 steps listed under "Along the way"). Started directions. At "900 m to go" the connection was cut. Directions kept counting down ("Turn right now.", "450 m to go"). A problem pinned with no signal was kept on the device. Arrived with no signal. |
| Senior (Cane and senior profile, text twice as large, Moving pictures off) | Metro Manila | phone, desktop | Opened the LRT-1 Central Terminal station page ("We don't know if this station has an elevator." plus a "Plan for stairs" note). Pressed Walk here ("8 min on foot, 400 m"). Then planned the same walk, followed directions at 200% text and arrived. |
| Night-shift worker (Ligtas (night walking) profile, Low glare display) | Cebu City | phone, desktop | Planned the walk to Cebu Metropolitan Cathedral and shared it with Hatid as "Rosa". A friend opened the link in a **second browser** and the dot moved. The walker started directions. The walker's connection was cut ("Hatid (safe-walk sharing) paused: no signal") and directions kept going. Arriving ended the share, and the friend's page changed to "This walk is no longer shared." |
| Caregiver | Metro Manila | phone, desktop | Set up her father's walk (Cane and senior profile) from Manila City Hall to Quiapo Church and shared it as "Tatay". She followed from her own phone (**second browser**, no account): "Tatay is walking to Quiapo Church. Should arrive around 3:20 pm." The dot moved as he walked. When he arrived, her page ended. |
| LGU officer | Metro Manila and Cebu City | phone, desktop | Officer role on two demo areas ("Manila sample", "Cebu City sample"). Read each overview: busy squares "About 10 people met problems here. Most often: No curb ramp." and "About 5 people …", and squares with too few reports are hidden. Planned a repair with a note and said the work was done ("Yes, ask walkers"). The barrier moved to "Walkers are checking". Opened Evidence files ("BP 344 benchmark evidence (not a compliance certificate)"). The repair flow ran on Cebu at phone size and on Manila at desktop size. |

Coverage of the six required parts:

- **Turn-by-turn on a simulated walk:** wheelchair (Cebu), blind (Manila), senior (Manila), night-shift (Cebu) and caregiver (Manila).
- **Connection cut mid-walk, directions continue:** blind (Manila) and night-shift (Cebu).
- **Problem report:** wheelchair (Cebu) pinned online and sent the report. Blind (Manila) pinned without signal.
- **Hatid watched from a second browser:** night-shift (Cebu) and caregiver (Manila).
- **Station page:** senior (Manila).
- **LGU console:** LGU officer (Manila and Cebu City).

Not covered: a station page in Cebu City. LANDAS only has station pages for LRT-1, LRT-2 and MRT-3 (SPEC AC17), and Cebu City has no rail line.

## Screenshots and what they show

Screenshots are JPEGs at CSS pixel size, numbered by persona: 01-12 wheelchair, 21-28 blind, 41-46 senior, 61-74 night-shift, 81-88 caregiver, 101-108 LGU.
[before/](./before/) holds the "before" screenshots of the problems fixed here. The numbered screenshots are the "after" state.

- **Wheelchair, Cebu.**
  - [01](./01-wheelchair-phone-cebu-plan.jpg) Plan. The map is in Cebu with the route and a dashed alternative. The route strip now reads "20 m on a path with no name." (before: "20 m on Path.").
  - [02](./02-wheelchair-phone-cebu-walking.jpg) and [08](./08-wheelchair-desktop-cebu-walking.jpg) Walking. One large indigo sign ("Get ready to turn left.", "Next · 10 m", "350 m to go") with four buttons. The lower third of the phone and half of the desktop screen are empty, and there is no map.
  - [03](./03-wheelchair-phone-cebu-pinned.jpg) Pinned notice under the buttons.
  - [04](./04-wheelchair-phone-cebu-arrived.jpg) Arrived. The turtle, "You've arrived.", and one primary button, "Finish your report".
  - [05](./05-wheelchair-phone-cebu-report-ready.jpg), [11](./11-wheelchair-desktop-cebu-report-ready.jpg) "Ready to send".
  - [06](./06-wheelchair-phone-cebu-report-sent.jpg), [12](./12-wheelchair-desktop-cebu-report-sent.jpg) "Report sent".
- **Blind, Manila.**
  - [21](./21-blind-phone-manila-ready.jpg), [25](./25-blind-desktop-manila-ready.jpg) "Your walk". The intro no longer repeats the Android note.
  - [22](./22-blind-phone-manila-offline-walking.jpg), [26](./26-blind-desktop-manila-offline-walking.jpg) Walking with no signal ("Turn right now.", "450 m to go"). No warning is shown, which is right: losing signal changes nothing the walker has to do.
  - [23](./23-blind-phone-manila-offline-pinned.jpg), [27](./27-blind-desktop-manila-offline-pinned.jpg) Pin saved with no signal.
  - [24](./24-blind-phone-manila-offline-arrived.jpg), [28](./28-blind-desktop-manila-offline-arrived.jpg) Arrived with no signal, offered "Finish your report".
- **Senior, Manila.**
  - [41](./41-senior-phone-manila-station.jpg), [44](./44-senior-desktop-manila-station.jpg) Station page at 200% text. On desktop the title is now whole ("Central / Terminal"). Before, it broke as "Centra / l / Termi / nal".
  - [42](./42-senior-phone-manila-station-walk-here.jpg), [45](./45-senior-desktop-manila-station-walk-here.jpg) The Walk here result: the time, "Parts are not checked yet", the stairs caution again and a sketch, but no way to start directions.
  - [43](./43-senior-phone-manila-walking-200pct.jpg), [46](./46-senior-desktop-manila-walking-200pct.jpg) Directions at 200%: "Crossing. Markings unknown. Signal unknown." (now spoken and shown as "Crossing ahead. Traffic light not checked."). The icons inside the buttons stay small.
- **Night-shift, Cebu.**
  - [61](./61-night-shift-phone-cebu-plan.jpg), [68](./68-night-shift-desktop-cebu-plan.jpg) Low-glare plan.
  - [62](./62-night-shift-phone-cebu-hatid-shared.jpg), [69](./69-night-shift-desktop-cebu-hatid-shared.jpg) "Your walk is shared", now with the gloss in the first line.
  - [63](./63-night-shift-phone-cebu-hatid-viewer.jpg), [70](./70-night-shift-desktop-cebu-hatid-viewer.jpg) The friend's view: "Rosa is walking to Cebu Metropolitan Cathedral.", a map and "Call 911".
  - [64](./64-night-shift-phone-cebu-hatid-viewer-moved.jpg), [71](./71-night-shift-desktop-cebu-hatid-viewer-moved.jpg) The dot has moved. Rosa's dot, the start ring and the destination dot are hard to tell apart.
  - [65](./65-night-shift-phone-cebu-offline-walking.jpg), [72](./72-night-shift-desktop-cebu-offline-walking.jpg) Walking with no signal under "Hatid (safe-walk sharing) paused: no signal".
  - [66](./66-night-shift-phone-cebu-arrived.jpg), [73](./73-night-shift-desktop-cebu-arrived.jpg) Arrived. Nothing tells Rosa that sharing stopped.
  - [67](./67-night-shift-phone-cebu-hatid-viewer-ended.jpg), [74](./74-night-shift-desktop-cebu-hatid-viewer-ended.jpg) The friend sees "This walk is no longer shared.", not that Rosa arrived.
- **Caregiver, Manila.**
  - [81](./81-caregiver-phone-manila-hatid-shared.jpg), [85](./85-caregiver-desktop-manila-hatid-shared.jpg) Shared.
  - [82](./82-caregiver-phone-manila-hatid-viewer.jpg), [86](./86-caregiver-desktop-manila-hatid-viewer.jpg) Her view of Tatay's walk.
  - [83](./83-caregiver-phone-manila-walking-shared.jpg), [87](./87-caregiver-desktop-manila-walking-shared.jpg) His directions under the status line "Hatid (safe-walk sharing) is on".
  - [84](./84-caregiver-phone-manila-hatid-viewer-arrived.jpg), [88](./88-caregiver-desktop-manila-hatid-viewer-arrived.jpg) Her page after he arrived. It now says why sharing ends and no longer repeats "If you are worried, call…" twice. It still cannot say "Tatay arrived".
- **LGU officer.**
  - [101](./101-lgu-phone-manila-overview.jpg), [102](./102-lgu-phone-cebu-overview.jpg) Phone overview. All three sections are now in sight. Before, the third tab was cut to "Evide…".
  - [105](./105-lgu-desktop-manila-overview.jpg), [106](./106-lgu-desktop-cebu-overview.jpg) Desktop overview with the map of busy squares.
  - [103](./103-lgu-phone-cebu-plan-repair.jpg), [107](./107-lgu-desktop-manila-plan-repair.jpg) Planning a repair.
  - [104](./104-lgu-phone-cebu-exports.jpg), [108](./108-lgu-desktop-manila-exports.jpg) Evidence files.

## Five-second test per screen

| Screen | Phone | Desktop | Verdict |
|---|---|---|---|
| Plan a walk (Cebu, Manila) | pass | pass | Route, reason and time read at once. The unnamed-path wording is fixed. |
| Your walk (before starting) | pass | pass | One primary button, "Start directions". The duplicated Android note is fixed. |
| Directions while walking | pass with finding | fail (empty) | The sign is big and clear. No map, and large empty areas (finding 8). |
| Directions at 200% text | pass with finding | pass with finding | The crossing prompt reads like data (finding 12). The icons stay small (finding 13). |
| Pinned / arrived / report flow | pass | pass | One main action at each step. |
| Station page | pass | pass after fix | The headline and stairs note are plain. The desktop title was split mid-word (fixed). |
| Station "Walk here" result | fail | fail | No next step, and the caution is repeated (finding 9). |
| Hatid start / shared | pass | pass | The gloss is now on screen. One primary button, "Send the link". |
| Hatid bar on other screens | pass after fix | pass after fix | It now shows the gloss, and screen readers hear the true state. |
| Hatid contact view (live) | pass with finding | pass with finding | The headline and arrival time are clear. Which dot is the walker? (finding 11) |
| Hatid contact view (ended) | fail | fail | After a normal arrival the contact is not told the walker arrived (finding 10). The repeated sentence is fixed. |
| Console overview, barriers, evidence | pass after fix | pass | The numbers have plain labels and there is one primary button. The phone tabs are fixed. |

## Cross-cutting checks (62 screen checks across 12 runs, final run after fixes)

| Check | Result | Notes |
|---|---|---|
| Horizontal overflow (`scrollWidth > innerWidth`) | 62 / 62 clean | Phone and desktop, including 200% text and the low-glare display. |
| Primary-action budget (`.btn-primary:visible` at most 1) | 62 / 62 clean | The Hatid contact view also has a red "Call 911" (an emergency button, not `.btn-primary`). |
| Banned terms plus brand glosses | 62 / 62 clean | Before the fixes, 12 screens showed "Hatid" without "(safe-walk sharing)": the walk screens' button, the Hatid bar shown on other screens and "Your walk is shared". |
| axe (`@axe-core/playwright`, map canvas excluded) | 62 / 62 clean | Before the fixes, 4 screens failed `label-content-name-mismatch` (serious) and `region` (moderate) on the Hatid bar shown on other screens. |
| One `h1` per screen | 62 / 62 | |

## Findings

| # | Finding | Persona, city, size | Severity | Status |
|---|---|---|---|---|
| 1 | The Hatid status line's spoken name differed from its visible words. It said "is on" while paused and sat outside any landmark (axe serious, WCAG 2.5.3). | night-shift Cebu, caregiver Manila, both sizes | serious | fixed |
| 2 | "Hatid" appeared without its gloss on the walk screens ("Share with Hatid"), on the status line and on "Your walk is shared" (docs/VOICE.md §10). | all walkers, both sizes | moderate | fixed |
| 3 | At 200% text on desktop, the station title broke mid-word ("Centra / l / Termi / nal") in the 300 px heading column. Any long-titled folio page was affected. | senior Manila desktop | moderate | fixed |
| 4 | On a phone, the console section tabs scrolled sideways and cut "Evidence files" to "Evide…". | LGU, phone | moderate | fixed |
| 5 | "Your walk" said the Android screen-off note twice: in the intro and in the card. The intro said it even inside the Android app. | all walkers, both sizes | minor (clutter) | fixed |
| 6 | The contact's ended page repeated "If you are worried, call …" twice and never said why sharing ends. | caregiver, night-shift, both sizes | minor (clutter) | fixed |
| 7 | The route strip read "20 m on Path." for paths with no name. | wheelchair Cebu, both sizes | minor (copy) | fixed |
| 8 | The directions screen while walking has no map or route context. The lower third of a phone and about half of the desktop are empty (Rule 12). | all walkers, both sizes | moderate | planned |
| 9 | The station "Walk here" result is a dead end. It shows the time and a sketch but no way to start directions, and a separate "Plan a walk here" link competes. The stairs caution is printed twice. | senior Manila, both sizes | moderate | planned |
| 10 | When the walker arrives, the share is deleted. The contact sees only "This walk is no longer shared.", never "Tatay arrived", and the walker's arrived screen does not say sharing stopped. | caregiver Manila, night-shift Cebu, both sizes | serious (caregiver worry) | planned |
| 11 | On the contact's map, the walker's dot, the start ring and the destination dot look alike, with no label or key. | caregiver, night-shift, both sizes | moderate | planned |
| 12 | The crossing prompt "Crossing. Markings unknown. Signal unknown." reads like data, not plain words (VOICE.md suggests "We don't know if this crossing has a traffic light."). | senior, blind, caregiver, Manila | minor (jargon) | fixed |
| 13 | Icons inside buttons and the header stay at a fixed pixel size at 200% text and look tiny beside 32 px words. | senior Manila, both sizes | minor | planned |

## Results of the checks after fixing

- `npm run verify` (lint, typecheck, unit tests): passed, 717 tests.
- The e2e specs for the touched areas, run on a fresh build, passed: `hatid`, `console`, `stations`, `guidance` and `a11y` (56 tests), and `plan` and `plan-map` (22 passed, 2 skipped).
- Evidence files that those specs rewrote under `docs/evidence/` were restored.
