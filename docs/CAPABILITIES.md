# Capabilities — landas2

> Build tools, platform constraints and technical decisions.

## Product constraints

Voice uses device speech, CC0 clips and earcons. No paid generated audio, payments or monetisation. Use Pexels and sharp for stock images, Neon for storage and Capacitor for Android if required. Publishing requires store accounts. Security checks do not certify compliance.

### Need-to-tool map

| Need | Made by | Specialist |
|---|---|---|
| Map rendering, styles, layers, a11y-friendly cartography | `maplibre-cartography`, `maplibre-source-wiring`, `maplibre-fonts-glyphs`; docs via Context7 `/maplibre/maplibre-gl-js` | Project |
| Tiles: PMTiles on GitHub Pages, Protomaps basemap, own Planetiler pedestrian layer | `maplibre-pmtiles-patterns`, `maplibre-tile-sources`; Planetiler CLI and `pmtiles` CLI are project tools, not skills | Project |
| OSM data pipeline (pyosmium, Planetiler, local PBF) | Project code in `pipeline/`; no vetted skill exists. Context7 for pyosmium and Planetiler docs. OSM tagging reference is the OSM wiki (accessibility tags: `wheelchair`, `kerb`, `tactile_paving`, `incline`, `surface`, `lit`) | Project |
| Routing (A* in a Web Worker, accessibility cost model) | Project code. `property-based-testing` for route invariants, `test-driven-development`, `performance` | Project |
| Search / geocoding | Local index built from the PBF, no external geocoder. `api-and-interface-design` | Project |
| Offline and PWA (vite-plugin-pwa injectManifest, Workbox) | `best-practices`, `core-web-vitals`, `performance-optimization`; Context7 for Workbox and vite-plugin-pwa. A PWA skill was not installed: candidates were generic and overlap `best-practices` | Project |
| Voice guidance | Web Speech API plus CC0 recorded clips and earcons (generated audio declined) | Project |
| Android shell, background geolocation | `capacitor-best-practices` (cap-go, pinned); Context7 for `@capacitor/*` and the chosen background-geolocation plugin | platform-engineer |
| Auth with passkeys | `security-and-hardening`, `api-and-interface-design`; Context7 `/masterkale/simplewebauthn` | Project |
| Web Push (VAPID) | Context7 for `web-push`; `security-and-hardening` | Project |
| Photo blur (MediaPipe face detection, on device) | Context7 for MediaPipe Tasks Vision; `sharp` tool for pipeline images | Project |
| Database (Neon Postgres, PostGIS, Drizzle) | `neon-postgres`, `postgis` (pinned, GPL-2.0, read as reference only), Context7 for Drizzle | Project |
| LGU console: heatmaps | MapLibre heatmap layer (`maplibre-cartography`, Context7) | Project |
| LGU console: small charts | Hand-written inline SVG plus an HTML table equivalent; no chart library | Project |
| Testing | `webapp-testing`, `playwright-cli`, `browser-testing-with-devtools`, Playwright MCP, `test-driven-development` | Project |
| Accessibility and screen readers | `accessibility-engineering`, `accessibility`, `web-design-guidelines`; axe through Playwright (`@axe-core/playwright`); manual TalkBack and NVDA checks logged as evidence | Project |
| i18n (English message files, Paraglide JS; more locales later) | Context7 `/generaltranslation/paraglide-js`; no skill installed (candidates under 75 installs) | Project |
| Deploy | `deploy-to-vercel`, `ci-cd-and-automation`; GitHub Pages for static data | devops |
| Design and UI | 21st MCP (`find`, `check`), `frontend-design`, `design-taste-frontend`, `impeccable`, `shadcn`; Pexels MCP for imagery (credit as required) | Project |
| Security review | `security`-pack skills (`semgrep`, `codeql`, `sharp-edges`, `differential-review`) | security |

### References and licences

