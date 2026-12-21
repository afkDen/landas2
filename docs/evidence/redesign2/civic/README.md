# Help out, mapathons, street checks and the accessibility console

Taken from the built app at 390 x 844 (phone) and 1440 x 900 (desktop) with the local database. Reports, mapathons and
accounts are test rows made for the pictures and removed afterwards; the console area is a demo area and says so on
every page. Every screen has a phone and a desktop picture in light; the other looks are shown once each.

| Files | What they show |
|---|---|
| `help-*` | Pin a problem first, then the real map with the pins around the last place looked at, the same problems in words with "Still there?", mapathons, My reports. `-200`: at 200% text the question drops under the words. `help-started-offline`: opened cold with the server stopped, the started street can still be continued |
| `community-*` | Mapathons to join, each area outlined on one map, and how a check works. `-error`: the list cannot load |
| `mapathon-*` | Every street in the area by state: dashed needs checking, solid checked, double line checked by you. One in dark |
| `audit-*` | One street: where to start and stop, one question at a time (`-fil`: in Filipino; `-offline`: opened cold with the server stopped, the street drawn without the map under it), then saved on the phone |
| `settle-*` | Two answers that differ, one street at a time, with the street on the map |
| `new-*` | Starting a mapathon in three steps: area, streets, name and last day |
| `console-public-*` | Without an officer role: which cities are checked, on a map and in a list |
| `console-overview-*`, `console-barriers-*` | What needs an officer, where people meet problems, and each confirmed barrier beside the map. Overview once in dark and once with no map (`-no-map`) |
| `console-exports-*`, `console-admin-*`, `console-log-*` | Evidence files, giving a role with the area picked by name, and the activity log |

## Five-second test

- Help out: "I can pin a problem, and these are the ones near me."
- Mapathon: "29 of 85 streets are checked. I press Check a street."
- Street check: "I walk from Start to End and answer what I see."
- Console: "Four barriers have no repair plan. I open them."

## Checks

Every screen had an automated accessibility check with no problems left. Every screen was also opened at 200% text on the
phone and at 320 px wide: no page scrolls sideways and no word is broken in the middle.

A started street was opened with the browser closed and the server stopped, answered, closed, opened again at the same
question, finished and closed; it was sent the next time the page opened with signal.

## Defaults and why

- Help out centres on the last place seen on the map, not on a location request; "Use my location" is a separate tap.
- A volunteer is given a street that waits for a second person first, so pairs finish.
- Named streets come before walkways with no name, because they are easier to find.
- The box for a new mapathon starts at Medium. Above 30 streets the page says a group can walk about 30 in an afternoon.
- The public list starts with the cities that are at least partly checked.
- A button that waits for an answer is grey until there is one.
- A street begun on this phone is listed first, on Help out and Help check streets, so it can be finished without signal.
- Without a map, the console overview is a plain list: rows that would only move the map are not buttons.
