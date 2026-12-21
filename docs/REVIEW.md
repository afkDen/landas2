# Release review

Reviewed on 21 December 2026 at commit `f4c1572`. Line numbers refer to that commit. This review read the code, tests and pictures, the GitHub runs, and the live site without writing to it. Security had its own review the same week. The status of each criterion is in [RELEASE.md](RELEASE.md).

Findings marked "Fixed" were repaired the same day. Their text describes the app before the repair.

## Fix before release

### Contacts are usually not told that a walker is late

**Fixed.** Each share now sets its own timer in Vercel Queues, and a contact is told before an expired share is deleted. On the live site the walker was asked 3 seconds after the arrival time and the contact was told 2 seconds after that was due.

`.github/workflows/hatid-sweep.yml:10` and `server/hatid/sweep.ts:112`

When the walker's phone dies or loses signal and no contact has the page open, only the scheduled sweep can send the late message. It asks for a run every 5 minutes, but GitHub started 11 runs between 19 December 13:44 and 21 December 07:57 UTC, with gaps from 2 h 44 min to 6 h 12 min. A share expires one hour after the arrival time and its grace period. The sweep deletes expired shares before it looks for messages, so a sweep that comes too late sends nothing. The message is due 15 minutes after the arrival time and the share is gone at 70 minutes, so most such walks end in silence. The app says "If you are late, Hatid asks if you are OK. Then it tells your contacts."

Send the overdue message before deleting an expired share, run the sweep from other server traffic too, and use a scheduler that keeps time. One free way is a GitHub job that stays running and calls the address every 5 minutes. Until that is proven, say in the app that contacts should keep the page open.

### The Android app cannot reach the server

**Fixed.** The app opens the live site itself, so sign-in, reports and Hatid use the same address as the browser. An emulator test opens the live site, reads from the server and starts again in airplane mode. Passkeys in the app still have to be tried on a real phone.

`capacitor.config.ts:6`, `src/modes/store.ts:121` and `:164`, `src/account/api.ts:18`, `src/offline/outbox.ts:153`, `src/hatid/share.ts:286`

The app loads its pages from inside the phone at `https://localhost`, and every server call uses a relative address such as `/api/reports`. Capacitor answers those with the app's own `index.html` (`WebViewLocalServer.java:504`), so no request leaves the phone. Reported floods and closed sidewalks never load, and the route can go straight through them with no notice. Reports stay on the phone and are removed after 30 days. Sign-in, backup and Hatid do not work. No test opens the app's web screens. This comes from reading the code and has not been watched on a phone.

Read public reports and weather from the live address, with the server allowing that one origin. Open the live site in the browser for sign-in, Hatid and sending reports, or hide them in the app. Say on the plan when reports could not be loaded.

### One poor location reading stops the directions

**Fixed.** A poor reading is ignored while the last good one is under 15 seconds old, and Android uses network readings only when satellite readings stop.

`src/guidance/session.ts:234`, `src/guidance/engine/index.ts:181` and `LandasGuidanceService.java:836`

Any reading less exact than 25 m sets the walk to weak at once, clears the last good position and cuts off the sentence being spoken. A new way being worked out at that moment is thrown away. Running the engine with readings of 5, 5, 30 and 5 m gives tracking, tracking, weak, tracking. The Android service makes this likely because it mixes satellite readings with network readings, which are often less exact than that.

Ignore a poor reading while the last good one is under 15 seconds old, as already happens for a failed reading. On Android, use network readings only when there is no satellite reading.

## Fix soon

### Standing still can look like a lost signal on Android

**Fixed.** The service asks for a reading every second, moving or not.

`LandasGuidanceService.java:59` and `:840`

The service asks for a reading only after 1 m of movement. Someone waiting at a crossing may get none for 15 seconds, and the walk then turns weak. Arrival needs two readings, so it can also be missed. Set the distance to 0.

### Stopping from the Android notification leaves the walk open

**Fixed.** Stop in the notification ends the walk on the screen too. The button itself has not been pressed on a real phone.

`LandasGuidanceService.java:882`

The Stop button ends the service but does not tell the page. The screen keeps the walk and says the signal is weak, with no way to start again except End. Send an event to the page and close the walk.

### Arriving without signal can raise a false alarm

**Fixed.** The phone keeps the arrival and sends it again until the server has it. `hatid.spec.ts` loses the first message on purpose.

`src/guidance/Live.tsx:151`

If the request to end the Hatid share fails, the error is dropped and never tried again. The share stays on and the contact may later read that the walker has not arrived. Keep the arrival and send it when the signal returns.

### "You've arrived" can be far from the place

**Partly fixed.** The plan, the voice and the last screen say how far is left when the way ends 30 m or more from the place. Recorded entrances are still used only for stations.

`src/routing/engine.ts:28` and `src/routing/use-plan.ts:101`

A route ends on the nearest usable street, up to 250 m from the chosen place, and neither the plan nor the arrival says how far is left. Recorded entrances are used only for stations. Say how far the place is from the end of the way, and use recorded entrances for other places too.

### The plan is silent when reports did not load

**Fixed.** The plan says that reported problems could not be checked.

`src/modes/WalkModeNote.tsx:12` and `src/routing/WhyRoute.tsx:55`

The plan warns about old reports only when it already has some. On a first visit with no signal, or when the server fails, a walker sees nothing. Add one line that says reports could not be checked.

### Most site fixes do not reach the Android app

Fixed by the change above: the app shows the live site.

`.github/workflows/android.yml:9`

The app is rebuilt only when Android, platform, guidance or package files change. A fix in the routing or offline code does not trigger a build. Add `src/**`, `messages/**` and `public/**`.

### GitHub does not run most of the tests

`.github/workflows/ci.yml:58`

CI runs 4 browser tests at two sizes and skips 90 unit and database tests, including those for accounts, Hatid, reports and access rights. A change can break guidance or show the wrong person's data and stay green. Run the database tests on a temporary database, and run the plan, guidance, offline and Hatid tests on each pull request. `main` has no branch protection either.

## Checked and found sound

- Routes never use a street with a known barrier for the walker's limits, and unknowns are listed.
- A new route after leaving the way keeps the walker's own avoided streets and current closures.
- A queued report survives a lost reply, a closed app and a change of account without being sent twice or under the wrong name.
- A Hatid position is locked on the phone, the server cannot read it, and it is deleted when the walk ends.
- A failed download leaves no broken area behind.
