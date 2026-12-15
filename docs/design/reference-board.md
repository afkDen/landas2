# Design reference board

> Evidence for the LANDAS redesign. Gathered 2026-12-15. This page collects options and evidence; it does not choose a
> direction. The art direction, the type choice, the map style and the motion rules are decided afterwards, and that
> decision is logged in `docs/DECISIONS.md`.

## How to read this page

- **Dates.** Every row has a date: the publish date or "last updated" date when the page shows one, otherwise
  "accessed 2026-12-15 (undated)". Dates are copied from the page. Where a page showed none, we say so.
- **How well we checked.** A row marked **opened** means the page itself was read. A row marked **search summary** means we saw
  the page only as a search result; treat it as a pointer until someone opens it. A row marked **not opened** was listed
  somewhere but never read.
- **Screens.** The last column names the LANDAS screen the idea applies to, using the screen names in `DESIGN.md`
  section 11: map home, search, place/station page, plan/route choice, guidance, mode or info panel (night, rain,
  flood, layers, status explanations), onboarding and profiles/settings, account, offline downloads, reports, Hatid
  share, LGU console, trust pages.
- **Already settled elsewhere.** `docs/RESEARCH.md` already covers users, law, data sources and tech. This page does not
  repeat that. It adds what the earlier research did not cover: how good products look, behave and explain themselves,
  and the usability evidence for seniors, low-vision users and first-time map users.
- **Reference IDs.** P = products, C = civic and accessibility-first, W = awards, S = the 21st catalogue,
  T = typography, K = cartography, G = mascots and illustration, V = motion, U = usability research,
  H = Philippine context. Patterns later on cite these IDs.

### Reference count

| Area | References |
|---|---|
| 1. Map, transit and navigation products | 11 rows (13 sources) |
| 2. Accessibility-first and civic products | 12 rows (16 sources) |
| 3. Awards and winners | 10 rows (13 sources) |
| 4. 21st catalogue (components and sites) | 32 rows (55 catalogue items) |
| 5. Type, cartography, mascots, motion | 29 rows |
| 6. Usability research and Philippine context | 24 rows |
| **Total** | **118 rows, each holding one or more sources** |

### Things the evidence does not support (read first)

1. **The 21st site catalogue has no map, transit or travel products.** Searches for "maps", "transit" and "travel app
   hero" returned developer-tool and software marketing pages. The component catalogue is useful for small patterns
   (sheets, badges, segmented controls, onboarding, settings rows). It is not a source of map-app layouts.
2. **Awwwards map winners are rare and old.** The Awwwards "maps" category lists only three entries newer than 2021, and
   only one of them is a 2026 map (an honourable mention). The best map design is in working apps, not on award sites.
3. **Award winners score poorly on accessibility.** The two 2026 Sites of the Day we opened scored 6.6 out of 10 for
   accessibility in the Awwwards developer scores (W2, W3), and the 2021 Marseille winner scored 6.8 (W5). A calm, accessible and
   beautiful map app has room to beat them.
4. **No study measures trust in turn-by-turn route guidance.** The nearest study is about thematic maps (U14).

---

## Area 1. Map, transit and navigation products

| Ref | Name and URL | Date | What it does well | What to borrow | LANDAS screen |
|---|---|---|---|---|---|
| P1 | **Transit 6.0** redesign. https://alternativeto.net/news/2025/8/transit-6-0-launches-with-new-typeface-refreshed-design-neon-dark-mode-and-new-eta-cards and https://www.metro-magazine.com/articles/how-the-transit-app-is-redefining-what-it-means-to-move-without-a-car (both opened) | Released 2025-08-26; interview article 2025-11-03 | Large horizontally scrolling arrival cards with big numbers; a custom rounded typeface made for small screens; larger text throughout and more white space; a dark mode that keeps route colours readable (about half of users use dark mode by day, about three quarters at night, per Transit). About one in four users has an accessibility need. Supports dynamic text, VoiceOver and TalkBack, and flags step-free trips. One reader complaint (a single comment) said the vivid dark theme and big elements may be too much for older riders. | A "next thing" card with big numerals as the first thing on the home sheet. Route colours checked against both light and dark grounds. | map home, plan/route choice, guidance |
| P2 | **Komoot redesign**. https://newsroom.komoot.com/254252-komoot-unveils-modern-design-as-part-of-ambitious-product-roadmap/ (opened) | 2025-09-15 | New palette, type, icons and illustrations; photos come first in route previews; navigation and workflows kept the same. Company figures: 110 in-person interviews, over 3,000 survey answers, over 80% preferred the new look and about 15% liked it as much as the old one. Quote: "We kept the elements people already love and only reworked the parts we knew could be made simpler." | Change the look without moving the main controls people already found. Use a photo or picture to preview a route or place. Test with a mix of interviews and surveys. | plan/route choice, place/station page |
| P3 | **Komoot map layers**. https://support.komoot.com/hc/articles/10194649347098 (search summary) | Accessed 2026-12-15 (undated) | Layers are three stacked choices: a base map, a sport map and optional heatmaps. Some are web only or paid. | Group layers by what they are for, not by a flat list of toggles; each group has one choice shown. | mode or info panel (layers) |
| P4 | **Google Maps sheet redesign**, Android. https://9to5google.com/2024/07/14/google-maps-android-redesign/ (opened) | 2024-07-14 | Most full screens became sheets with rounder corners, so more of the map stays visible. Place listings close with a visible X in the top corner. The destination-entry page stays full screen. Mode switcher (walk, transit, drive) moved to the bottom for reach. | Sheets everywhere, but with an X you can see. Keep the mode choice within thumb reach. Keep the first search step a full page. | map home, search, plan/route choice |
| P5 | **Google Maps sheet redesign**, iPhone. https://9to5google.com/2025/03/07/google-maps-iphone-sheet-redesign/ (opened) | 2025-03-07 (app version 25.10.2) | A sliver of the map stays visible above a fully raised sheet to keep context. The listing closes with an X beside Share. Start and end points sit in a floating box at the top once a destination is chosen. | Leave a strip of map showing even when the sheet is fully open. Put Share and Close side by side. | place/station page, plan/route choice |
| P6 | **Google "Accessible Places"**. https://blog.google/products-and-platforms/products/maps/wheelchair-accessible-places-google-maps/ (opened) | 2020-05-21 | A wheelchair icon on a place with an accessible entrance, plus seating, toilets and parking. Shows when a place is confirmed to lack an accessible entrance, not only when it has one. Data comes mainly from users (over 500 million accessibility updates). The setting sits in Settings, then Accessibility, and is off by default. | The "confirmed not accessible" state is as important as "accessible". Ask people once, in onboarding, instead of burying a switch in Settings. | place/station page, onboarding and profiles/settings |
| P7 | **Google Live View** (camera walking arrows). https://www.cnbc.com/amp/2021/03/30/google-maps-launches-augmented-reality-directions-for-indoor-spaces.html (search summary) | 2021-03-30 | Arrows over the camera view; indoor routes for airports, malls and stations in selected cities. We found no 2026 source that confirms accessibility features for Live View. | Not a pattern to copy for v1.0. Noted so nobody assumes a camera view is the answer for blind walkers. | guidance |
| P8 | **Citymapper step-free routes**. https://citymapper.com/news/2262/inclusive-navigation-citymappers-step-free-paths (opened) | Accessed 2026-12-15 (undated) | One tap on "Step-free" while planning, free for everyone. Routes avoid stairs and wide gaps, point to the right station entrance and exit, avoid awkward transfers, and favour simple over fastest. Walking times are adjusted. Data was curated for thousands of stations. Problems can be reported inside the app. | One clearly named switch on the planning screen. Entrance and exit guidance at stations. A report link right where the problem is seen. | plan/route choice, place/station page |
| P9 | **Moovit accessibility**. https://news.microsoft.com/en-my/2019/05/30/how-moovit-improved-its-app-to-help-people-with-disabilities-ride-transit-with-confidence/ (search summary); https://www.metro-magazine.com/accessibility/news/724643/moovit-adds-comprehensive-wheelchair-access-feature-to-app (search summary) | 2019-05-30; METRO article undated | A filter that shows only routes through stations with ramps and lifts; contributors mark stations; the team checked every screen for screen-reader labels and turned dense data into short spoken sentences. | Short spoken sentences for route facts. A crowd-sourced "mark this station" step. A May 2026 Moovit blog post (address not captured) reportedly names its route filters in plain words, such as "fewest transfers" and "least walking"; name ours the same way ("Fewest stairs", "Most shade"). | plan/route choice, non-visual twin |
| P10 | **Mapbox Standard style**. https://docs.mapbox.com/map-styles/standard/ (opened) | Accessed 2026-12-15 (undated) | Offers a few named choices instead of many sliders: four light presets (dawn, day, dusk, night) and three themes (default, faded, monochrome). Custom layers go in named slots (top, middle, bottom). | The same idea for our night and rain panel: four named looks, not ten toggles. A "faded" basemap makes data layers stand out (see K5). Note: it needs a paid token, so only the idea is usable. | mode or info panel |
| P11 | **Apple Maps**. https://support.apple.com/guide/iphone/iph8eae299d1/ios (search summary) | Accessed 2026-12-15 (undated) | We found no Apple announcement of wheelchair or step-free walking routes in iOS 26. One forum thread (anecdotal) says VoiceOver navigation in Maps got worse. Apple's own sheet rules are in U13. | Nothing to copy beyond the sheet rules. Do not assume mainstream maps cover step-free walking. | (context) |

