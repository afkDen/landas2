# Redesign walkthrough: six people in Manila and in Cebu City

Six people used the redesigned app from the first screen to the end of a walk, in Manila and in Cebu City, on a phone
(390 x 844) and on a desktop (1440 x 900). The first pass was on the live site, <https://landas2.vercel.app>. Problems
found there were fixed, and the same trips were made again on a build with the fixes. The pictures in
[docs/evidence/redesign2](../../evidence/redesign2/) (one folder per person) are from the second pass.

- Walking is simulated: the position follows the route the app itself chose, about one position per meter.
- Nothing was sent to the live site. Live sharing, the city console and mapathons need an account, so they ran on a
  local build with the development database. Test accounts, areas, reports and mapathons were deleted afterwards.
- On every pictured screen a check looked for sideways scrolling, cut-off words, more than one main button, words from
  `src/i18n/banned-terms.json` and accessibility problems (axe). Then every picture was looked at.

| Run it again | What it does |
|---|---|
| `npx tsx docs/walkthroughs/redesign2/run.mjs all all all` | Search, place, plan, why, walk, arrive |
| `npx tsx docs/walkthroughs/redesign2/more.mjs all all` | What else each person needs, signed out |
| `npx tsx docs/walkthroughs/redesign2/keyboard.mjs manila tree` | The blind walker's trip with the keyboard alone, and what a screen reader gets |
| `npx tsx docs/walkthroughs/redesign2/signed-in.mjs hatid cebu phone` | Live sharing, console or mapathon; local build only |
| `npx tsx docs/walkthroughs/redesign2/plan-choices.mjs` | Leave later, one street of the way, staying off it |
| `npx tsx docs/walkthroughs/redesign2/dark.mjs` | 15 main screens in the dark and light themes |

## Who walked

| Person | Setup | What they did | Did it work? |
|---|---|---|---|
| Wheelchair user | Wheelchair and stroller | Searched, planned and walked to Quiapo Church and to Cebu Metropolitan Cathedral. Read the needs page, a station page and "Look at this street". Opened a report. | Yes. The route avoids stairs and says so. Which entrances and lifts work is often unknown, and the app says that too. |
| Blind walker | Blind and low vision, also high contrast | Made the whole trip with the keyboard alone and read what a screen reader gets. Heard the voice and locked the screen for a pocket. | Yes. 24 Tab presses from the map to the end of the walk in Manila. Focus lands on each new title. Voice and vibration start on with these needs. |
| Senior | Cane and senior, text twice as large | The same trips, then Saved, You, Settings, Help out, a report and Safety. | Yes. Nothing is cut off. On a phone the way and its walking time come first on the plan. |
| Night-shift worker | Ligtas (night walking), low glare, also Filipino | Night walks, the light dots on the map, downloads, and the app with no signal. | Yes. Map, search and saved places open with no signal. |
| Caregiver | Standard | A walker shared a walk. The caregiver followed it on another phone without an account, saw where she was and read when she arrived. | Yes, in both cities. The pictures catch the mark near the start; `tests/e2e/hatid.spec.ts` checks that it moves. |
| LGU officer | Standard, officer and organizer accounts | Read the public console, then an area's overview, barriers, a repair plan, evidence files and the report queue. Started a mapathon and opened a street check. | Yes. The report queue names the nearest street and opens a small map. |

## Pictures

| | Phone | Desktop |
|---|---|---|
| Wheelchair user | [Plan, Cebu](wheelchair/cebu-phone-plan.jpg) | [Plan, Manila](wheelchair/manila-desktop-plan.jpg) |
| Blind walker | [Walking, Manila](blind/manila-phone-walking.jpg) | [Walk options, Cebu](blind/cebu-desktop-walk-options.jpg) |
| Senior | [Search, Manila](senior/manila-phone-search.jpg) | [Plan, Cebu](senior/cebu-desktop-plan.jpg) |
| Night-shift worker | [Walking in Filipino, Cebu](night-shift/cebu-phone-walking-fil.jpg) | [Plan, Manila](night-shift/manila-desktop-plan.jpg) |
| Caregiver | [Following, Manila](caregiver/manila-phone-following.jpg) | [Following, Cebu](caregiver/cebu-desktop-following.jpg) |
| LGU officer | [Barriers, Cebu](lgu/cebu-phone-barriers.jpg) | [Overview, Manila](lgu/manila-desktop-overview.jpg) |

