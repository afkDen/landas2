# Terrain cautions

## Data sources page

Show both lines below with the [GLO-30 licence, Article 6(b–e)](https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/DEM/resources/license/License-COPDEM-30.pdf).
The same strings ship as `sources.terrain.notice` and `sources.terrain.liability` in the tile manifest,
in the pedestrian archive attribution and under `terrain` in the graph index. Keep both notices with
derived products and pass these obligations on to redistributors. No endorsement is implied.

> produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved

> The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30

## Build inputs

Use the [AWS GLO-30 public COG layout](https://copernicus-dem-30m.s3.amazonaws.com/readme.html).
Store the original files under `copernicus/` next to the OSM extract, for example
`data/raw/copernicus/Copernicus_DSM_COG_10_N16_00_E120_00_DEM.tif` for
[Baguio](https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N16_00_E120_00_DEM/Copernicus_DSM_COG_10_N16_00_E120_00_DEM.tif).
Keep the source files private to the build. The scheduled workflow downloads four tiles for the Manila, Cebu City and
Baguio areas and verifies [pinned digests](../pipeline/terrain.sha256) before graph generation.
Coverage is partial. Other areas keep unknown slopes where measurements are missing. The local
builder uses supplied files only. Review the source, licence, format and sample heights before
updating the digests. If a download or digest fails, keep serving the previous data release. Existing graph and map commands pick it up without new arguments. To require a specific
cache, run from `pipeline/` with the same extract for both builds.

```sh
python -m graph build ../data/raw/area.osm.pbf ../data/build --dem-dir ../data/raw/copernicus
python -m maptiles build --steps pedestrian --pbf ../data/raw/area.osm.pbf --graph-dir ../data/build/graph
```

A missing default directory logs a skip and leaves slopes unknown. An empty or malformed supplied cache fails
the build. Inspect `build-stats.json` → `graph.terrain` for file count, sampled edges, missing samples and cautions.
Partial coverage is allowed. Only loaded blocks are decompressed, with a 32-block cache (128 MiB of pixels).
The reader targets Philippine tiles only, with one arc-second spacing and 3600 × 3600 samples. The north and west
edges are included. The south and east samples belong to adjacent tiles.

## Interpretation

The [profile defaults](../src/routing/profiles.ts) use 50‰ as the gentlest preference. We add a provisional
30‰ margin to reduce false alarms from surface noise. The trigger is strictly above 80‰ in either direction.
This is a screening choice, independent of the 83‰ wheelchair hard limit. Bilinearly interpolate both endpoints
and divide absolute rise by the full edge length including bends. Require at least 30 m and valid contributing
land samples at both ends (above zero and below 3,100 m in the Philippines). Skip bridges, tunnels, interiors
and recognized incline tags. An unflagged edge can still be steep. Short ramps, intervening hills and switchbacks
can be missed, and rooftops and vegetation can cause false alarms. No sidewalk grade is certified.

The graph encodes only a low-confidence warning. The build writes a local `terrain.json` beside the graph
directory with flagged way IDs and an extract SHA-256. The pedestrian step checks the digest before joining.
Planetiler clips whole ways, so every visible copy of a way with any flagged edge gets `may_be_steep=yes`.
This deliberately suppresses “Likely fine” along the whole mapped way. Routing keeps edge-level detail.
No numeric estimate, positive clearance or hard failure is derived from the surface data.

## Reproduction and evidence

The offline test uses rounded samples from the linked Baguio COG, full-resolution block 10 (zero-based,
byte range 23814387–26538266 on 2026-12-16). Local row 76, columns 112 and 117 give 1483.328 and 1454.397 m.
Near Burnham Park, row 69, columns 91 and 95 give 1438.079 and 1436.579 m. The test repacks the small sample
as a compressed TIFF block. The [test lines](../pipeline/tests/fixtures/baguio.opl) are synthetic, with real
sample coordinates. These are screening examples, not surveyed streets.

The original block was also checked through an OSM PBF, the graph builder, Planetiler and PMTiles verification.
An isolated Chromium map used the resulting archive and the app’s wheelchair fit filters. The brown line is
unknown and the green line is likely based on the synthetic paving and footway tags alone. See the
[phone](../pipeline/tests/evidence/terrain-phone.png) and [desktop](../pipeline/tests/evidence/terrain-desktop.png)
captures. These demonstrate the data integration in a test map, separate from the full application.
