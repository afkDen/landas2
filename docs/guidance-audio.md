# Offline English guidance clips

The [phrase catalog](../pipeline/voice/phrases.json) maps each cue to one static
file at `/guidance/<id>.mp3`. No location, name, route or user recording enters
the pipeline. Only the MP3s belong in the client. Use these after a user enables
guidance if tested local device speech is unavailable. Keep text, haptics and
earcons available. Cache the clips before relying on them offline.

Use `prepare-*` for advance notice and the matching short ID for the immediate
turn. The `kerb` cue uses the US spelling “curb” for pronunciation. Arrival
describes proximity. Crossing says “Crossing recorded ahead. Check your
surroundings.” It gives no permission to cross and cannot announce live
conditions, crossing type or signal details. Preserve any known details and
unknowns in the full guidance flow. Interrupt reassurance for urgent cues.

## Sources and terms

Checked 16 December 2026.

- The [publisher's voice listing](https://brycebeattie.com/files/tts/) marks
  the single-speaker medium LJ Speech voice public domain. The
  [publisher's download](https://sfo3.digitaloceanspaces.com/bkmdls/lj-med.onnx)
  and the pinned repository download matched byte for byte by SHA-256
  (`6f52a751e2349abe7a76735eb09dc1875298c77ea2342ffd2fef79ff81b87f22`).
- The [repository](https://huggingface.co/rhasspy/piper-voices/tree/58a8b9408e89ae616f72cdef2df05ebce43aa58d)
  displays MIT. Its [voice card](https://huggingface.co/rhasspy/piper-voices/blob/58a8b9408e89ae616f72cdef2df05ebce43aa58d/en/en_US/ljspeech/medium/MODEL_CARD)
  identifies the [LJ Speech dataset](https://keithito.com/LJ-Speech-Dataset/),
  whose publisher confirms US public domain status. That statement alone
  does not establish status in every country.
- The [Windows synthesis release](https://github.com/rhasspy/piper/releases/tag/2023.11.14-2)
  has an [MIT source licence](https://github.com/rhasspy/piper/blob/2023.11.14-2/LICENSE.md).
  Bundled dependencies have separate terms. Neither runtime nor weights,
  training recordings or FFmpeg are distributed with the clips.
- The publisher lists no additional output restriction. The pack contains
  original static prompts rendered locally with the published voice, without
  cloning or custom training. Apply the project's [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)
  voice policy only to rights the project controls. No separate worldwide
  clearance or upstream CC0 grant for rendered audio was found.

## Rebuild from the app root

Use Windows x64, Python 3.11+, curl.exe, FFmpeg with libmp3lame (tested with
9.0.1), and the app's existing Playwright and Chromium. Only the first command
downloads anything. Downloads, extracted binaries and WAVs stay under
`node_modules/.cache/guidance`. The script checks all three input hashes.

```powershell
python pipeline/voice/generate.py --fetch
python pipeline/voice/generate.py
node pipeline/voice/check.mjs
```

The encoder targets -18 LUFS and -2 dBTP, mono 22.05 kHz MP3 at 64 kb/s.
Synthesis can vary between runs. Refresh the evidence after each rebuild.
The initial 1,355,932 bytes of WAV became 259,020 bytes of MP3.

## Verification

[Saved results](../pipeline/voice/decode-results.json) include the exact phrase,
MP3 size, digest, duration and decoded levels per file. The check passes local
bytes to Chromium's Web Audio decoder in two offline contexts and compares
results. It rejects silence, peaks at or above full scale, non-mono clips and
durations outside 0.5 to 5 seconds. Both viewports passed for all 17 files.

The [browser integration check](../tests/e2e/voice-pack.spec.ts) also waits for
service worker control, goes offline and reloads. Both Chromium viewports played
the muted sample to completion and decoded every cached MP3. Muted playback
does not measure audible quality. Check device speech failure, cue timing and
interruption separately during navigation.
Listen on a physical phone in airplane mode with a screen reader and check
pronunciation, audibility and comprehension before field use.