Not verified: HERE WeGo (no 2025 or 2026 redesign found), Strava routes (no source found).

**Consequences for the design.** Mainstream apps agree on four things: the map stays visible, controls sit near the thumb,
every sheet has a visible way out, and accessibility choices are one named switch. None of them show how sure they are
about a street. That gap is LANDAS's own ground.

---

## Area 2. Accessibility-first and civic products

| Ref | Name and URL | Date | What it does well | What to borrow | LANDAS screen |
|---|---|---|---|---|---|
| C1 | **NYC MTA app, rebuilt**. https://www.governor.ny.gov/news/governor-hochul-announces-launch-new-best-class-mta-app-new-york-city-subway-and-bus-customers (opened) | 2026-03-25 | A mode that highlights accessible stations on the map; lift and escalator status "easier to find"; screen-reader and font-scaling support; markers that show where to stand on the platform; planned-work filter chips for now, tonight, tomorrow, this weekend. | Time chips ("Now", "Tonight", "This weekend") for planned works and closures. A station mode that dims everything except step-free stations. | place/station page, mode or info panel |
| C2 | **Wheelmap** app. https://apps.apple.com/au/app/wheelmap/id399239476 (opened) | Version 5.1.0 dated 2021-04-20 | Traffic-light ratings; the latest version changed the symbols to different shapes for colour-blind users; out-of-service lifts show red. Free, built on OpenStreetMap plus partner data. | Shape plus colour for the three place states. Out-of-service lifts shown on the map itself. | place/station page, mode or info panel |
| C3 | **Be My Eyes, Winter '25 update**. https://www.bemyeyes.com/?p=6454 (opened) | 2025-02-05 | One switch to opt out of AI training; photos and descriptions deleted after 30 days by default; text read aloud automatically with no screen reader running. Written around control and trust, not features. | Privacy as plain switches with safe defaults. Auto-delete wording on trust pages. | trust pages, onboarding and profiles/settings |
| C4 | **Project Sidewalk** (crowd-labelled sidewalk data). https://depts.washington.edu/pactrans/mapping-our-way-to-accessible-cities-via-ai-powered-crowdsourcing-a-look-inside-project-sidewalk/index.html (search summary; the page returned an error when opened) | 2025-04-30 | As reported: over 21,380 km analysed, 1.1 million labels, 935,000 validations; a public dataset published. Labels are checked by other people. | Say how many people checked a report ("seen by 3 people") only in More info; the idea of validation as a visible step in the Reports flow. | reports, trust pages |
| C5 | **AccessMap and OS-CONNECT** (University of Washington). https://www.washington.edu/news/2025/03/25/os-connect-accessmap-accessible-sidewalks (opened) | 2025-03-25 | A statewide sidewalk dataset; people set their own limits (the example: slope 5% or less, curb ramps at crossings). Local governments use the data to find missing or poor sidewalks. The article does not describe the interface. | Limits shown as plain sentences ("Routes with gentle slopes only"). A console view of missing sidewalks. | onboarding and profiles/settings, LGU console |
| C6 | **Singapore OneMap barrier-free routes**. https://www.sla.gov.sg/news/press-release/sla-embarks-on-new-collaborations-to-solve-urban-challenges-with-geospatial-data-and-technology/ (search summary) | Released to the public 2024-03-06; coverage expanding into 2026 | Routes tested and verified by wheelchair users; avoids stairs, steep slopes and blocked walkways; maps ramps, lifts and covered links; coverage is partial and said to be growing. | "Walked and checked by wheelchair users" as a trust line. Say plainly which areas are covered. | trust pages, plan/route choice |
| C7 | **Seoul Donghaeng Map**. https://www.asiae.co.kr/en/article/2024041610410938686 (search summary) | 2024-04-16 | One city map for wheelchair users, strollers, the elderly and pregnant people; routes prefer escalators for older and pregnant users; a "walking inconvenience" notice. An earlier walkway map rated routes from stations Excellent, Average or Poor. | One map, several profiles. A three-word rating instead of a score. | plan/route choice, onboarding and profiles/settings |
| C8 | **Japan barrier-free maps**: WheeLog!, Japan Walk Guide (NTT), Bmaps (Nippon Foundation), Tokyo Sightseeing Accessibility Guide. https://apps.apple.com/jp/app/wheelog/id1183054985 ; https://www.rd.ntt/e/research/JN202112_16488.html ; https://www.nippon-foundation.or.jp/en/what/projects/inclusive_society/bmaps ; https://www.tokyoupdates.metro.tokyo.lg.jp/en/post-541 (all search summary) | Tokyo guide: information as of 2026-01; others undated | Volunteer-recorded routes with toilets and lifts; pictograms for lifts, toilets and slopes on city maps; everyone can add a place they visited. | A small, consistent pictogram set that works in print as well as on screen. "Record your route" as a way to add data. | reports, place/station page |
| C9 | **Microsoft Soundscape** (3D audio, not turn-by-turn). https://www.microsoft.com/en-us/research/blog/microsoft-soundscape-new-horizons-with-a-community-driven-approach/ (opened) | 2022-12-12 (editor's note 2023-06-19) | Described what is around you instead of giving turns. The app ended; the code was released as open source (iOS only). | The "what is around me" idea as a spoken summary. Check the repository licence before borrowing anything. | guidance, non-visual twin |
| C10 | **Lazarillo**. https://apps.apple.com/app/id1139331874 and AppBrain listing https://www.appbrain.com/app/lazarillo-accessible-gps/com.lazarillo (both search summary) | Android version 3.5.54 updated 2025-11-25 | Announces nearby places, the street you are on and upcoming crossings; keeps working with the screen off; venues add information. Users ask for turn-by-turn. | Calls such as "Crossing ahead" at a calm pace; the venue-supplied detail idea for stations and malls. | guidance |
| C11 | **GOV.UK Design System: Details**. https://design-system.service.gov.uk/components/details/ (opened) | Accessed 2026-12-15 (undated; research section added 2021-02) | "Don't hide information most users will need." Research notes: some people avoid the link because they think it leaves the page; voice-control users may need it to be called a button. | Use "More info" only for optional things. Label it with a short, clear phrase. Make it work by voice. | all screens with More info |
| C12 | **GOV.UK accordion accessibility rework**. https://insidegovuk.blog.gov.uk/2021/10/29/how-we-made-the-gov-uk-accordion-component-more-accessible (search summary) | 2021-10-29 | Rebuilt with progressive enhancement. | Build disclosure on native HTML so it works without scripts. | all screens with More info |

**Consequences for the design.** The strongest civic products do three things: they say who checked the data, they let one map serve
several kinds of walker, and they explain missing data in words. All three fit LANDAS's trust pages and place pages.

---

## Area 3. Awards and winners

All dates below are the dates shown on the award pages. The CSS Design Awards page redirected to a 404 and FWA was not
attempted, so no winners from those two are listed.

