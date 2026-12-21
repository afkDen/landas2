# VOICE — how LANDAS speaks

> Plain-language and voice guide of record. Binding rules it applies:
> `SPEC.md` Standing Rule 11 and non-negotiable #7, `SPEC.md` constraints 8 and 12, AC11, AC24 and AC30,
> `docs/THREAT_MODEL.md` G1–G5. Reads: `DESIGN.md` §0, §9, §11, §12, §15.
> Machine-readable twin: `src/i18n/banned-terms.json` (the AC30 test reads it). If this guide and DESIGN.md disagree,
> this guide wins for wording and DESIGN.md wins for layout; fix the other file in the same change.
>
> v1.0 is **English only**. Every example below is the exact English we ship unless marked "not this".

## Contents

1. [The rules on one page](#1-the-rules-on-one-page)
2. [Voice and tone](#2-voice-and-tone)
3. [Reading level and the build check](#3-reading-level-and-the-build-check)
4. [The five-second test](#4-the-five-second-test)
5. [Progressive disclosure: main screen, "Why?" and "More info"](#5-progressive-disclosure)
6. [Numbers, time, distance and freshness](#6-numbers-time-distance-and-freshness)
7. [Data honesty in plain words](#7-data-honesty-in-plain-words)
8. [Patterns with worked examples](#8-patterns-with-worked-examples)
9. [Safety and emergency copy](#9-safety-and-emergency-copy)
10. [Brand names and their glosses](#10-brand-names-and-their-glosses)
11. [Voice prompts for guidance](#11-voice-prompts-for-guidance)
12. [The LGU console voice](#12-the-lgu-console-voice)
13. [Message-file style guide (`messages/en.json`)](#13-message-file-style-guide)
14. [Word list](#14-word-list)
15. [Sources](#15-sources)

---

## 1. The rules on one page

1. **Only what is needed now.** One headline, one primary action, at most three supporting lines. Everything else goes
   behind "Why?" or "More info".
2. **Plain words.** Grade 6 or lower for screens, grade 4 to 6 for buttons, errors and voice prompts. Sentences under
   15 words, one idea each.
3. **Say what it means for the person**, not what the data is. "This route avoids stairs", not "0 step segments".
4. **No numbers a walker cannot act on.** Walking time, distance, arrival time, distance to the next turn and download
   size stay. No percentages, scores, IDs, timestamps or data-source names on walker screens.
5. **Honest, never alarming.** Say what we know, what is wrong, and what we do not know, in that order. Never
   "safe", never "danger".
6. **Facts, not permission.** At a crossing we describe what is recorded. We never tell anyone when to cross.
7. **Words carry the meaning.** Sounds, vibrations, colours and the turtle only support the words; each message
   works with only its text or only its speech.
8. **One word for one thing**, the same everywhere (section 14).
9. **Every string lives in `messages/en.json`**, as whole sentences, so another language can be added later.

---

## 2. Voice and tone

**Who we sound like:** a calm local friend who knows the streets, walks at your pace and tells you the truth. Warm,
plain, exact. Never cute, never childish, never a salesperson, never a robot.

| Rule | Say this | Not this |
|---|---|---|
| Calm, even when something is wrong | "The elevator at Pedro Gil Station is not working. Here is another way." | "Uh oh! Elevator down!" |
| Plain, everyday words | "This street has no curb ramps." | "Kerb ramp attribute absent on this segment." |
| Second person, active voice, present tense | "You can share your walk with someone." | "Walks may be shared by users." |
| Warm without fuss | "You've arrived at Mercury Drug." | "Woohoo, you made it! Great job!" |
| Respectful, adult | "Try a gentler route?" | "Let's try an easier one, okay?" |
| No blame | "We can't find your location yet." | "You didn't turn on location." |
| No exclamation marks, no jokes, no puns, no idioms | "Saved." | "Saved! You're all set!" / "Piece of cake." |
| No hype or promises | "Hatid lets someone know where you are." | "Hatid keeps you safe." |
| "We" only for LANDAS owning a gap or an action; never "I" | "We don't know if this crossing has a traffic light." | "I'm not sure about this one." |

**Tone by moment.** Same voice, different weight.

| Moment | Tone | Example |
|---|---|---|
| Planning at home | Relaxed, informative | "3 ways to walk there. The first avoids stairs." |
| Walking | Short, steady, nothing extra | "Turn left at the corner." |
| A problem ahead | Calm, factual, a choice | "Sidewalk blocked ahead. Finding a new way." |
| Something failed | Plain, one next step | "No signal. Still guiding with your downloaded map." |
| Arrival | Quietly warm | "You've arrived at Pedro Gil Station." |
| Hatid contact worried | Clear, steady, practical | "Mara has not arrived yet. Try calling Mara." |

### 2.1 Disability-respectful language

Philippine law, the NCDA and the UN use **person-first** language ("persons with disabilities", RA 7277 and the UN
CRPD). Many blind people and the Deaf community prefer **identity-first** language ("blind walker", "Deaf person").
LANDAS follows both, and mostly avoids the question: **we describe needs and equipment, not people.**

| Rule | Say this | Not this |
|---|---|---|
| Describe the need, not the person | "Routes without stairs" | "Routes for the handicapped" |
| Equipment is freedom, not a cage | "Wheelchair user", "if you use a wheelchair" | "wheelchair-bound", "confined to a wheelchair" |
| Facts, not pity | "If you use a cane" | "if you suffer from low vision", "victims of disability" |
| Group words, when needed | "persons with disabilities", "PWD" (spelled out first on a screen: "persons with disabilities (PWD)") | "the disabled", "the blind", "special needs", "differently abled" |
| Blind walkers, identity-first is fine | "blind and low-vision walkers" | "visually challenged" |
| Never compare with "normal" | "Standard" (profile name), "people who walk without aids" | "normal walkers", "able-bodied users" |
| Seniors | "seniors", "older walkers" | "the elderly", "lolas and lolos" (not in English copy) |

Profile names describe what the route does: "Wheelchair & Stroller", "Cane & Senior", "Blind & Low Vision", "Ligtas
(night walking)", "Standard". The words in the "Not this" column are banned everywhere, including the console: see the
`disability-language` entries in `src/i18n/banned-terms.json` (all have `"allowedIn": []`).

---

## 3. Reading level and the build check

**Target:** grade 6 or lower for all walker text (DESIGN §12); grade 4 to 6 for buttons, labels, errors and voice
prompts (`landas-plain-copy` rule 2). WCAG 3.1.5 (AAA) asks for text no harder than lower secondary level; we aim
well under it because people read LANDAS tired, walking, in sun or rain, and often in their second language.

**Hard limits (fail the build):**

| Text | Limit |
|---|---|
| Any walker-screen sentence | 15 words |
| Button or label | 4 words (5 with a brand name) |
| Voice prompt, turn or "now" cue | 10 words |
| Voice prompt, crossing or problem ahead | 8 words per sentence, 3 sentences at most |
| Push notification | 2 sentences, 20 words |

**Readability check the build uses:** Flesch–Kincaid grade level, computed by a small dependency-free function in the
plain-language unit test (`tests/unit/plain-language.test.ts`, written with the AC30 test; part of `npm run verify`).
It reads `messages/en.json`, renders each message with sample placeholder values (from `messages/notes.json`, section
13.6), and checks the walker scope (section 13.2):

- the **average** grade of all walker strings is 6.0 or lower;
- every walker string of **8 words or more** scores grade 8 or lower (Flesch–Kincaid is noisy on very short strings,
  so short ones are covered by the word limits instead);
- the word limits above, by key prefix;
- the banned terms and patterns in `src/i18n/banned-terms.json` (the AC30 scan also runs on rendered screens).

Grade = 0.39 × (words ÷ sentences) + 11.8 × (syllables ÷ words) − 15.59. Syllables are counted by vowel groups with
the usual English corrections (silent final "e", "-le", "-ed"); brand names and place names are counted as 2 syllables
each so a long Filipino place name never fails a sentence.

The formula is a smoke alarm, not the judge. The judge is the five-second test with real people (section 4) and
reading every string aloud once.

---

## 4. The five-second test

**The question:** would a tired senior or a first-time user understand this screen in five seconds?

### 4.1 How to run it in a review (any reviewer, 2 minutes a screen)

1. Open the screen on a phone-sized viewport (390×844) at 100% text, then at 200% text.
2. Read it as two people: a 70-year-old with reading glasses at dusk, and someone who has never used a map app.
3. Look for five seconds, then look away and answer:
   - **What is this screen for?**
   - **What can I do next?** (there should be one obvious answer)
   - **Is anything wrong, and what does it mean for me?** (if the screen shows a problem)
4. Count: one headline? one primary action? three supporting lines or fewer before a "Why?" or "More info"?
5. Scan for any number, word or symbol a walker cannot act on, and for any banned term.
6. Read every visible sentence aloud. Any stumble is a rewrite.

Any "no" is a bug: file it with the screen, the word or element, and the fix. Clutter and jargon are bugs, not polish.

### 4.2 How to run it with people (persona walkthroughs, AC27, AC30)

- Show the screen for **five seconds**, then hide it. Ask the three questions above in the person's words. Do not
  explain anything first.
- Pass: the person answers the first two correctly. For screen-reader users, the "five seconds" is the first three
  swipes: the same questions after them.
- Record one row per screen per persona in the walkthrough log:

| Screen | Persona | Pass? | What confused them (their words) | Fix or bug id |
|---|---|---|---|---|
| Route choice | Senior, Marikina | No | "What is Partly checked?" | Bug: add "Some streets not checked yet" as the reason line |

A screen that fails for two personas is redesigned, not reworded.

---

## 5. Progressive disclosure

### 5.1 What goes where

| Main screen (always visible) | "Why?" (explains a decision) | "More info" (adds facts) |
|---|---|---|
| The one thing the person needs now | Why this route, why this street is blocked, why not that way | How we measure "Well checked", data sources in plain words, exact dates |
| One headline reason ("Avoids stairs") | Every barrier avoided, every unknown, the trade-off | Freshness as a date ("Last checked on 3 December 2026") |
| Walking time, distance, arrival time | Numbers with words ("slope up to 1 in 20") | Numbers behind a checked level ("38 of 45 streets checked") |
| The checked level ("Well checked") | What "Partly checked" means for this walk | What the regions are and how coverage grows |
| One primary action | How the person can help ("You can check it on your way") | Credits and licences |

**Allowed inside "Why?" and "More info" only:** percentages and counts with a plain label, exact dates, the regions.
More info (not "Why?") may also name the community map's source in plain words ("the community map, OpenStreetMap"). Still banned there: IDs, ISO timestamps, decimal
confidence values, scores, technical words (segment, node, edge, tier, k-anonymity, PMTiles). The
`allowedIn` field in `src/i18n/banned-terms.json` records exactly which.

### 5.2 How a "Why?" panel is written (the turtle guide's voice)

The turtle sits beside the first sentence of every "Why?" panel (DESIGN §15). It never speaks as "I", has no speech
bubble and makes no jokes. It sets the mood the words must match: **steady, patient, unhurried, kind, sure of the way
and honest about what it does not know.** Write the panel the way an experienced guide would explain a choice while
walking beside you.

**Order, every time:**

1. **The decision in one sentence**, starting with what it does for the person.
2. **What we know**, one line each, each with its state word (Fits you / Blocked for you / Not checked yet).
3. **What we don't know**, plainly, with what it means.
4. **The trade-off**, if there is one, in time people can picture.
5. **Numbers last**, always with words.
6. **Where it comes from**, in plain words.

At most 6 lines before a second-level "More info". Sentences under 12 words in a panel.

**Worked example: "Why this route?" (Wheelchair profile, Easiest route)**

> This way has no steps, from start to end.
> - Curb ramps at all 4 corners. Fits you.
> - Uses the elevator at Pedro Gil Station. Reported working today.
> - Curb height not checked at 1 corner, on Del Pilar Street.
>
> It takes 5 minutes longer than the fastest way. The fastest way uses the footbridge stairs.
>
> Slopes are gentle, up to 1 in 20.
> From community reports and the community map.

Not this:

> Route score 0.86. Confidence 72%. 14 segments, 13 traversable, 1 unknown (kerb:height). Elevator status updated
> 2026-12-13T06:42Z. OSM way 48213377.

**Worked example: "Why not this way?" (a street tapped on the map)**

> This street is blocked for you.
> - 3 steps down at the corner of Remedios Street.
> - No ramp around them that we know of.
>
> If you know a way around, you can add it.

**Worked example: "Why?" next to "Partly checked" (route card)**

> Some streets on this walk are not checked yet.
> We know about the steps and crossings on most of it.
> We don't know the curb heights on 3 short parts.
> Take care there, or choose the Easiest route.
> You can check them on your way. It helps the next person.

**Worked example: "Why?" for no route**

> No way fits your limits right now.
> - The footbridge on Taft Avenue has stairs only.
> - The elevator at Quirino Station is not working.
>
> The closest you can get is the corner of Taft and Quirino. You could also change your limits for this walk.

**Turtle voice: say this / not this**

| Say this | Not this |
|---|---|
| "This way takes a little longer, but there are no steps." | "Slow and steady wins the race." (idiom, joke) |
| "We don't know this part yet." | "Hmm, I'm not sure about this part." ("I", hedging) |
| "You can check it on your way." | "Be a hero and map it." (hype) |
| "This street is blocked for you." | "Sorry! Can't go there." (apology, slang) |

---

## 6. Numbers, time, distance and freshness

Use numbers people can picture and act on. Never make people calculate. Numerals, not words ("5 minutes", not "five
minutes"), except "one" in running speech where it reads better ("one more turn").

### 6.1 Walking time

| Value | On screen | Spoken |
|---|---|---|
| under 1 min | "Less than 1 min" | "Less than a minute" |
| 1–10 min | exact: "4 min" | "about 4 minutes" |
| 10–60 min | nearest 5: "25 min" | "about 25 minutes" |
| over 60 min | nearest 5: "1 hr 20 min" | "about 1 hour 20 minutes" |
| Arrival time | "Arrive 7:52 pm" (12-hour clock, lowercase am/pm) | "You should arrive around 7:52 pm." |

Times come from the walker's measured speed (or the profile's speed before there is enough data). Abbreviations "min",
"hr", "m" and "km" are allowed **on screen only**; speech always says the full word.

### 6.2 Distance

| Value | On screen | Spoken |
|---|---|---|
| under 100 m | nearest 10: "40 m" | "about 40 meters" (under 20 m: say "soon" or name the landmark, section 11.2) |
| 100–999 m | nearest 50: "350 m" | "about 350 meters" |
| 1 km and over | one decimal: "1.2 km" | "about 1.2 kilometers" |
| Blocks | "2 blocks" only when the route really passes that many street corners | "in 2 blocks" |
| Trade-off | "5 min longer" (time, not distance, is what people feel) | "5 minutes longer" |

Spelling: Philippine English follows American spelling, so **meters**, **kilometers**, **curb**, **color** in all
user-facing text.

### 6.3 Freshness: "checked last week", never a timestamp

On walker screens, freshness is a plain phrase. The exact date appears only in More info ("Last checked on
3 December 2026"). Clock times are allowed only for arrival time and on the Hatid viewer (section 9.3).

| Age | Phrase |
|---|---|
| under 1 day | "Checked today" |
| 1 day | "Checked yesterday" |
| 2–6 days | "Checked this week" |
| 7–13 days | "Checked last week" |
| 14–44 days | "Checked a few weeks ago" |
| 45 days – 11 months | "Checked a few months ago" |
| 12 months or more | "Checked over a year ago" |
| unknown | "We don't know when this was last checked." |

Reported problems use the same ladder with "Reported": "Reported today", "Reported this week".

### 6.4 Sizes and counts

- Download size before downloading: "Ermita: 4.2 MB". Progress as "2.1 of 4.2 MB", never a percentage.
- Counts only when they help: "2 barriers block the way", "3 steps". Never "14 segments".

**Say this / not this**

| Say this | Not this |
|---|---|
| "About 12 min" | "11.6 min" |
| "Turn right in about 50 meters." | "Turn right in 47 m." |
| "Checked last week" | "Updated 2026-12-06 09:14" |
| "Arrive 7:52 pm" | "ETA 19:52" |
| "Ermita: 4.2 MB" | "4,404,019 bytes" |
| "Downloading. 2.1 of 4.2 MB." | "Downloading… 50%" |

---

## 7. Data honesty in plain words

Never present a sparse area as fully mapped (G4). Uncertainty is a sentence, never a score.

### 7.1 The checked levels

Computed from how much of a walk or area has known details for the active profile (thresholds in DESIGN §3). The
number itself lives in More info and the console.

| Level | Badge | Sentence for a route | Sentence for an area |
|---|---|---|---|
| High | "Well checked" | "Most of this walk is well checked." | "Ermita is well checked." |
| Middle | "Partly checked" | "Some streets on this walk are not checked yet." | "Parts of Ermita are not checked yet." |
| Low | "Not checked yet" | "Few people have checked these streets yet." | "Few people have checked this area yet." |
| Outside the detailed region | "Basic map" | "Basic map here. Fewer details checked." | "Basic map here. Fewer details checked." |

More info for any level: "We call a street checked when we know its steps, curbs, slopes and crossings for your
needs. In Ermita we know this for 38 of 45 streets on this walk. You can help check the rest."

### 7.2 Unknown details

Name what is missing and where. Never apologise, never guess.

| Say this | Not this |
|---|---|
| "Curb height not checked at 3 corners." | "kerb:height = unknown (3)" |
| "We don't know if this crossing has a traffic light." | "Crossing signal: N/A" |
| "We don't know if the elevator is working." | "Elevator status: null" |
| "Surface not checked on Mabini Street." | "Surface data missing" |

The "When details are missing" setting decides routing; copy says what it did: "Be careful: routes avoid streets we
have not checked where we can." / "Be hopeful: routes may use streets we have not checked."

### 7.3 Station elevators and escalators (G2)

"Working" status lasts 24 hours; after that it becomes Unknown with a route caution.

| State | Main screen | Voice |
|---|---|---|
| Working, checked within 24 h | "Elevator working" | "Elevator ahead. Reported working today." |
| Not working | "Elevator not working" + "Find another way" | "The elevator is not working. Finding a new way." |
| Stale (over 24 h) | "Elevator not checked today" + "Ask staff before you go up." | "Elevator ahead. Not checked today. It may not be working." |
| Planned repair | "Elevator closed until 20 December for repairs." | "The elevator is closed for repairs." |
| Unknown | "No elevator news today" + "Ask staff before you go up." (offline: "Connect to see today's news.") | "Elevator ahead. We don't know if it is working." |

### 7.4 Old downloads and old reports offline (G3)

- Under 30 days: say nothing.
- Over 30 days: "Your Ermita map is over a month old. Update it when you have signal." with "Update now".
- An offline report past its lifespan is dropped; a cached report shows its age: "Reported 3 days ago. It may be gone."

### 7.5 Sparse areas and the "Basic map"

- "Basic map here. Fewer details checked." (never "Tier 3", never "low coverage").
- "Street details are not ready for this area yet." when area packs are not published (AC1), with "Show what we have".

---

## 8. Patterns with worked examples

Every pattern gives the main-screen text first. Buttons start with a verb and name the result.

### 8.1 Errors: what happened, what to do, no blame

Structure: **what happened** (one sentence) + **what to do** (one action). Add why only if it changes the action.

| Situation | Say this | Button(s) | Not this |
|---|---|---|---|
| Location not found yet | "We can't find your location yet. Move to an open spot and try again." | "Try again" · "Search instead" | "Geolocation error: timeout." |
| Location turned off | "Location is off for LANDAS. Turn it on in your phone settings to get directions." | "How to turn it on" | "Permission denied (code 1)." |
| No route fits | "No route fits your limits. 2 barriers block the way." | "Show barriers" · "Change limits for this walk" | "No path found." |
| Search finds nothing | "No match for 'Pedro Gill'. Check the spelling, or try a nearby landmark." | "Search again" | "0 results." |
| Search offline, no match | "No match in your downloaded areas. Connect to search all of the Philippines." | "Try again" | "Offline index has no hits." |
| Report could not send | "No signal. Your report is saved and will send when you are back online." | "OK" | "Sync failed. Retry?" |
| Download failed | "The download stopped. Try again when the signal is stronger." | "Try again" | "Fetch failed: 503." |
| Phone storage full | "Not enough space on this phone. Remove a downloaded area to make room." | "See downloaded areas" | "QuotaExceededError." |
| Sign-in did not work | "That sign-in didn't work. Try again, or use a recovery code." | "Try again" · "Use a recovery code" | "WebAuthn assertion invalid." |
| Voice not working | "Your phone's voice did not play. You will get sounds, vibrations and large text instead." | "Test voice again" | "TTS unavailable." |
| Something broke (catch-all) | "Something went wrong on our side. Reload to try again. Your saved places are still on this phone." | "Reload" | "Unexpected error 500 at /api/reports." |
| Server down, guidance unaffected | "Reports and Hatid are not working right now. Directions still work." | "OK" | "Backend unavailable." |

### 8.2 Empty states: what will be here, one action

Pair with the resting turtle (DESIGN §15), one plain line, one action.

| Screen | Say this | Button |
|---|---|---|
| Saved places | "No saved places yet. Tap the heart on a place to keep it here." | "Search for a place" |
| Downloaded areas | "No downloaded areas yet. Download your area to get directions without signal." | "Download an area" |
| My reports | "You haven't reported anything yet. Pin a barrier when you see one on your walk." | "How reporting works" |
| No problems nearby | "No problems reported near you." | none |
| Mapathons | "No mapathons near you right now. You can still check streets on your own." | "Check a street" |
| Profiles | "Make a profile for someone you help, like a parent or a friend." | "Add a profile" |

### 8.3 Offline

Say it only when it changes what the person should do (`landas-plain-copy` voice rule 9).

| Situation | Screen | Voice |
|---|---|---|
| Signal lost, route inside a downloaded area | Quiet chip: "No signal. Still guiding." | nothing |
| Signal lost, no downloaded area | "No signal. Directions may stop. Download this area next time." | "No signal. Directions may stop soon." |
| Leaving the downloaded area | "You are leaving your downloaded area." | "You are leaving your downloaded area. Directions may stop without signal." |
| Back online | Queued items send quietly; one line: "Your report was sent." | nothing |
| Low-data mode on | "Low-data mode: text first, fewer pictures." | nothing |

### 8.4 Permissions: ask in context, say why, say what stays private

Ask with our own screen first, then the browser or phone prompt; never on app start.

| Permission | When | Say this | Buttons | If refused |
|---|---|---|---|---|
| Location | First "Start walking" or "Locate me" | "LANDAS needs your location to guide you. It stays on this phone." | "Allow location" · "Not now" | "You can still plan a walk by searching for a start point." |
| Notifications (walker, Hatid) | Starting Hatid | "Get a message if Hatid needs you to check in." | "Turn on messages" · "Not now" | "Hatid will still work. You won't get check-in messages." |
| Notifications (contact on the Hatid viewer) | After a tap on "Tell me when Mara arrives" | "Get a message when Mara arrives, or if Mara is late." | "Turn on messages" · "Not now" | "You won't get messages. Keep this page open to see updates." |
| Motion and orientation | Turning on "Map turns with you" | "Allow motion so the map can turn the way you face." | "Allow motion" · "Not now" | "The map will stay north-up." |
| Camera | Adding a photo to a report | "Take a photo of the barrier. Faces and plates are blurred before anyone sees it." | "Take a photo" · "Skip" | "You can send the report without a photo." |
| Profile backup (sensitive data) | In Settings only | "Back up your profiles to your account? Your profile says what you need to get around. That is private health information. It stays on this phone unless you say yes." | "Back up my profiles" · "Keep on this phone only" | nothing |

### 8.5 Confirmations: name the action, name the result

| Action | Title | Body | Buttons |
|---|---|---|---|
| Stop Hatid | "Stop sharing your walk?" | "Ana will see that you stopped sharing." | "Stop sharing" · "Keep sharing" |
| End walk early | "End this walk?" | none | "End walk" · "Keep walking" |
| Use a new route offered mid-walk | "Use the new way?" | "It avoids the blocked sidewalk. 3 min longer." | "Use new way" · "Keep this route" |
| Mark a report cleared | "Is the barrier gone?" | "Others nearby will be asked to confirm." | "Yes, it's gone" · "No, still there" |

Never "Are you sure?", never "OK / Cancel".

### 8.6 Destructive actions: say what is lost and whether it can come back

| Action | Title | Body | Buttons |
|---|---|---|---|
| Remove a downloaded area | "Remove Ermita from this phone?" | "You can download it again later." | "Remove" · "Keep" |
| Delete a profile | "Delete the profile 'Lola Remy'?" | "This cannot be undone." | "Delete profile" · "Keep profile" |
| Delete account | "Delete your account?" | "This deletes your reports, saved places and backed-up profiles from our server. Active Hatid shares stop. This cannot be undone." | "Delete my account" · "Keep my account" |
| Remove a saved place (reversible) | no dialog | "Place removed." | "Undo" |

Reversible actions get an Undo, not a dialog. Irreversible ones always say "This cannot be undone."

### 8.7 Success and arrival

| Moment | Screen | Voice |
|---|---|---|
| Arrived | "You've arrived at Mercury Drug." + "Step-free entrance on your left." | "You have arrived at Mercury Drug. The step-free entrance is on your left." |
| Arrived, entrance unknown | "You've arrived at Mercury Drug. We don't know where the step-free entrance is." | "You have arrived. We don't know where the step-free entrance is." |
| Post-trip question (at most two, AC16) | "Was the curb ramp at Pedro Gil corner usable?" | none |
| Report sent | "Report sent. People nearby will be asked to confirm it." | none |
| Pin dropped while walking | "Pinned. Finish it after you arrive." | "Pinned." |
| Saved | "Saved." | none |
| Download done | "Ermita is ready to use without signal." | none |

Post-trip answers: "Yes" · "No" · "Not sure". Never a star rating.

### 8.8 Loading

- Under 1 second: show nothing but the skeleton.
- 1–5 seconds: say what is happening, as a present-tense verb: "Finding ways to walk there", "Loading the map",
  "Downloading Ermita. 1.2 of 4.2 MB."
- Over 5 seconds: reassure and give a way out: "Still looking. Long walks take a bit longer." + "Cancel".
- Never "Please wait", never "Loading..." alone, never a percentage.

---

## 9. Safety and emergency copy

### 9.1 911 and the disclaimer

- One button, the same words in the same place: **"Call 911"**. It opens the phone dialler at once.
- Under it, once per screen: **"LANDAS is a navigation aid, not an emergency service."**
- **911** is the Philippines' national emergency number. **8888** is the government complaints hotline, never an
  emergency number. 8888 appears only on the Safety page: "To complain about a government service, call 8888. For an
  emergency, call 911."
- Onboarding, Hatid start and `/safety` (G5): "LANDAS helps you find your way. It cannot call for help on its own. In
  an emergency, call 911."

### 9.2 Never claim safety (G1)

| Say this | Not this |
|---|---|
| "Crossing with a traffic light." | "Safe crossing." |
| "Easiest" (route name) | "Safest" |
| "No lights recorded on this street." | "Unsafe street", "dangerous area" |
| "Lit streets most of the way." | "A safe way home." |
| "Hatid lets someone know where you are." | "Hatid keeps you safe." / "Hatid protects you." |
| "Ligtas (night walking) favors lit streets and open shops." | "Ligtas avoids crime." |

The route name changed from "Safest" to **"Easiest"** (DESIGN §11.3 updated). The three route names are
"Easiest", "Balanced" and "Fastest that fits".

### 9.3 Hatid (safe-walk sharing): walker and contact messages

Contacts may have never seen LANDAS: every contact message carries the gloss and the walker's name, never a pronoun
(we do not know anyone's pronouns). No "danger", no siren tone.

**Walker side**

| Moment | Text |
|---|---|
| Start sheet title | "Share your walk with Hatid (safe-walk sharing)" |
| What is shared | "Anyone with the link can see where you are, your route and when you should arrive, until you stop or arrive." |
| Duration | "Until you arrive (up to 6 hours)" |
| Honest limits | "Messages to your contacts can be late or missed. Hatid is not an emergency service." |
| Active chip | "Hatid on · Ana can see your walk" |
| Check-in (unexpected stop) | "You've stopped for a while. Are you OK?" buttons "I'm OK" · "Add 15 minutes" |
| Check-in (overdue) | "You should have arrived by 8:10 pm. Are you OK? We'll tell Ana in 3 minutes." buttons "I'm OK" · "Add 15 minutes" · "Tell Ana now" |
| Stopped | "Hatid is off. Ana can no longer see your walk." |
| Arrived (walk screen) | "Hatid (safe-walk sharing) is off. People with your link now see that you arrived." |
| Voice, first time in a session | "Hatid, safe-walk sharing, is on. Ana can see your walk." |

**Contact side (Hatid viewer and push messages)**

| Moment | Push message (title / body) | Viewer headline |
|---|---|---|
| Walk started | "Mara is sharing a walk with you" / "Hatid (safe-walk sharing) from LANDAS. Open to follow the walk to Pedro Gil Station." | "Mara is walking to Pedro Gil Station. Should arrive around 8:10 pm." |
| Updated | none | "Updated just now" (under 2 min) · "Updated a few minutes ago" (2–5 min) · "Not updated since 7:58 pm" (over 5 min) |
| Unexpected stop | "Mara has stopped for 10 minutes" / "Last seen near Taft Avenue at 7:58 pm. Mara has not checked in." | "Mara has stopped for 10 minutes near Taft Avenue." |
| Overdue | "Mara has not arrived yet" / "Mara should have arrived by 8:10 pm. Try calling Mara." | "Mara has not arrived yet. Last seen near Taft Avenue at 8:02 pm." |
| Arrived | "Mara has arrived" / "Mara arrived at Pedro Gil Station at 8:14 pm." | "Mara arrived at 8:14 pm." then "Sharing stopped at the end of the walk. You can close this page." (no place: the route is deleted at the end) |
| Stopped early | "Mara stopped sharing the walk" / "Hatid (safe-walk sharing) has ended." | "Mara stopped sharing the walk at 8:02 pm." then "LANDAS does not know how the walk ended." |
| Ran out of time | none | "Sharing ended at 9:10 pm." then "The time set for this walk ran out. LANDAS does not know how the walk ended." |
| Not found, or ended over a day ago | none | "This walk is no longer shared." (the same words for unknown links and old ones, per threat H2) |

Viewer, always visible: "Call Mara" · "Call 911", with "LANDAS is a navigation aid, not an emergency service." and
"LANDAS cannot tell if Mara is OK. If you are worried, call Mara. In an emergency, call 911." The overdue state uses
the luyang colour, never red, and no turtle (DESIGN §15).

Clock times on the Hatid viewer are the only times besides arrival time a walker or contact sees, because a worried
contact needs to know exactly how old the last position is (threat H4). DESIGN §11.7 updated to match.

---

## 10. Brand names and their glosses

| Name | English gloss | Respelling for speech only (confirm in the voice test) |
|---|---|---|
| LANDAS | path (About page only; the product name stands alone) | "LAHN-dahs" |
| Hatid | safe-walk sharing | "hah-TEED" |
| Ligtas | night walking | "lig-TAHS" |
| Tagapagmapa | community mappers | "tah-gah-pag-MAH-pah" |

The Ligtas gloss is **"night walking"**, the profile name in the brief (§0.2) and SPEC constraint 8 (Decision
2026-12-13). It is used for both the night profile and the automatic switch: "Ligtas (night walking)", "Ligtas (night walking) is on".

**When the gloss can be dropped. Decision: after its first use on a screen.**

- **First appearance on each screen:** name plus gloss. Stacked (name over gloss) in menus, cards and settings; inline
  in parentheses in running text: "Share your walk with Hatid (safe-walk sharing)."
- **Later on the same screen:** the name alone: "Hatid on".
- **Always with the gloss, no matter what:** push notifications, the Hatid viewer, share-sheet text, the first voice
  mention in a session ("Hatid, safe-walk sharing, is on."), and the accessible name of a button or control ("Hatid:
  share this walk"), because a screen-reader user can land on a control without reading what came before.
- Buttons keep the English verb: "Share with Hatid", "Turn on Ligtas", "Join the Tagapagmapa".
- Brand names carry `translate="no"` in HTML and are never translated in any language file.

**Why per screen, not once per session:** a screen is the unit people meet fresh. People arrive at any screen from a
notification, a shared link or the back button, and seniors and first-time users do not remember a gloss from three
screens ago. Repeating the gloss on every line, though, is clutter and slows screen readers; once per screen is the
balance. Voice is per session because spoken repetition every prompt would be noise.

**Not this:** "Hatid" alone in a notification; "Ligtas Mode" (mixed); "HATID" in capitals; translating the name
("Deliver"); a gloss that promises ("Hatid (stay safe)").

---

## 11. Voice prompts for guidance

AC11. Plain English, from message files, timed by the walker's measured speed. The voice ladder is: device speech
(after a passed voice test) → recorded clips → earcons plus haptics plus large text. Every prompt must make sense in
each rung on its own, so the **words carry the meaning** and sounds are cues.

### 11.1 Wording rules

| Rule | Say this | Not this |
|---|---|---|
| Action first, then the place | "Turn left at the corner." | "At the next corner, you will need to turn left." |
| One instruction per prompt | "Turn right onto Mabini Street." | "Turn right onto Mabini, then left after the bakery, then cross." |
| Cues a walker can sense | "Turn left after the crossing." "Keep the road on your right." | "Head northeast for 80 meters." |
| Coarse distances, never precise | "Turn left in about 50 meters." | "Turn left in 47 meters." |
| Landmarks over numbers when close | "Turn left at the corner." | "Turn left in 10 meters." |
| Facts about crossings, never permission | "Crossing ahead. Traffic light recorded." | "Safe to cross." / "Cross now." |
| Calm warnings with a choice | "Sidewalk blocked ahead. Finding a new way." | "Warning! Obstacle! Danger!" |
| Write for the ear | "Turn onto Saint Paul Road." "second floor" | "Turn onto St. Paul Rd." "2nd flr" |
| Full negatives in speech | "The elevator is not working." | "The elevator isn't working." ("is" and "isn't" blur in street noise) |
| Silence by default | nothing on a long straight path | "Keep going. Keep going. Keep going." |
| Same words online and offline | "Turn left at the corner." | "(Offline) Turn left at the corner." |

Street names are spoken as people say them: abbreviations are expanded by the prompt formatter (St. → Street or Saint
by a list, Ave. → Avenue, Blvd. → Boulevard, Rd. → Road, Gen. → General, Sto./Sta. → Santo/Santa). Numbers become
ordinal words for floors ("second floor"). A street with no name is "the street", "the path" or "the walkway".

### 11.2 Lead time tied to walking speed

Prompts are timed in **seconds**, from the walker's measured speed (research track A §2.1: the most common error for
blind walkers is turning too early or too late; GPS is about ±10 m in cities). All values are **provisional** and live
in `standards.json`; the blind-walker pilot sets them (DESIGN §17).

| Cue | When (at measured speed v) | Wording |
|---|---|---|
| Heads-up (crossings, stairs, elevators, problems) | about 30 s ahead, or 50 m, whichever is farther | "Crossing ahead, in about 40 meters." |
| Prepare | about 8 s ahead (settings: 6 to 12 s) | "Turn left soon, at the corner." |
| Now | when the walker is about 2 s from the turn, plus the device's speech delay | "Turn left now." |
| Reassurance (Blind & Low Vision profile only, on by default; off for others) | after 2 minutes of silence on a straight stretch | "Still on route. Keep going along Taft Avenue." |

- **Measured speed:** a rolling average of the last 30 seconds of movement, ignoring stops. Before 30 seconds of data,
  the profile's default speed.
- **Spoken distance** = v × lead time, rounded to the nearest bucket: 20, 30, 50, 75, 100, 150, 200 meters. Under 20
  meters, never say a number: say "soon" or name the landmark.
- **Slow walkers get the same seconds, not the same meters.** At 0.8 m/s, 8 s is about 6 m: the prepare cue becomes
  "Turn left soon, at the corner." At 1.4 m/s it is about 11 m and still "soon".
- A cue never repeats faster than every 4 seconds (DESIGN §9). "Repeat" (button, volume key in pocket view) replays the
  last prompt exactly.
- If two cues collide, the more important wins and the other waits: problem ahead > off route > crossing > turn >
  reassurance.

### 11.3 Crossings: what is recorded, never "safe"

A crossing prompt is up to three short sentences, in this fixed order, each a complete message:
**(1) what is ahead → (2) the signal → (3) one detail for the profile.** We never tell anyone when to cross.

| Signal recorded | Sentence (2) |
|---|---|
| Traffic light with a walker signal and sound | "Traffic light with a beeping walk signal." |
| Traffic light with a walker signal, no sound | "Traffic light with a walk signal. No sound recorded." |
| Traffic light, no walker signal | "Traffic light for cars only." |
| No signal recorded | "No traffic light recorded." |
| Unknown | "Traffic light not checked." |

| Type (sentence 1) | Example |
|---|---|
| Marked (zebra) | "Marked crossing ahead." |
| Unmarked | "Crossing ahead. No markings recorded." |
| Crossing with a middle island | "Crossing ahead, with an island in the middle." |
| Footbridge | "Footbridge ahead. 24 steps up." (never on a wheelchair route) |
| Underpass | "Underpass ahead. Ramp down." |

Profile detail (sentence 3), one at most: Blind & Low Vision: "Bumpy tiles at the curb." / "No bumpy tiles
recorded."; Wheelchair: "Curb ramps on both sides." / "Curb ramp on the far side not checked."; Cane & Senior:
"Island in the middle to rest."

At the crossing itself: **"The crossing is here."** (plus the street: "It crosses Taft Avenue."). Never "Cross now",
never "Wait", never "Go".

### 11.4 What a blind walker needs vs what a wheelchair user needs

Same voice, different content. The prompt planner picks details by profile.

| Need | Blind & Low Vision | Wheelchair & Stroller | Cane & Senior | Ligtas (night walking) |
|---|---|---|---|---|
| Orientation | Side of the road ("Keep the road on your right."), landmarks you can hear or feel | Less needed | Landmarks | Landmarks that are lit or open |
| Crossings | Full: type, signal, sound, bumpy tiles, island | Type, signal, curb ramps both sides | Type, signal, island | Type, signal, lighting |
| Curbs | Step up or down ("Step down at the curb.") | Ramp or no ramp, height ("High curb, no ramp."), unknowns | Step up or down | Only if no ramp |
| Slopes and surface | Only steep ones | Steep, rough, narrow ("Narrow sidewalk ahead.") | Steep, slippery, uneven | Rough surface in the dark |
| Stairs | Count, direction, handrail side ("12 steps down. Handrail on the right.") | Never routed; if met: "Stairs ahead. This is not your route." | Count, handrail, "Bench after the stairs." | Count |
| Elevators | Where the button side is, if known | Working status always | Working status | Working status |
| Rest stops | No | Shade or cover in rain | "Bench ahead, in about 50 meters." | Open shops ahead |
| Reassurance | Every 2 min of silence (default on) | Off | Off | Off |

### 11.5 Earcons and haptics with words

From DESIGN §9. The earcon plays first, then about 150 ms of silence, then the words. In pocket view with the screen
off, the haptic plays with the earcon. **The sound or vibration says what kind of message is coming; the words say
what it is.** A walker who cannot hear the earcon still gets the full message from the words, and a walker who cannot
hear the words (noise, speech off) gets the earcon, the vibration and the large text.

| Cue | Earcon | Vibration | Words that follow |
|---|---|---|---|
| Prepare | one soft tick | `[60]` | the prepare cue |
| Turn left | two notes falling | long-short `[400,120,100]` | "Turn left now." |
| Turn right | two notes rising | short-long `[100,120,400]` | "Turn right now." |
| Crossing ahead | three even ticks | three even pulses | the crossing sentences |
| Problem ahead | low double tone | burst then long | the problem sentence |
| Off route | three notes falling | one long `[600]` | "You are off the route. Finding a new way." |
| Arrived | three notes rising | `[100,80,100,80,500]` | "You have arrived at {placeName}." |

No earcon or vibration for: start, continue, reassurance, Hatid notices, offline notices (words only, so the six
patterns stay learnable). The practice screen in onboarding plays each pattern with its words.

### 11.6 Every prompt type: exact templates

Keys are in `messages/en.json` under `voice_` (section 13). Placeholders are pre-formatted spoken values (section
13.4): `{distance}` is already "about 50 meters"; `{side}` is "left" or "right"; `{streetName}` is expanded for speech.
Each row is one complete message. A prompt that combines rows joins **whole sentences** in the order given; nothing is
ever spliced inside a sentence.

| Key | When | Template | Cue |
|---|---|---|---|
| `voice_start` | Walk starts | "Starting your walk to {placeName}." | none |
| `voice_start_side` | Start, the road side is known | "Walk with the road on your {side}." | none |
| `voice_start_street` | Start, on a named street | "Walk along {streetName}." | none |
| `voice_continue` | After a turn, long stretch next | "Keep going along {streetName} for {distance}." | none |
| `voice_continue_path` | After a turn, unnamed path | "Keep going on this path for {distance}." | none |
| `voice_reassure` | Blind profile, 2 min silence | "Still on route. Keep going." | none |
| `voice_turn_prepare` | Prepare, no landmark | "Turn {side} in {distance}." | Prepare |
| `voice_turn_prepare_soon` | Prepare, under 20 m | "Turn {side} soon." | Prepare |
| `voice_turn_prepare_landmark` | Prepare, landmark known | "Turn {side} soon, at {landmark}." | Prepare |
| `voice_turn_now` | Now | "Turn {side} now." | Turn left / right |
| `voice_turn_now_street` | Now, named street | "Turn {side} now, onto {streetName}." | Turn left / right |
| `voice_turn_slight_now` | Slight turn | "Keep slightly {side}." | Turn left / right |
| `voice_turn_sharp_now` | Sharp turn | "Turn sharply {side} now." | Turn left / right |
| `voice_fork_now` | Fork | "At the fork, keep {side}." | Turn left / right |
| `voice_turn_around` | U-turn | "Turn around. Go back the way you came." | Off route |
| `voice_crossing_ahead` | Heads-up, marked | "Marked crossing ahead, in {distance}." | Crossing |
| `voice_crossing_ahead_unmarked` | Heads-up, unmarked | "Crossing ahead, in {distance}. No markings recorded." | Crossing |
| `voice_crossing_ahead_island` | Heads-up, island | "Crossing ahead, with an island in the middle." | Crossing |
| `voice_crossing_signal_sound` | Signal | "Traffic light with a beeping walk signal." | (joined) |
| `voice_crossing_signal_walk` | Signal | "Traffic light with a walk signal. No sound recorded." | (joined) |
| `voice_crossing_signal_cars` | Signal | "Traffic light for cars only." | (joined) |
| `voice_crossing_signal_none` | Signal | "No traffic light recorded." | (joined) |
| `voice_crossing_signal_unknown` | Signal | "Traffic light not checked." | (joined) |
| `voice_crossing_tactile_yes` | Blind detail | "Bumpy tiles at the curb." | (joined) |
| `voice_crossing_tactile_no` | Blind detail | "No bumpy tiles recorded." | (joined) |
| `voice_crossing_ramps_both` | Wheelchair detail | "Curb ramps on both sides." | (joined) |
| `voice_crossing_ramp_far_unknown` | Wheelchair detail | "Curb ramp on the far side not checked." | (joined) |
| `voice_crossing_here` | At the crossing | "The crossing is here. It crosses {streetName}." | Crossing |
| `voice_footbridge_ahead` | Footbridge | "Footbridge ahead. {count} steps up." (plural variants) | Crossing |
| `voice_underpass_ahead` | Underpass | "Underpass ahead. Ramp down." | Crossing |
| `voice_curb_ramp_ahead` | Wheelchair | "Curb ramp ahead." | none |
| `voice_curb_high_ahead` | Wheelchair, known high curb (user chose optimistic) | "High curb ahead. No ramp." | Problem ahead |
| `voice_curb_unknown_ahead` | Wheelchair, unknown | "Curb ahead. Ramp not checked." | Prepare |
| `voice_curb_step_down` | Blind, cane | "Step down at the curb." | Prepare |
| `voice_curb_step_up` | Blind, cane | "Step up at the curb." | Prepare |
| `voice_ramp_up` | Ramp | "Ramp up ahead." | none |
| `voice_ramp_down` | Ramp | "Ramp down ahead." | none |
| `voice_ramp_steep` | Steep ramp or slope | "Steep slope ahead, for about {distance}." | Prepare |
| `voice_narrow_ahead` | Wheelchair | "Narrow sidewalk ahead." | Prepare |
| `voice_rough_ahead` | Surface | "Rough ground ahead." | Prepare |
| `voice_stairs_up` | Stairs | "{count} steps up. Handrail on the {side}." (plural variants; handrail sentence only if known) | Prepare |
| `voice_stairs_down` | Stairs | "{count} steps down. Handrail on the {side}." | Prepare |
| `voice_stairs_not_route` | Wheelchair met stairs off route | "Stairs ahead. This is not your route. Finding a new way." | Off route |
| `voice_elevator_ahead` | Elevator, fresh | "Elevator ahead. Reported working today." | Prepare |
| `voice_elevator_stale` | Elevator, stale | "Elevator ahead. Not checked today. It may not be working." | Problem ahead |
| `voice_elevator_unknown` | Elevator, unknown | "Elevator ahead. We don't know if it is working." | Problem ahead |
| `voice_elevator_take` | At the elevator | "Take the elevator to the {floorOrdinal} floor." | none |
| `voice_escalator_ahead` | Escalator | "Escalator ahead, going {upDown}." | none |
| `voice_problem_ahead` | Reported problem, not blocking | "{problemSentence} In {distance}." | Problem ahead |
| `voice_problem_blocking` | Blocking problem for this profile | "{problemSentence} Finding a new way." | Problem ahead |
| `voice_problem_offer` | Blocking, a choice is shown | "{problemSentence} A new way is ready on screen." | Problem ahead |
| `voice_off_route` | 10 s off the route | "You are off the route. Finding a new way." | Off route |
| `voice_new_way` | New route found | "New way found." (then the next instruction) | none |
| `voice_no_new_way` | No route fits | "No new way fits your limits. Go back to {streetName}." | Problem ahead |
| `voice_location_weak` | GPS poor | "Your location is not clear here. The next prompt may be late." | none |
| `voice_rest_stop` | Cane & Senior | "Bench ahead, in {distance}." | none |
| `voice_unlit_ahead` | Ligtas | "No lights recorded for the next {distance}." | none |
| `voice_open_shop_ahead` | Ligtas | "Open shop ahead, on your {side}." | none |
| `voice_flood_ahead` | Flood reported | "Flooding reported ahead. Finding a new way." | Problem ahead |
| `voice_arrive_near` | About 30 s out | "{placeName} is ahead, in {distance}." | Prepare |
| `voice_arrived` | Arrival | "You have arrived at {placeName}." | Arrived |
| `voice_arrived_entrance` | Arrival, entrance known | "The step-free entrance is on your {side}." | (joined) |
| `voice_arrived_entrance_unknown` | Arrival, entrance unknown | "We don't know where the step-free entrance is." | (joined) |
| `voice_leaving_download` | Leaving the downloaded area offline | "You are leaving your downloaded area. Directions may stop without signal." | none |
| `voice_no_signal_no_download` | No signal, nothing downloaded | "No signal. Directions may stop soon." | none |
| `voice_hatid_on` | Hatid starts (first in session) | "Hatid, safe-walk sharing, is on. {contactName} can see your walk." | none |
| `voice_hatid_on_again` | Hatid starts (later) | "Hatid is on. {contactName} can see your walk." | none |
| `voice_hatid_off` | Hatid stops | "Hatid is off." | none |
| `voice_hatid_checkin` | Overdue or stop check-in | "Are you OK? Tap I'm OK on the screen." | Problem ahead |
| `voice_ligtas_on` | Night starts (first in session) | "Ligtas, night walking, is on. Routes favor lit streets." | none |
| `voice_rain_on` | Rain mode | "Rain mode is on. Routes favor covered paths." | none |
| `voice_pinned` | One-tap pin | "Pinned." | none |
| `voice_ended` | Walk ended early | "Walk ended." | none |

`{problemSentence}` comes from the report category, each a full sentence in the message file:
`voice_problem_sentence_blocked` "Sidewalk blocked ahead.", `_parked` "A vehicle is parked on the sidewalk ahead.",
`_vendor` "Stalls are blocking the sidewalk ahead.", `_hole` "Hole or open manhole reported ahead.", `_flood`
"Flooding reported ahead.", `_works` "Construction ahead.", `_other` "Problem reported ahead."

### 11.7 Sample prompts, read aloud

1. *(prepare tick)* "Turn left soon, at the corner."
2. *(three ticks)* "Crossing ahead, in about 30 meters. Traffic light not checked. Bumpy tiles at the curb."
3. "The crossing is here. It crosses Taft Avenue."
4. *(low double tone)* "Elevator ahead. Not checked today. It may not be working."
5. *(one long)* "You are off the route. Finding a new way." … "New way found. Turn right now, onto Mabini Street."
6. *(rising triad)* "You have arrived at Pedro Gil Station. The step-free entrance is on your left."

---

## 12. The LGU console voice

Officers act on numbers, so the console may show them, but **each number has a plain label and says what it is for.**
Same calm voice, slightly more formal, still plain. Dates as "13 Dec 2026"; no ISO timestamps; no internal IDs except
a short barrier reference officers need to talk about one barrier ("Barrier B-1042"). Never reporter identities,
trips or Hatid data (AC21, threat C5).

| Number | Label | Help line (what it supports) |
|---|---|---|
| 42 | "Open barriers" | "Reported by walkers and checked, not fixed yet. Schedule repairs here." |
| 9 | "Repairs scheduled" | "Mark each one resolved when the work is done. Walkers will be asked to confirm." |
| 63% | "Sidewalks checked" | "How many sidewalks we know enough about. Run a mapathon where this is low." |
| 11 | "Small areas hidden" | "11 small areas hidden to protect reporters' privacy." (More info: "We only show an area when at least 5 different people or sources reported it.") |
| 3 | "Confirmed fixed this month" | "Walkers confirmed these repairs. Include them in your report." |

| Say this | Not this |
|---|---|
| "Open barriers: 42" | "Active incidents (n=42)" |
| "11 small areas hidden to protect reporters' privacy." | "k=5 suppression applied to 11 cells." |
| "BP 344 benchmark evidence (not a compliance certificate)" | "BP 344 compliance report" |
| "This is a benchmark, not a violation." | "Non-compliant segment." |
| "Demo jurisdiction" tag on seeded data | nothing (demo data passed off as real) |

Words still banned in the console (`allowedIn` excludes `console`): disability slurs and pity words, "danger",
ISO timestamps, decimal confidence values, raw database IDs and reporter identifiers.

---

## 13. Message-file style guide

`messages/en.json` uses the inlang message format (`@inlang/plugin-message-format` 4.6, compiled by Paraglide JS 3.5
to `src/i18n/paraglide`). Components import `m` from `src/i18n/index.ts`; no text is hardcoded in components (the
`eslint-plugin-i18next` rule enforces this).

### 13.1 Key naming

`area_screen_element[_state]`, lowercase snake_case, ASCII only, stable forever (renaming a key breaks every
translation).

| Part | Values |
|---|---|
| area (first segment) | `app`, `map`, `search`, `plan`, `route`, `nav` (guidance screen), `voice` (spoken prompts), `report`, `place`, `station`, `hatid`, `hatid_viewer`, `offline`, `profile`, `settings`, `community`, `trust`, `safety`, `notif` (push), `console` |
| disclosure marker | the segment `why` (inside a "Why?" panel) or `more` (inside "More info") anywhere after the area: `route_card_why_tradeoff`, `map_checked_more_how_measured` |
| element | `title`, `body`, `button`, `label`, `hint`, `error`, `empty`, `aria` (accessible-name-only text) |

Examples: `route_card_name_easiest`, `route_card_reason_avoids_stairs`, `plan_no_route_title`,
`offline_area_remove_confirm_title`, `notif_hatid_overdue_body`, `voice_turn_now_street`, `console_open_barriers_label`.

Existing `route_*` keys for page names (`route_home`, `route_search` …) are kept as they are; new route-choice
strings use `route_card_*` and `route_why_*`.

### 13.2 Scopes the tests read

| Scope | Keys | Rules applied |
|---|---|---|
| walker | everything not listed below | all banned terms and patterns; word limits; reading level |
| why | any key with the segment `why` | banned terms except those with `"why"` in `allowedIn` |
| moreInfo | any key with the segment `more` | banned terms except those with `"moreInfo"` in `allowedIn` |
| console | `console_*` | banned terms except those with `"console"` in `allowedIn` |
| credits | `trust_data_*`, `app_credit_*` | data-source names allowed |
| coverage | `trust_coverage_*` | percentages allowed, each with a plain label (AC3) |
| safety | `safety_*` | the only place 8888 may appear, as complaints only |
| voice | `voice_*` | walker rules plus the voice word limits |

On rendered screens, the AC30 test skips text inside elements marked `data-disclosure="why"` or
`data-disclosure="more"` for the terms those scopes allow, and inside `data-scope="console"`, `"credits"`,
`"coverage"` or `"safety"` (and the map's credit control).
The same mapping is in `src/i18n/banned-terms.json` under `scopes`.

### 13.3 Sentence case and punctuation

- Sentence case everywhere: "Start walking", "Download an area". Never Title Case, never ALL CAPS (screen readers spell
  some capitals letter by letter).
- Buttons and labels: no full stop. Sentences and voice prompts: end with a full stop (speech pauses on it).
- No exclamation marks. No ellipsis character in UI text. Straight apostrophes in keys; the formatter may curl them.
- Contractions are fine on screen ("You've arrived", "don't") and avoided for negatives in voice (section 11.1).
- Numbers as numerals with a space before the unit: "40 m", "8 min", "4.2 MB".

### 13.4 Placeholders

- Descriptive camelCase names that say what they hold: `{placeName}`, `{streetName}`, `{contactName}`, `{distance}`,
  `{minutes}`, `{count}`, `{arrivalTime}`, `{side}`, `{landmark}`.
- Values are **formatted before** they reach the message: `src/i18n/format.ts` (to be written with the guidance
  engine) turns numbers into "about 50 meters", "4 min", "7:52 pm" using its own message keys (`fmt_distance_m`,
  `fmt_minutes` …) with plural variants, so units are translated too.
- `{side}` and other word placeholders take values from message keys (`word_side_left` "left", `word_side_right`
  "right"), never English literals in code.
- A placeholder never stands for a sentence fragment chosen in code ("{adjective} crossing"). If wording changes with a
  value, write one message per value.

### 13.5 Plurals and variants

Use inlang variants, never "s" added in code:

```json
"voice_stairs_up": [
  {
    "declarations": ["input count", "input side", "local countPlural = count: plural"],
    "selectors": ["countPlural"],
    "match": {
      "countPlural=one": "1 step up. Handrail on the {side}.",
      "countPlural=other": "{count} steps up. Handrail on the {side}."
    }
  }
]
```

If the handrail side is unknown, use a separate message (`voice_stairs_up_no_rail`), not an empty placeholder.

### 13.6 No concatenated fragments

- Never build a sentence from pieces: not `m.turn() + " " + m.left() + " " + m.now()`.
- Allowed: joining **complete sentences** in a fixed order for voice prompts and the "Why?" list (section 11.6),
  because each sentence translates on its own.
- Never put a variable word in the middle of a sentence where grammar could depend on it in another language (gender,
  case, word order). Write separate messages.
- Rich text uses markup placeholders: `"{#b}Hatid{/b} (safe-walk sharing)"`, never HTML in strings.

### 13.7 Translator notes

The inlang JSON has no comments, so notes live in **`messages/notes.json`** (not loaded by Paraglide: its path pattern
reads only `messages/{locale}.json`). Same keys as `en.json`; each value is an object:

```json
{
  "voice_crossing_signal_unknown": {
    "note": "Spoken during walking. Describes a fact only. Never say the crossing is safe.",
    "spoken": true,
    "maxWords": 8,
    "sample": {}
  },
  "voice_turn_now_street": {
    "note": "Spoken at the moment of a turn. Action first. 'side' is left or right.",
    "spoken": true,
    "maxWords": 10,
    "sample": { "side": "left", "streetName": "Mabini Street" }
  }
}
```

A note is required for every key that has a placeholder, every `voice_` and `notif_` key, and every brand-name
message. The plain-language test uses `sample` to render placeholders before scoring.

### 13.8 Ready for another language

- Layouts take +30% text without clipping (DESIGN §12).
- Brand names keep `translate="no"` and are never translated.
- No idioms, puns or cultural references that need explaining.
- Dates and times go through `Intl` with the active locale; never written by hand.
- Search keeps understanding Filipino place words (SPEC constraint 8); that is search data, not UI copy.

---

## 14. Word list

One word for one thing. Use the left column everywhere a walker can see or hear.

| Use | For | Not |
|---|---|---|
| route | a planned way to walk | path (except a physical footpath), itinerary, trip plan |
| walk | the trip in progress | navigation session, journey |
| street | any public way in plain talk | segment, edge, way, link |
| sidewalk | the walking strip beside a road | pavement, footway, kerbside |
| curb / curb ramp | the edge step and its ramp | kerb, dropped kerb |
| elevator | a lift in a station or building | lift |
| crossing | a place to cross a road | crosswalk, pedestrian crossing node |
| bumpy tiles | tactile paving | tactile paving, TWSI |
| step-free | no steps at all | accessible (vague), barrier-free |
| barrier | something that blocks a walker | obstacle (in UI), incident |
| problem | a reported temporary issue | hazard (in UI), alert, incident |
| report | what a walker sends | ticket, submission |
| checked | known details | verified, confidence, coverage |
| downloaded / saved on this phone | offline data | cached, offline pack, PMTiles |
| your location | the phone's position | GPS, geolocation, coordinates |
| arrival time | when you get there | ETA |
| place | a destination | POI, venue (in walker UI) |
| Finding a new way | rerouting | Rerouting, recalculating |
| your limits | profile hard limits | constraints, filters, parameters |
| check in | Hatid "are you OK" | ping, heartbeat |

---

## 15. Sources

All read on 2026-12-13 unless noted.

**Plain language**
- digital.gov, Plain Language Guidelines: https://digital.gov/guides/plain-language (via the `landas-plain-copy`
  skill sources, read 2026-12-13).
- GOV.UK, Writing to GOV.UK standards (the old `gov.uk/guidance/content-design/writing-for-gov-uk` now redirects
  here): https://guidance.publishing.service.gov.uk/writing-to-gov-uk-standards/writing-guidelines/ (no page date).
- W3C WAI, Making Content Usable for People with Cognitive and Learning Disabilities (COGA), Working Group Note
  29 April 2021: https://www.w3.org/TR/coga-usable/ (Objective 3, clear words, literal language, user story 3.3.3
  "words rather than numbers", pattern 4.5.12 familiar units).
- W3C, Understanding WCAG 2.2 SC 3.1.5 Reading Level (AAA, lower secondary education level):
  https://www.w3.org/WAI/WCAG22/Understanding/reading-level.html
- Flesch–Kincaid grade formula: Kincaid, Fishburne, Rogers and Chissom, 1975, "Derivation of new readability formulas
  for Navy enlisted personnel", Naval Technical Training Command research branch report 8-75 (formula as used in
  section 3).

**Voice UI and guidance**
- Google, Conversation design guidelines: https://developers.google.com/assistant/conversation-design/welcome (short
  prompts, one action, write for the ear; via the `landas-plain-copy` skill, read 2026-12-13).
- Ohn-Bar, Guerreiro, Kitani and Asakawa, "Variability in reactions to instructional guidance during smartphone-based
  assisted navigation of blind users", IMWUT 2018 (timing by walking speed; turning too early or late is the most
  common error), as summarised in `docs/research/A-users-accessibility-law-comparables.md` §2.1 (S20).
- Blattner, Sumikawa and Greenberg, "Earcons and icons: their structure and common design principles",
  Human–Computer Interaction 4(1), 1989 (earcons supplement, never replace, other channels).
- `docs/RESEARCH.md` §2 and track A §2.1 (coarse distances, landmark anchoring, crossing templates that state the
  unknown, 5–6 haptic patterns).

**Disability-inclusive language**
- National Council on Disability Affairs (Philippines), "Advisory on communicating disability", 2010-01-21:
  https://ncda.gov.ph/2010/01/21/advisory-on-communicating-disability/ (uses "persons with disabilities"; asks for
  respectful communication in all media).
- United Nations Office at Geneva, Disability-Inclusive Language Guidelines:
  https://www.ungeneva.org/en/about/accessibility/disability-inclusive-language (page read 2026-12-13; it links the
  guidelines' term tables, pp. 17–20, which could not be fetched from here: the UN Digital Library returned 403).
- National Center on Disability and Journalism, Disability Language Style Guide (last updated summer 2021):
  https://cronkite.asu.edu/ncdj/disability-language-style-guide (ask people's preference; many blind people prefer
  "blind person"; avoid "suffers from" and "handicapped").
- Médecins Sans Frontières, Editorial guidance on disability inclusion, July 2021:
  https://disabilityinclusion.msf.org/assets/files/Editorial-guidance_July2021.pdf (cites the UN guidelines; "wheelchair
  user", not "wheelchair-bound"; found by search 2026-12-13, not read in full).
- VERA Files and The Asia Foundation, "Getting It Right: Reporting on Disability in the Philippines", 2015:
  https://asiafoundation.org/publication/getting-it-right-reporting-on-disability-in-the-philippines/ (found by search
  2026-12-13, not read in full; recommended for the persona-walkthrough interviewers).
- Republic Act 7277, Magna Carta for Persons with Disability (as amended by RA 9442), for the legal term "persons with
  disability".

**Tooling**
- `@inlang/plugin-message-format` 4.6.4 README (variants and plurals, markup placeholders), read from
  `node_modules/@inlang/plugin-message-format/README.md`.

**Writing references**
- `landas-plain-copy` (project rules; the base of sections 1, 3, 8 and 11).
- `ux-copy` (error, empty-state, confirmation and loading patterns).
- `plain-language-design` (the five-second, jargon, action and sentence-length tests;
  readability benchmarks).

**Project documents**
- `SPEC.md` (Standing Rule 11, non-negotiable #7), `SPEC.md` (constraints 8 and 12; AC3, AC6, AC11, AC17, AC20,
  AC21, AC24, AC30), `DESIGN.md` §0, §3, §9, §11, §12, §15, `docs/THREAT_MODEL.md` (G1–G5, H2, H4, H7, C5).
