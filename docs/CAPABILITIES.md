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

## Mascot, character sheet, logo, 2.5D icons and SVG art (art research, scouted 2026-12-13)

Need: a 2.5D sea-turtle mascot, its character sheet, a logo, and a matching soft-3D icon set (gentle gradients, one highlight, subtle shading, faint rim light, soft contact shadow, three-quarter view; calm, sleepy, rounded). Route: headless Blender renders or layered SVG, whichever looks softer. The 2.5D direction supersedes the original flat style.

### References and licences

| Skill | Source and commit | Licence | Routed to |
|---|---|---|---|
| logo-designer | neonwatty/logo-designer-skill@589b412081 | MIT | Project |
| character-design | omer-metin/skills-for-antigravity@e8dcf4e873 | Apache-2.0 | Project |
| icon-design | Jaksenc/icon-design@da41f91f2d | MIT | Project |

- `logo-designer`: SVG logo interview, concepts, side-by-side previews, PNG export at standard sizes (script uses resvg, sharp, inkscape or rsvg-convert, no network). Its question flow asks the user; use the guidance from `DESIGN.md` section 15.
- `character-design`: shape language, silhouette, the 3-read rule, sheet and expression guidance, sharp edges. Persona-style text; use the references.
- `icon-design`: draws icons to fit an app's own set, with a local sanitising SVG tool (`icon_tool.py`, no network). Young repo (created 2026-12-09), so keep the pin. It follows the Codrops icon design approach.
- `landas-soft3d-art`: the missing piece. No skill covers 2.5D soft-3D icons or Blender soft rendering without a paid image model, so this one gives the two routes (Blender, layered SVG), the exact isolated Blender command, the light and shading recipe, the sheet and logo hand-offs, and checks.

### Blender method and smoke result

Command (run from the app root, Git Bash; path has a space, Blender is not on PATH):

```
BLENDER_USER_RESOURCES="<app>/data/build/blender-profile" "C:/Program Files/Blender Foundation/Blender 5.2/blender.exe" -b --factory-startup --python-exit-code 1 -P script.py -- <args>
```

**Use direct scripted renders in an isolated process.** Keep repeatable builds in `pipeline/brand/`. Avoid dependencies on interactive sessions and connection timeouts.

### Design references and verdicts

| Reference | Real source | Verdict |
|---|---|---|
| Mascot Character Sheet | smithery.ai `mascot-character-sheet`, 1 install; page not found in a live check (Smithery proxy shut down 2026-10-31) | Rejected: not a vettable skill, no repo. |
| Sprite Forge | `tdimino/minoan-starter-kit@sprite-forge` (27 installs, MIT, 103-skill repo, 17 scripts; other same-name skills have 1 to 14 installs) | Rejected: 2D game sprite sheets through image-generation providers (keys), vet flags pipe-to-shell in its docs and `gen_image.py`. |
| IP as Logo | `s1dashu/ip-as-logo-skill@ip-as-logo` (MIT, 6.9k stars, 4.3k installs) | Rejected: a prompt workflow that requires paid image and animation services, an API key, and forbids SVG. It also wants flat 3-colour logos. |
| SVG Logo Designer (rknall) | `rknall SVG Logo Designer` (100 stars, 10.6k installs) | Rejected: no licence, last push 2025-10-20, 640-line SKILL.md. Written for generic company logos. |
| Logo Designer (neonwatty) | `neonwatty/logo-designer-skill@logo-designer` | **Installed.** MIT, clean vet, pushed 2026-11-28, SVG-only. |
| Codrops Icon Design | a Codrops showcase page for `Jaksenc/icon-design` (a skill, not an article); tympanus.net/codrops/discover/icon-design | **Installed**, with the note that it targets flat UI icons that fit an existing set; the 2.5D look comes from `landas-soft3d-art`. |

### Other candidates rejected

- Need a paid key or account: `samyost1/3dicon` (paid image and animation services via OpenRouter, ffmpeg and pip install), `mengto/skills@character-turnaround-sheet` (good method, but runs on Fil or Higgsfield image MCP with credits), `scenario-labs/*`, `picsart/*`, `freepik-company/*`, `devkindhq/ideogram-ai-toolkit`, `openai/skills@imagegen` and `hatch-pet`, and the MCP Registry mascot servers (`com.lumorig/mascots`, `ai.masko/mascot-advice`, `dev.mascotline/mascotline`: remote hosted, account needed).
- Tied to a live Blender MCP, which is excluded (never attach to a running Blender): `roble3/cc-blender-skill` skills (`blender-rendering`, `blender-lighting`, `blender-materials`, `reference-to-3d`; their `allowed-tools` call `mcp__blender__*`). Their lighting ideas are folded into `landas-soft3d-art`.
- Wrong look: `el4cteo/blender-skills@blender-stylized-npr` (hard cel bands, outlines; needs the rest of that repo's `blender-core` runner), `mengto/skills@illustration-grainy-gouache` (grainy gouache).
- Thin or unlicensed: `bergside/awesome-design-skills@claymorphism` (generic UI tokens, Montserrat and blue palette, nothing about icons or rendering), `chunkithwang/design-playful-app-icons` (no licence; its dimensional-icon rules are good but it assumes an image model; reference only), `owl-listener/designer-skills@illustration-style` and `@icon-system` (28 and 42 generic lines), `kaankiziltug/logo-design-skill` (10 MB repo, 1,462 files).

### Needs a key or account

Nothing installed does. The artwork uses local rendering tools. If the maintainer later wants generated concepts, that is the maintainer-reserved list (paid API plans).

### Sources (read 2026-12-13)

- https://skills.sh search API for each need, and the GitHub repositories named above (commits in the table)
- https://tympanus.net/codrops/discover/icon-design/ and https://github.com/Jaksenc/icon-design
- https://github.com/s1dashu/ip-as-logo-skill, https://github.com/rknall/claude-skills, https://github.com/neonwatty/logo-designer-skill
- https://github.com/tdimino/minoan-starter-kit, https://github.com/mengto/skills, https://github.com/samyost1/3dicon, https://github.com/roble3/cc-blender-skill, https://github.com/el4cteo/blender-skills
- https://registry.modelcontextprotocol.io (mascot servers)
- Blender 5.2.2 LTS run on this machine; `apps/axokey/docs/CAPABILITIES.md` line 58 for the isolated command
