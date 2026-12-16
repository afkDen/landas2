# Screen reader and keyboard walkthrough

This note documents keyboard navigation, ARIA landmarks, live announcements, and the non-visual map twin across the main LANDAS screens.

## Hardware verification note

Automated browser audits in Chromium confirm DOM semantics, focus order, contrast, 200% text scaling, touch targets, and live-region updates. Physical desktop NVDA (Windows) and phone TalkBack (Android) voiceover sessions remain external hardware checks until real devices are tested in person.

## Landmarks and global navigation

- **Skip link:** Every screen begins with a visually hidden skip link (`Skip to main content`) that moves focus straight to `#main` (`tabIndex={-1}`).
- **Header navigation:** Sub-screens render `<header><nav aria-label="Main">` with links back to the map home (`/`) and to display/sound settings (`/settings`).
- **Heading hierarchy:** Each screen exposes one `<h1>` matching the screen title (for example `Where are you going?`, `Find a place`, `Plan a walk`, `Your walk`, `Settings`).
- **Sheets and dialogs:** Phone sheets and confirmation prompts use native modal dialogs or explicit `role="dialog"` containers with `aria-labelledby`, a visible `Close` control, and `Escape` dismissal that returns focus to the triggering button.

## Map canvas and keyboard pan/zoom

- **Country preview and live canvas:** Both the static country preview (`[data-testid="map-preview"]`) and the interactive MapLibre `<canvas>` carry an `aria-label` (`Map. Use arrow keys to move, plus and minus to zoom.`) and an `aria-describedby` link to a visually hidden instruction paragraph (`Use arrow keys to move the map, plus or minus to zoom.`).
- **Keyboard pan and zoom:** Focusing the map lets `ArrowUp`, `ArrowDown`, `ArrowLeft`, and `ArrowRight` pan cleanly without animation, while `+`, `=`, and `-` adjust zoom. Desktop zoom buttons (`Zoom in` / `Zoom out`) share the same live updates.
- **Polite live announcements:** `[data-testid="map-live-announce"]` (`role="status"`, `aria-live="polite"`, `aria-atomic="true"`) speaks each keyboard move with direction and area status (for example `Moved east. Manila · Well checked`) and each zoom change (`Zoomed in to street view.`, `Zoomed to city view.`, `Zoomed out to country view.`).

## Non-visual map twin ("Around this map")

- **Calm trigger:** The `.map-side` control stack includes a `Nearby` button (`min-height: 48 px`) with `aria-expanded` and `aria-controls`. Opening `Nearby` closes `Map layers` (and vice versa) so floating cards never collide on narrow phones. Pressing `Escape` or activating the close button returns focus to `Nearby`.
- **Lazy data loading:** Station and stop files load only once the walker opens `Nearby`, keeping first-visit map load fast.
- **Describe area:** Selecting `Describe area` updates a visible `role="status"` box (`[data-testid="map-area-summary"]`) with the current area name, checked level, and nearby stop count (or the country overview when zoomed out).
- **Around me:** Toggling `Around me` (`aria-pressed`) watches device location and updates `[data-testid="around-callout"]` (`role="status"`) as stops come within 120 m, formatting distance and eight-point compass bearing (`{name}, {distance} {direction}.`). Previously announced stop IDs are skipped so walking along a street does not repeat the same callout. When voice directions are turned on in Settings, new callouts also speak through `window.speechSynthesis`. Turning `Around me` off or closing the card cancels the location watch and any active speech. If location is off or denied, it falls back honestly to stops near the map center.
- **Nearby stops list:** Up to 12 nearby curated rail stations (`/station/:id`) and rest or transit stops (`/place/:ref`) render inside a semantic `<ul>` list, sorted nearest first with duplicate rail nodes within 200 m skipped. Each link states the stop name, plain kind label, rounded distance with compass direction, and explicit step-free status (`Step-free`, `Not step-free`, or `Not checked yet`) with both icon and words.

## Main walker flows

- **Search (`/search`):** Combobox pattern (`role="combobox"`, `aria-expanded`, `aria-activedescendant`, `role="listbox"`, `role="option"`) with arrow-key selection and spoken-word result counts in `role="status"`.
- **Plan a walk (`/plan`) and walk overview (`/go`):** Grouped `From` and `To` endpoints (`role="group"`), `aria-pressed` route option cards, disclosure toggles (`aria-expanded`) for `Why this route?` and `More info`, and a plain-text street-by-street list.
- **Stations and places (`/station/:id`, `/place/:id`):** Clear step-free headline, facility status list, `Walk here` action, and expandable `More info` sources.
- **Display adaptations (`/settings`):** Light, dark, low-glare night, high-contrast overrides, reduced motion, and 200% text scaling (`Twice as large`) are verified with zero horizontal page overflow and zero automated axe violations.
