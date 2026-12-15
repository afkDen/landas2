# Map honesty with sparse data (2026-12-15)

What the map draws and what routing does when most street details are unknown. Binding for the map style
(`src/map/fit.ts`, `src/map/style.ts`), the router (`src/routing/cost.ts`) and the words (`docs/VOICE.md`).

## 1. The problem, measured

Measured from the built graph (extract 2026-12-12) over every walkable edge whose midpoint lies in each box, by
length. "Known" means an explicit tag; inferred values are counted separately. Script: a throwaway decoder over
`data/build/graph` using `src/routing/graph-format.ts`.

| Detail (share of walkable length) | Makati CBD (178 km) | Ermita (74 km) | Cubao (79 km) | Cebu City downtown (61 km) |
|---|---|---|---|---|
| Slope (incline with a value) | 0.0 % | 0.0 % | 0.0 % | 0.0 % |
| Clear width (explicit) | 0.2 % | 0.0 % | 0.3 % | 1.1 % |
| Surface, explicit / inferred | 37.5 / 30.9 % | 29.9 / 8.6 % | 19.1 / 38.2 % | 38.3 / 25.5 % |
| Smoothness | 0.4 % | 3.1 % | 0.2 % | 1.1 % |
| Lighting | 53.7 % | 41.3 % | 62.4 % | 31.3 % |
| Roads with a sidewalk tag | 35.9 % | 16.6 % | 41.7 % | 26.1 % |
| `wheelchair` tag | 4.6 % | 0.4 % | 2.8 % | 0.0 % |
| Crossings with kerb known | 31 of 670 | 0 of 156 | 0 of 104 | 0 of 92 |
| **Wheelchair today: fits / blocked / not checked** | **0.0 / 1.0 / 99.0 %** | **0.0 / 0.6 / 99.4 %** | **0.0 / 0.6 / 99.4 %** | **0.0 / 0.1 / 99.9 %** |
| Would be "likely fine" (rule in §3) | 37.6 % | 13.5 % | 39.2 % | 29.5 % |

The map's wheelchair "fits" needs a known slope and a known width. Neither is mapped anywhere in these areas, so
"fits you" can never appear, and the map is a web of "not checked yet" (UX audit P0-4). Earlier research found the
same at the tag level (docs/RESEARCH.md, Overpass 2026-12-13: `width` on at most about 110 footways per area,
`incline` common only in hilly Baguio). The router is not the problem: it already treats an unknown as a cost, not a
wall, with "Be hopeful" as the default (`src/routing/cost.ts`, `src/routing/profiles.ts`), so routes are found. The
problem is what the map and the words claim.

## 2. Options compared

