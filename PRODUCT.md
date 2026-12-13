# Product

<!-- impeccable:product-schema 1 -->

> Based on `SPEC.md`
> and `docs/RESEARCH.md`. No interview was conducted; every fact below is taken from
> those files, and the few inferences are marked *(inferred)*. `SPEC.md` stays the decision of record for scope.

## Platform

web

(A responsive web app and installable PWA; an Android build wraps the same web app with Capacitor for screen-off
guidance. The design language is the web app's own, not native Material or iOS.)

## Stack

Decided during review in `docs/RESEARCH.md` §3: Vite + React 19 SPA, MapLibre GL JS over self-hosted PMTiles,
Paraglide i18n, vite-plugin-pwa, Capacitor Android shell.

## Users

- Wheelchair users and stroller pushers who need continuous step-free routes and working lifts.
- Seniors and cane or crutch users who need even, gentle, covered paths with places to rest.
- Blind and low-vision walkers who travel by voice, haptics and screen reader and rarely look at a map.
- Night-shift workers and late commuters walking home after dark (*Ligtas*), who want someone to know they arrived.
- Caregivers who plan for someone else and follow a shared trip.
- Everyday commuters who want dry, practical walks to transit.
- Community mappers, moderators and venue staff who keep the data true.
- LGU and PDAO officers who read verified barriers at a desk and plan repairs against BP 344.

## Product Purpose

LANDAS (Filipino for "path") is a walking map for the Philippines that tells each person whether a street fits
their body, at this hour and in this weather, and then guides them along it with the phone in their pocket.
Success: people with disabilities and seniors reach places on routes that really work for them, more often than
with mainstream maps, and verified barriers reach the officials who can fix them.

## Positioning

Every street attribute is shown as known-good, known-bad or unknown for the active profile, and unknowns are said
out loud instead of hidden or guessed. Routes are built from real OpenStreetMap sidewalks, crossings, steps and kerbs,
not road centrelines. No mainstream map in the Philippines does this, and the honesty about missing data is the core
claim.

## Operating Context

- Phones held one-handed on crowded, uneven sidewalks under tropical noon glare, in rain, and on dark streets at
  night; a mid-range Android on a slow prepaid connection is the baseline device.
- Guidance often runs with the screen dimmed or off (Capacitor build), so voice, earcons and vibration carry the
  information.
- v1.0 is English only (scope change, 2026-12-13), in plain language at a low reading level; many users rely on a screen reader. Filipino feature names stay as brand names with an English gloss. Strings live in message files so other languages can be added later; OSM place names are Filipino and must render (ñ, accented vowels).
- The LGU console is read on a desktop in a municipal office.

## Capabilities and Constraints

See `SPEC.md` (AC1 to AC29). Constraints that shape design: a real vector map is always the centre; three-state
data on every attribute; all text from message files (English only in v1.0, layouts allow ~30% expansion); offline guidance; WCAG 2.2 AA; no paid
services; open-source licences only for fonts, icons and data.

## Brand Commitments

- Name: LANDAS (wordmark), Filipino meaning "path". Brand names kept in Filipino, each with a short
  English gloss where it appears: *Hatid* (safe-walk sharing), *Ligtas* (night mode), *Tagapagmapa* (community mappers).
- Tone from the brief: calm, clear, trustworthy, polished and quiet; "a navigation aid, not an emergency service";
  Hatid "lets someone know where you are", never "protects you"; no "danger zone" labels (RA 11313).

## Evidence on Hand

No photographs, testimonials or partner logos exist. Real data comes from OSM, PSGC, Project NOAH and the pipeline;
demo LGU jurisdictions are seeded and must be marked as demo. Nothing else may be invented.

## Product Principles

1. Say what we know, what is wrong, and what we do not know, in that order of clarity.
2. Never ask the walker to look at the phone when a sound or a vibration can say it.
3. The map is the product; every map fact also exists as words.
4. Calm under stress: warnings are plain, never alarming; emergencies are one tap away and clearly separate.
5. Works on the cheapest phone in the worst signal first.

## Accessibility & Inclusion

WCAG 2.2 AA minimum (AAA body contrast where possible), screen readers (TalkBack, NVDA, VoiceOver), keyboard on
desktop, 200% text, colour-blind-safe map styling, large touch targets, reduced motion, low reading level, English voice
guidance. Mobility profiles are sensitive personal information (RA 10173) and stay on the device by default.
