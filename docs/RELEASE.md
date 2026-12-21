# Release status

Updated on 21 December 2026, after pull requests 6, 7 and 8. The full review behind it read commit `f4c1572`.

The review found three problems that had to go before 1.0. All three are fixed and tested, and [REVIEW.md](REVIEW.md) says how. What is left needs a real phone, a real city office, or the owner's decision.

Of the 30 criteria in [SPEC.md](../SPEC.md), 18 are met and 12 are partly met.

## What is in it

- A vector map of the Philippines with walking detail, search, and walking routes for five kinds of needs.
- Turn by turn directions with voice, sounds, vibration and a pocket view, in English and Filipino.
- Area downloads. A walk, a new way and arrival work with no signal.
- Night, rain and flood modes, station pages, rest stops and transit stops.
- Reports with photos, answers from people nearby, moderation, and one or two questions after a walk.
- Hatid, which shares a walk with someone through a private link.
- Accounts with passkeys, optional backup, data export and deletion.
- Mapathons, and a city console with repair plans and PDF and CSV files.
- A signed Android app on [GitHub Releases](https://github.com/afkDen/landas2/releases/tag/android-latest). It opens the live site, so it has every feature of the site, and adds directions with the screen off.

## The 30 criteria

Pictures are in [docs/evidence](evidence/), and the [walkthrough table](walkthroughs/redesign2/README.md#where-each-acceptance-criterion-can-be-seen) names the files for each criterion. "Met" means the code does it, a test covers it and a picture shows it in a browser. The browser tests named here ran on a development computer. GitHub runs only the four smoke tests.

| Criterion | Status | Proof | What is left |
|---|---|---|---|
| AC1 Map of the country | Partly | `map.spec.ts`, home pictures, live smoke check | Smooth panning is not proven on a real phone |
| AC2 Repeatable data import | Partly | [Data workflow](../.github/workflows/data.yml), 195 pipeline tests, live data from 19 December | The only scheduled run failed because the source server could not be reached. See one scheduled run succeed |
| AC3 How well an area is checked | Met | `trust.spec.ts`, coverage pictures | Home rates the whole city and a route rates its own streets, and Home says so |
| AC4 Search | Met | `search.spec.ts`: whole country, Filipino words, offline | |
| AC5 Needs and limits | Met | `profiles.spec.ts`, `saved.test.ts`, needs pictures | |
| AC6 Ranked routes and unknowns | Met | `engine.test.ts`, `cost.test.ts`, plan and why pictures | |
| AC7 No route fits | Met | `plan.spec.ts` (Cebu wheelchair walk), no-route pictures | |
| AC8 Explain and avoid a street | Met | `plan.spec.ts`, `find.spec.ts`, `redesign2/criteria` | |
| AC9 Night, rain and floods | Met | `modes.spec.ts`, `modes/routing.test.ts` | The plan says so when reports could not be read |
| AC10 Hours, entrances, later departure | Partly | `modes/routing.test.ts`, `plan.spec.ts` | Only stations end at a recorded entrance. Malls and other places do not |
| AC11 Turn by turn directions | Partly | `guidance.spec.ts`, engine tests, walking pictures | Voice, vibration and timing are not proven on a real phone |
| AC12 Install and walk offline | Partly | `offline.spec.ts`, `offline-walk.spec.ts`, `m4-offline` pictures | Installing and an airplane mode walk are not proven on a real phone |
| AC13 Downloads and low data | Met | `offline.spec.ts`, download size pictures | |
| AC14 Pin now, finish later | Met | `reports.spec.ts`, photo check pictures | Faces are found automatically. Plates are covered by hand, and a moderator approves every photo |
| AC15 Alerts and confirmation | Met | `report-loop.spec.ts`, `rules.test.ts`, database tests | |
| AC16 Questions after arrival | Met | `post-trip.test.ts`, `reports.spec.ts` | |
| AC17 Station pages | Met | `stations.spec.ts`, 51 stations in `data/stations/stations.json` | |
| AC18 Mapathons | Met | `community.spec.ts`, mapathon pictures | |
| AC19 Suggested map edits | Met | `export.test.ts`, `no-osm-writes.test.ts` | |
| AC20 Hatid | Partly | `hatid.spec.ts`, `crypto.test.ts`, caregiver pictures | A late walk was tested on the live site: the walker was asked 3 seconds after the time, and the contact was told 2 seconds after that was due. A message arriving on a real phone is not proven |
| AC21 City console | Met | `console.spec.ts`, console pictures with demo areas | No real office has used it |
| AC22 Rest stops and transit stops | Met | `stations.spec.ts`, stop pictures | |
| AC23 Accessibility | Partly | axe finds nothing on the main screens, keyboard walk, large text | TalkBack and NVDA have not been tried |
| AC24 Plain English, names explained | Met | Message file tests, `filipino.spec.ts` | |
| AC25 Privacy by default | Partly | `auth.spec.ts`, `clear-device.spec.ts`, export and deletion tests | The privacy page names no owner or privacy contact |
| AC26 Speed | Partly | Lighthouse job passes for the home page | The live map settles at about 9.7 s on a slowed phone. Only the home page is measured. Not proven on a real phone |
| AC27 Six people, two cities | Partly | [Walkthrough](walkthroughs/redesign2/README.md), [Google Maps comparison](walkthroughs/m1/README.md) | The Android app has no pictures. The comparison predates the redesign |
| AC28 Open source | Met | Public repository, AGPL, README, contributing guide, code of conduct, data credits | |
| AC29 Android app | Partly | Signed app published. On an emulator it opens the live site, reads from the server, starts again without signal and gives directions with the screen off | Passkeys, sharing and screen-off directions are not proven on a real phone |
| AC30 Plain-language bar | Partly | `banned-terms.test.ts`, `a11y.spec.ts` on 11 pages | The automatic page check skips the plan, report and Hatid pages. The redesign walkthrough has no five-second notes |

## Known limits

- Outdoor walks, the voice, vibration, battery use, screen-off walking and phone messages have been tried only in a browser or an emulator.
- iPhones have not been tested.
- Many streets have no recorded curb, slope or width. The app says so and does not guess.
- A Hatid message needs the contact's phone to be online and to allow messages. Hatid is not an emergency service, and the app says that.
- Places and areas saved in the first Android version do not carry over to 1.1. The first start of 1.1 needs signal.
- The console has demo areas only.

## Release

1. Merge the pull request once its checks are green. A push to `main` runs CI, and a green CI run deploys the site.
2. Check the live site. Both commands only read.
   `node scripts/smoke-api.mjs https://landas2.vercel.app`
   `node scripts/smoke-prod.mjs https://landas2.vercel.app`
3. If the change adds a database migration, apply it before the merge. Deploying does not migrate. The steps are in [OPERATIONS.md](OPERATIONS.md#database-and-storage).
4. Rebuild the Android app with `gh workflow run android.yml --ref main`. The app shows the live site, so a site change needs no new app. It rebuilds by itself when Android, guidance or package files change. Compare the download with the SHA-256 on the release page.

## Roll back

For the site, restore the last good deployment in Vercel, run both checks again, then revert the change on `main` so the next deploy does not bring it back.

For Android, revert the change on `main` and let the workflow publish again. The release keeps only the newest file, so save a copy of the current app before a risky change.

Map data and the database do not roll back with the site. Follow [Rollback and recovery](OPERATIONS.md#rollback-and-recovery).
