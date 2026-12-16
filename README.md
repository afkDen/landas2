# LANDAS

LANDAS is a walking map for the Philippines. Choose the paths you can use, look up a place and review a route. Street details can be incomplete or out of date. In an emergency in the Philippines, [call 911](https://pia.gov.ph/press-release/dilg-more-families-find-hope-safety-through-unified-911/).

This is a work in progress. The interface is in English. Check the [release checklist](docs/RELEASE.md) for gaps, including the draft privacy notice and limits on live sharing.

## Run locally

Use Node.js 22 or later and npm. From a checkout of [the public repository](https://github.com/afkDen/landas2), run

```sh
npm ci
npm run dev
```

Open [localhost:3100](http://localhost:3100). Try [/safety](http://localhost:3100/safety), [/privacy](http://localhost:3100/privacy) or [/about/data](http://localhost:3100/about/data) without an account. The development server reads local map files from `data/build`. A fresh checkout has no national map. Build the files below or set `VITE_DATA_BASE_URL` in `.env.local` to a compatible published data root and restart. Never put secrets in client variables.

Account and community services need separate configuration. See [the architecture](ARCHITECTURE.md) and the variable names in `.env.example`. Keep credentials out of source control.

## Build the data

Use Python 3.12 and a local virtual environment. For tiles, use Java 25 and install the pinned Planetiler JAR and PMTiles executable in `pipeline/tools/`. The [data workflow](.github/workflows/data.yml) gives the Linux download commands, versions, SHA-256 checks, terrain inputs and build order. Allow several GB for downloads and generated files. The following commands use a POSIX shell.

1. Save the [Geofabrik Philippines extract](https://download.geofabrik.de/asia/philippines.html) as `data/raw/philippines-latest.osm.pbf`. Verify the supplied checksum.
2. For place search, save the [PSA workbook](docs/data-attribution.md#place-names) in `data/raw/psgc/`. For slope estimates, follow the [terrain instructions](docs/data-terrain.md) before building. Missing terrain leaves slopes unknown.
3. From the repository root, run

```sh
python3.12 -m venv pipeline/.venv
. pipeline/.venv/bin/activate
python -m pip install -r pipeline/requirements.txt
npm run pipeline:test
cd pipeline
python -m graph build ../data/raw/philippines-latest.osm.pbf ../data/build
python -m search build ../data/raw/philippines-latest.osm.pbf ../data/raw/psgc/PSGC-2Q-2026-Publication-Datafile.xlsx ../data/build
python -m places build ../data/raw/philippines-latest.osm.pbf ../data/build/places
cd ..
npm run pipeline:tiles
```

The graph build writes `data/build/coverage.json`. Open [/about/coverage](http://localhost:3100/about/coverage), enter Manila and expand More info. The date describes the map extract. Record the extract checksum, terrain inputs and Protomaps build date for repeat runs. Daily inputs change. Keep the [data credits](docs/data-attribution.md) with published copies.

## Check a change

- `npm run verify` runs the project checks. See [Contributing](CONTRIBUTING.md) for browser and data checks.
- `npm run build` produces the app and four static trust documents. Serve with `npm run serve:local -- --port 4173` to exercise the local data and page rewrites.
- [Design](DESIGN.md) and [scope](SPEC.md) describe the intended experience.

## Licence

Code is available under [GNU AGPL-3.0-or-later](LICENSE). Keep the source accessible to users of modified network deployments. Map data © OpenStreetMap contributors, [ODbL 1.0](https://www.openstreetmap.org/copyright). Other terms apply to [data, artwork and fonts](docs/data-attribution.md). Please follow the [Code of Conduct](CODE_OF_CONDUCT.md).
