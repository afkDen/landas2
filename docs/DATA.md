# Map data: layers and properties

What the map archives carry, for the people building the map style, the inspect card and the offline packs. The
reference is code: `pipeline/maptiles/props.py` (what each OSM tag becomes) and `pipeline/maptiles/profile.py`, which
generates the Planetiler profiles `pedestrian.yml` and `buildings.yml`. Their fixtures (`pedestrian.spec.yml`,
`buildings.spec.yml`) are generated from `props.py` and run through `planetiler verify` in `npm run pipeline:test`, so
this page, the tiles and the tests describe the same thing. The routing graph has its own format
(`docs/graph-format.md`); the pedestrian layer reads accessibility tags with the graph's rules (`pipeline/graph/attrs.py`).

## The honesty rule

**An absent property means unknown.** Nothing is defaulted, guessed or filled from the road class. A value is written
only when an explicit OSM tag parses; a tag that does not parse is left out, as if it were missing. The few values that
are estimates are named in an `inferred` property (comma-separated property names) and must never be shown as fact
(`docs/design/data-honesty.md`, DIRECTION §6.5: "Probably …" behind More info, or nothing).

Eleven accessibility attributes also have a state, `<attr>_state` = `ok` or `bad`, from explicit values only and
against the default limits (`bp344_2024`: slope 1:20, clear width 1.50 m): `incline`, `width`, `kerb`, `steps`,
`surface`, `crossing`, `tactile`, `lit`, `covered`, `sidewalk`, `elevator`. No state means not checked.

## Archives and zooms

| Archive | Zooms | Layers | Notes |
|---|---|---|---|
| `basemap.pmtiles` | 0–14 | Protomaps basemap v4 layers | z14 `buildings` replaced by our footprints (below) |
| `pedestrian.pmtiles` | 14–16 | `ways`, `areas`, `points`, `street`, `road_areas` | street detail only in z16 tiles |
| `flood.pmtiles` | 13–14 | `flood_5yr`, `flood_25yr`, `flood_100yr` | Project NOAH hazard (`docs/data-attribution.md`) |

