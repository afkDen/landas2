# Round 2, finding a way: browser proof

Map home, search, a place, a station and "Look at this street", seen in a real browser (dev server, local data). File
names: `<screen>-<run>-<size>.jpg`. Runs: `light`, `dark`, `night` (20:00 in Manila), `hc` (high contrast), `text200`
(twice-as-large text) and `fil` (Filipino). Sizes: `phone` is 390 x 844, `desktop` is 1440 x 900. Manila is Taft Avenue
at United Nations Avenue; `-cebu` is Colon Street at Osmeña Boulevard.

`home-nomap-*` and `station-nomap-*` are the same screens in a browser without WebGL, which cannot draw the map.

Station pages say "No elevator news today": the dev server ran without the API, so nothing was known.

## Five-second test

| Screen | Files | In five seconds |
|---|---|---|
| Map home | `home-*` | "Where to? I type here. These stations are near, this many minutes away." |
| Search | `find-*`, `find-empty-*` | "I type a name, or tap an example or something near." |
| A place | `place-*` | "This is Robinsons Manila; nobody knows yet if the entrance is step-free. Directions." |
| A station | `station-*` | "No news about the elevator, so I ask staff. One entrance has no steps, two do; the map shows which." |
| Look at this street | `near-*` | "Crossings, curbs and steps around here, nearest first." |
| One street or crossing | `street-*` | "Sidewalk on both sides, two lanes, paved, lit. I can report a problem here." |
| Map options | `options-*` | "What shows on the map, the light, rain and night." |

## What the street map shows

- Crossings come first. Painted ones are light stripes on a dark band, the rest two broken edge lines, both from zoom 16.5.
  Most crossings outside Manila are mapped only as a spot on the road; each is laid across its road, using the road's own
  direction and width, and its card lists the markings as "Not checked yet" where nobody recorded them.
- The picked crossing, sidewalk, steps or street is itself drawn in indigo with a white halo. A curb, door or elevator,
  which has no length, becomes its sign on an indigo plate. Signals, curbs and names on that spot are hidden, and a
  station's sign moves beside it.
- Trees are pale soft circles under everything. Doors and crossing buttons are small grey plates from zoom 18; a station
  marks its own doors at every street zoom.
- Only the middle line of a road is drawn, not every lane. The train tracks above a street fade once sidewalks show.

## Checks behind the pictures

- axe is clean on home, search, place, station, the street card and the map in words in the light theme; on home also in
  dark, night, high contrast and twice-as-large text.
- Keyboard only: home, "Look at this street", the nearest crossing, its card, Escape back to the home title.
- One primary button at most on every screen.
- A fact on a street card is a tagged value. A guess is named as one under More info; a missing value is listed once as
  "Not checked yet".

## Moving the map

Phone-sized window at 2x pixels, processor slowed four times, four straight pans per run. Median of six runs each, with
the order swapped every time, on a desktop graphics card and the unminified dev build with other work running; the whole
set was done twice and both results are given. "Without" hides every street-detail, crossing, door, tree and lamp layer.

| Zoom | Street detail | Middle frame | 95th percentile | Frames over 33 ms |
|---|---|---|---|---|
| 16 | with | 5.6 / 5.6 ms | 22 / 11 ms | 1.6 / 0.7% |
| 16 | without | 5.6 / 5.6 ms | 17 / 11 ms | 0.8 / 0.6% |
| 17 | with | 5.6 / 5.6 ms | 11 / 17 ms | 0.7 / 0.8% |
| 17 | without | 5.6 / 5.6 ms | 11 / 11 ms | 0.5 / 0.7% |
| 18 | with | 5.6 / 5.6 ms | 17 / 22 ms | 1.0 / 0.9% |
| 18 | without | 5.6 / 5.6 ms | 17 / 11 ms | 0.7 / 0.5% |

Before, zoom 17 took 11.2 ms with the detail and 5.7 without. Four lane-line layers, the tree symbols and the doors
at zoom 17 went. A real mid-range phone was not measured.

## Defaults

| Default | Why |
|---|---|
| First visit opens on real streets in Manila; later visits where the map was left (kept on this device) | A country outline answers nothing. |
| Near list starts at the middle of the map until location is allowed | Useful before any permission; the line under it says so. |
| Bus and jeepney stops, rest stops: off (rest stops on for needs that plan around sitting) | Names stay readable. |
| Light on the map: follows the sun, unless a theme or a light was picked | The chip over the map and the colours always agree. |
| Chip over the map: only for flooding, rain or night | Anything else would be noise. |