| Ref | Name and URL | Award and date | What it does well | What to borrow | LANDAS screen |
|---|---|---|---|---|---|
| W1 | **AP Transit, NYC Subway Map**. https://www.awwwards.com/sites/ap-transit-nyc-subway-map and https://aptransit.co (both opened) | Awwwards Honorable Mention, 2026-09-12 | Live 3D subway map built on the MTA's live feed. Palette is dark charcoal (#17141D) with one bright blue (#235CFF). The page teaches: a "60-second method" for reading the map, short rule lists, an FAQ, notes on accessibility and on how the feed can be wrong; a toggle to turn visual animation off; language selector with six languages. Community scores: Design 8, Usability 7. | Teach how to read the map in a short numbered note and an FAQ. A visible "Enable visual animation" switch. State that data can be late. | map home, mode or info panel, trust pages |
| W2 | **Where Opportunity Takes Root** (Gallup research, by Gladeye). https://www.awwwards.com/sites/where-opportunity-takes-root (opened) | Awwwards Site of the Day, 2026-11-28; score 7.26; Developer Award 7.44 | Data story revealed piece by piece with scroll transitions; one colour (#E7E72B). Accessibility scored only 6.60. | Reveal a long explanation in small pieces, one idea per screen. | trust pages |
| W3 | **Monet 100** (by übernatural). https://www.awwwards.com/sites/monet-100 (opened) | Awwwards Site of the Day, 2026-12-06; score 7.26 | Two colours only (cream #FBF4E6, navy #1C2440); art direction does the work. Usability 6.81, Accessibility 6.60, performance 7.40 (a jury mark, not a measured load). Uses video intro and a preloader. | The discipline of two colours and a strong frame. Do not copy the preloader and video intro for a phone on a slow connection. | map home, onboarding |
| W4 | **Local Guides** (Google). https://www.awwwards.com/sites/local-guides (opened) | Awwwards Site of the Day, 2021-04-03; score 7.52 | Flat illustrations and scroll-triggered animation explain how people contribute reviews, photos and information to a map. Three colours. Built with plain HTML, CSS and GSAP. | Explain "how reports work" with a few calm illustrated steps. | reports, trust pages |
| W5 | **Marseille by La Phase 5**. https://awwwards.com/sites/marseille-by-la-phase-5 (opened) | Awwwards Site of the Day, 2021-03-13; score 7.54 | 3D city with 360 panoramas and a smooth zoom from city to street; one colour (#2779a7). Accessibility 6.80 and performance 6.80 were its weakest marks. | A single colour across the whole piece; the zoom from overview to street as the one big transition. | map home, place/station page |
| W6 | **Apple Design Awards 2026**. https://www.apple.com/newsroom/2026/06/apple-reveals-winners-of-the-2026-apple-design-awards/ (opened) | 2026-06-02 | Visuals and Graphics: Tide Guide, with custom animated full-screen charts and a palette that matches the sky. Interaction: Moonlitt, praised for easy onboarding. Inclusivity: Guitar Wiz, praised for spoken instructions and support for Dynamic Type, Increased Contrast and Differentiate Without Color. | A palette that follows the time of day for the night mode. Support the system's text, contrast and "differentiate without colour" settings. | map home, mode or info panel |
| W7 | **Information is Beautiful Awards 2024 winners**. https://www.informationisbeautifulawards.com/news/680-announcing-the-2024-winners (opened) | Page date not shown (about 2025-06) | Gold in "Places, Spaces and Environment" went to a climate flowchart. The silver, "Seeking shadow. A cool fix for hot cities" (Urbi Atlas), is about shade. | Shade is a good subject for data storytelling; consider shade as a reason-to-walk line in plain words. | plan/route choice, trust pages |
| W8 | **Seeking shadow**. https://atlas.urbi.ae/seeking-shadow and https://informationisbeautifulawards.com/showcase/6995-seeking-shadow-a-cool-fix-for-hot-cities (search summary) | Page dates not shown | A visual essay on shade in hot cities. The editor's post says standing in shade can feel 10 to 20 degrees cooler (a claim from the publisher; no study was checked). | Evidence for the "Most shade" route name; check the number before using it on a screen. | plan/route choice |
| W9 | **Awwwards "Maps, Geolocation, Streetview" collection**. https://www.awwwards.com/awwwards/collections/maps-geolocation-streetview/ and https://www.awwwards.com/websites/maps/ (both opened) | Accessed 2026-12-15 | The category has only three entries since 2023: AP Transit (2026-09-12), Market Map (2025-01-09, honourable mention) and Real Estate 3D Interactive Map (2023-11-28). The last map Site of the Day is New World Map (2021-12-20). Also listed: The Kenya Map (2021-11-18) and Kaspersky Smart City Map (2021-08-05), neither opened. | Map beauty is an open field on award sites. | (context) |
| W10 | **Awwwards Sites of the Day, latest 20**. https://www.awwwards.com/websites/sites_of_the_day/ (opened) | 2026-11-26 to 2026-12-15 | None of the 20 were maps, civic or transit sites by their titles; one was a foundation's data story (W2). | Awards favour brand and art sites. Do not take structure from them for a working app. | (context) |

**Consequences for the design.** Calm and rich go together in these winners by limiting colour to one or two, using one big
move (a zoom, a reveal) and explaining the subject in short pieces. Their accessibility scores show the weak spot to avoid.

---

## Area 4. Real screens and patterns from the 21st catalogue

Searches were run one subject at a time. Code was not fetched and nothing was shown to the user. Thumbnails were checked. Where a
thumbnail and id are paired, the pairing follows the order of the result list. Dates are "accessed 2026-12-15" for all
rows (the catalogue pages carry no date).

### 4a. Bottom sheets and map panels (query "map app bottom sheet", components)

| Ref | Name and URL | What it shows | What to borrow | LANDAS screen |
|---|---|---|---|---|
| S1 | Astryx Bottom Sheet (id 45322). https://21st.dev/@Astryxdesign/components/astryx-bottom-sheet | A sheet with stops at half the screen and a 96 px peek; text in the demo says it rests at each stop instead of following the finger. | Three fixed resting heights: peek, half, full. | map home |
| S2 | BeUI Bottom Sheet (15715). https://21st.dev/@starc007/components/beui-bottom-sheet | Dark sheet with motion preview. | Entry and exit motion reference only. | map home |
| S3 | Adaptive Sheet (43697). https://21st.dev/@adit-firdaus/components/sheet | Sheet that adapts between phone and desktop (248 people used it this month). | One component that is a bottom sheet on phones and a side panel on desktop. | map home, plan/route choice |
| S4 | Drawer (31360). https://21st.dev/@wensity/components/drawer | Drag handle, release to a stop. | Drag handle design. | place/station page |
| S5 | Expand Map (9635) and Expanded Map (21984). https://21st.dev/@jatin-yadav05/components/expand-map ; https://21st.dev/@dev.shejanmahamud/components/expanded-map | A small map card that grows to a bigger map; a location card with coordinates in mono type and a "Live" badge. | A small map preview inside a place card that grows when tapped. | place/station page |

### 4b. Search, navigation bars

| Ref | Name and URL | What it shows | What to borrow | LANDAS screen |
|---|---|---|---|---|
| S6 | Search-Expand Navigation Bar (31798). https://21st.dev/@moumensoliman/components/search-expand-nav | Search that expands; a "Recent" list with clock icons above a search field and clear button. | Recent places list under the field, each with an icon and a plain label. | search |
| S7 | Search Field (51823). https://21st.dev/@vllnt/components/vllnt-search-field | Search icon, text, a clear (X) button, a strong focus ring. | The clear button and focus ring. | search |
| S8 | Adaptive Notch Navigation Bar (25735). https://21st.dev/@arunachalam/components/adaptive-notch-navigation-bar | A compact bar at the top that changes with the active section. | Probably too clever; note for the desktop top bar. | account, LGU console |
| S9 | LumaBar (5841) and Meniscus bottom bar (47873). https://21st.dev/@ruixen.ui/components/futuristic-nav ; https://21st.dev/@codeandchill/components/meniscus-liquid-tab-bar | Icon-only pill bars (home, search, bell, user, bookmark, settings). | A warning: icon-only bars fail with older users (U3). If used, add labels. | map home |

### 4c. Onboarding

| Ref | Name and URL | What it shows | What to borrow | LANDAS screen |
|---|---|---|---|---|
| S10 | Onboarding (chatcn, 46423). https://21st.dev/@aadixc0de/components/onboarding | Card with a picture area, a heading, one sentence, dots, "1 of 4", a "Skip tour" link and one main button. | The skip link and "1 of 4" progress; one idea per card. | onboarding |
| S11 | Onboarding Workspace Setup (29449). https://21st.dev/@ephraimduncan/components/onboarding-02 | A progress bar "1 of 4 completed", finished items crossed out, current item expanded with its action. | Setup that can be left half-done and finished later, with the current step expanded. | onboarding and profiles/settings |
| S12 | Onboarding Steps with Progress (29458). https://21st.dev/@ephraimduncan/components/onboarding-03 | Numbered steps list with a "Step 1/4" bar and a help box at the bottom. | A visible human help line ("Need help?"). | onboarding |
| S13 | Onboarding Checklist (5587, 30552, 8459). https://21st.dev/@chowlol202/components/onboarding-checklist ; https://21st.dev/@ssychui/components/onboarding-checklist ; https://21st.dev/@ravikatiyar162/components/onboarding-checklist | Light checklist "Get set up 0/4"; a welcome card; notification setting with a toggle. | A short checklist for the first run ("Say how you walk", "Pick a place", "Download your area"). | onboarding, offline downloads |
| S14 | Onboarding (8364) and Step Wizard (29526). https://21st.dev/@ravikatiyar162/components/onboarding ; https://21st.dev/@ziegfiroyt/components/onboarding9 | A photo header with a display-name field and an upload row; four large numbered steps. | A friendly photo or illustration header on the profile step. | onboarding, account |
| S15 | First-Run Welcome (29529) and Welcome Screen (47231). https://21st.dev/@olewandowski1/components/onboarding-4 ; https://21st.dev/@amankaushik481/components/welcome-screen | A large icon, "Create your first project" plus "Take the tour" as equal choices; a card with three numbered steps, one dark primary button and one outlined secondary. | The pairing "do it now" and "show me" with clearly different weights. | onboarding |

### 4d. Settings and account

