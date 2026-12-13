# Spike Specification: On-device transcription with whisper.cpp

**Feature Branch**: `006-whisper-spike` | **Created**: 2026-12-12 | **Status**: Done and converged (2026-12-13): decision go (2026-12-12), built as spec 007 | **Story**: US-0205 (EPIC-02), planned for v0.0.2

**Input**: owner request (2026-12-12): "do a spike and test on one of our devices (the tablet), and then we decide." Candidate approach: the `whisper.cpp` library on Android (reference: `ggml-org/whisper.cpp` Android example; the demo `mikeesto/whispercpp-android` is only a pointer, not a base).

This is a **time-boxed experiment, not a feature**. Its output is a decision, recorded in `results.md`. Nothing from it is merged into `app/` or `server/` or described as delivered. If the decision is "go", a separate spec (with its own plan, tasks and API changes) follows.

## Why

Today the phone uploads audio and the server sends it to OpenAI for transcription. Transcribing on the phone would keep the audio on the phone (the open privacy item in US-0007), and could work without a connection. It is only worth doing if Swedish and English quality, speed on a real device, memory and size are acceptable.

## Questions the spike must answer

| # | Question | Measured by |
|---|---|---|
| Q1 | **Quality**: how close is on-device transcription to the current cloud transcriber for the owner's Swedish and English dictation? | Word error rate (WER) per language and model against the known fictional script, next to the cloud transcriber on the same audio |
| Q2 | **Speed**: how long does a one-minute and a five-minute recording take on the tablet? | Wall-clock time and real-time factor (processing time ÷ audio time), cold and warm, per model and thread count |
| Q3 | **Memory and heat**: does it run alongside the app on a 3.4 GB tablet without being killed or throttled hard? | Peak memory (`dumpsys meminfo`), any crash or kill, thermal note after a five-minute run |
| Q4 | **Footprint**: how big are the models and the native library, and how would a model reach the phone? | File sizes, library size per ABI, a short note on delivery options |
| Q5 | **Audio path**: can the audio the app records (WebView `MediaRecorder`: `audio/webm` with Opus, or `audio/mp4` with AAC) be decoded to 16 kHz PCM on the device in reasonable time? | A decoder run on recordings in both containers, with timing |
| Q6 | **Integration**: can the library be wrapped as a Capacitor plugin that the WebView calls and that returns text? | A sketch or minimal working call; not a finished plugin |

## Go / no-go criteria (proposed; the owner confirms them before the spike starts)

**Go**: at least one model meets all of:
- **Quality**: WER at most 5 percentage points worse than the cloud transcriber, for both Swedish and English, and at most 15% absolute for Swedish.
- **Speed**: a 60-second recording is transcribed in at most 30 seconds on the tablet (real-time factor 0.5 or better), leaving the rest of the 60-second budget in SC-001 for upload and composition. A five-minute recording finishes without a crash.
- **Memory**: peak memory under 1 GB.
- **Size**: the model file is 250 MB or less.

**Conditional**: a model nearly meets the criteria, or only meets them with a larger model or a Swedish fine-tune that needs a second, smaller spike. Say what.

**No-go**: no candidate meets the quality and speed criteria on the tablet. Cloud transcription stays, and US-0007 handles the privacy side by account settings.

The tablet (Galaxy Tab A9+, Snapdragon 695, about 3.4 GB RAM) is the slower of the two devices. A pass there is expected to hold on the phone; a fail may not be a fail on the phone, and the report says so.

## Constraints (hard)

- **No real journal content.** Audio is only the fictional scripts: the existing synthetic dictations in `server/test/eval/dictations.json`, and longer fictional scripts written for the spike. The owner may read them aloud on the tablet. Real entries, recordings and the archive are never used (constitution, product constraints).
- **Nothing ships.** Spike code lives outside the product source (`spikes/whisper-android/`), is not built by CI, is excluded from lint and coverage, and is not part of `app/`.
- **Licences are checked before any model is used**: the library, each model's weights and any fine-tune. Anything that is not clearly permissive is reported, not used.
- **Pinned versions.** The `whisper.cpp` revision and every model's file hash are recorded so the results can be reproduced.
- **Cloud baseline uses fictional audio only**, through the existing transcriber adapter and the owner's provider key.

## Out of scope

User interface, API or pending-item changes, a production plugin, model download and update, on-device composition, and any change to how entries are saved.

## Deliverable

`specs/006-whisper-spike/results.md`: the measurements in tables, what was and was not verified, the recommendation (go, conditional or no-go) and, if go or conditional, the outline of the follow-up spec.

## Assumptions

- The tablet (`SM-X216B`, Android 15, arm64-v8a) is attached by USB with debugging allowed; the Android NDK and CMake are not installed yet and are added to the SDK for this spike.
- The macOS voices Alva (Swedish) and Daniel (English, UK) can produce repeatable clean audio from the scripts. That audio is a controlled baseline and is more favourable than a person speaking into a tablet, so the owner-read recordings carry the decision.
- The cloud transcriber's quality on the same audio is the reference to beat, not a perfect transcript; the script text is the ground truth for WER.
