# Contributing to LANDAS

Thank you for helping people walk safely and independently. By taking part you agree to the [Code of Conduct](CODE_OF_CONDUCT.md).

## Set up

```bash
npm ci
npm run dev        # http://localhost:3100
npm run verify     # lint, types, unit tests: run before every commit
```

Browser tests: `npm run build`, then `npm run test:e2e`. Data pipeline: `npm run pipeline:test`.

## Ground rules

- Every user-facing string lives in `messages/en.json`; the linter rejects literal text in JSX.
- Screens must work at 390x844 (phone) and 1440x900 (desktop), and pass axe with no violations.
- Keep screens plain: only what the person needs now, in everyday words. Details go behind "Why?".
- Never commit secrets. Use `.env.local` (ignored) and add new variable names to `.env.example`.
- Commits are small and say why. Open a pull request against `main`; CI must pass.

## Data

Map data comes from OpenStreetMap. To improve it, edit OSM itself at openstreetmap.org; the pipeline picks it up on its next run.

## Licence

Code is AGPL-3.0-or-later. Contributions are accepted under the same licence.