| Ref | Name and URL | What it shows | What to borrow | LANDAS screen |
|---|---|---|---|---|
| S16 | Settings Panel (45613). https://21st.dev/@aadixc0de/components/settings-panel | Sections General, Notifications, Data controls; each row has a title and a sentence under it; a three-way segmented Theme control with icons; switches on the right. | Every setting carries a one-line explanation under its name. | onboarding and profiles/settings |
| S17 | Preferences Card (30553) and Profile And Notification Cards (28426). https://21st.dev/@ssychui/components/preferences-card ; https://21st.dev/@olewandowski1/components/settings-1 | A list where each row has an icon tile, a bold title and a grey sentence; a Settings page with grouped cards and switches. | Row anatomy: icon, title, explanation, control. | onboarding and profiles/settings |
| S18 | Settings Sidebar Layout (28366), Settings Tabbed Sections (28358), Settings Card with Sidebar (25323). https://21st.dev/@felipemenezes098/components/settings-2 ; https://21st.dev/@felipemenezes098/components/settings-1 ; https://21st.dev/@cnippet-dev/components/v-card-17 | A left list (Profile, Security, Notifications, Billing) and a content pane; a card with a sidebar. | The desktop pattern: a short left list and one pane, which fills the empty desktop space the owner noticed. | account, onboarding and profiles/settings |
| S19 | Sign In Split Screen (19050) and Dusk CRT Auth (49107). https://21st.dev/@felipemenezes098/components/sign-in-6 ; https://21st.dev/@kedhareswer/components/dusk-crt-auth | A split screen: brand panel with a short promise on one side, the form on the other; a sign-up form beside a full-height illustration of a retro monitor on a hill. | An account page that is half illustration or mascot and half form. | account |
| S20 | Edit Profile Form (51540, 26134), Account Settings (46773), Account Card (51696), Profile Card (43824, 2593). https://21st.dev/@shadcndashboard/components/shadcndashboard-forms-01 ; https://21st.dev/@clevision/components/shadcn-studio-account-settings-01 ; https://21st.dev/@kokonutd/components/kokonut-account-card ; https://21st.dev/@klyv-ui/components/profile-card | Form on the left, avatar on the right; a profile header with a colour band and avatar; a compact card with a badge on the avatar. | An avatar or the turtle as the profile picture default; a header band. | account |
| S21 | Subscription Screen (8354). https://21st.dev/@ravikatiyar162/components/subscription-screen | A phone-size sheet with a picture, a short list of benefits and one big button. | The "one picture, three lines, one button" sheet for permission requests (location, notifications). | onboarding |

### 4e. Route cards, status badges, segmented controls

| Ref | Name and URL | What it shows | What to borrow | LANDAS screen |
|---|---|---|---|---|
| S22 | **Planner Card** (8349). https://21st.dev/@ravikatiyar162/components/planner-card | A route card with a warning strip ("Rain expected in 28 min"), a big "42 Minutes" with an (i) info icon, a short distance line, an elevation bar chart, one line on the surface ("Protected bike lanes") and a Start button. | The best fit found: warning strip, big time, one fact line, one main button. The (i) opens "More info". | plan/route choice |
| S23 | Flight Card (7988, 8121) and Trip Details Card (7957). https://21st.dev/@ravikatiyar162/components/flight-card ; https://21st.dev/@kavikatiyar/components/trip-details-card | Times at each end with a line between; "Upcoming" status chip; an action row with icon plus word. | A route as two ends and a line; icon plus word on actions. | plan/route choice |
| S24 | Status Badge (521). https://21st.dev/@serafimcloud/components/status-badge | Pill with an icon, a word and a second part: "Protection | SSO login"; green tick, red cross. | Icon plus word, paired. | place/station page |
| S25 | Status Badge (4869) and Styled Badges (29986). https://21st.dev/@arihantcodes_1f7b8c4d/components/status-badge ; https://21st.dev/@ai2/components/badges-styled | Each state has its own icon (warning, cross, tick, dashed circle, clock) and a word. | A different shape for each of the three place states, plus the word. | place/station page |
| S26 | Status (25393). https://21st.dev/@diceui/components/status | Online, Offline, Away, Idle and a grey **Unknown** chip with a dot. | Unknown is a normal state with its own chip, not an error. Our word: "Not checked yet". | place/station page, mode or info panel |
| S27 | Segmented Control (44919). https://21st.dev/@vamsiy78/components/segmented-control | Settings rows where each control has a title and a sentence ("Appearance: Follow the system or pick one") and icon plus word segments. | The pattern for explained mode choices: the rows say what each does. | mode or info panel |
| S28 | Segmented Controls (34763, 35020, 23552, 48278, 43122, 53703). https://21st.dev/@halaska-studio/components/segmented-control ; https://21st.dev/@kuratlielia/components/segmented-control ; https://21st.dev/@ddoemonn/components/segmented-control ; https://21st.dev/@sarmaasis/components/segmented-control ; https://21st.dev/@flohoeller_5a53e102/components/segmented-control ; https://21st.dev/@lglabgreg/components/kino-segmented-control | Two to four labelled options, selected one raised; a big version; a version with icons and words ("List", "Board", "Calendar"). | Words on every segment; large size for our phone width. | plan/route choice, mode or info panel |

### 4f. Site sections (the catalogue has no map or transit sites)

| Ref | Name and URL | What it shows | What to borrow | LANDAS screen |
|---|---|---|---|---|
| S29 | PocketBase, hero. https://21st.dev/community/sites?site=pocketbase.io&section=01-section | A small cartoon character peeking over the real product screenshot. | The mascot sits beside the real UI, not instead of it. | map home (marketing), onboarding |
| S30 | Wise, transfer demo. https://21st.dev/community/sites?site=wise.com&section=03-section | A warm photograph of a person with a small status chip over it ("Sent 1,100.00 USD"). | A real person plus one UI chip to show an outcome (for example "Arrived safely"). | Hatid share |
| S31 | Appwrite hero. https://21st.dev/community/sites?site=appwrite.io&section=02-section | The real product in the hero, with an onboarding progress bar visible. | Show the working map, not an illustration of it. | trust pages |
| S32 | Hotjar heatmaps. https://21st.dev/community/sites?site=contentsquare.com&section=05-section | A heat colour overlay with a small label card. | A label card pinned to a map hotspot. | LGU console |

**Consequences for the design.** The catalogue's useful ideas are small and specific: three resting heights for a sheet, a row that always
carries one sentence of explanation, a state chip with its own shape plus an "unknown" state, and a route card with a
warning strip, a big number and one main button. It does not supply a map layout.

---

## Area 5. Type, cartography, illustration and motion

### 5a. Typography

