# Round 2: reports, safe walk, Saved, You, account and about pages

Seen in a real browser against the built app with its API and the development database, so the signed-in, sent and live
states are real. File names: `<screen>-<run>-<size>.jpg`. `phone` is 390 x 844, `desktop` is 1440 x 900. Runs: `light`,
`dark`, `night` (screens with a map), `200` (twice-as-large text), `hc` (high contrast), `fil` (Filipino). Phone pages
are shown at their full length, so the bottom bar can appear part-way down.

## Five-second test

| Screen | Files | In five seconds |
|---|---|---|
| Report a problem | `report-new-*` | "The pin is on Taft Avenue. I say what is in the way, then Pin it." The map moves under the pin; no place leaves the phone. |
| Send a report | `report-send-*`, `report-kind-cebu-*`, `report-photo-check-*`, `report-sent-*` | "Flooding, here. One button sends it." Below it: what happens next. |
| No signal | `report-later-*` | "It is saved. It goes out when I am online. I do nothing." |
| My reports | `report-my-*`, `my-reports-sent-*` | "These are the pins I kept, and what happened to the ones I sent." |
| Share a walk | `hatid-start-*`, `hatid-live-*`, `hatid-stop-*` | "Who can see me, until when, and how to stop." |
| A contact's view | `contact-*` | "Ana is the blue dot with her name. She began at the small ring and is going to the black pin, Quiapo Church." |
| Saved | `saved-*`, `saved-empty-*` | "My places, how long the walk is, and where they are." |
| Downloaded areas | `offline-*` | "What works with no signal, and the one button to get a map." |
| You | `you-*` | "My needs, my settings. The map works without an account; this button makes one." |
| Settings | `settings-*` | "Each choice says what it does and shows it." The street map changes with the choices, and stays beside them while the page scrolls (`settings-scrolled-*`). |
| Account | `account-out-*`, `signin-*`, `account-in-*`, `backup-*` | "I do not need an account. It adds four things." |
| Recovery code | `recovery-*`, `recovery-passkey-*` | "I type one saved code. If I have none left, I can make a new account." |
| How well areas are checked | `coverage-*` | "I type my city to see how well its streets are known. The green ones are partly checked." |
| Data, Privacy, Safety | `data-*`, `privacy-*`, `safety-*` | The answers are on the page; the long wording is one tap away (`privacy-device-*` is one open). Safety leads with 911. |

The contact view was judged in light, dark, night, double text and low-data mode. The three marks differ by shape and
carry their names, so they do not depend on colour. The part already walked is grey and thinner.

## Checks

- Every page here has at most one primary button and no sideways scrolling, at both sizes.
- The end-to-end runs check these screens with axe, and that no place is in any request before Send.
- At double text, names on the small safe-walk map grow less than the panel's, so they stay whole; the panel has them in
  full size. A row's value (a walk time, a chosen language) drops under its words instead of squeezing them.
- Pictures of recovery codes are not kept here.

## Defaults, and why

- **Pin it goes straight to the send step.** The old "Review pin" step repeated what the screen already showed.
- **Send works with no signal.** It keeps the report and sends it when the phone is online. Pins nobody sent stay on the
  phone.
- **Low-data mode shows no map on these pages.** The contact's view draws the walk as a plain sketch instead.
- **The coverage map opens on Metro Manila,** where the partly checked cities are. Searching moves it to the chosen city.
- **The settings map stays in sight on a desktop window at least 700 px tall.** On shorter windows, phones and twice-as-
  large text it scrolls with the page. In low-data mode there is no map (`settings-lowdata-*`) and the walking alerts take
  its place.
- **A report started from the map carries its spot after the `#`,** the part of a link that browsers do not send.
- **The settings map shows Taft Avenue at United Nations Avenue,** a busy corner with crossings, entrances and trees, so
  theme, contrast and street colours are easy to compare.