Before the fixes: [route card cut off](before/wheelchair-manila-phone-plan.jpg),
[the bus stop listed before the cathedral](before/wheelchair-cebu-phone-search.jpg),
[broken words at large text](before/senior-manila-phone-search.jpg),
[Help out with no button in view](before/senior-manila-phone-help.jpg).

## What we found

| Severity | Where | What a person meets | Status |
|---|---|---|---|
| High | Every map, most often in Cebu | "The map did not load" stood over a map that worked, and on the report screen the map stayed away. A cancelled read left a cut-short answer in the browser, which the map took for a broken file. It now asks again. | fixed |
| High | Map, place and station, no signal, phone | The "You're offline" line lay over Directions, so it could not be pressed. | fixed |
| Medium | Search | The bus stop named after the cathedral came before the cathedral. | fixed |
| Medium | Plan, phone | The first route card was cut off by the night note and the button. | fixed |
| Medium | Search, text twice as large | Words broke in the middle ("Churc-h"). | fixed |
| Medium | Walking, pocket view | The screen went dark with voice and vibration both off, so nothing guided the walker. Pocket view now turns the voice on. | fixed |
| Medium | Arrival, keyboard | Focus was lost when the walk ended. It now goes to "You've arrived." | fixed |
| Medium | Map, plan | Street names ran under the route line, the destination's name sat on the route or under Back, and "Victory Lacson Underpass" was as large as "Manila". | fixed |
| Medium | Help out and Saved, text twice as large | The welcome line filled the phone and pushed the button out of view. | fixed |
| Low | Map home, phone | A grey band stood above the bottom bar. | fixed |
| Low | Street check, phone | The word "End" was under the Back button. | fixed |
| Low | Live sharing, phone | A long place name was cut and ran under the zoom buttons. | fixed |
| Low | All pages | Every browser tab was called "LANDAS". Pages now carry their own name. | fixed |
| Low | Why this route, Filipino guidance | "Fewer stairs" wording that did not say what was avoided, British "metre", and a Filipino button whose spoken name did not match its label. | fixed |
| High | Blind and low vision needs | The card promises spoken directions, but voice and vibration start off, so a first walk is silent without a screen reader. Both now start on with those needs, unless the person turned them off. | fixed |
| Medium | Report queue | A moderator sees "Place: 14.60128, 120.99080", with no street name, map or way back to the console. It now says "Near" and the street, opens a small map, and has a link back to the console. | fixed |
| Medium | Why this route | Up to ten bullets mix good points, warnings and unknowns. Now three short groups: good on this way, watch for, not checked yet. | fixed |
| Medium | Home and plan | Home says "Cebu City: Not checked yet" while a walk there says "Well checked." Home rates the whole city, the walk rates its own streets, and the words now say so. | fixed |
| Medium | Plan, text twice as large, phone | The walking time is below the fold: stops, needs and Leave now fill the sheet. The way and its time now come first at that text size. | fixed |
| Medium | Report, Pin, Pin it, Pin a problem | One action has four names. It is now Report everywhere, Ulat in Filipino. | fixed |
| Low | Plan, Cebu City | A long destination name still touches the route line. | planned |
| Low | Walking, phone | "Pocket" does not say what it does until it is pressed. It is now Lock, and Walk options says what happens. | fixed |
| Low | Walking, wheelchair | "Then a barrier" does not say which barrier or whether it can be passed. It now names a gate, posts, a turnstile, a step over a fence or a bike barrier when the map says which. | fixed |
| Low | Ended share link, desktop | One small card on an empty page, with only "Call 911" to press. It now says what to do next. | fixed |
| Low | Search | "Church, 1 hr 5 min" comes second for "Quiapo Church", and the last results have no time. | planned |
| Low | Filipino, phone | "I-save" and "I-download" break after the hyphen at the end of a line. The hyphen no longer breaks. | fixed |

## Accessibility

axe found nothing on the 15 main screens in the dark and light themes at both sizes, on the walks in light, low glare
and high contrast, at text twice as large, in Filipino, or on the signed-in screens. A real screen reader on a real
phone was not part of this round; [screen-readers.md](../screen-readers.md) has the script for it.

## Where each acceptance criterion can be seen

Paths start at [docs/evidence](../../evidence/). `redesign2/` has the current look of every screen, by group; the names
end in `-phone` and `-desktop`. "People" means the six folders named in this file. "Not shown" says what a picture cannot
prove or what nobody has checked yet.

