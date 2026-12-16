# Planning a walk in Manila and Cebu

16 December 2026 · English · local production snapshot

Six scripted scenarios produced 62 planning attempts. Both sizes returned the same outcomes. There were 56 route previews and six incomplete walks to Ali Mall. These are observations in Chromium with touch emulation at 390 × 844 and desktop at 1440 × 900. No participants, physical phones, screen readers or field walks were involved. The five-second checks below are first-impression judgments. They do not measure comprehension by actual walkers.

## Journeys

Every scenario starts in a new context, chooses a profile, opens the map, enters the planner and searches both fields. The phone path uses You → Plan a walk. Trip numbers refer to the comparison below. Each linked pair shows one example. The remaining images use the same persona, size, area and trip naming scheme.

| Scenario | What to check | Trips | Example |
|---|---|---|---|
| Wheelchair user | Wheelchair and stroller avoids high curbs on the hospital walk. The BGC route warns of unchecked parts. | 1, 2, 3, 11 | [Phone](wheelchair-phone-ermita-1.jpg) · [Desktop](wheelchair-desktop-ermita-1.jpg) |
| Blind walker | Blind and low vision. Arrow keys and Enter select places. Enter opens Why this route? The Baywalk explanation counts two crossings with lights and one without recorded lights. | 4, 6, 7, 11 | [Phone](blind-phone-malate-4.jpg) · [Desktop](blind-desktop-malate-4.jpg) |
| Senior | Cane and senior shows 15 minutes to Track 30th for 700 m and flags unchecked parts. | 1, 2, 3, 11 | [Phone](senior-phone-bgc-3.jpg) · [Desktop](senior-desktop-bgc-3.jpg) |
| Night-shift worker | Ligtas with Leave later set to 22:30 Philippine time on 10 April 2032. BGC shows mostly lit streets and a crossing with no light recorded. No immediate View walk link. | 4, 6, 7, 11 | [Phone](night-shift-phone-bgc-7.jpg) · [Desktop](night-shift-desktop-bgc-7.jpg) |
| Caregiver | Stroller using the shared wheelchair preset. Cebu shows 550 m and says it avoids gates and barriers. This repeats the same routing limits. | 1, 2, 3, 11 | [Phone](caregiver-phone-cebu-11.jpg) · [Desktop](caregiver-desktop-cebu-11.jpg) |
| LGU officer | Standard public planner for inspecting connections between landmarks. Ali Mall has a gap even without special limits. No account or dashboard tested. | All | [Phone](lgu-phone-cubao-6.jpg) · [Desktop](lgu-desktop-cubao-6.jpg) |

## Walking directions

Each cell gives minutes and distance. Landas uses the selected Easiest card with Standard limits. Google is the first walking result shown on Google Maps for the same place names on 16 December 2026, in [trip order](trips.mjs). Only the time, distance and main streets were noted. Google times are estimates for general walking. They cannot establish accessibility, lighting, safety or actual travel time.

| Trip | From → to | Landas | Google Maps | Google via |
|---|---|---|---|---|
| 1 Ermita | Robinsons Manila → Manila Doctors Hospital | 10 / 850 m | 7 / 500 m | Ma. Orosa and United Nations |
| 2 Cubao | Araneta Coliseum Plaza → Gateway Mall | 3 / 200 m | 4 / 280 m | Gen. Aguinaldo and General Malvar |
| 3 BGC | The Mind Museum → Track 30th | 9 / 650 m | 9 / 600 m | 30th |
| 4 Malate | Malate Church → Manila Baywalk | 5 / 350 m | 11 / 750 m | Baywalk |
| 5 Ermita | Manila Doctors Hospital → Paco Park | 10 / 750 m | 10 / 650 m | United Nations and General Luna |
| 6 Cubao | Araneta Coliseum Plaza → Ali Mall | Ends 10 m short | 5 / 350 m | Gen. Aguinaldo and General McArthur |
| 7 BGC | The Mind Museum → One Bonifacio High Street | 3 / 250 m | 4 / 300 m | 3rd and 28th |
| 8 Malate | Malate Church → Robinsons Manila | 15 / 1.1 km | 11 / 750 m | A. Mabini |
| 9 Ermita | Robinsons Manila → Paco Park | 15 / 1.0 km | 8 / 550 m | Padre Faura |
| 10 BGC | Track 30th → One Bonifacio High Street | 9 / 650 m | 9 / 650 m | 30th and 5th |
| 11 Cebu | Cebu City Hall → Cebu Metropolitan Cathedral | 7 / 500 m | 5 / 350 m | P. Zamora |

The queries use the same named places. Google showed endpoint labels only for trips 2, 6, 8 and 11. Exact entrances remain unverified throughout. Landas used Gateway Mall 1, Baywalk park, Ali Mall mall and the cathedral church, excluding transit stops. Check entrance coordinates before interpreting the 450 m difference on trip 9 or the 400 m difference on trip 4.

## Five-second review and defects

The [profile screen](wheelchair-phone-needs.jpg) describes what each choice avoids. The map leads with a destination question. The phone [menu](wheelchair-phone-menu.jpg) groups walking links first. The [form](night-shift-phone-malate-4-form.jpg) identifies From and To. [Search](lgu-phone-cebu-11-search-1.jpg) shows place types, essential for distinguishing the stop from the church. Route cards show minutes and distance. Why this route? reveals crossing information on request. The incomplete walk gives a distance and an alternative action. Exceptions follow.

| Priority | Reproduction and impact | Suggested change | Status |
|---|---|---|---|
| High | [Ali Mall](blind-phone-cubao-6.jpg) stops 10 m short across three profiles. The message leads with personal limits even for Standard. The alternative point is a dot with no street in the text. | Verify the entrance and walking links. Start with the missing connection and name the nearest street before offering the shorter walk. | Fixed. The only mapped walking way at Ali Mall is a second-floor footbridge between the two malls, with no link to the street. The planner now says so first, names Times Square Avenue, gives the 60 m to the mall and offers a walk there. |
| High | [Search](lgu-phone-search-miss.jpg) for One Bonifacio High Street Taguig suggests distant schools. [Taguig first](lgu-phone-bgc-7-search-1.jpg) finds the mall. | Prefer the explicit city over a municipality embedded in the landmark name. Test both word orders. | Fixed. An explicit city ranks ahead of names inside the landmark, in either word order. |
| Medium | [Baywalk](blind-desktop-malate-4.jpg) shows three 6 min, 350 m choices. Why says the selected walk takes one minute longer. The crossing warning comes after the map. | Reconcile displayed times and differences. Explain any distinguishing feature beside each option and surface the missing signal information there. | Fixed. Cards and Why compare the same rounded minutes. Each card names the street that sets it apart and shows its own crossing cautions. A double count of crossings with lights was removed. |
| Medium | [Phone map](wheelchair-phone-home.jpg) clips both the active profile and the zoom instruction. Planning from two places is hidden under You. | Shorten or wrap both labels and expose Plan a walk beside search. | Fixed. Labels no longer clip, and Plan a walk sits beside search. |

## Reproduce

From this folder with the isolated dist-walkthrough server on localhost port 4198 and local map and search data available, run `node run.mjs 0 1 2 3 4 5`. The script saves full-page JPEGs and per-scenario JSON with main-region text, banned hits and page overflow. It uses reduced motion. The walker's banned list excludes map attribution and decimal kilometre measurements as in the planner suite. No hits or horizontal page overflow were recorded. This scan omits text drawn on the map, field values and content outside main. Local truncation can still occur.

The Google column was noted by hand from the public directions page. No Google content is stored in this repository, and later checks should also be done by hand.