Measured on 2026-12-15 from the Fontsource latin subsets on jsDelivr (version 5.3.x of each package). Sizes are the
byte size of the variable woff2 file. x-height and capital height were measured from the files, so the ratio is our own
measurement, not a published figure. All are SIL Open Font License 1.1 (read from each package's `package.json`).
Filipino letters (ñ, Ñ, á, é, í, ó, ú, ü) are in the latin subset of every face listed. `docs/design/references/font-measurements.md`
repeats the numbers with the commands used.

| Ref | Face and URL | Weights | Latin woff2 | x-height / cap height | Numerals | Note |
|---|---|---|---|---|---|---|
| T1 | **Atkinson Hyperlegible Next**. https://fontsource.org/fonts/atkinson-hyperlegible-next | 200 to 800, variable | 34.0 KB (+19.1 KB latin-ext) | 0.496 / 0.668 (ratio 0.74) | tabular figures present | Made for low vision by Braille Institute. Launch coverage dated the public release 2025-02-10 (search summary). Already the chosen face in `DESIGN.md` section 4. |
| T2 | **Figtree**. https://fontsource.org/fonts/figtree | 300 to 900, variable | 20.2 KB (+10.3 KB latin-ext) | 0.500 / 0.700 (0.71) | tabular figures present | Friendly geometric sans; the smallest file with real warmth. |
| T3 | **Fraunces**. https://fontsource.org/fonts/fraunces | 100 to 900; axes for optical size, "soft" and "wonk" | 36.4 KB (weight only) or 67.4 KB (with optical size) | 0.481 / 0.700 (0.69) | no tabular figures in the latin file | Warm "soft" serif; the optical-size axis makes small text sturdier. Use for titles only. |
| T4 | **Bricolage Grotesque**. https://fontsource.org/fonts/bricolage-grotesque | 200 to 800, variable | 41.2 KB | 0.528 / 0.660 (0.80) | tabular figures present | Characterful grotesque with a very large x-height, so it reads big at small sizes. Test it at 200% text scale. |
| T5 | **Instrument Serif**. https://fontsource.org/fonts/instrument-serif | One weight (400) plus italic | 21.0 KB | not measured | not measured | Light editorial display face; one weight only, so never fake a bold. |
| T6 | **Public Sans** and **Source Serif 4**. https://fontsource.org/fonts/public-sans ; https://fontsource.org/fonts/source-serif-4 | 100 to 900; 200 to 900 | 26.8 KB; 50.9 KB | 0.517 / 0.723 (0.72); 0.492 / 0.670 (0.73) | tabular figures present in both | A civic, government-grade pair. Good for trust pages. |
| T7 | **Plus Jakarta Sans** (27.3 KB, ratio 0.72), **Onest** (33.8 KB, 0.75), **Lexend** (39.7 KB, 0.75), **Instrument Sans** (30.1 KB, 0.71), **Hanken Grotesk** (34.7 KB, 0.71), **Inter** (48.4 KB, 0.75, the baseline everyone uses) | variable | as listed | as listed | mostly present (Lexend, Hanken: not in latin file) | Lexend is described by its designer as built for reading fluency; we did not verify that claim. |

**Pairings to consider** (decision for the art direction, not made here):

| Pairing | Roles | Total latin size | Why | Watch for |
|---|---|---|---|---|
| A. Atkinson Next alone, with weight and size doing the work | all text | 34 KB | Already shipped in `DESIGN.md`; best glyph distinctness (I, l, 1) for numbers read on the move; smallest risk. | Hierarchy has to come from size, weight and spacing, which is what the owner found weak. |
| B. Atkinson Next + Fraunces for titles at 24 px and above | body and UI; titles and a few display words | 34 + 36 = 70 KB (or 101 KB with optical size) | Gives the page a human voice and a place for the turtle and the Habi idea to sit in. | Serif at 200% scale; keep Fraunces off buttons, numbers and map labels. |
| C. Atkinson Next + Bricolage Grotesque for titles | body and UI; titles | 34 + 41 = 75 KB | Modern and warm; large x-height gives presence without a serif. | Wider letterforms may wrap sooner at 200%; test Filipino place names. |
| D. Figtree alone, or Figtree titles over Atkinson body | all, or titles | 20 KB (or 54 KB) | Lightest file; friendliest tone, similar to Transit's rounded face (P1). | Loses Atkinson's distinct letters; map labels would need a decision. |
| E. Public Sans + Source Serif 4 | UI; trust pages and long reading | 27 + 51 = 78 KB | Calm, public-service feel for LGU and trust pages. | Plainer; reads as "official", not "guide". |

### 5b. Cartography

| Ref | Name and URL | Date | Licence | What it gives | Fit and cautions |
|---|---|---|---|---|---|
| K1 | **Protomaps basemap flavours**. https://docs.protomaps.com/basemaps/flavors (opened) | Accessed 2026-12-15 (copyright 2019 to now; no version shown) | BSD and ODbL | Five ready flavours (light, dark, white, grayscale, black); a flavour is a plain object of colours you can override with a spread (`{...namedFlavor("light"), buildings: "red"}`). | The chosen base in `DESIGN.md` section 10. Colours, fonts and landcover shades are all overridable without editing a long style file. |
| K2 | **OpenFreeMap**. https://openfreemap.org/ (opened) | Accessed 2026-12-15 (undated) | MIT code; OpenStreetMap data (ODbL) | Six styles: Positron, Bright, Liberty, Dark, Fiord, 3D. Free public instance, no keys. Offline downloads allowed up to 3,000 tiles and 50 MB per download, four requests at a time, with a unique identifying header. No service promise. | A fallback basemap online; Positron is a quiet base. Offline limits mean it cannot replace our own tiles. |
| K3 | **Stadia Maps: Alidade Smooth and Stamen styles**. https://stadiamaps.com/attribution/ and https://docs.stadiamaps.com/themes/ (search summary) | Accessed 2026-12-15 (undated) | Alidade Smooth: style code BSD-3, design CC BY 4.0 (derived from CARTO Positron). Stamen Toner: CC BY-NC-SA with a paid commercial grant. | A refined low-contrast light style and a dark variant. | Use as a look to match, not as a hosted service. Do not use Toner. |
| K4 | **Felt: how to design a beautiful map**. https://felt.com/blog/how-to-design-a-beautiful-map (opened) | 2022-08-09 | Not applicable | Basemap sits softly in the background, data layers on top, annotations in front. Few colours, each meaning one thing. Low-contrast context layers, high-contrast subject layers. | The layering rule is the one to use for sidewalks, crossings and lifts: the basemap recedes and walking facts come forward. |
| K5 | **Mapbox Standard style**. https://docs.mapbox.com/map-styles/standard/ (opened) | Accessed 2026-12-15 (undated) | Commercial token | "Faded" and "monochrome" themes; day and night presets; custom layers in named slots. | The idea (a muted basemap theme and time-of-day looks), not the product. |
| K6 | **OpenStreetMap Americana**. https://wiki.openstreetmap.org/wiki/OSM_Americana (search summary) | Accessed 2026-12-15 (undated) | CC0 style | A road-atlas style for MapLibre built on OpenMapTiles-format tiles; road shields drawn as map symbols. The wiki says pedestrian features are less developed, and that standard OSM rendering does not draw sidewalks mapped as separate lines. | Borrow its label and shield engineering. Sidewalks and crossings must be our own layer. |
| K7 | **MapLibre style specification**. https://maplibre.org/maplibre-style-spec/layers/ (opened through the documentation tool) | Accessed 2026-12-15 (undated) | BSD | `line-dasharray` (dash lengths scale with the line width), `line-pattern` (an image along the line; image width must be a power of two; zoom values are read only at whole zoom levels), `line-offset` (shifts a line left or right of its path), `line-blur`, `line-width` with zoom interpolation. | These are the tools for the Habi weave: strips drawn as offset parallel lines (sidewalks beside the road), dashes for "barred", plain for "known". Data-driven `line-dasharray` needs GL JS 5.8 or later and is not supported in the native builds (issue 744), which matters if a native build is added later. |
| K8 | **Linear's 2026 refresh** (hierarchy). https://linear.app/now/behind-the-latest-design-refresh (opened) | 2026-03-12 | Not applicable | "Don't compete for attention you haven't earned": navigation recedes; "Structure should be felt, not seen": softer borders. Warmer, less saturated greys. | The same logic on a map: the basemap recedes, the route and the three states advance. |

**How to make walking facts pop on a calm map (from K4, K5, K7, K8 and U12).**

- Draw the basemap in a narrow range of warm greys and one soft green and one soft blue. Keep road labels light.
- Give sidewalks, crossings, ramps, stairs, lifts, shade and lit streets their own saturated but small set of colours and
  shapes, with each colour meaning one thing (Felt). Shape and pattern carry the meaning as well as colour (U12, C2).
- Use `line-offset` to draw a sidewalk beside its road instead of on top of it. Use dashes for "barred" and a plain stroke for
  "known". Use zoom interpolation on width so lines are thin when zoomed out and clear when zoomed in.
- Provide a time-of-day look (dawn, day, dusk, night) like Mapbox's four presets, and a night mode that keeps dark-adapted
  eyes dark. In the WebAIM survey 71% of people who use high contrast prefer light text on a dark ground (U8).

### 5c. Illustration and mascot systems

| Ref | Name and URL | Date | What it does well | What to borrow | LANDAS screen |
|---|---|---|---|---|---|
| G1 | **Duolingo characters**. https://blog.duolingo.com/world-character-visemes (opened) | 2022-11-10 | Built each character from a limited set of pieces so there can be many combinations; 20 or more mouth shapes per character; idle blinks, nods and eyebrow moves; sends audio plus timing data, not video; one small runtime file; a state machine decides which animation plays. | A small set of states (rest, heading, happy, thinking) and small idle moves (a slow breath, a rare blink). Never send video. | onboarding, empty states |
| G2 | **Mailchimp rebrand**. https://www.designweek.co.uk/issues/1-7-october-2018/mailchimp-rebrand-aims-to-unify-bran (search summary); https://www.lovethework.com/work-awards/campaigns/mailchimp-rebrand-599252 (search summary) | 2018-09/10 | Mascot (Freddie) updated and used only beside the wordmark; a separate illustration system explains complex tools; a recurring cube device was designed not to compete with Freddie. | Keep one character; give diagrams their own simple device so the mascot does not appear everywhere. | trust pages, reports |
| G3 | **Headspace**. https://www.figma.com/blog/building-a-design-system-that-breathes-with-headspace/ (search summary) | Accessed 2026-12-15 (undated) | Illustrations carry the brand; on average 85% of a design file is design-system tokens and components. A third-party analysis (not Headspace's own) describes rounded shapes and breathing animations. | Tokens and components first, so illustration changes do not mean redrawing screens. | all screens |
| G4 | **Kumamon**. https://www.nippon.com/en/articles/-/12502 (search summary) and https://www.jstage.jst.go.jp/article/seia/55/0/55_33/_article (search summary) | Undated | A municipal mascot with royalty-free use in the home prefecture; a Japanese study links its spread to the free licence. Economic figures vary by source and are not audited. | The turtle can be offered under a free licence for LGUs and partner posters. Check the owner's stance first. | LGU console, trust pages |
| G5 | **Finch**. https://ixd.prattsi.org/2026/02/design-critique-finch-self-care-pet-ios-app/ (search summary) and https://slate.com/technology/2026/09/finch-app-self-care-wellness-review.html (search summary) | 2026-02 and 2026-09 | A critique praises the character but says a long creation flow overwhelms people who want to start fast. A review calls the tone gentle rather than pushy. | A mascot never blocks the first task. Gentle tone in reminders. | onboarding, Hatid share |
| G6 | **LANDAS pawikan today**. `docs/brand/mascot/README.md` and `DESIGN.md` section 15 | Accessed 2026-12-15 | One chubby matte 2.5D sea turtle with rest and heading stills in several sizes and formats. | Add states and small motion in the way G1 does it. | all screens |

**Mascot and illustration usage, in short.**
- One character, always the same hand (G2, G6). Never several mascots.
- It appears at moments of waiting, success, empty space, first run and quiet explanation; not on the map, not during guidance (G1, G5).
- Motion is small and slow: breathing, a rare blink, a nod (G1). Stills are the default; motion is extra.
- It must not compete with the logo (G2).
- States are named and finite so engineers can ship them as one small file (G1).
- Diagrams and "how it works" pictures use a separate, plainer illustration device, as Local Guides does (W4).
- Open question: do we want a state-machine animation runtime, and what is its licence and size? We did not verify Rive's licence or runtime size.

### 5d. Motion

| Ref | Source and URL | Date | Durations and easing | Reduced-motion handling | Notes |
|---|---|---|---|---|---|
| V1 | **IBM Carbon motion**. https://carbondesignsystem.com/elements/motion/overview/ (opened) | Last updated 2026-08-12 | 70, 110, 150, 240, 400 and 700 ms tokens; micro-interactions 90 to 120 ms. Productive standard `cubic-bezier(0.2, 0, 0.38, 0.9)`, entrance `(0, 0, 0.38, 0.9)`, exit `(0.2, 0, 1, 0.9)`. Expressive standard `(0.4, 0.14, 0.3, 1)`. | Page does not name `prefers-reduced-motion`; says to give alternatives and to say the same thing statically. | A tested scale to compare against `DESIGN.md` section 8 (120, 180, 280, 600 ms). |
| V2 | **Apple HIG: Motion**. https://developer.apple.com/design/human-interface-guidelines/motion.md (opened) | Change log entry 2025-09-09; page copyright 2026 | No numbers. "Add motion purposefully", "Make motion optional", "Let people cancel motion", avoid motion on frequent interactions, keep feedback brief. | Make motion optional; supplement with haptics and sound. | Matches the plain-and-calm rule. |
| V3 | **Apple: reduce-motion replacement**. https://developer.apple.com/help/app-store-connect/manage-app-accessibility/reduced-motion-evaluation-criteria (search summary) | Accessed 2026-12-15 (undated) | Not applicable | Replace movement with a dissolve, highlight fade or colour shift. | Use for the sheet and camera moves in reduced motion. |
| V4 | **Material 3 Expressive research**. https://design.google/library/expressive-material-design-google-research (opened) | About 2025-05 (the page has no date; tags refer to Google I/O 2025) | Not given | Not given | Google's own research: 46 studies, over 18,000 participants; in eye tracking across 10 apps people found key elements up to four times faster; people aged 45 and over matched younger people's fixation times. Credits colour, shape, size, motion and containment together. Self-reported, no independent replication. The official spring token values could not be read (the page needs a script engine). |
| V5 | **WCAG 2.3.3 Animation from interactions**. https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html (opened) | Updated 2025-09-16 | Not applicable | Level AAA: motion caused by interaction can be turned off. Techniques C39 and SCR40 use `prefers-reduced-motion`. | Treat as a target, since LANDAS has an in-app motion setting. |
| V6 | **Esri accessibility: animation in maps**. https://doc.esri.com/en/accessibility/latest/data-visualization/animation.html (opened) | Accessed 2026-12-15 (undated) | Keep animated symbols to 5 seconds or less unless they can be switched off; avoid flashing; prefer colour and opacity changes. | Turns off 2D map animation when the system setting is on; avoid scaling, bouncing, rotation, side-to-side motion, looping and full-page parallax. | Map-specific. |
| V7 | **Shopify Polaris** | Not verified | The Polaris pages we opened held no motion tokens, so none are quoted. | | |
| V8 | **Linear**. See K8. | 2026-03-12 | The 2026 article does not discuss motion. | | Cited for hierarchy only. |

**Consequences for the design.** Strong teams keep interface motion between about 70 and 400 ms, avoid scaling and bounce, replace
movement with a fade when asked, and let people cancel. The one place bigger motion is earned is a single orienting move,
such as the map camera flying to a route.

---

## Area 6. Usability research

### 6a. Seniors, low vision and first-time map users

| Ref | Source and URL | Date | Finding | Design consequence | LANDAS screen |
|---|---|---|---|---|---|
| U1 | **"Maps are hard for me"**, Yu and Chattopadhyay, ASSETS 2020. https://yujaa.github.io/portfolio/challenges.html (opened, author's page) and https://www.aminer.org/pub/5f9e882cd4150a363c43a00d/maps-are-hard-for-me-identifying-how-older-adults-struggle-with-mobile (search summary). We could not confirm the DOI. | 2020 | 17 adults aged 60 and over (median age 68) used Google Maps on their own phones; 172 problems. Motor problems were more frequent (105) but non-motor problems (67) caused all 19 abandoned tasks. Three causes: weak visual saliency (they missed mode selectors, bars and action buttons they knew how to use), unclear affordances (tapped cards instead of swiping; did not see that an address could be typed), and low information scent (looped among the same 3 or 4 pages). | The main action must be big and distinct. Controls must look tappable. Each screen must say what comes next. Test with real older users on their own phones. | all screens |
| U2 | **NN/g, usability for seniors**. https://www.nngroup.com/articles/usability-for-senior-citizens/ (opened) | 2019-09-08 | 123 participants aged 65 and over across three rounds. Small, pale text; tiny targets; obscure error messages. People blame themselves. | Larger text, plain error messages, one clear way to fix. | all screens |
| U3 | **NN/g, icon usability**. https://www.nngroup.com/articles/icon-usability/ (opened) | 2014-07-27 | "A text label must be present alongside an icon." In one test not one person tapped an obvious clock icon. Hidden labels (on hover) hurt. | Every icon has a visible word on phones too. | all screens |
| U4 | **NN/g, bottom sheets**. https://www.nngroup.com/articles/bottom-sheet/ (opened) | 2023-06-11 | Non-modal sheets suit a map where people keep looking at the background. Avoid for long content and never stack sheets. A visible X is better than relying on the grab handle or swipe-down. Support the Back gesture. | A map sheet is right for a place or route summary; long content gets its own page. | map home, place/station page |
| U5 | **NN/g, progressive disclosure**. https://www.nngroup.com/articles/progressive-disclosure/ (opened) | 2006-12-03 | Two levels is the usual limit; label the reveal control so people know what is behind it (strong "information scent"). | Main screen, then "More info", then stop. | all screens |
| U6 | **NN/g, tutorials**. https://www.nngroup.com/articles/mobile-tutorials/ (opened) | 2020-03-08 | 70 people, 4 iPhone apps: people who read the tutorial rated the tasks harder (4.92 against 5.49 on a 7-point scale, a significant difference) and were not faster or more successful (91% against 94%). Suggests contextual help. | Skip the long tour; teach in place. | onboarding |
| U7 | **NN/g, mobile app onboarding**. https://www.nngroup.com/articles/mobile-app-onboarding/ (opened) | 2020-06-21 | Use onboarding only when the app needs information to start, depends on personal context, or has an unfamiliar feature. Keep it brief and skippable, one idea per card. Leave visual customisation to settings. | Our case qualifies for a short "how do you walk?" step; nothing else. | onboarding |
| U8 | **WebAIM low-vision survey 2**. https://webaim.org/projects/lowvisionsurvey2 (opened) | Survey 2018-09; page updated 2018-10-31 | 248 respondents, not a controlled sample. 29.7% use 200% to 400% magnification and 17.9% use 400% or more. 51.4% use a high-contrast mode, and of those 71.2% prefer light text on a dark ground. 53.5% prefer sans-serif for long text. 42.4% sometimes stop reading because text is hard to read. | Design at 200% text first. Offer a true dark and a low-glare mode. | all screens |
| U9 | **WCAG 2.2: 2.5.8 Target size (minimum)**. https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html (opened) | Updated 2026-11-16 | AA: pointer targets at least 24 by 24 CSS pixels unless spaced or duplicated. The rationale is about tremor and limited dexterity. | A floor, not a goal; older adults need more (U10). | all screens |
| U10 | **Leitao and Silva, "Target and Spacing Sizes for Smartphone User Interfaces for Older Adults"**, PLoP 2012. https://mural.maynoothuniversity.ie/id/eprint/6045/ (opened, abstract) | 2012 | 40 older adults, tap and swipe, accuracy, time and preference. The abstract does not state sizes. A related 2017 paper by da Silva (search summary only) reports best performance above about 14 mm for taps and 17.5 mm for swipes; we did not open it. | Treat 14 mm as a size to test on real phones, not as a rule. Prefer taps over swipes. | all screens |
| U11 | **WCAG 2.2: 1.4.4 Resize text**. https://www.w3.org/WAI/WCAG22/Understanding/resize-text.html (opened) | Updated 2026-09-06 | AA: text can grow to 200% with no loss of content or function. Apple's App Store guidance (search summary) treats 200% as the baseline and notes some people need more. | Test at 200% and at 300%. | all screens |
| U12 | **IBM Carbon: status indicators**. https://carbondesignsystem.com/patterns/status-indicator-pattern/ (opened) | Last updated 2026-08-12 | Never colour alone; use at least two of colour, shape and symbol plus a label; contrast of at least 3:1; three attention levels. | The three place states, each with its own shape, icon, colour and word. | place/station page, mode or info panel |
| U13 | **Apple HIG: Sheets, Settings, Segmented controls, Onboarding**. https://developer.apple.com/design/human-interface-guidelines/sheets.md ; https://developer.apple.com/design/human-interface-guidelines/settings.md ; https://developer.apple.com/design/human-interface-guidelines/segmented-controls.md ; https://developer.apple.com/design/human-interface-guidelines/onboarding.md (all opened) | Sheets: 2026-03-24; Settings and Onboarding: 2024-06-10; Segmented: 2023-06-21 | Sheets: a medium (about half) and a large detent; add a grabber; one sheet at a time; swipe to dismiss; the medium detent allows progressive disclosure. Settings: defaults for most people; "minimize the number of settings"; keep task-specific options on the screen they affect, not in a settings area. Segmented: at most about five segments on iPhone; use text or images, not both; nouns for labels. Onboarding: fast, fun and optional; context-specific tips; postpone nonessential setup. | Mode and layer choices belong in the sheet they change, with a short noun label. | map home, mode or info panel, onboarding and profiles/settings |
| U14 | **"The Impact of Uncertainty Visualization on Trust in Thematic Maps"**, Srivastava, Lei, MacEachren, Maciejewski. https://arxiv.org/abs/2602.00248 (opened) | Submitted 2026-01-30 (a news item says CHI 2026) | 161 participants. Showing uncertainty generally lowers trust, more as uncertainty rises; low uncertainty did not differ from none. It lowers trust in the data more than in the map-maker. Thematic maps, not routing. | Say "Not checked yet" in words and small doses; do not cover the map in fuzzy symbols. Layered explanations (More info) are worth testing. | place/station page, plan/route choice |
| U15 | **W3C: Older Users and Web Accessibility**. https://www.w3.org/WAI/older-users/ (opened) | Updated 2025-11-20 | Ageing affects vision (contrast, focus), dexterity, hearing and memory; existing WCAG covers most needs; include older users in studies. | Test with older people, not only about them. | all screens |
| U16 | **W3C COGA, Making Content Usable**. https://www.w3.org/TR/coga-usable/ (opened) | Working Group Note 2021-04-29 | Eight objectives: help people understand what things are and how to use them; find what they need; use clear content; avoid mistakes and recover; focus; do not rely on memory; provide help; allow adaptation. Patterns include familiar icons and not losing work to timeouts. | Our voice and "More info" rules already follow this; use as a review checklist. | all screens |
| U17 | **AUGMENT project**, Charness and others, Innovation in Aging 2021. https://pmc.ncbi.nlm.nih.gov/articles/PMC8682117/ (opened) | 2021 | A project testing instruction packages for Google Maps and Uber for older adults with cognitive impairment; the page states no design recommendations. | Show the need for in-place guidance; no numbers to quote. | onboarding, guidance |
| U18 | **Apple Maps VoiceOver thread**. https://applevis.com/forum/ios-ipados/apple-maps-it-just-me-or-do-you-all-agree (search summary) | Accessed 2026-12-15 | Anecdotal report that VoiceOver navigation in iOS 26 Maps got worse. | A reminder that blind users judge by the whole flow, not by labels. | non-visual twin |

### 6b. Philippine context

| Ref | Source and URL | Date | Finding | Consequence | LANDAS screen |
|---|---|---|---|---|---|
| H1 | **DataReportal, Digital 2026: The Philippines**. https://datareportal.com/reports/digital-2026-philippines (opened) | Published 2025-11-05 | 98.0 million internet users (83.8%); 137 million mobile connections (117% of population); 89% of connections can carry 3G, 4G or 5G; median mobile download 59.64 Mbps (August 2025), up 77.2% in a year. No Android or data-cost figures on that page. | Data is no longer scarce in cities; a median can hide patchy coverage. Keep the shell light and let rich visuals load after the first paint. | offline downloads, map home |
| H2 | **DataReportal, Digital 2027: The Philippines**. https://datareportal.com/reports/digital-2027-philippines (search summary only) | As reported by the search result: late 2026 | 149 million mobile connections and 95.9 million internet users. Figures come from different sources, so do not compare them with H1. | Use H1 for citations; note H2 exists. | (context) |
| H3 | **Philstar: Globe cuts data rates**. https://www.philstar.com/business/2025/12/11/2493307/globe-slashes-data-rates-60 (opened) | 2025-12-11 | Globe says bundle prices fell 60% since 2019 and 17% from 2024 to 2025; the DICT aims to halve connectivity prices by 2028; the Philippines has the second-fastest mobile internet in the region (GSMA 2024). | Cheaper, but a 50 MB map pack still costs real load for many people; show size before downloading. | offline downloads |
| H4 | **Globe prepaid data**. https://www.globe.com.ph/about-us/newsroom/sustainability/prepaid-data-into-real-value (not opened: access was refused) | Search result only | A search result says plans start at 99 pesos for 20 GB (about 5 pesos per GB by our arithmetic). Unverified. | Do not quote this until opened. | offline downloads |
| H5 | **Taglish and language of interfaces**. https://en.wikipedia.org/wiki/Taglish (search summary) | Accessed 2026-12-15 | We found no study on whether Filipino users prefer English, Filipino or Taglish for app interfaces. One forum post (not a study) complains that translated Filipino interfaces feel stiff. | No evidence either way; keep English for v1.0 as decided, and test a plain Taglish register in interviews later. | all screens |
| H6 | **StatCounter Philippine Android share** | Not found | We found no source for the Android and iOS split. | Ask the Philippine research track or measure with a short field survey. | (context) |

---

## Patterns that recur

Each pattern lists where it was seen. These are observations; the art direction decides which to use.

1. **The map owns the screen; everything else is a sheet with a visible way out.** Google moved nearly every screen into sheets with a visible X (P4, P5); NN/g says a non-modal sheet suits a map and a visible Close beats a grab handle (U4); Apple adds a grabber and a medium stop for progressive disclosure (U13); the catalogue's sheets rest at fixed heights (S1).
2. **A big "next thing" card.** Transit's arrival cards with big numbers (P1) and the Planner Card's big time with one fact line and one main button (S22).
3. **One named switch instead of a hidden setting.** Citymapper's "Step-free" (P8), Google's wheelchair option (P6), Moovit's named filters (P9), AccessMap's plain limits (C5).
4. **Every control explains itself in one sentence.** Settings rows with a title and a sentence (S16, S17, S27); Apple says keep task options on the screen they affect (U13); NN/g says label reveal controls so people know what is behind them (U5).
5. **Status uses shape, icon and word, with "unknown" as a normal state.** Carbon (U12), Wheelmap's shaped traffic lights (C2), Google's "confirmed not accessible" (P6), the grey Unknown chip (S26).
6. **Uncertainty in words, in small doses.** Fuzzy uncertainty graphics lowered trust in a study of 161 people (U14); `docs/VOICE.md` already says uncertainty is a sentence, never a score.
7. **Fewer settings, good defaults, asked at the moment they matter.** Apple (U13), NN/g on onboarding (U6, U7), Be My Eyes' safe defaults (C3).
8. **Skip the tour; teach in place; ask only what is needed.** NN/g tutorials study (U6, U7), Apple (U13), the Finch critique (G5), the catalogue's "Skip tour" with "1 of 4" (S10).
9. **Older people miss what they understand.** In the ASSETS study every abandoned task came from non-motor causes: weak saliency, unclear affordances, poor information scent (U1). Google's research says size, colour, shape, motion and containment together closed the age gap in how fast people found key buttons (V4). So the main action must differ clearly in size and colour from everything else.
10. **A word with every icon.** NN/g (U3), Apple's segmented-control rule (U13), COGA's familiar icons (U16), icon-only bars in the catalogue as the warning (S9).
11. **Recede the frame; advance the task.** Linear 2026 (K8), Felt's layering (K4), Mapbox's faded theme (K5).
12. **One or two colours, one big move.** Marseille's one colour (W5), Monet's two (W3), Gallup's one (W2), AP Transit's charcoal and blue (W1); the one big move is a zoom or a reveal.
13. **Quiet explanation pages with pictures.** Local Guides (W4) and AP Transit's 60-second method (W1) explain a map with short steps; GOV.UK reminds us not to hide what everyone needs (C11).
14. **Dark and low-glare are heavily used.** Transit: about half use dark mode by day and three quarters at night (P1); 71% of high-contrast users prefer light on dark (U8); Tide Guide's sky-matching palette won a design award (W6).
15. **Short, optional motion.** Carbon's 70 to 400 ms (V1), Apple's "make motion optional" (V2), WCAG 2.3.3 (V5), Esri's no-bounce rule for maps (V6), and a fade in place of movement when asked (V3).
16. **Say who checked.** Singapore's routes "tested and verified by wheelchair users" (C6), Project Sidewalk's validations (C4), Be My Eyes' 30-day deletion (C3).

---

## Typography candidates

See the faces and measurements under 5a. Summary of the five pairings in the order shown there: A (Atkinson alone, 34 KB),
B (Atkinson + Fraunces titles, 70 KB), C (Atkinson + Bricolage Grotesque titles, 75 KB), D (Figtree, 20 KB), E (Public Sans +
Source Serif 4, 78 KB). Licence for every face is SIL OFL 1.1. All include the Filipino letters in the latin subset.
Body sizes below 16 px and 200% text scale need a manual test in the browser with real place names (for example
"Parañaque", "Las Piñas", "Santo Niño").

| Pairing | Licence | Total latin KB | Heading to body feel | Why it might fit | Why it might not |
|---|---|---|---|---|---|
| A | OFL 1.1 | 34 | Same family | Lowest risk, best for numbers | Hierarchy has to come from craft |
| B | OFL 1.1 | 70 | Warm serif over plain sans | Gives the quiet guide a voice | Serif at 200%; not for numbers |
| C | OFL 1.1 | 75 | Characterful sans over plain sans | Large x-height, modern | Wider letters wrap earlier |
| D | OFL 1.1 | 20 to 54 | Friendly rounded sans | Lightest, close to Transit's tone | Less distinct letters than Atkinson |
| E | OFL 1.1 | 78 | Civic serif over civic sans | Calm, trustworthy | Feels official, less like a guide |

## Map style candidates

| Candidate | Licence | Use | Verdict for the board |
|---|---|---|---|
| Protomaps flavour "light", restyled with overrides (K1) | BSD and ODbL | Our basemap | Starting point; every colour overridable |
| Protomaps "grayscale" or "white" flavour (K1) | BSD and ODbL | Quiet ground for the data layers | Designed for data visualisation, so a natural base for the walking layers |
| OpenFreeMap Positron (K2) | MIT and ODbL | Online fallback | Fine as a fallback; offline limits |
| Alidade Smooth (K3) | BSD code, CC BY 4.0 design | A look to match | Reference only |
| Mapbox Standard "faded" and "monochrome" (K5) | Commercial | Idea source | Reference only |
| OSM Americana (K6) | CC0 | Label and shield engineering | Borrow parts |
| Our own "Habi" weave drawn with `line-offset` and dash patterns (K7) | Ours | The walking layers | Needs a prototype to judge legibility at every zoom |

## Mascot and illustration usage

See 5c. In one line: one character in the same hand, shown at waiting, success, empty and first-run moments, never on the map
or during guidance, with a small named set of states and small slow idle moves; diagrams use a separate, plainer device.

## Motion references

| Source | Durations | Easing | Reduced motion |
|---|---|---|---|
| IBM Carbon (V1), updated 2026-08-12 | 70, 110, 150, 240, 400, 700 ms; micro 90 to 120 ms | Productive standard `(0.2, 0, 0.38, 0.9)`; expressive `(0.4, 0.14, 0.3, 1)` | Give alternatives; say it statically too |
| Apple HIG (V2), 2025-09-09 | No numbers | "Realistic", brief, cancellable | Optional motion; add haptics and sound |
| Apple reduce-motion replacements (V3) | n/a | n/a | Dissolve, highlight fade or colour shift |
| Esri maps (V6) | Animated symbols 5 s or less | Prefer colour and opacity; avoid scale, bounce, rotation | Honour the system setting; no looping parallax |
| WCAG 2.3.3 (V5), 2025-09-16 | n/a | n/a | Level AAA; `prefers-reduced-motion` techniques |
| Current LANDAS `DESIGN.md` section 8 | 120, 180, 280, 600 ms | `cubic-bezier(.23,1,.32,1)` and `(.32,.72,0,1)` | Instant jumps or 120 ms fades |
| Material 3 Expressive | Official spring values not retrieved | Spring physics | Not retrieved |

The current LANDAS durations sit inside Carbon's range (the 280 ms sheet snap is between Carbon's 240 and 400 ms tokens).
The gap is not speed; it is that almost nothing moves. Evidence supports adding purposeful motion in the places listed
as "earned" above: sheet snaps, the camera fly, the status chip changing, the turtle's idle breath, a successful report.