| Criterion | See it in | Not shown |
|---|---|---|
| AC1 map of the country | People, step 1; `redesign2/find/home-light-*`, `home-cebu-light-*`, `home-hc-phone` | Smooth panning on a real mid-range phone |
| AC2 repeatable data import | [The weekly build](../../../.github/workflows/data.yml) and `scripts/data-check.mjs` | No picture: it is a job, not a screen |
| AC3 how well an area is checked | `redesign2/share/coverage-light-*`, `coverage-cebu-light-*`; `redesign2/find/home-light-desktop` | |
| AC4 search | People, step 2; `search/filipino-place-word-*`, `search/offline-*` | |
| AC5 needs and limits | `redesign2/walk/needs-*`; wheelchair folder, `a-needs` | |
| AC6 ranked routes and unknowns | People, steps 4 and 5; `redesign2/walk/plan-why-*` | The rule itself is proven in `src/routing/engine.test.ts` |
| AC7 no route fits | `redesign2/walk/no-route-cebu-wheelchair-phone`, `no-route-manila-desktop` | |
| AC8 explain and avoid a street | `redesign2/criteria/*-street-on-the-way`, `*-avoiding`; `redesign2/find/street-light-*` | |
| AC9 night, rain and floods | `modes/01-night-auto-*`, `modes/04-rain-weather-*`, `modes/07-reported-flood-*` | |
| AC10 opening hours, entrances, leave later | `redesign2/criteria/*-leave-later`; `redesign2/find/place-light-*` | A walk through a mall at closing time is tested in code only |
| AC11 turn by turn | People, steps 6 and 7; blind folder, `b-walk-options` and `c-pocket`; `redesign2/walk/guidance-rerouted-phone` | How the voice sounds on a real phone |
| AC12 no signal | `m4-offline/02-walking-no-signal-pateros-*`, `03-new-way-*`, `04-arrived-*`; night-shift folder, `f-no-signal-fil` | |
| AC13 downloads and low data | `redesign2/share/offline-size-light-*`, `offline-downloaded-light-*`, `contact-lowdata-phone` | |
| AC14 pin now, finish later | `reports/01-walking-pinned-*`; `redesign2/share/report-later-light-*`, `report-photo-check-light-*` | |
| AC15 alerts and confirmation | `report-loop/01-report-page-light-*`, `03-thanks-*`, `10-moderation-pairs-light-*` | Expiry and trust weights are tested in code only |
| AC16 questions after arrival | `reports/02-arrived-question-*` | |
| AC17 stations | `redesign2/find/station-light-*`; `stations/station-manager-update-*` | |
| AC18 mapathons | LGU folder, `m1` to `m4`; `redesign2/civic/audit-saved-phone-light`, `settle-*-light` | |
| AC19 map fixes for people to review | `community/41-mapathon-exported-*` | |
| AC20 Hatid | Caregiver folder, `h1` to `h4`; `tests/e2e/hatid.spec.ts`; `redesign2/share/hatid-stop-desktop` | A message arriving on a real phone |
| AC21 city console | LGU folder, `l1` to `l4`; `redesign2/civic/console-overview-desktop-light` | |
| AC22 rest stops and transit stops | `stations/map-rest-and-transit-stops-*`; wheelchair folder, `c-look-at-street` | |
| AC23 accessibility | Senior folder (text twice as large); `keyboard.mjs`; the axe results above | TalkBack and NVDA on real devices |
| AC24 plain English, Filipino names explained | People, all steps; `redesign2/share/hatid-start-light-*` | |
| AC25 privacy | `redesign2/share/privacy-light-*`, `account-in-light-*`; `account/08-delete-confirm-*`; `clear-device/*`; `redesign2/civic/console-log-desktop-light` | |
| AC26 speed | [redesign2/speed](../../evidence/redesign2/speed/README.md); the Lighthouse job on each pull request | |
| AC27 six people, two cities | This file; the ten Google Maps comparisons are in [m1](../m1/README.md) | |
| AC28 open source | [README](../../../README.md), [LICENSE](../../../LICENSE), [CONTRIBUTING](../../../CONTRIBUTING.md), [CODE_OF_CONDUCT](../../../CODE_OF_CONDUCT.md) | |
| AC29 Android app | | Needs the app on a real phone; not part of this round |
| AC30 plain-language bar | The checks in `lib.mjs`, on every picture here; `tests/e2e/a11y.spec.ts` | |
