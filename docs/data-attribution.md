# LANDAS data and reuse

The [code licence](../LICENSE) covers application code. Keep each data source's attribution with its outputs. The app shows credits at `/about/data`.

## Streets and boundaries

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [Open Database Licence 1.0](https://opendatacommons.org/licenses/odbl/1-0/). [Geofabrik](https://download.geofabrik.de/asia/philippines.html) supplies the extract. Walking routes, street coverage, local search, stops and pedestrian tiles use this database. Retain attribution and share qualifying derivative databases under ODbL. The base map is a Philippines cut of [Protomaps](https://protomaps.com/) daily tiles. Preserve the archive's attribution and ODbL notice.

[Coverage](../pipeline/graph/coverage.py) uses OpenStreetMap borders. The group number distinguishes Metro Manila, other cities tagged as highly urbanized, and remaining areas. The checked share averages knowledge of paths or sidewalks, surface and lighting by walkable length. Sidewalk details use road length, lighting uses walkable length and crossing type uses mapped crossings. A known absence counts as information. Missing denominators have no percentage. Extract dates do not confirm a field visit.

[HDX COD-AB Philippines](https://data.humdata.org/dataset/cod-ab-phl) is a separate boundary reference. Credit OCHA, NAMRIA and PSA under CC BY-IGO for that geometry. Check the dataset terms before using it. The coverage pipeline does not import these shapes.

## Place names

The Philippine Statistics Authority (PSA) supplies the [Philippine Standard Geographic Code](https://psa.gov.ph/classification/psgc). The workbook requires acknowledgement of PSA. Search uses the [archived second-quarter 2026 workbook](https://web.archive.org/web/20260904120257id_/https://psa.gov.ph/system/files/scd/PSGC-2Q-2026-Publication-Datafile.xlsx), SHA-256 `31892bc2bdde3ea0682562d9412b5bab4d45a0be5e5a5b4f6c9d7714b94bca5d`. Keep this credit separate from the terms on boundary geometry.

[Station references](../data/stations/curated.json) list publishers, links and dates for each line and accessibility claim. Operator notices and reporting remain with their publishers. Check each source before redistributing text or images.

## Floods and weather

- [Project NOAH](https://noah.up.edu.ph/) and contributors, UP NOAH Center and PAGASA flood modelling. LANDAS converts selected flood hazard layers to tiles. See the [pinned mirror and licence](https://huggingface.co/datasets/bettergovph/project-noah-hazard-maps/tree/3820095a7e40b6bc852390d43a8c6d368d6fe081) and [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). These layers show susceptibility. They cannot confirm current water levels.
- Weather data by [Open-Meteo](https://open-meteo.com/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). LANDAS interprets area forecasts as rain conditions. [API conditions](https://open-meteo.com/en/terms) apply separately.

## Elevation

Keep both [Copernicus GLO-30 notices and licence](data-terrain.md) with derived products. Pass these requirements to redistributors. Slope estimates cover only areas with supplied tiles.

## Artwork and fonts

[LANDAS pawikan mascot and logo](ASSETS.md) by the LANDAS project and original documentation use [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Credit the project and note changes. [Atkinson Hyperlegible Next](../public/fonts/OFL.txt) and [Fraunces](../public/fonts/OFL-Fraunces.txt) use the SIL Open Font Licence 1.1.

## Public notices

The privacy draft links to the [National Privacy Commission](https://privacy.gov.ph/data-subject-rights/). Before release, identify the controller and privacy contact, document the basis and retention period for each use and review the notice against [RA 10173, section 16](https://privacy.gov.ph/data-privacy-act/). The emergency link follows the [Philippine government's Unified 911 guidance](https://pia.gov.ph/press-release/dilg-more-families-find-hope-safety-through-unified-911/).