## Open questions for the creative director

1. How much of the Habi weave should be visible on the map at each zoom: only on the chosen route and the selected street, or on every
   street? (K7 shows the drawing tools; legibility needs a prototype.)
2. Is a serif display face allowed? It gives the page a voice (pairing B) but must stay off numbers, buttons and map labels.
3. Should the quiet guide stay a 2.5D still with small CSS motion, or become a state-driven animation? If the second, check the
   runtime's licence and file size first (not verified).
4. What fills the empty desktop left panel: a "today" card, saved places, "how it works" in short steps, or the same sheet
   in a wider shape? (S3 and S18 show both ideas.)
5. Do we ask the walker's profile in onboarding (U7 says only ask what is needed) or offer it in context on the first route
   search?
6. What are the final four words for the place states ("Checked", "Reported problem", "Not checked yet", "Closed"?), and which shape
   goes with each (S25, S26, U12)?
7. How much of the dark and low-glare look is automatic by time of day (W6, P1) and how much is chosen by the person?
8. Do we allow a splash or intro at all? Award winners use video intros and preloaders and score lower on usability (W3);
   our phones and connections argue against them.
9. How do we show "this street was not checked" on the map: a pattern, a lighter stroke, or only words in the sheet (U14 says
   fuzzy graphics can cost trust)?
