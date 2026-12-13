# landas2

LANDAS v2: an open-source, web-based (desktop and mobile, installable PWA on Android) full redo of a context-aware pedestrian navigation, accessibility mapping and civic feedback platform for the Philippines (nationwide base, Metro Manila deep). Real interactive vector map and real OpenStreetMap pedestrian network, mobility profiles with hard-filter routing, offline eyes-free bilingual English/Filipino voice and haptic guidance, two-tier hazard reporting, night and rain/flood routing, Hatid safe-walk sharing, station accessibility pages, mapathons, and a privacy-safe LGU/PDAO accessibility dashboard.

## Run it

Requires Node 22+ and Python 3.12+ (for the data pipeline only).

```bash
cp .env.example .env.local   # then fill in values
npm ci
npm run dev                  # http://localhost:3100 (set PORT to change)
```

| Command | What it does |
|---|---|
| `npm run verify` | lint, type check, unit tests (fast) |
| `npm run build` / `npm run preview` | production build and local preview |
| `npm run test:e2e -- --grep @smoke` | browser tests at phone and desktop size (build first; first time: `npx playwright install chromium`) |
| `npm run pipeline:test` | data pipeline tests; creates `pipeline/.venv` from `pipeline/requirements.txt` if needed |
| `npm run lhci` | Lighthouse CI against `lighthouserc.json` |

The community backend (`api/`, `server/`, `db/`) is optional: map, routing, search and guidance run in the browser.

## Licence and data

Code: [GNU AGPL-3.0-or-later](LICENSE). Map data: (c) OpenStreetMap contributors, available under the
[Open Database Licence (ODbL) 1.0](https://www.openstreetmap.org/copyright). Derived data published by this project stays under ODbL.
See [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md).

## Documents

- `SPEC.md` — what it does · `DESIGN.md` — look and motion · `ARCHITECTURE.md` — how it is built