z16 is the street view. The map overzooms it for z17 and beyond, so a style layer can use z16 data up to z22.
Properties marked **z16** below are written only in the z16 tiles: a layer that needs them must have `minzoom` ≥ 16.
z12–13 are not built (no layer reads them; see `docs/DECISIONS.md`, 2026-12-20). The map style's source should say
`minzoom: 14, maxzoom: 16` for this archive (MapLibre requests tiles up to the source's `maxzoom` and overzooms after).

## `ways` (lines): every walkable way

Footways, sidewalks, crossings, paths, steps, corridors, elevators, platforms and the roads people walk along.
Motorways, `foot=no`, private ways and `foot=use_sidepath` roads are left out.

| Property | Values | Meaning |
|---|---|---|
| `kind` | `footway`, `sidewalk`, `crossing`, `path`, `pedestrian`, `steps`, `corridor`, `elevator`, `platform`, `cycleway`, road classes (`living_street`, `residential`, `service`, `track`, `unclassified`, `tertiary`, `secondary`, `primary`, `trunk`, `motorway`), `other` | what the way is (`_link` roads take their class) |
| `name` | text, NFC | the way's own `name` |
| `incline`, `incline_state` | per mille (int), or `up` / `down` / `yes` | slope along the way; state only for numeric values |
| `width`, `width_state` | cm (int) | clear width of the walkway; on roads the **sidewalk** width, never the carriageway; from `est_width` it is listed in `inferred` and has no state |
| `kerb`, `kerb_state`, `kerb_mm` | `flush` / `lowered` / `rolled` / `raised`; mm | kerb type and height |
| `crossing`, `crossing_state` | `unmarked` / `marked` / `traffic_signals` / `prohibited` | crossing type (crossing ways only) |
| `crossing_island`, `tactile`, `tactile_state` | yes / no; yes / no / partial | refuge island; tactile paving |
| `wheelchair`, `access` | yes / limited / no; permissive / restricted / no | as tagged (`access` absent = public) |
| `steps`, `steps_state`, `step_count` | `yes`, `bad`; int | on steps only |
| `surface`, `surface_state`, `smoothness` | `paved`, `paved_rough`, `compacted`, `unpaved`, `wood_metal`, `other`; OSM smoothness words | on roads with a sidewalk, the sidewalk surface, else the road surface listed in `inferred` |
| `lit`, `lit_state`, `covered`, `covered_state` | yes / no / limited; yes / no / partial | lighting; roof or cover (corridors, tunnels, indoor: `covered=yes` listed in `inferred`) |
| `sidewalk_left`, `sidewalk_right`, `sidewalk_state` | `yes` / `no` / `separate` / `some_side` | roads only; `separate` = drawn as its own way; `some_side` = `sidewalk=yes`, side not given |
| `elevator`, `elevator_state`, `ramp`, `handrail`, `structure` | yes; ok/bad; yes/no; yes/no; `bridge` / `tunnel` / `indoor` | |
| `inferred` | e.g. `surface,road_width` | properties on this feature whose value is an estimate: `surface`, `width`, `covered`, `road_width` |
| `may_be_steep` | `yes` | a terrain caution from 30 m elevation data (never a slope value or state) |
| **z16** `lanes`, `lanes_forward`, `lanes_backward` | int 1–20 | roads: number of traffic lanes (total, each direction). `lanes=2;3` and other non-integers stay absent |
| **z16** `turn_lanes`, `turn_lanes_forward`, `turn_lanes_backward` | OSM `turn:lanes` text, lower case, e.g. `left|through;right` | roads: lane arrows from left to right, `|` between lanes, `;` between arrows of one lane, empty or `none` = no arrow |
| **z16** `road_width` | cm (int) | roads: carriageway width from `width`; from `est_width` it is listed in `inferred` |
| **z16** `road_surface` | surface classes as above | roads: the carriageway's own `surface` (the `surface` property above can be the sidewalk's) |
| **z16** `maxspeed` | km/h (int, 1–200) | roads: numeric `maxspeed` (`mph` converted). Zone codes (`PH:urban`), `none`, `walk` stay absent: the legal limit behind a code is not in the tag |
| **z16** `oneway` | `yes` / `-1` / `no` / `reversible` / `alternating` | roads: as tagged (`-1` = against the way's direction); `junction=roundabout` or `circular` without `oneway` is `yes` by definition |
| **z16** `sidewalk_left_surface`, `sidewalk_right_surface` | surface classes | roads: per-side sidewalk surface |
| **z16** `sidewalk_left_width`, `sidewalk_right_width` | cm (int) | roads: per-side sidewalk width |
| **z16** `sidewalk_left_smoothness`, `sidewalk_right_smoothness` | smoothness words | roads: per-side smoothness |
| **z16** `sidewalk_left_kerb`, `sidewalk_right_kerb` | `flush` / `lowered` / `rolled` / `raised` | roads: per-side kerb between sidewalk and carriageway |
| **z16** `crossing_markings` | `zebra`, `lines`, `ladder`, `dashes`, `dots`, `surface`, `pictograms`, `yes`, `no`, paired / skewed / bicolour / double / staggered variants, or several joined by `;` | crossings: the stripe style (`yes` = marked, style not given). Other values stay absent |
| **z16** `crossing_signals` | `yes` / `no` / `separate` | crossings: pedestrian lights (`separate` = mapped on their own node) |
| **z16** `button`, `audible`, `vibration`, `countdown` | yes / no | crossings: push button to cross (`button_operated=only` counts as yes), sound when it is safe to cross, vibrating button, countdown display |
| **z16** `street_name` | text | sidewalks: the road this sidewalk belongs to, from `is_sidepath:of:name` only |

Per-side rule: a side's own key (`sidewalk:left:surface`) always counts. `sidewalk:both:*` and `sidewalk:*` count only
for a side whose sidewalk is known to be there; with `sidewalk=yes` the side is not known, so those values stay on the
combined `surface` / `width` and no per-side value is written.

## `areas` (polygons, z14+)

Pedestrian squares and footway areas: `kind=area`, `name`, `surface`, `lit`, `wheelchair` (as on ways).

## `points` (nodes, z14+): routing-relevant points

| Property | Meaning |
|---|---|
| `kind` | `crossing`, `kerb`, `elevator`, `barrier`, `other` (tactile paving only) |
| `crossing`, `crossing_state`, `crossing_island`, `kerb`, `kerb_state`, `kerb_mm`, `tactile`, `tactile_state`, `wheelchair`, `access`, `elevator`, `elevator_state` | as on ways |
| `width` | barriers: clear width in cm (`maxwidth:physical`, else `width`) |
| `barrier` | `kerb`, `gate`, `bollard`, `turnstile`, `stile`, `cycle_barrier`, `other` |
| `audible` | yes / no: sound at a signalled crossing |
| **z16** `crossing_markings`, `crossing_signals`, `button`, `vibration`, `countdown` | crossing nodes, as on crossing ways |

Entrances are in `street`, not here (an entrance that is also a barrier, such as a gate, is in both).

## `street` (z16 only): what stands on the street

Points, except tree rows (lines; filter with `['==', ['geometry-type'], 'LineString']`). Benches, shelters and picnic
tables mapped as areas become one point on their surface.

| `kind` | Properties | From |
|---|---|---|
| `street_lamp` | — | `highway=street_lamp` (lamp positions; lit streets are `lit` on ways) |
| `traffic_signals` | `button`, `audible`, `vibration`, `countdown` | `highway=traffic_signals` (junction lights; crossing nodes are in `points`) |
| `entrance` | `entrance` (OSM value: `main`, `yes`, `service`, `staircase`, …), `wheelchair` (yes / limited / no), `door` (`hinged`, `sliding`, `revolving`, `no`, …), `automatic_door` (`yes`, `no`, `motion`, `button`, `continuous`, `slowdown_button`, `floor`, `infrared`, `sensor`), `level` (e.g. `0`, `-1;0`), `name`, `ref` | `entrance=*` except `no` |
| `bench` | `backrest` (yes / no), `covered` | `amenity=bench` |
| `shelter` | `shelter_type` (`public_transport`, `weather_shelter`, `picnic_shelter`, …) | `amenity=shelter` |
| `picnic_table` | `covered` | `leisure=picnic_table` |
| `tree` | — | `natural=tree` |
| `tree_row` (line) | — | `natural=tree_row` |

The router's inferred "no wheelchair" on staircase entrances is not written here: the map shows only what is tagged.

## `road_areas` (polygons, z16 only)

`area:highway=*` outlines (except `no`): `kind` = the value (`primary`, `residential`, `footway`, `traffic_island`,
`emergency`, …; anything that is not a plain word is `other`) and `surface` (classes as above).

## `basemap.pmtiles` › `buildings` at z14

Our footprints replace the Protomaps ones at z14 (`buildings.yml`; the map overzooms z14 for every closer view). Lower
zooms keep Protomaps' own buildings and heights.

| Property | Meaning |
|---|---|
| `kind` | `building` |
| `height` | whole metres: `height` when it is a plain number of metres (`12`, `45 m`); else `building:levels` × 3 m |
| `min_height` | whole metres: `min_height`, else `building:min_level` × 3 m |
| `inferred` | `height` and/or `min_height` when they come from levels |

Heights in feet or with other units stay absent. A building without either tag has no height: the 3D view picks its own
default for those and should not present it as measured.

## How much of this exists today

Counted in the extract of 2026-12-12 (Metro Manila box / Cebu City box). Most street detail is sparse; the map draws
nothing where the data is silent.

| Tag | Metro Manila | Cebu City |
|---|---|---|
| road ways (`lanes` / `maxspeed` / `oneway` / `surface` / `width` / `turn:lanes`) | 187,412 (50,726 / 20,464 / 34,737 / 56,000 / 4,947 / 2,610) | 22,793 (4,159 / 2,136 / 3,299 / 12,203 / 46 / 117) |
| per-side sidewalk detail (`sidewalk:*:surface`) | 135 | 0 |
| `sidewalk:*:width`, `:smoothness`, `:kerb` | 0 | 0 |
| crossing nodes / with `crossing:markings` / `button_operated` / `traffic_signals:sound` / `:vibration` / `:countdown` | 12,056 / 5,560 / 2,605 / 349 / 333 / 61 | 1,451 / 454 / 50 / 43 / 32 / 1 |
| `highway=traffic_signals` nodes | 1,941 | 181 |
| `highway=street_lamp` | 2,643 | 12 |
| entrances (with `wheelchair` / `door` / `level` / `automatic_door`) | 3,630 (718 / 456 / 533 / 45) | 112 (13 / 9 / 10 / 0) |
| trees / tree rows | 23,774 / 864 | 7,276 / 499 |
| benches / shelters / picnic tables (nodes + areas) | 941 / 501 / 70 | 33 / 29 / 16 |
| `area:highway` polygons | 39 | 2 |
| buildings / with `height` / with only `building:levels` | 1,703,701 / 3,079 / 28,945 | 50,536 / 272 / 964 |
| sidewalk ways / with `name` / with `is_sidepath:of:name` / in `street` relations | 2,757 / 22 / 0 / 0 | 301 / 0 / 0 / 0 |

## Build waves

The pipeline builds in this order (`.github/workflows/data.yml`, weekly and on demand): routing graph → places → search
→ map tiles (`npm run pipeline:tiles`: basemap with z14 footprints, pedestrian, flood, area packs, manifest) →
`scripts/publish-site.mjs` (budgets, SHA-256, split parts, `latest.json`) → GitHub Pages. To change the pedestrian or
building tiles: edit `props.py` (the contract) and `profile.py` (the CEL that implements it), add cases to `cases.py`,
run `python -m maptiles profile` from `pipeline/`, then `npm run pipeline:test` (unit tests plus `planetiler verify`
of both profiles).