10. Should place pages carry a photo (Komoot P2, Wise S30) or an illustration, given privacy and moderation costs?
11. What is the accessibility bar? Award winners sit near 6.6 out of 10 (W2, W3); we can set a measurable target (for
    example, no serious automated findings and a full screen-reader pass).
12. Is Taglish microcopy worth a test, given there is no evidence either way (H5)?
13. Should the LGU console share the walker palette and type, or use the denser settings the existing design set aside
    for it?

## Conclusions (2026-12-15)

These answers bind every art direction. The directions differ in look, not in these rules.

1. **The map owns the phone screen, and every panel is a sheet with a visible Close** (patterns 1, 2). The desktop left
   area becomes a real working panel, not empty space: the same sheet content in a wider column, plus the walker's
   current needs and conditions. The UX audit fixes its exact contents.
2. **One main action per screen, visibly heavier than everything else** (pattern 9, U1, V4). Secondary actions are
   quieter in size, colour and weight. This is a hard rule for every prototype screen.
3. **Mobility needs are one named, always-visible summary** ("Step-free, slow pace"), set once and changed in one tap
   (patterns 3, 7). The first time the walker plans a route, they are asked in context, never in a tour (U6, U7). A
   first-run screen may offer it, but it is skippable and never blocks the map.
4. **Every control, chip and status explains itself in one plain sentence where it appears** (patterns 4, 5). Status
   uses shape, icon and word together. "Not checked yet" is a normal state shown calmly, never as a warning colour.
   On the map an unchecked street is a lighter dashed stroke, not a fuzzy or blurred graphic (U14).
