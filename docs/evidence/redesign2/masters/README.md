# 2.5D icon masters, re-rendered from the round 2 drawings (2026-12-21)

The 19 brand masters (`src/ui/icons/masters/`) are now built from the same line drawings as the flat icon set
(`docs/design/round2/icons/work/line/icons.mjs`) by `node pipeline/brand/build-icon-masters.mjs`. The retired
drawings (`pipeline/brand/icons-def.mjs`) are gone. Look, sizes, formats and byte budgets are unchanged.

| File | What it shows |
|---|---|
| `contact-sheet-old-new.jpg` | every master in light, dark and night: the previous render on the left, the new one on the right, each at 128 px and at 48 px |
| `report-blocked-sidewalk-light-390.jpg`, `report-flooding-night-390.jpg` | the report page's hazard picture (`src/reports/HazardArt.tsx`) at 390 x 844 |
| `report-construction-light-1440.jpg`, `report-light-out-dark-1440.jpg` | the same at 1440 x 900 |
| `profiles-light-390.jpg`, `profiles-night-1440.jpg` | the profile choices. They show the flat round 2 glyphs, which the profile masters now match; no screen shows a profile master yet |

The report pages were shot on the dev server with the report API answered by a fixed sample report, one per hazard.

Tuning after the first look at the sheet: the two wave icons (mode-flood, hazard-flooding) use thinner tubes, because
a tube wider than a short wave's crest pinched into beads; the flood house and the street-light head are solid slabs,
because as inflated outlines they read as a blob and as the letter R.
