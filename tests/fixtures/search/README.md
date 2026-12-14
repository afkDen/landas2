# Search test fixture

A small cut of the national search build, for unit and end-to-end tests: the national gazetteer
(`gazetteer.json.gz`, its shard list narrowed) and the six z13 shards that meet the box
120.975, 14.555 – 121.000, 14.605 (Ermita, Malate, Paco, Quiapo, Sampaloc, Santa Cruz in Manila).
`normalize-cases.json` holds the accent and ñ cases shared by the Python and TypeScript tests.

Regenerate after a national build: `cd pipeline && .venv/Scripts/python.exe -m search fixture`.

## Sources and licences

- Place names and positions: © OpenStreetMap contributors, Open Database License (ODbL) 1.0,
  https://www.openstreetmap.org/copyright — from the Geofabrik `philippines-latest.osm.pbf`
  extract of 2026-12-12. This fixture is a derived database and stays under ODbL.
- Barangays, cities, municipalities, provinces and regions: Philippine Standard Geographic Code,
  2nd quarter 2026 publication (30 June 2026), Philippine Statistics Authority. Source: PSA.
- Station names, landmark aliases and Filipino place words: hand-curated in
  `pipeline/search/aliases.json` and `pipeline/search/kinds.py`.