| Option | What it gives | Evidence | Verdict |
|---|---|---|---|
| A. Keep three states as they are | Honest, but "fits you" never appears for wheelchair, cane or senior profiles; the map looks empty | Measured above; audit P0-4 | Rejected: hides the product's main promise |
| B. Unknown as a calm neutral ground | The ordinary street drawing means "not checked yet"; only what is known (fits, blocked, problems) is drawn on top | Recede the frame, advance the task (board pattern 11: K4, K5, K8); fuzzy uncertainty graphics lower trust (U14) | **Adopted** |
| C. A careful "likely fine" level from known details | A middle level where nothing known blocks you and the known details point the right way | Wheelmap and Google show "limited" or partial states beside yes and no (C2, P6); OSM mapping gives sidewalks and surface on a third of Manila streets (§1) | **Adopted, with strict wording and never as a pass for a hard limit** |
| D. Slope from elevation data | AccessMap derives incline from elevation data rather than tags ([AccessMap data](https://github.com/AccessMap/accessmap-data), [UW Taskar Center](https://tcat.cs.washington.edu/accessmap)); a GMU study found 1 m or finer elevation data is needed for sidewalk-level slope, coarser data differs significantly ([GMU](https://mars.gmu.edu/handle/1920/10295)). The free global Copernicus GLO-30 is 30 m, free with a DLR notice ([licence](https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/DEM/resources/license/License-COPDEM-30.pdf)) | **Adopted only to flag "may be steep"** (removes "likely fine", adds a caution). 30 m data can never claim a gentle slope |
| E. Defaults by road class (sidewalks likely on main roads) | More coverage | Already rejected in docs/graph-format.md: no ground truth, 3.7 % of Philippine roads carry any sidewalk key | Rejected |
| F. Community checks | Turns "likely" into "checked" street by street | Project Sidewalk's validated labels (C4); our audits and mapathons exist in the spec | **Adopted as the way up**: audits target "likely fine" streets on popular routes first |

## 3. The decision

### Map states (profiles that need details the data lacks: wheelchair, cane and senior, custom limits)

| State | Rule (all on the tile's own properties) | Drawn as | Words (legend and street sheet) |
|---|---|---|---|
| **Fits you** | Every detail the profile needs is known (explicit) and within limits; no known blocker | The identity colour, full weight, solid | "Fits you. Someone checked it." |
| **Likely fine** (new) | No known blocker, **and** surface is paved (explicit, or inferred from the road), **and** it is a footway, sidewalk, pedestrian street or crossing, or a road tagged with a sidewalk on either side, **and** not flagged "may be steep" | The identity colour, thinner and lighter than "Fits you", solid (no dashes); distinct by weight as well as tone | "Likely fine. Paved, with a footpath. Slope and width are not checked yet." |
| **Blocked for you** | A known detail breaks a hard limit (today's BLOCKED rules) | Barred stroke in the blocked colour | "Blocked for you: [the reason, e.g. steps]." |
| **Not checked yet** | Everything else | **Nothing extra**: the plain street of the base map | "Not checked yet. It may still be fine." |
| **Problem reported** | An open report on the street | The report symbol | As today |

For profiles whose needs the data covers (Standard; night walking uses lighting, known on a third to two thirds of
streets), the existing rules stand: "fits you" where known and within limits, plain street where not.

On a **chosen route**, parts that are not checked are drawn hollow or dashed on the route line only (matching the habi
strip on the route card). That is the only place a dash means "not checked yet", so the map as a whole stays calm.

### Words that are never used

"Accessible", "safe", "wheelchair friendly", "fits you" for anything less than checked. "Likely fine" is the strongest
claim the app makes without a check, and it always says which details are not checked.

### Routing

- Hard limits pass only on explicit known values (unchanged; docs/graph-format.md: "an inferred value is never a known
  value").
- A "likely fine" edge costs less than a plain unknown edge (proposed: half the unknown cost of a plain unknown edge),
  so routes prefer streets with footpaths and paved surfaces. It is a preference, never a pass.
- In cautious mode ("Be careful"), unknowns on safety-critical checks still block, "likely fine" included.
- Route cards say what share of the walk is checked in words only ("Most of this walk is likely fine. Slope and width
  are not checked yet."), never a percentage on the face. The habi strip behind "Why this route?" shows checked,
  likely and not-checked parts.

## 4. Consequences

| Where | Change | Owner |
|---|---|---|
| `src/map/fit.ts` | Add a `LIKELY` expression (rule above, from `kind`, `surface`, `surface_state`, `sidewalk_left`, `sidewalk_right`, `inferred`); `FIT` becomes `blocked → fits → likely → unknown`; unit tests for the expression (pure logic) | map rebuild wave |
| `src/map/style.ts` | Draw `likely` thinner and lighter than `fits`; draw nothing extra for `unknown`; dashes only on unchecked parts of a chosen route | map rebuild wave |
| `src/routing/cost.ts` | Discount the unknown cost on "likely fine" edges; tests (routing engine: costly to get wrong) | map rebuild wave |
| `docs/VOICE.md` | Add "Likely fine" with its sentence; add the never-used words above to the banned list | map rebuild wave |
| `DESIGN.md` | The reserved fifth state becomes "Likely fine" with the rule above | design system |
| Pipeline | Copernicus GLO-30 "may be steep" flag per edge (slope over the edge length above the profile's limit by a margin), stored as inferred; DLR notice on the data sources page | new pipeline task |
| Community | Audits and mapathons list "likely fine" streets on the most-planned routes first | community wave |

## 5. Sources

- Measurements: built graph, extract 2026-12-12, measured 2026-12-15 (this page, §1).
- docs/RESEARCH.md "Measured OSM coverage" (Overpass, 2026-12-13); docs/graph-format.md "Inference rules".
- Reference board IDs C2 (Wheelmap), C4 (Project Sidewalk), C5 (AccessMap), P6 (Google accessible places), U14
  (uncertainty visualisation and trust), K4/K5/K8 (receding frames).
- AccessMap data repository, https://github.com/AccessMap/accessmap-data (accessed 2026-12-15): incline estimated from
  elevation data over the path.
- Taskar Center, AccessMap, https://tcat.cs.washington.edu/accessmap (accessed 2026-12-15).
- George Mason University thesis on DEM resolution for sidewalk slope, https://mars.gmu.edu/handle/1920/10295 (accessed
  2026-12-15): 1 m or finer is needed.
- Copernicus DEM GLO-30 licence, https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/DEM/resources/license/License-COPDEM-30.pdf
  (accessed 2026-12-15): free, with a DLR source notice.
