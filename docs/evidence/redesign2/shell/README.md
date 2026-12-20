# Round 2 shell: browser proof

The new app shell, navigation, page layouts, shared parts and street-level base map, seen in a real browser (dev
server, local data). File names: `<screen>-<run>-<size>.jpg`. Runs: `light`, `dark`, `night` (map screens only) and
`text200` (twice-as-large text). Sizes: `phone` is 390 x 844, `desktop` is 1440 x 900.

Account and Community show their "could not load" state in these shots: the dev server ran without the API.

## Five-second test

For each screen: what a tired walker or first-time visitor should understand at a glance.

| Screen | Files | In five seconds |
|---|---|---|
| Map home | `home-*` | "This is the map. I search up top (phone: in the sheet), my needs are right below, and I can plan a walk." The map ends at the sheet, so the place in a shared link is never hidden under it. Desktop: rail, 420 px panel, map. |
| Plan a walk | `plan-*` | "I choose From and To." No bottom bar while planning; on the desktop the rail stays beside the planning panel. |
| A place | `place-*` | "Mabini & Padre Faura is a bus stop, nobody has checked for steps yet, and Walk here is the one big button." A map card shows the street around it. |
| A station | `station-*` | "Recto: we do not know if the elevator works, so plan for stairs." Elevators, entrances and the map card follow. |
| Account | `account-*` | "I can sign in here." One card, one primary button, the screen-lock note beside it. |
| Community | `community-*` | "I can join a mapathon or check streets." The list sits in one grouped card. |
| Settings | `settings-*` | "Theme, text size, language, contrast, motion, voice." Each choice is its own card. |
| Saved | `saved-*` | "Nothing saved yet; search for a place and save it." Then Home, Work, downloaded areas and recent searches. |
| Help out | `help-*` | "Pin a problem" is the one main action; other ways to help and my own reports sit below. |
| You | `you-*` | "My needs, settings, account and what LANDAS is", as grouped rows. |

## Checks behind the pictures

- Every screen has at most one primary button (`.btn-primary` or `.r2-btn-primary`), as the end-to-end suite counts.
- Light, dark and night themes pass AA contrast for text and 3:1 for map lines and controls (`src/styles/tokens.test.ts`).
- At twice-as-large text the four tabs stay on one row and the page grids fall to one column.

## Map icons on top of labels

`icons-on-top-<place>-z<zoom>-<theme>-<size>.jpg` shows the map as a first visit sees it (default layers: train stations
on, bus and jeepney stops and rest stops off). `icons-on-top-all-<place>-z<zoom>-<theme>-<size>.jpg` shows the same
views with every layer on. Places: Taft Avenue at United Nations Avenue in Manila (z15, z16, z17) and Colon Street in
Cebu (z16, z17), light and night, phone and desktop.

Stations, stops, rest stops, entrances, crossing buttons and reported problems draw above every text label and are
placed first, so a street or place name moves or drops instead of covering one. When pins crowd each other, the more
useful one stays: reported problems, then stations, then bus and jeepney stops and rest stops, then street detail.
Only stations may overlap other icons. Street trees and the lamp dots along lit streets are background detail: they
draw under every label, and a lamp that would touch a street name is left out, so names read cleanly. Lamp dots are
smaller and fainter at z15 and z16 and reach full strength from z17, so a lit night map is not a carpet of dots. The
walker's own location mark stays above everything.

Each kind has its own plate, so colour is never the only cue:

| Kind | Plate | Colour |
|---|---|---|
| Bus and jeepney stop | circle | indigo, white glyph (night: light indigo, dark glyph) |
| Rest stop | rounded square | jade, white glyph (night: light jade, dark glyph) |
| Train station | larger rounded square with a ring | surface colour, ink ring and glyph, step-free badge at the corner |
| Reported problem | warning triangle | amber or red, as before |
| Street detail (entrances, crossing buttons) | none, small glyph | ink or jade |

The plates are drawn in the browser from the theme colours and the map sprite's glyphs, so no new sprite image was
needed. Plate colours reach 3:1 against the map ground, roads and buildings in light, dark and night
(`src/styles/tokens.test.ts`); high contrast only darkens them further.

## Map layers sheet

`layers-sheet-standard-light-*.jpg` and `layers-sheet-wheelchair-(light|night)-*.jpg`: each place switch shows its pin
as it looks on the map, as a small key. With the wheelchair profile, rest stops start on and the sheet says why, in one
plain line under the switch. Choices are saved on this device.

On a phone, Layers opens as its own sheet over the home sheet, above the tab bar, with the map still in view above it,
so every switch and its note shows in full. At twice-as-large text the sheet scrolls:
`layers-sheet-wheelchair-text200-light-phone.jpg` (top) and `…-phone-end.jpg` (scrolled to the end). On a desktop it
stays a card beside the Layers button.

## First visit

`first-visit-light-(phone|desktop).jpg`: a new visitor with nothing set. The map shows streets, names and train
stations only. The status banner shows a chip only when it changes what the walker should do now (night, rain, flood or
a reported problem on the route); these shots were taken after dark, so the night chip is the one that shows. Everything
else is one or two taps away:

| Feature | Taps |
|---|---|
| Search for a place | 1 (search field) |
| Plan a walk | 1 (More you can do) |
| Change needs | 1 (Change) |
| Layers, flood areas, stops, rest stops, light on the map | 1 then 1 (Layers button, then the switch) |
| Nearby places | 1 (Nearby) |
| Downloaded areas | 1 (More you can do, or the Layers sheet) |
| Saved places, Help out, You | 1 (tab bar or rail) |
| Settings, account | 2 (You, then the row) |
| Map status details (area, needs) | 1 (status chip) |

## Defaults this wave sets

| Default | Why |
|---|---|
| Streets that fit you: on | The main reason to open the map; it is what the needs profile changes. |
| Train stations: on | Few, large and useful for planning; they carry the step-free badge. |
| Bus and jeepney stops: off | Many and dense in cities; they crowded out street names. One tap in Layers. |
| Rest stops: off, on for wheelchair and cane or senior profiles | Those walkers plan around places to sit; the sheet says it is on because of their needs. |
| Flood areas: off | Shown on their own when rain is on; otherwise one tap in Layers. |
| Light on the map: follows the sun at the map's place | Night and dusk change which streets are pleasant to walk; the walker can pin day or night. |
| Status chip: only night, rain, flood or a problem on the route | Anything else (area checked, needs in use) is one tap away inside the chip. |
| Phone sheet: opens at half height | Map and the main actions both visible on arrival. |
| Theme: follows the device; text size: usual | Set in Settings; twice-as-large text is tested on every screen. |
| Place and station map card: stations only | The place pin stays the one thing to look at. |
| Layer choices: saved on this device | A walker who turns stops on does not have to do it again. |