| Skill | Source and commit | Licence |
|---|---|---|
| maplibre-pmtiles-patterns | [MapLibre reference](https://github.com/maplibre/maplibre-agent-skills/tree/641f6dee01) | MIT |
| maplibre-tile-sources | [MapLibre reference](https://github.com/maplibre/maplibre-agent-skills/tree/641f6dee01) | MIT |
| maplibre-source-wiring | [MapLibre reference](https://github.com/maplibre/maplibre-agent-skills/tree/641f6dee01) | MIT |
| maplibre-cartography | [MapLibre reference](https://github.com/maplibre/maplibre-agent-skills/tree/641f6dee01) | MIT |
| maplibre-fonts-glyphs | [MapLibre reference](https://github.com/maplibre/maplibre-agent-skills/tree/641f6dee01) | MIT |
| capacitor-best-practices | cap-go/capgo-skills@425277d1cb | MIT |
| postgis | postgis/postgis@6b05b0bab9 | GPL-2.0 (reference only; do not copy its code into the app) |

### Accepted limits and fallbacks

- **Charts and data visualization.** No vetted charting skill exists (skills.sh candidates have 1 to 65 installs, GitHub candidates are unlicensed or one-star). Fallback: MapLibre heatmap layer for spatial density, and a handful of hand-written accessible inline SVG charts, each with a visible data table and text summary. No chart library, which keeps the bundle small on mid-range Android.
- **OSM data processing, routing, geocoding.** No skill fits (the closest, `jaakla/openmapstack-skills@open-map-stack`, is a heavy GIS-project framework with its own CLI and contract, 71 files, and conflicts with our pipeline). Fallback: document the pipeline directly, plus Context7 docs.
- **Paraglide, Workbox, WebAuthn, Web Push, Drizzle.** No vetted skill; Context7 supplies current docs (library ids above). Fallback only if Context7 is down: official docs by web fetch.

### Rejected, with reason (one line each)

- `jaakla/openmapstack-skills@open-map-stack` and `@open-gis`: GIS-analysis project framework, 973 KB, 15 scripts, forces its own reproducible-project contract.
- `maplibre-mcp` (npm, MCP Registry): renders and checks styles, needs a headless browser; the Playwright MCP already covers it. Not added.
- OSM and Overpass MCP servers: not wanted (Overpass bans this IP; the local PBF is the source).
- `capawesome-team/skills@capacitor-app-development`: flags for machine-wide installs and destructive commands in references; `capacitor-best-practices` covers the need cleanly.
- `maplibre-mapbox-migration`, `maplibre-v6-migration`, `maplibre-terrain-rendering`, `maplibre-sprites-icons`, `maplibre-running-evals`, `maplibre-skill-authoring`, `maplibre-native-gl-js-parity`: not needed now (sprites-icons can be added when custom map icons are built).
- PWA skills (`alinaqi/maggy@pwa-development`, `jwynia`, `orchestkit`), passkey and push skills (`WebAuthn guide`, `secondsky@push-notification-setup`): small or generic and overlap installed skills; Context7 is more current.
- Charts: `phazurlabs/sumi@data-visualization-mastery`, `tickloopai`, `marvinrichter/clarc`, `callahkate/data-viz-best-practices`: low adoption, generic palettes, and a chart library is not planned.
- ElevenLabs audio, Stripe, Expo packs: declined needs.

### Sources (read 2026-12-13)

- https://github.com/maplibre/maplibre-agent-skills and https://skills.sh/maplibre/maplibre-agent-skills
- https://github.com/cap-go/capgo-skills and https://skills.sh/cap-go/capgo-skills/capacitor-best-practices
- https://github.com/postgis/postgis (skill `postgis`)
- https://github.com/jaakla/openmapstack-skills (rejected)
- https://registry.modelcontextprotocol.io (io.github.birkskyum/maplibre-mcp 0.6.0, rejected)
- Context7 library ids resolved: `/maplibre/maplibre-gl-js`, `/generaltranslation/paraglide-js`, `/masterkale/simplewebauthn`

## Plain language, UX writing and voice prompts (language review, scouted 2026-12-13)

Need: every user-facing sentence and voice prompt is calm, plain English at a low reading level (Standing Rule 11, non-negotiable #7). Before this, the app had design skills but no writing skill.

### References and licences

| Skill | Source and commit | Licence | Routed to |
|---|---|---|---|
| ux-copy | [UX copy reference](https://github.com/anthropics/knowledge-work-plugins/tree/ac1fedc80c) | Apache-2.0 | Project |
| plain-language-design | owl-listener/inclusive-design-skills@6e0740f04b | MIT | Project |

- `ux-copy`: patterns for buttons, errors, empty states, confirmations. Ignore its "alternatives table" output and "celebratory" tone; `landas-plain-copy` overrides.
- `plain-language-design`: 5-second, jargon, action, passive-voice and length tests, grade 4 to 6 for labels and errors.
- `landas-plain-copy`: the app rules (banned terms, numbers, "Why?" detail, English-only with brand-name glosses) plus voice prompt rules (3 to 10 words, one action, write for the ear, earcons as cues never the only channel) and a QA checklist. Written because no skill covers voice-guidance wording. Not yet tested on two real tasks; refine after the first screens ship.

### Rejected

- `docwriter-org/plain-writing-skill@plain-writing` (clean vet): made for documents; tells the writer to prefer long sentences and ban short ones, the opposite of what low-reading-level UI needs. Installed, read, removed.
- `owl-listener/.../readable-content`: overlaps plain-language-design; long-form oriented. Installed, read, removed.
- `content-designer/ux-writing-skill@ux-writing`: 18 MB repo copy, a script, machine-wide install flagged in docs.
- `mgifford/accessibility-skills@plain-language`: AGPL-3.0 (copyleft); reference only, not installed.
- `surendranb/writing-skills@plain-language`: general writing frameworks, 70 stars; adds nothing over the above.
- Marketing pack `copywriting` / `copy-editing`: conversion copy, the pack was dropped for good reason.
- `pbakaus/impeccable@clarify`: impeccable is already installed.
- MCP Registry: only paid "AI humanizer" and detector-evasion services; none fit. No MCP added.

### Sources (read 2026-12-13)

- https://digital.gov/guides/plain-language (plainlanguage.gov guidelines)
- https://www.gov.uk/guidance/content-design/writing-for-gov-uk
- https://www.w3.org/TR/coga-usable/ (WAI COGA, Making Content Usable)
- https://www.w3.org/TR/WCAG22/ (3.1.3, 3.1.5)
- https://developers.google.com/assistant/conversation-design/welcome (voice prompts)
- https://skills.sh and https://github.com/anthropics/knowledge-work-plugins, https://github.com/owl-listener/inclusive-design-skills
