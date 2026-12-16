# Losing signal during walking directions (AC12)

Test: `tests/e2e/offline-walk.spec.ts` (tag `@offline-walk`). Run: `npm run test:e2e -- --grep @offline-walk`.

## What the test does

For two real areas, Pateros (Metro Manila) and Mandaue (Cebu), on the phone and desktop projects:

1. Downloads the area through the real download screen, then waits until the service worker controls the page.
2. Plans a real walk inside the area (real search, real router, real data from `data/build`), starts directions with signal.
3. Moves the walker with Chromium's real geolocation (`context.setGeolocation`, 6 m steps) for about a quarter of the route.
4. Cuts the network (`context.setOffline(true)`, `navigator.onLine` is false) and keeps walking to the middle. The distance left keeps shrinking.
5. Moves the walker 50 m to the side of the route and holds there. After the 10 seconds the engine waits to confirm drift, "New route found." appears and the router has answered again. The network is still off.
6. Walks the new route to the end and asserts "You’ve arrived." No request for a `/data/` file failed, so every map, graph and search file came from the saved area.

Nothing in the routing, the data or the guidance engine is mocked. Two test-only helpers are in the spec: a read-only
observer of the router's reply (to get the route's coordinates and count answers), and a small hold on Chromium's
momentary POSITION_UNAVAILABLE error (see below).

## Evidence (phone 390x844 and desktop 1440x900, both areas)

`01-walking-with-signal`, `02-walking-no-signal`, `03-new-way-no-signal`, `04-arrived-no-signal`, each as `-pateros-` and `-mandaue-` with `-phone` / `-desktop`.

## Result

No app defect found: guidance, the new route and arrival all work with the network off inside a saved area.

## Notes for whoever reads the test

- Each `setGeolocation` call makes Chromium report one POSITION_UNAVAILABLE error just before the new fix. The app
  treats any location error as lost position and restarts drift confirmation, as it should for a real lost fix. With
  an error every second, drift could never be confirmed in a simulation. The spec holds that error for 400 ms and drops it when
  the fix arrives. A real loss of fix (no fix follows) still reaches the app.
- The simulated walker moves faster than a person (6 m every ~110 ms) so the test stays short. The engine's speed
  limit is generous enough for this; slow walking is covered by `src/guidance/engine/*.test.ts`.
- Observation (not part of this task): on the phone-size walking screen the lower half is empty (Standing Rule 12).

## What a browser simulation cannot prove (device gaps)

- GPS hardware: real accuracy swings, multipath between buildings, a cold start, and fixes that arrive late or in bursts. The test gives a clean 5 m fix every step.
- Screen off or app in the background: browsers stop location updates for hidden pages. The test keeps the page visible. Screen-off guidance is the Android app's job (AC29) and needs a device test.
- Real audio: no speech or recorded clip is heard. The test does not check that spoken prompts are audible, correct in language or loud enough outdoors.
- Vibration: Chromium desktop has no vibration motor; turn cues cannot be felt.
- A real radio dropping: `setOffline` cuts the browser's network at once and cleanly. A phone in a tunnel moves between weak, slow and dead signal, and some requests hang instead of failing.
- Storage pressure: a phone can evict saved files when it is nearly full. The test has plenty of space.
- Real walking pace, pocket movement, a Pocket-view lock and the phone sleeping during a long walk.
- Mid-range Android performance: how quickly the saved router answers a new route on a low-end processor.
