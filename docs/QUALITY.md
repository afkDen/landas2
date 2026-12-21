# Quality gates

Measured on 21 December 2026 for commit `f4c1572`, mostly from [CI run 50817762404](https://github.com/afkDen/landas2/actions/runs/50817762404) on pull request 5.

| Gate | Measured | Shown by |
|---|---|---|
| Lint, types and unit tests | Pass. 867 tests passed, 90 skipped because CI has no database | `npm run verify`, CI run |
| Data pipeline tests | Pass. 195 passed, 4 skipped | `npm run pipeline:test`, CI run |
| Browser tests in CI | Pass. 8 of 8, which is 4 smoke tests at phone and desktop size | `npm run test:e2e -- --grep @smoke`, CI run |
| Full browser suite | Not run in CI and not run for this review | `npm run test:e2e` |
| API functions load, page security policy, design rules | Pass | `scripts/check-functions.mjs`, `scripts/check-csp.mjs` and the design check in the CI run |
| Lighthouse performance, at least 90 | Pass on the home page, 3 runs. CI does not keep the score | `npm run lhci`, Lighthouse job in the CI run |
| Lighthouse accessibility, at least 95 | Pass on the home page | Same job |
| Lighthouse best practices, at least 95 | Pass on the home page | Same job |
| Lighthouse SEO, at least 90 | Pass on the home page | Same job |
| axe on the main screens | No findings on 15 screens, two themes and two sizes. Recorded earlier, not repeated here | [Walkthrough](walkthroughs/redesign2/README.md#accessibility) |
| Live API | 6 of 6 checks passed | `node scripts/smoke-api.mjs https://landas2.vercel.app` |
| Live site | 6 of 6 checks passed, no page errors | `node scripts/smoke-prod.mjs https://landas2.vercel.app` |
| Daily live check | The last 4 scheduled runs passed | `gh run list --workflow smoke.yml` |
| Published map data | Pass. Source data from 19 December 2026 | `node scripts/data-check.mjs --url https://afkden.github.io/landas2/` |
| Weekly data build | Fail. The 20 December run could not reach the source server. An earlier run that day published the data, then failed on one part that answered 503 | Runs [50689032516](https://github.com/afkDen/landas2/actions/runs/50689032516) and [50664930968](https://github.com/afkDen/landas2/actions/runs/50664930968) |
| Android build and screen-off test | Pass. 5 of 5 on an Android 14 emulator | [Run 50817762378](https://github.com/afkDen/landas2/actions/runs/50817762378) |
| Android app on the release page | Signed, 12.8 MB, built from `4dc3109` | `gh release view android-latest`, [run 50798028549](https://github.com/afkDen/landas2/actions/runs/50798028549) |
| Hatid sweep every 5 minutes | Fail. Gaps of 2 h 44 min to 6 h 12 min | `gh run list --workflow hatid-sweep.yml` |

## Speed in more detail

The [speed notes](evidence/redesign2/speed/README.md) record Lighthouse scores of 99, 100, 96 and 91 for performance, accessibility, best practices and SEO on a development computer. The largest picture appeared at 2.04 s. On a phone slowed four times over a slow connection, the home screen was complete at about 2 s and the live map settled at about 9.7 s. The target for a usable map is under 5 s.

Repeat visits were last measured before the redesign, at about 0.25 s to a usable home screen and 2.1 s to a settled map ([report](evidence/m4-perf/report.md)). The target is under 2 s.

## What these gates cannot show

- The Android emulator test hands positions and sentences to the native service. It does not open the app's screens or prove that the page keeps working with the screen off.
- The design and axe checks do not replace a person using TalkBack or NVDA.
- Lighthouse looks at the home page only.
- The skipped database tests cover accounts, reports, Hatid, backup, the console, deletion and access rights.
