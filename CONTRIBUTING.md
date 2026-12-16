# Contributing to LANDAS

Thank you for helping people walk safely and independently. By taking part you agree to the [Code of Conduct](CODE_OF_CONDUCT.md).

## Set up

Follow the [setup and data build](README.md#build-the-data) before testing map features.

```bash
npm ci
npm run dev        # http://localhost:3100
npm run verify     # lint, types, unit tests: run before every commit
```

For browser checks, run `npm run build`, then `npm run test:e2e`. To check the public notices and city lookup, run `npm run test:e2e -- --grep "@trust"` with local coverage data. Run `npm run pipeline:test` for data changes.

## Ground rules

- Every user-facing string lives in `messages/en.json`; the linter rejects literal text in JSX.
- Screens must work at 390x844 (phone) and 1440x900 (desktop), and pass axe with no violations.
- Keep screens plain: only what the person needs now, in everyday words. Details go behind "Why?".
- Never commit secrets. Use `.env.local` (ignored) and add new variable names to `.env.example`.
- Commits are small and say why. Open a pull request against `main`; CI must pass.

## Sending a change

Describe what changed, how to reproduce the issue and what you checked. For a screen change, include phone and desktop captures and test keyboard navigation. Cover critical flows end to end. Add focused tests where mistakes are costly, such as privacy, route limits or offline storage. Use public landmarks and fictitious accounts. Keep real trip histories, faces, credentials and private reports out of issues and screenshots.

## Data

For permanent street corrections, follow [OpenStreetMap editing guidance](https://www.openstreetmap.org/help). Check the location and use permitted sources. For pipeline changes, document the source URL, date, checksum, licence and transformations in [data attribution](docs/data-attribution.md). Keep missing values distinct from zero.

## Licence

Code is AGPL-3.0-or-later. Contributions are accepted under the same licence.