5. **A word with every icon** on walker screens (pattern 10). Icon-only is allowed only for universally known map
   controls (zoom, locate), and those still carry an accessible name.
6. **Typography:** Atkinson Hyperlegible Next stays the reading and number face (best legibility, already
   self-hosted). A direction may add one display face for brand moments (titles, empty states, onboarding). It is
   never used for numbers, buttons or map labels and stays under about 40 KB extra, loaded after first paint.
7. **The turtle:** keep the rendered 2.5D stills and the CSS sprite loops that already exist (cheap, done). It appears
   at waiting, empty, success, first-run and "Why?" moments and in the brand, never on the map and never during
   guidance (G-series, 5c). No new animation runtime for now.
8. **Motion is purposeful and optional:** sheet snaps, the camera fly to a result, a status chip changing, the
   turtle's breath and a confirmation. Durations 120–400 ms, no bounce on the map, and a fade or nothing under
   reduced motion (patterns 15, V1–V6).
9. **Dark and low-glare follow the system and the time of day, with a manual choice** in settings (pattern 14).
10. **No intro video or preloader.** The existing short splash stays only until first paint (W3).
11. **No user photos on place pages** in this redesign (privacy and moderation cost). Use icons, the turtle and
    clear diagrams.
12. **Accessibility bar:** zero serious or critical automated findings, a full screen-reader and keyboard pass on
    every rebuilt screen, and Lighthouse accessibility of at least 95 as a hard gate.
13. **Copy is English first** (Filipino through the existing i18n plan). No Taglish test now: there is no evidence
    either way (H5).
14. **The LGU console shares the brand, type and palette,** with denser rows and tabular figures. It keeps its own
    layout.

## What we could not verify

- Official Material 3 spring values (the spec pages need a script engine).
- CSS Design Awards winners (the page redirected to a 404) and FWA winners (not attempted).
- Apple Maps step-free or wheelchair walking routes (none found), HERE WeGo redesign, Strava routes.
- The Android and iOS split of Philippine phones (H6) and the price of data per GB (H4).
- Project Sidewalk's April 2025 page returned an error when opened; its numbers are from a search summary.
- The DOI of the ASSETS 2020 paper (listings conflict).
- Rive's licence and runtime size.
- Whether any Filipino-language interface study exists for map apps.
