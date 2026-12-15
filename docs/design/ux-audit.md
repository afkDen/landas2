# UX audit — every current screen (2026-12-15)

> Foundation for the redesign. Reads: `SPEC.md` (acceptance criteria, personas), `DESIGN.md` (current direction),
> `docs/VOICE.md` (plain language, banned terms), the Standing Rules 7, 8, 11 and 12 in the project rules file.
> Screenshots: `docs/design/audit/` (124 PNGs). This is an audit of what exists today, with a proposed information
> architecture and flows at the end. It is not a visual style; art direction comes after it.

## Contents

1. [Method](#1-method)
2. [The verdict in one paragraph](#2-the-verdict-in-one-paragraph)
3. [Per-screen findings](#3-per-screen-findings)
4. [Persona walkthroughs](#4-persona-walkthroughs)
5. [Prioritised problem list](#5-prioritised-problem-list)
6. [What works and must be kept](#6-what-works-and-must-be-kept)
7. [Proposed information architecture and flows](#7-proposed-information-architecture-and-flows)

---

## 1. Method

| Item | Value |
|---|---|
| Date | 2026-12-15 (Manila) |
| Build | production build in `dist/` from 2026-12-15 18:06 (+08:00), repository at `5656d7c` |
| Server | `npm run serve:local -- --port 3100` (static build, `/api` functions on the dev database, local map data from `data/build`) |
| Browser | Chromium (Playwright 1.66.0, headless), a throwaway script in a git-ignored folder |
| Viewports | phone 390×844 (touch, mobile), desktop 1440×900; device scale 1 to keep files small |
| Themes | light for every screen; night (automatic at 2:00 am), dark (`?theme=dark`) where the app has them |
| Clock | fixed at 12:00 noon on 2026-12-15 (+08:00), or 2:00 am for the night-shift states |
| Weather | the browser's `/api/weather` answered from a fixture: dry, rain, or rain plus a reported flood in Ermita |
| Accounts | a demo walker with a fresh session (made with the same helper the end-to-end tests use), deleted afterwards |
| Text size | 200% simulated by setting the root font size to 200% after load (the settings screen that should do this is not built) |
| Checks per state | screenshot, axe (WCAG 2.2 A/AA tags), interactive elements under 44 px, headings, landmarks, button classes, fonts, a rough "empty share" (a 24×24 grid of points: how many land on a bare container with no text, image or map) |

How each state was reached (all at `http://localhost:3100`):

| State | How |
|---|---|
| Map home, first visit | empty storage, `/?theme=light` (still preview of the country, first-use legend) |
| Map home, returning | `landas.legend.seen.v1` and `landas.map.seen.v1` set, then `/?theme=light&profile=…#zoom/lat/lon` (Ermita, Cubao, Makati, Cebu City) |
| Checked badge, layers, rain, flood, night | tap the badge / "Map layers" / the mode chip; weather fixture; clock at 2:00 am in Cubao |
| Street tap | map at zoom 18 in Ermita, six taps on streets: nothing opens (see P0-6) |
| Search | `/search`, type "Cub", "Cubao", "palengke", "Colon Cebu", "zzqxv" |
| Place | first search result for "Cubao" (opens the MRT-3 station page) |
| Stations | `/station/mrt3-araneta-center-cubao`, `lrt2-araneta-center-cubao`, `lrt1-baclaran`, `mrt3-ayala`, `mrt3-north-avenue`; "Is it working?" signed out and signed in; "Walk here" with the location set 400 m away in Cubao |
| Offline | `/offline` (nothing downloaded), `/offline/new`, then pick Cebu City (not downloaded) |
| Accounts | `/signin`, More info open, `/signin/recovery`, `/account` signed out and signed in |
| Everything else | direct address: `/plan`, `/go`, `/profiles`, `/settings`, `/me/reports`, `/report/new`, `/report/abc`, `/hatid/new`, `/h/abc123`, `/community`, `/mapathon/1`, `/audit/1`, `/console`, `/about/coverage`, `/about/data`, `/privacy`, `/safety`, `/no-such-screen` |

Screenshot names: `<screen>-<state>-<phone|desktop>.png`. Full-page shots end in `-full`.

Automated results in short: **axe found no violations on any of the 124 states**, and no tappable element is under
44 px except the six layer checkboxes (24 px boxes inside taller label rows) and inline source links. The problems below
are almost all design, information architecture and missing screens, which automated checks do not see.

---

## 2. The verdict in one paragraph

Today LANDAS is a careful engine with a thin shell. The words are calm and mostly plain, axe passes, focus and touch
sizes are right, and the station pages are honest and useful. But **13 of the 27 routes are an `<h1>` and "This screen
is not built yet."** The map home has **no way to reach anything except search** (no menu, no profile switch, no report,
no Hatid, no settings, no account). The desktop wastes a quarter of the screen on an empty white column and shows every
other screen as a narrow strip on the left of a blank field. For any profile except Standard the map is a grey web in
which nothing "fits you", so the main promise of the product is invisible. Status chips stack over the map and explain
themselves only after a tap. The only route result is a ten-minute summary with a line drawing and no way to start
walking. There is no logo, the turtle appears once (an 80 px still on the empty offline list), and there is no motion
beyond hover colour changes. The redesign must keep the honesty and the words, and rebuild the frame around them.

---

## 3. Per-screen findings

Severity: **P0** blocks a persona's core task or breaks a spec promise; **P1** confuses or misleads most people; **P2**
costs clarity or craft; **P3** polish. "Empty" is the rough share of the viewport that shows nothing (grid sample).

### 3.1 Map home

Screenshots:
[first visit phone](audit/home-first-visit-phone.png) ·
[first visit desktop](audit/home-first-visit-desktop.png) ·
[preview, legend dismissed](audit/home-first-visit-legend-dismissed-preview-phone.png) ·
[country phone](audit/home-country-phone.png) / [desktop](audit/home-country-desktop.png) ·
[Ermita, wheelchair, phone](audit/home-manila-ermita-phone.png) / [desktop](audit/home-manila-ermita-desktop.png) ·
[checked badge More info phone](audit/home-coverage-more-info-phone.png) / [desktop](audit/home-coverage-more-info-desktop.png) ·
[layers phone](audit/home-layers-open-phone.png) / [desktop](audit/home-layers-open-desktop.png) ·
[rain phone](audit/home-rain-mode-phone.png) / [desktop](audit/home-rain-mode-desktop.png) ·
[rain More info phone](audit/home-rain-mode-more-info-phone.png) / [desktop](audit/home-rain-mode-more-info-desktop.png) ·
[reported flood phone](audit/home-flood-reported-phone.png) / [desktop](audit/home-flood-reported-desktop.png) ·
[2 am Cubao phone](audit/home-night-2am-phone.png) / [desktop](audit/home-night-2am-desktop.png) ·
[night More info phone](audit/home-night-more-info-phone.png) / [desktop](audit/home-night-more-info-desktop.png) ·
[dark Makati phone](audit/home-dark-phone.png) / [desktop](audit/home-dark-desktop.png) ·
[Cubao wheelchair](audit/home-cubao-phone.png) / [desktop](audit/home-cubao-desktop.png) ·
[Makati cane and senior](audit/home-makati-phone.png) / [desktop](audit/home-makati-desktop.png) ·
[Cebu City wheelchair](audit/home-cebu-city-phone.png) / [desktop](audit/home-cebu-city-desktop.png) ·
[keyboard focus](audit/home-keyboard-focus-phone.png) / [desktop](audit/home-keyboard-focus-desktop.png) ·
[200% text](audit/home-text-200-phone.png) / [desktop](audit/home-text-200-desktop.png) ·
[street tap: nothing opens](audit/home-street-tap-no-sheet-phone.png) / [desktop](audit/home-street-tap-no-sheet-desktop.png)

| Sev | Problem | Where |
|---|---|---|
| P0 | **No navigation.** The home's whole tab order is: Skip link, LANDAS, "Where are you going?", the map, the checked badge, mode chips, Map layers, Show where I am. Profiles, settings, account, report, Hatid, offline (except a link buried at the bottom of the layers card), community, privacy and safety cannot be reached from the app at all. | both |
| P0 | **The profile chip is not a control.** "Wheelchair and stroller" / "Standard" is a plain `span`: it cannot be tapped, says nothing about what the profile does, and there is no other way to change it (the profiles screen is not built). A first-time user is on "Standard" and never learns that profiles exist. | both |
| P0 | **For every profile except Standard the map shows almost nothing that "fits you".** Ermita, Cubao, Makati and Cebu City with wheelchair or cane-and-senior profiles are a grey web of "Not checked yet" lines with a few red bars; no blue at all in Makati or Cebu. The product's main promise (where can I go) is invisible, and grey-on-grey lines on a grey-green ground are hard to see for low vision. With Standard everything is blue, so the map flips from "all good" to "all unknown" with one hidden setting. | both |
| P0 | **Tapping a street does nothing.** The street sheet in DESIGN §11.1 and AC8 ("Fits you / Blocked for you / Not checked yet", Why?, Avoid this street) is not in the UI; its words exist only in the routing engine. Six taps at zoom 18 opened nothing. | both |
| P1 | **Wrong place name in the checked badge.** At Araneta Center, Cubao (Quezon City) the badge reads "Pasig · Partly checked". A wrong city name on the one trust signal on the map undermines everything else. | both, [night 2 am](audit/home-night-2am-phone.png) |
| P1 | **Chips are labels, not explanations.** "Manila · Partly checked", "Rain mode · updated a few minutes ago", "Ligtas (night walking) is on", "Flooding reported nearby": each says a state but not what it does to the person's walk. The only hint is a small ⓘ. With rain and a flood the phone top is three rows of chips (about 20% of the viewport) over the map. | both, [flood](audit/home-flood-reported-phone.png) |
| P1 | **"Partly checked" is not explained where it appears.** The half-filled circle icon is new to everyone. The More info card then says "about 48 in 100 streets" (a percentage in other words; VOICE §1 rule 4) and a date. | [More info](audit/home-coverage-more-info-phone.png) |
| P1 | **Flooding reported nearby, but where?** No flood marker is visible in the viewport; the chip and the map do not point to each other. | [flood](audit/home-flood-reported-phone.png) |
| P1 | **Night mode does not change what the map shows.** At 2:00 am with Standard, every street is "Fits you" in light blue; lit and unlit streets look the same. The night-shift walker cannot see which streets have lights. | [2 am](audit/home-night-2am-phone.png) |
| P1 | **Desktop left panel is dead space.** 400×900 px with a wordmark, the search field and the three-line legend; about 600 px (two thirds of the panel, about 19% of the viewport) is blank on every desktop home state. Meanwhile the layers card, mode details and More info open as floating cards over the map on the right side, and the legend shows twice (panel and layers card). | [desktop](audit/home-layers-open-desktop.png) |
| P1 | **Layers card mixes four jobs:** map layers, two modes, the legend and a "Downloaded areas" link. The modes line "These turn on by themselves. A switch here lasts until the next change." needs a second read. On the phone the card covers about 75% of the map. | [layers](audit/home-layers-open-phone.png) |
| P1 | **First view is the whole country.** A first visit, and every return without an address hash, shows the Philippines at zoom 5 with "Zoom in to see how well streets are checked". Nobody walks at that zoom; there is no "Use my location" invitation and no "Start in Manila / Cebu" choice. | [first visit](audit/home-first-visit-phone.png) |
| P1 | **The bottom sheet has no content.** On the phone the sheet holds only "LANDAS" and the search field: no saved places, no recent searches, no "Plan a walk", no profile. DESIGN §11.1 promised saved places with walking time. | phone |
| P2 | **No brand.** "LANDAS" in bold text is the only identity; no logo mark, no turtle. The app icon and the turtle renders exist (`src/ui/mascot/`) but are not used here. | both |
| P2 | **Busy base map.** Dozens of identical bus/jeepney stop badges and rest-stop badges in Ermita and Makati compete with the fit lines; place labels and line labels collide at the panel edge. | [Makati desktop](audit/home-makati-desktop.png) |
| P2 | **Rain More info** shows "Last checked at 11:54 am", "Weather data by Open-Meteo.com" (a data-source name; allowed only behind More info, which this is) and a technical word for an estimate about flood areas; the safe choice "Turn off rain mode" is a full-width secondary button with the same weight as everything else. | [rain](audit/home-rain-mode-more-info-phone.png) |
| P2 | **Map focus ring is a thin dark line** around the canvas; on a busy map it is hard to see. The canvas does announce "Use arrow keys to move, plus and minus to zoom" (good). | [focus](audit/home-keyboard-focus-desktop.png) |
| P2 | **200% text:** the search placeholder wraps to two lines and the search icon stays 16 px; chips grow into two lines and push the map down. Usable, but the sheet then covers a third of the map. | [200%](audit/home-text-200-phone.png) |
| P3 | **Motion:** map eases on locate and zoom (respects reduced motion). No entrance, no sheet motion, no chip motion, no breathing turtle. | both |
| P3 | `/data/latest.json` answers 404 on every map load (console error). Local stand-in only, but it should be quiet. | both |

Main action: **there should be one, and it should be "Where are you going?"** (it is the visual first choice on the
phone today, which is right). Secondary: show where I am. Everything else belongs in a menu or the sheet.

### 3.2 Search

[empty phone](audit/search-empty-phone.png) / [desktop](audit/search-empty-desktop.png) ·
[typing](audit/search-typing-phone.png) / [desktop](audit/search-typing-desktop.png) ·
[Cubao](audit/search-results-cubao-phone.png) / [desktop](audit/search-results-cubao-desktop.png) ·
[palengke](audit/search-results-palengke-phone.png) / [desktop](audit/search-results-palengke-desktop.png) ·
[Colon, Cebu](audit/search-results-cebu-colon-phone.png) / [desktop](audit/search-results-cebu-colon-desktop.png) ·
[no match](audit/search-no-results-phone.png) / [desktop](audit/search-no-results-desktop.png)

| Sev | Problem |
|---|---|
| P1 | **Search leaves the map.** `/search` is a separate page with the plain header; the map and the walker's context disappear. On desktop the field sits top-left of an empty 1440 px page (empty share 91% before typing, 68% with results). |
| P1 | **Two identical "Araneta Center - Cubao" rows**, both "Train station", differing only by a street name. The line (MRT-3 vs LRT-2) is the one thing a rider needs and it is missing. No line colour either. |
| P1 | **No distance or direction** on results, so "Cubao" also lists Lubao (Pampanga) and Tubao (La Union) at the same weight as the Cubao area. "Yogorino, Baclaran" for "Cubao" looks like noise. |
| P2 | Empty state is a hint line only: no recent searches, no saved places, no "Near you", no category shortcuts (palengke, station, hospital, barangay hall), no turtle. |
| P2 | No-match state: "No match for 'zzqxv'. Check the spelling, or try a nearby landmark." is good; "Search again" (outline button) is vague: again with what? |
| P3 | Results list has no way to preview a place on the map before opening it (desktop has room for a map). |

Works: Filipino words ("palengke") and Cebu streets return sensible results fast; each row has a type icon, a kind and
an area in plain words; the clear (×) button and the focused field are clear.

### 3.3 Place and station pages

[place from search](audit/place-from-search-phone.png) / [desktop](audit/place-from-search-desktop.png) ·
[MRT-3 Cubao](audit/station-mrt3-cubao-phone.png) / [desktop](audit/station-mrt3-cubao-desktop.png) / [full](audit/station-mrt3-cubao-full-phone.png) ·
[LRT-2 Cubao](audit/station-lrt2-cubao-phone.png) / [desktop](audit/station-lrt2-cubao-desktop.png) ·
[LRT-1 Baclaran](audit/station-lrt1-baclaran-phone.png) / [desktop](audit/station-lrt1-baclaran-desktop.png) ·
[Ayala, More info](audit/station-mrt3-ayala-more-info-phone.png) / [desktop](audit/station-mrt3-ayala-more-info-desktop.png) ·
[Is it working? signed out](audit/station-is-it-working-signed-out-phone.png) / [desktop](audit/station-is-it-working-signed-out-desktop.png) ·
[signed in](audit/station-is-it-working-signed-in-phone.png) / [desktop](audit/station-is-it-working-signed-in-desktop.png) ·
[Walk here result](audit/station-walk-here-route-phone.png) / [desktop](audit/station-walk-here-route-desktop.png) ·
[dark](audit/station-dark-phone.png) / [desktop](audit/station-dark-desktop.png) ·
[200% text](audit/station-text-200-phone.png) / [desktop](audit/station-text-200-desktop.png)

| Sev | Problem |
|---|---|
| P0 | **"Walk here" ends in a dead end.** The result is "10 min on foot, 750 m", "Fits your limits", a caution, and a line drawing with no streets. There is no "Start walking", no other routes, no "Why this route?", no map. The guidance screen (`/go`) and route choice (`/plan`) are placeholders. |
| P1 | **No map on a place page.** Where is the station, which entrance is closer, which side of EDSA? On desktop the right 740 px are empty (72% empty share; 85% on Baclaran). |
| P1 | **The same news three times.** "We don't know if the elevator is working." + "Plan for stairs. A walk here may meet stairs if the elevator is not working." + (after Walk here) "The elevator here may not be working. Have a plan for stairs." Say it once, at the top, with the safe choice. |
| P1 | **"Entrance — Not checked yet" ×4** with no name, street or side (Ayala). Four identical rows add length and no help. |
| P1 | **"Fits your limits"** on the route result while the profile is Standard and hidden; the walker does not know which limits. |
| P2 | Station line identity missing: no MRT-3 / LRT-1 / LRT-2 line colour or badge; the icon is the same generic station glyph for every line. |
| P2 | "Is it working?" is a quiet text button on the right on desktop and under the row on phone; signed out it reveals a "Sign in" link only after the tap (good) but nothing says why staff and walkers can update. |
| P2 | More info lists sources with news headlines and dates ("June 2020", "December 2026"): fine behind More info, but it is a long reference list at the end of a walker page; better in a "Sources" sheet. |
| P3 | 200% text: reflows well; the station icon does not scale. |

Works: **the best screen in the app.** One clear primary action ("Walk here", filled, full width); a headline that says
the state in a sentence; honest "We don't know" instead of a guess; plain status words ("Not sure it's working",
"Step-free"); the elevator update flow is two big buttons ("It's working" / "It's not working"); Baclaran's "No elevator
here. You need the stairs to reach the trains." is exemplary; the dark theme is calm and readable; More info is real.

### 3.4 Plan, guidance, profiles, settings, reports, Hatid, community, console, trust pages

[plan](audit/plan-placeholder-phone.png) / [desktop](audit/plan-placeholder-desktop.png) ·
[go](audit/go-placeholder-phone.png) / [desktop](audit/go-placeholder-desktop.png) ·
[profiles](audit/profiles-placeholder-phone.png) / [desktop](audit/profiles-placeholder-desktop.png) ·
[settings](audit/settings-placeholder-phone.png) / [desktop](audit/settings-placeholder-desktop.png) ·
[my reports](audit/my-reports-placeholder-phone.png) / [desktop](audit/my-reports-placeholder-desktop.png) ·
[report page](audit/report-placeholder-phone.png) / [desktop](audit/report-placeholder-desktop.png) ·
[Hatid new](audit/hatid-new-placeholder-phone.png) / [desktop](audit/hatid-new-placeholder-desktop.png) ·
[Hatid viewer](audit/hatid-viewer-placeholder-phone.png) / [desktop](audit/hatid-viewer-placeholder-desktop.png) ·
[community](audit/community-placeholder-phone.png) / [desktop](audit/community-placeholder-desktop.png) ·
[mapathon](audit/mapathon-placeholder-phone.png) / [desktop](audit/mapathon-placeholder-desktop.png) ·
[audit task](audit/audit-task-placeholder-phone.png) / [desktop](audit/audit-task-placeholder-desktop.png) ·
[console](audit/console-placeholder-phone.png) / [desktop](audit/console-placeholder-desktop.png) ·
[coverage](audit/coverage-placeholder-phone.png) / [desktop](audit/coverage-placeholder-desktop.png) ·
[data](audit/data-placeholder-phone.png) / [desktop](audit/data-placeholder-desktop.png) ·
[privacy](audit/privacy-placeholder-phone.png) / [desktop](audit/privacy-placeholder-desktop.png) ·
[safety](audit/safety-placeholder-phone.png) / [desktop](audit/safety-placeholder-desktop.png)

| Sev | Problem |
|---|---|
| P0 | **Thirteen walker, civic and trust screens are not built** (each is a title and "This screen is not built yet."): Plan a walk, Navigate, Mobility profiles, Settings, My reports, Report, Share a safe walk, Safe walk viewer, Community, Mapathon, Audit task, Accessibility console, How well areas are checked, Data sources and licences, Privacy, Safety. This blocks AC5–AC11, AC14–AC16, AC18–AC21 and the trust pages, and every persona walkthrough below stops at one of them. |
| P1 | Placeholder titles that will become real headings need work now: "Navigate" (use "Walk" per VOICE §14), "Audit task" and "Mapathon" (jargon without a gloss), "Share a safe walk" (VOICE §2: never promise safety; the brand gloss is "Hatid (safe-walk sharing)", so the title should start with Hatid and the gloss), "Accessibility console" (fine for officers). |
| P2 | Placeholders have no padding above the title, no way back except the wordmark, 91–95% empty. |

### 3.5 Offline

[empty](audit/offline-empty-phone.png) / [desktop](audit/offline-empty-desktop.png) ·
[choose an area](audit/offline-new-list-phone.png) / [desktop](audit/offline-new-list-desktop.png) ·
[area picked](audit/offline-new-area-picked-phone.png) / [desktop](audit/offline-new-area-picked-desktop.png)

| Sev | Problem |
|---|---|
| P1 | **No map of the area.** "Cebu City: about 11 MB" with no outline of what will be saved; "Draw on the map" is a tab but the other two tabs show no map at all. Desktop: list in the left 650 px, 68% empty; area picked: 94% empty. |
| P1 | **The city list is alphabetical with no "Your city" first**, no size per row, and the find field has no placeholder text (empty box). The first tab is called "Your city" but does not know the walker's city. |
| P2 | The turtle appears here (80 px, beside the empty-state sentence), the **only** place it appears in the whole app. It is small and static; good start, wrong scale. |
| P2 | Low-data mode switch: one line explains it ("Text first, fewer pictures. The map loads only when you ask for it.") — good — but it lives on the downloads page, far from settings. |

Works: one primary action per state ("Download an area", then "Download"); size shown before download (AC13); plain
promise ("The map, directions and search will work there without signal.").

### 3.6 Report (quick pin)

[quick pin](audit/report-new-quick-pin-phone.png) / [desktop](audit/report-new-quick-pin-desktop.png)

| Sev | Problem |
|---|---|
| P1 | "We pin it where you are." but no map or location shown: the walker cannot see or adjust where the pin goes. |
| P2 | Desktop: two-column tile grid in the left 650 px, 89% empty. |
| P3 | Only Blocked sidewalk is pre-selected; selection is shown by a light tint plus a border (colour plus border: fine). |

Works: six large tiles with icons and plain names, one primary "Pin it", no account needed to start.

### 3.7 Sign in, recovery, account

[sign in](audit/signin-default-phone.png) / [desktop](audit/signin-default-desktop.png) ·
[More info](audit/signin-more-info-phone.png) / [desktop](audit/signin-more-info-desktop.png) ·
[recovery](audit/recovery-default-phone.png) / [desktop](audit/recovery-default-desktop.png) ·
[account signed out](audit/account-signed-out-phone.png) / [desktop](audit/account-signed-out-desktop.png) ·
[signed in](audit/account-signed-in-phone.png) / [desktop](audit/account-signed-in-desktop.png) / [full](audit/account-signed-in-full-phone.png)

| Sev | Problem |
|---|---|
| P1 | **Account: five outline buttons of equal weight** (Get new codes, Download my data, Sign out, Sign out everywhere, Delete my account as a quiet button at the end). No main action; nothing groups "safety of my account" vs "my data" vs "leave". |
| P1 | **Desktop: one card floating on the left of an empty page** (account 85% empty, sign in 90%, signed-out account 94%). The card is not centred and nothing fills the rest. |
| P1 | **"0 codes left."** is stated flatly, in body text, with no warning style and no reason why it matters ("You cannot get back in if you lose this phone"). |
| P2 | "You appear as walker_rfg5af": a made-up handle that reads like a system ID. Explained only behind More info. |
| P2 | "Sign in with passkey": "passkey" is unfamiliar to most walkers; the plain explanation ("your phone's screen lock: fingerprint, face or PIN") is behind More info. Put six words of it on the face. |
| P3 | No turtle, no welcome; signed-out account page is a dead end with one button. |

Works: Sign in has a clear primary ("Sign in with passkey") and secondary ("Make an account"); "You can get directions
without an account." is exactly right; More info is short and human; the delete confirmation keeps focus on "Keep my
account" (from the end-to-end test).

### 3.8 Not found and errors

[not found](audit/not-found-default-phone.png) / [desktop](audit/not-found-default-desktop.png)

P2: "Page not found / This address does not match any LANDAS screen." with no way home, no search, no turtle. P3: no
top padding (same as placeholders).

---

## 4. Persona walkthroughs

Run on the build above, 2026-12-15. Each line is what the person tries, what happens, and where they stop. "5-s" is
the five-second test from AC30: would this person understand the screen in five seconds?

### 4.1 Wheelchair user — Cubao to MRT-3 Araneta Center–Cubao; Cebu City, Colon Street

1. Opens the app: sees the whole country and "Standard". Does not know a wheelchair profile exists; the chip cannot be
   tapped. **Stuck** (P0-2). (5-s: fails; "Standard" what?)
2. Gets the profile only by a link with `?profile=wheelchair` (no real person can). The map at Cubao turns grey: almost
   every street "Not checked yet". **Confused**: "So can I go anywhere?" (P0-3).
3. Searches "Cubao": two identical "Araneta Center - Cubao" stations; picks the first, guessing. **Confused** (P1).
4. Station page: "We don't know if the elevator is working." then "Plan for stairs". Clear and honest (5-s: passes).
5. Walk here: "10 min on foot, 750 m. Fits your limits." Which way? Over the footbridge? No map, no steps, no Start.
   **Stuck** (P0-5).
6. Cebu City: search "Colon" works well; the map shows "Cebu City · Not checked yet" and no blue at all. Tapping a
   street to ask "can I pass?" does nothing (P0-6). **Gives up.**

### 4.2 Blind walker (screen reader and keyboard) — Makati, MRT-3 Ayala; Cebu City

1. Home with a screen reader: headings are only "LANDAS" (h1). Landmarks: `main` and one section. The profile is read
   as "Streets shown for: Standard" (good) but cannot be changed. The map canvas announces how to use arrow keys (good).
2. There is no "nearby" list, no "describe this area" and no route step list (AC23 twins): the map is a blank for this
   person. **Stuck** at the home (P0-3, P0-6).
3. Search by keyboard: "/" opens search (good, desktop); results are a listbox with type and area read out; the two
   Araneta rows sound the same. **Confused.**
4. Station Ayala: h1 Ayala, h2 Elevators and escalators, Entrances, Toilets: a clean outline. "Entrance, Not checked
   yet" four times is tiring to hear (P1). Walk here announces the result in a polite live region (good) but ends there.
5. No guidance screen, no voice: **cannot walk with the app** (P0-1, P0-5).

### 4.3 Senior (low vision, first-time map user) — Makati, Glorietta; Cebu City, Colon

1. First screen: a map of the whole country, a card "What the lines mean" with three line samples and "Got it". Reads
   it, taps Got it. Now sees "Zoom in to see how well streets are checked". Does not know how to zoom with two fingers.
   **Lost** (P1, first view). No "Use my location" invitation.
2. Finds the locate button (an unlabelled target icon) only by trying.
3. At 200% text the search field and chips grow, the map shrinks to about half the screen; still usable.
4. Taps "Manila · Partly checked" ⓘ: "We call a street checked when we know its steps, curbs, slopes and crossings"
   (good), then "about 48 in 100 streets" and a date (too much).
5. Wants to make the text bigger and the map simpler: Settings is not built and not reachable. **Stuck** (P0-1).

### 4.4 Night-shift commuter — walking home at 2:00 am from Cubao; Cebu City

1. Opens the app at 2:00 am: dark theme, "Ligtas (night walking) is on" chip. "Ligtas" carries its English gloss
   (good). Taps ⓘ: "Routes favor streets with lights and passages that are open now" and sunset/sunrise times (good).
2. The map shows every street "Fits you" in the same light blue: **which streets have lights?** Not visible (P1).
3. Chip says "Pasig · Partly checked" while standing in Cubao, Quezon City. **Distrust** (P1).
4. Wants to share the walk with family (Hatid): no entry point; `/hatid/new` is "not built yet". **Stuck** (P0-1).
5. Rain at 2:00 am in Cebu: rain chip and More info are clear; "Turn off rain mode" works. Fine.

### 4.5 Caregiver (setting things up for someone else, on a laptop) — Makati for a parent; Cebu City for a child

1. On desktop: a 400 px panel with search and a legend, the rest map. Expects to choose the parent's needs first:
   **no profiles, no settings, no saved places** (P0-1, P0-2).
2. Searches the parent's destination (MRT-3 Ayala); the station page is a narrow column with the right two thirds
   empty; no map of the entrances; cannot plan "from home to Ayala" because there is no "from" (P0-5, P1).
3. Wants to download Makati for offline use on the parent's phone: finds "Downloaded areas" only inside Map layers.
   The city list does not show sizes until a city is picked (P1).
4. Wants to set up Hatid for the child's walk home: not built. **Gives up.**

### 4.6 LGU officer (console) — Quezon City; Cebu City

1. Opens `/console`: "Accessibility console. This screen is not built yet." **Stuck** at once (P0-1).
2. No sign-in path from the console; no link from the map; no officer-facing coverage page (`/about/coverage` is a
   placeholder). Nothing in the app tells an officer what the city looks like or what to fix.
3. What exists for officers today: the station staff panel (venue managers can set an elevator out of order with
   repair dates; seen in the end-to-end evidence). It works but lives on a walker page.

### 4.7 Cross-persona five-second results

| Screen | Passes 5-s? | Why |
|---|---|---|
| Map home | No | Unexplained chips; no main action beyond search; profile hidden |
| Search | Yes | One field, one heading |
| Station page | Yes | One sentence headline and one button |
| Walk here result | Half | Time is clear; what to do next is not |
| Offline list | Yes | One sentence and one button |
| Pin a problem | Yes | Six tiles and one button |
| Sign in | Yes | Clear primary, honest note |
| Account | No | Five equal buttons, "0 codes left" without meaning |
| Placeholders | n/a | Nothing to do |

---

## 5. Prioritised problem list

| # | Sev | Problem | Screens | Why it matters |
|---|---|---|---|---|
| P0-1 | P0 | **Thirteen screens are placeholders**, including plan, guidance, profiles, settings, Hatid, reports, console and trust pages | /plan, /go, /profiles, /settings, /me/reports, /report/:id, /hatid/new, /h/:id, /community, /mapathon, /audit, /console, /about/*, /privacy, /safety | Every persona stops at one; most ACs cannot be met |
| P0-2 | P0 | **No app navigation**: from the home only search is reachable | home (both sizes), every inner page (header has only the wordmark) | Features that exist (offline, account, pin a problem) cannot be found |
| P0-3 | P0 | **Profile is invisible and unchangeable** (a plain chip, no profiles screen, no onboarding) | home | The whole product is "routes for your body"; users stay on Standard without knowing |
| P0-4 | P0 | **The fit map is all grey for any real profile** (Ermita, Cubao, Makati, Cebu) | home | The core value is invisible; looks like an empty app; grey-on-grey fails low vision |
| P0-5 | P0 | **No route choice, no Start walking, no guidance**: "Walk here" ends at a summary with a line drawing | station/place pages, /plan, /go | The app cannot take anyone anywhere |
| P0-6 | P0 | **Tapping a street does nothing**; no non-visual twins (nearby list, describe this area) | home | AC8 and AC23; blind walkers and curious walkers get no answer |
| P1-1 | P1 | **Desktop has no purpose**: a mostly blank 400 px panel on the home, and every other page is a narrow column on an empty field (68–95% empty) | all desktop | Caregivers and officers, the main desktop users, have nothing to plan with |
| P1-2 | P1 | **Status chips and badges are not explained where they appear**; up to three rows of chips cover the map top | home | Rule 12: unexplained controls are bugs; chips bury the map |
| P1-3 | P1 | **Wrong place name** in the checked badge (Cubao shown as Pasig) | home | A trust product cannot misname the city |
| P1-4 | P1 | **Night mode does not show lights**; Ligtas changes routing but not the map | home (night) | Night-shift walkers cannot see lit streets |
| P1-5 | P1 | **Search leaves the map**, duplicates stations without the line, no distance | /search | Riders cannot tell MRT-3 from LRT-2; context is lost |
| P1-6 | P1 | **Repeated cautions** (same elevator news up to three times) and four identical "Entrance, Not checked yet" rows | station pages | Text buries the useful part; screen readers repeat |
| P1-7 | P1 | **No map where a map is needed**: place/station pages, offline area pick, pin a problem | station, place, /offline/new, /report/new | People cannot see where, which side, which area |
| P1-8 | P1 | **Equal-weight buttons** on the account page; no grouping, no warning for "0 codes left" | /account | No main action; risk not explained |
| P1-9 | P1 | **First view is the whole country**, no location invitation, sheet has no saved or recent places | home | First-time and senior users are lost on the first screen |
| P1-10 | P1 | **Layers card does four jobs** (layers, modes, legend, downloads link) and repeats the legend | home | Hard to scan; modes hidden among layers |
| P2-1 | P2 | **No logo; the turtle shows once** (80 px, offline empty state); no motion beyond map easing | all | Rule 12: brand, illustration and motion are expected |
| P2-2 | P2 | **Weak hierarchy and type**: wordmark is 20 px/800 caps text; one font at a narrow size range (14–32 px); body and labels look alike; headings sit flush on placeholders and not-found | all | Nothing feels authored; no screen has a focal point except the station page |
| P2-3 | P2 | **Busy base map**: many identical stop and rest badges, colliding labels | home | Competes with the fit lines |
| P2-4 | P2 | Percentages in other words ("48 in 100 streets") and dates in More info cards; technical word for the flood estimate | home More info | Plain-language rule; fine behind More info but could be simpler |
| P2-5 | P2 | Future headings use jargon or a safety promise ("Navigate", "Audit task", "Mapathon", "Share a safe walk") | placeholders | Fix before the screens are built |
| P2-6 | P2 | Map focus ring is thin and dark on the canvas | home | Keyboard users lose focus on a busy map |
| P3-1 | P3 | 404 for `/data/latest.json` on every map load | home | Console noise |
| P3-2 | P3 | Not-found page has no way home | /no-such-screen | Dead end |

---

## 6. What works and must be kept

- **The words.** Calm, plain, honest, short: "We don't know if the elevator is working.", "No elevator here. You need
  the stairs to reach the trains.", "You can get directions without an account.", "The map, directions and search will
  work there without signal.", "Thank you. Others will see this today." Keep the voice and the message files.
- **Station pages**: one sentence headline, one filled primary action, plain status words with icon plus text, the
  two-button elevator update, staff updates with repair dates, real sources behind More info.
- **One primary action per screen** where screens exist (station, offline, pin, sign in). The `.btn-primary` budget of
  one is enforced by tests; keep it.
- **Three states in three channels**: the legend's solid / barred / double-line samples (colour, pattern and words);
  keep this grammar from DESIGN §3, but make it visible on the map (P0-4).
- **Accessibility basics**: axe clean on all 124 states, 44 px targets, visible focus on controls, skip link, the map
  canvas's spoken keyboard hint, "/" for search, Escape closes panels, reduced motion honoured, polite live regions.
- **Atkinson Hyperlegible Next** as the reading face (legibility for low vision); the dark and night themes.
- **Honest modes**: rain and night chips say where their state came from ("updated a few minutes ago", "turned on for
  this area", sunset/sunrise times), and the walker can turn them off.
- **Fast first paint**: the still country preview before the map code loads; the map loads on demand.
- **Search quality**: Filipino words and Cebu streets find the right things.

---

## 7. Proposed information architecture and flows

### 7.1 Principles

1. **One home, the map, with one question:** "Where are you going?" Everything starts there or in "You" (the menu).
2. **Your needs are set once, shown always, explained in a sentence.** The profile is a real control with a one-line
   meaning ("Routes with no steps and gentle slopes").
3. **Every status speaks in a sentence where it appears**, and its full explanation lives in one place (a status
   sheet), not in scattered ⓘ cards.
4. **One primary action per screen**, always filled and always in the same place (bottom on phone, top of the panel on
   desktop). Everything else is secondary (outline) or quiet (text).
5. **Details behind "More info" / "Why?"**, never on the face; but the face is never bare: brand, illustration and
   motion carry the calm.

### 7.2 Navigation structure

```
Phone                                         Desktop (≥ 1024 px)
┌──────────────────────────┐                  ┌────────────┬────────────────────────────────────┐
│ [≡ You]   (status line)   │                  │ ◐ LANDAS    │ (status line over the map)          │
│                          │                  │ ─────────── │                                    │
│          MAP             │                  │ Task panel  │               MAP                  │
│                          │                  │ (480 px)    │                                    │
│                    [◎]   │                  │             │                       [layers][◎]  │
├──────────────────────────┤                  │             │                       [+][−]       │
│ ⌕ Where are you going?   │  ← primary       │             │                                    │
│ Home · Work · Ayala stn  │  ← saved/recent  │ [You] menu  │                                    │
└──────────────────────────┘                  └────────────┴────────────────────────────────────┘
```

**One tap from the map** (phone sheet, desktop panel): Where are you going? (search), saved and recent places, Show
where I am, Your needs (profile), Pin a problem (a quiet floating button only while walking or when a street is open).

**The "You" menu** (phone: top-left button and a full-height sheet; desktop: the panel's footer):

| Group | Items |
|---|---|
| Walking | Your needs (profiles), Downloaded areas, Hatid (safe-walk sharing) |
| Helping | My reports, Help check streets (community and mapathons) |
| Display and sound | Text size, theme, high-contrast map, voice, vibration (settings) |
| About | How well areas are checked, Data sources, Privacy, Safety ("a navigation aid, not an emergency service") |
| Account | Sign in / Your account |
| For officers | Accessibility console (shown only to officer roles; plain link otherwise in About) |

**Behind "More info" / "Why?"**: how a level is measured, dates, sources, percentages (coverage page only), the habi
strip, per-limit legal sources, weather source.

### 7.3 Mobility needs: set once, always visible, always understood

```
First run (3 short steps, skippable, turtle beside the words)
┌─────────────────────────────┐   ┌─────────────────────────────┐   ┌─────────────────────────────┐
│   (turtle, resting)          │   │ How do you get around?       │   │ Where do you walk most?      │
│ Walk at your own pace.       │   │ ○ Wheelchair or stroller     │   │ [ Use my location ]          │
│ LANDAS shows streets that    │   │ ○ Cane, or walking slowly    │   │ or pick: Metro Manila · Cebu │
│ fit how you get around.      │   │ ○ Blind or low vision        │   │ City · Davao · …             │
│                              │   │ ○ Walking at night           │   │                              │
│ [ Get started ]              │   │ ○ No special needs           │   │ [ Show my map ]              │
│ Skip                         │   │ One line under each choice   │   │                              │
└─────────────────────────────┘   │ [ Continue ]                 │   └─────────────────────────────┘
                                  └─────────────────────────────┘
```

- **Always visible**: the status line's first item is the profile as a button: "♿ Wheelchair · no steps, gentle
  slopes". Tap: a sheet with the five profiles, the current one's limits in plain rows, "Change your limits" (to
  /profiles), "When we don't know: Be careful / Be hopeful".
- **Caregiver mode** lives in /profiles: "Set up for someone else" makes a named profile ("Nanay") and offers to send
  it, with downloaded areas and a Hatid contact, to their phone as a link or QR code.
- Profiles stay on the phone (AC5); the sheet says so in one line.

### 7.4 Status: what each one means and where its explanation lives

Replace the stack of chips with **one status line** on the map (phone: one row, scrolls sideways if needed; desktop:
inside the panel header). Each item is a button with icon + short words; the sentence under it is the meaning.

| Status | Face (always) | Meaning, one line (shown under the status line the first 3 times, then on tap) | Full explanation (status sheet, "More info") |
|---|---|---|---|
| Profile | ♿ Wheelchair | Routes with no steps and gentle slopes. | Limits, sources, change |
| Checked level | ◐ Cubao · Partly checked | Some streets here are not checked yet. Routes say so. | What "checked" means, how measured, date, Help check streets |
| Night (Ligtas) | ☾ Ligtas on | Routes prefer streets with lights. | Sunset/sunrise, how lights are known, turn off for now |
| Rain | ☂ Rain mode | Routes prefer covered paths and avoid underpasses. | Weather time, flood areas are an estimate, source, turn off |
| Flood reported | ≋ Flooding on Taft Ave | Every route goes around it. [Show] | Who reported, when it clears |
| Offline | ⇣ Using your downloaded map | Directions still work here. | Which areas, update |

Rules: never more than one row; order by what changes the walk most (flood > rain/night > checked > offline); the
status sheet is **one** component used everywhere (map, route card, guidance), so each state has exactly one home for
its explanation. The legend moves into the same sheet ("What the lines mean") and shows on first use as part of
onboarding, not as a floating card.

### 7.5 What the desktop layout is for

Desktop users are **planning ahead** (a walker the night before), **preparing for someone else** (a caregiver) or
**managing a city** (an officer). They are not walking. The desktop is a **planner**: a 480 px task panel that always
holds the current task, and a map that always shows the result of that task.

```
┌─────────────── 480 px task panel ───────────────┬──────────────────── map (960 px) ───────────────────┐
│ ◐ LANDAS                     ♿ Wheelchair ▾      │  status line: ◐ Makati · Partly checked   ☂ Rain    │
│                                                  │                                                     │
│ Where are you going?                             │      (route lines drawn: Easiest selected)          │
│ ┌ From  Your location ─────────────────────── ┐  │                                                     │
│ └ To    MRT-3 Ayala ───────────────────────── ┘  │                                                     │
│ Leave now ▾                                      │                                                     │
│                                                  │                                                     │
│ ┌ Easiest · 14 min · 900 m ───────────────────┐  │                                                     │
│ │ Avoids stairs and busy crossings  ✓          │  │                                                     │
│ │ Why this route? ▸                            │  │                                                     │
│ └──────────────────────────────────────────────┘  │                                                     │
│ ┌ Fastest that fits · 11 min ─────────────────┐  │                                                     │
│ │ Shorter, but parts are not checked yet  ?    │  │                                                     │
│ └──────────────────────────────────────────────┘  │                                                     │
│ [ Send to my phone ]   (primary on desktop)      │                                    [layers] [◎] [+−]│
│ Save · Download this area · Share with Hatid     │                                                     │
│ ─────────────────────────────────────────────── │                                                     │
│ You ▸   (menu)                                   │                                                     │
└──────────────────────────────────────────────────┴─────────────────────────────────────────────────────┘
```

- **Left panel content by task**: idle = search, saved places, "Plan for someone else", what's new near you (reported
  problems, elevators out today), turtle at rest in the empty part; place/station = the page itself (no full-page
  navigation; the map flies to the place and shows entrances and elevators); route = route cards and Why?; offline =
  the area list with the selected area outlined on the map; report = the tiles with the pin on the map; layers and
  modes = a panel section, not a floating card.
- **Balance**: panel 480 px fixed (one readable column at 16–18 px), map the rest. The panel never shows a blank lower
  half: idle state fills it with saved places, nearby station status and a calm turtle illustration.
- **Primary action on desktop** for a route is "Send to my phone" (QR or link), because nobody walks with a laptop.
  "Start walking" is the phone's primary.
- **Pages without a map** (account, settings, privacy) use a centred two-column layout on desktop: a left column with
  the section list (settings groups or account groups) and a right column with the content, max 720 px; the turtle
  or a quiet illustration fills the side on short pages.
- **Officer console** (desktop first): left rail (Overview, Barriers, Repairs, Coverage, Exports, Stations), a map with
  the jurisdiction outlined and the privacy-thresholded heatmap, and ruled tables with only the numbers an officer acts
  on, each with a plain label.

### 7.6 Core flows (one primary action each)

```
Phone: plan and walk
Map ──⌕──▸ Search (sheet, map stays behind) ──tap result──▸ Place/station sheet
   primary: Where are you going?              primary: Walk here
                                                     │
                                                     ▼
                       Route choice (map shows up to 3 routes, sheet shows cards)
                       primary: Start walking (pinned at the bottom)
                       Why this route? ▸ (habi strip, details, unknowns)
                       No route fits ▸ honest failure: barriers + closest point
                                                     │
                                                     ▼
                       Walk (guidance): one instruction owns the screen
                       right rail: Pin · Repeat · Pocket; bottom: time left, Hatid, End
                                                     │
                                                     ▼
                       Arrived: turtle lifts its head; "You've arrived at Ayala."
                       at most two yes/no questions; Finish your pinned problem
```

| Screen | The one primary action | Secondary | Behind More info / Why? |
|---|---|---|---|
| Map home | Where are you going? | Show where I am; Your needs | Checked level, modes, legend |
| Search | (typing; result rows are the actions) | Recent, saved, near you | — |
| Place / station | Walk here | Is it working?; Save | Sources, dates, how status works |
| Route choice | Start walking (phone) / Send to my phone (desktop) | Other routes; Leave later | Why this route?, habi strip |
| Walk | Repeat (rail) — the screen is the instruction | Pin, Pocket, Hatid, End | Step list |
| Arrived | Done | Finish your report | — |
| Pin a problem | Pin it | Add a photo later | What happens next |
| Hatid new | Share my walk | Who sees what | How the link is kept private |
| Hatid viewer | Call (name) | Call 911 | "A navigation aid, not an emergency service" |
| Downloaded areas | Download an area | Low-data mode | Dates, sizes |
| Your needs | Use this profile | Change your limits | Legal source per limit |
| Settings | (none: each row acts) | — | — |
| Sign in | Sign in with your phone's lock (passkey) | Make an account | What is a passkey? |
| Account | Keep your account safe (get recovery codes when low) | Download my data, Sign out | Sign out everywhere, Delete |
| Console | Fix the next barrier | Export evidence | How privacy hides small areas |

### 7.7 Where the logo and the turtle belong

| Place | Logo | Turtle (pose from DESIGN §15) |
|---|---|---|
| Phone map home | Small mark + wordmark in the "You" button area, not a text heading in the sheet | — (steps aside on the map) |
| Desktop panel header | Mark + wordmark, top left | Resting (B) at the foot of the idle panel, breathing loop |
| First run / onboarding | Large mark on screen 1 | Resting (B), slow breathe; nods once on "Show my map" |
| Empty states (no results, no saved places, no downloads, no reports) | — | Resting (B), 128–160 px, beside one sentence and one action |
| Loading the map / finding a route | — | Heading (D) small, gentle lift loop (respects reduced motion) |
| Arrived | — | Lifts its head (lift loop) beside "You've arrived" |
| Not found / errors | Mark in header | Sleeping (C) with "z z z": "This page is resting. Go to the map." |
| Sign in / account (desktop side column) | Mark | Resting (B) |
| Walking (guidance), pocket view, Hatid viewer, console | — | **Never** (it steps aside when the person is walking or worried; console stays sober) |

### 7.8 Motion (where it carries meaning)

- Sheets rise and settle (phone), panels cross-fade between tasks (desktop); 200–280 ms, standard easing, none under
  reduced motion.
- The map flies to a chosen place; route lines draw in once, from start to end, so the eye follows the walk.
- The status line item that changed pulses once (not looping) when a mode turns on by itself.
- The turtle's loops only on idle screens, never while walking.

### 7.9 What to build first (suggested order, by problem)

1. Navigation shell ("You" menu, header with the mark) and the status line with the status sheet (P0-2, P1-2, P1-10).
2. Profile control and first run (P0-3, P1-9), then a fit layer that shows what is known for real profiles: blue where
   known to fit, clear grey dashes where unknown, and a count in words ("Few streets here are checked yet. Routes will
   say so.") (P0-4).
3. Route choice, Start walking, guidance and arrival (P0-5); street sheet and the non-visual twins (P0-6).
4. The desktop planner panel and place pages inside it (P1-1, P1-7); search inside the sheet or panel (P1-5).
5. Profiles, settings, Hatid, reports, trust pages, then the console (P0-1).
6. Brand pass: logo mark, turtle placements, type scale, motion (P2-1, P2-2).
