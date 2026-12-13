# Capabilities — landas2

> Build tools, platform constraints and technical decisions.

Plan source: idea + SPEC.md · updated 2026-12-13 · **1 undecided**

| Need | Status | How it is covered | Owner | Limits |
|---|---|---|---|---|
| Sound and music | declined | No paid generated audio (ElevenLabs needs a paid key); voice uses device speech plus CC0 recorded clips and earcons | asset-3d-artist | Generated audio needs ELEVENLABS_API_KEY. |
| Landing page, copy and SEO | declined | not needed | marketing-growth | — |
| Photography and stock media | covered | MCP: pexels · tools: sharp | creative-director | No image generation model is wired. |
| Application UI | covered | MCP: 21st | ui-motion-engineer | — |
| Data storage | chosen | packs: db-neon · chose db-neon | architect | Drizzle has no skill; Context7 covers its docs. |
| Payments and billing | declined | Free public-good app with no payments; the brief rules out monetisation in v1.0 | fullstack-engineer | Other processors are not covered. |
| Mobile app | declined | Android build is a Capacitor shell around the PWA (research track C), not Expo/React Native; the Capacitor skill gap is scouted | platform-engineer | Store submission needs your accounts. |
| Sensitive data and compliance | covered | packs: security | security | Not a compliance certification. |
| Charts and data visualization | GAP | — | ui-motion-engineer | Scout a charting skill or rely on Context7 for the chosen library. |
| Maps and location | resolved | scouted maplibre/maplibre-agent-skills@maplibre-{pmtiles-patterns,tile-sources,source-wiring,cartography,fonts-glyphs} (commit 641f6dee01, MIT) plus postgis/postgis@postgis; Context7 /maplibre/maplibre-gl-js for API docs; routing, pyosmium and Planetiler are project code, no skill | fullstack-engineer | Scout a maps skill or MCP server; a provider key will be needed. |

## Tools in play

- `pexels` — Curated stock photos and video.
- `21st` — UI component generation and design inspiration (21st.dev).

## Undecided

- **Charts and data visualization** (charts-dataviz, GAP): nothing in Tier 1. Scout a charting skill or rely on Context7 for the chosen library.

## Notes

- Add findings the table cannot hold here (version constraints, licenses, fallbacks). This section is yours; the table above is regenerated.
