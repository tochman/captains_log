# Implementation Plan: Transcribe on the phone, with the cloud as fallback

**Branch**: `031-on-device-transcription-spec` (spec) | **Date**: 2026-12-12 | **Spec**: [spec.md](spec.md)

## Summary

The phone gets a speech engine (`whisper.cpp`, built for `arm64-v8a`) inside the app, and speech models that the owner downloads afterwards. When the models are ready, a submitted recording is transcribed on the phone and only the transcript goes to the server; otherwise the recording is uploaded as today.

Four parts:

1. **Engine and plugin** (Android): `whisper.cpp` v1.9.6 with the spike's fixes (optimised native build, language and thread parameters, UTF-8-safe text), run in a **separate Android process** so a native crash cannot take the app down, behind a small Capacitor plugin: `status`, `download`, `cancel`, `remove`, `transcribe`. The engine decodes the app's recordings (webm/Opus, mp4/AAC).
2. **Model manager** (app + plugin): a fixed catalogue (name, language role, URL on Hugging Face, size, SHA-256), resumable downloads with Wi-Fi-only default and a free-space check, verification before use, removal, and a Settings section.
3. **Flow and fallback** (app): the submit step chooses local or cloud, shows "Transcribing on this device", and falls back to the cloud on any failure, saying so. Language is decided by a small multilingual model, then Swedish, English or the cloud.
4. **Server**: `PUT /api/items/{id}/transcript` (a transcript from the phone starts the entry at "waiting for composition", idempotent), a `transcribed_by` field on the entry (`PHONE` or `CLOUD`), updated privacy information. The OpenAI adapter and the audio path are unchanged.

## Technical Context

**Language/Version**: TypeScript (app, server, shared); Kotlin/Java and C (engine, plugin, JNI), NDK r29, CMake 3.22.1 on the host.

**Primary Dependencies**: `whisper.cpp` v1.9.6 (MIT), vendored as the git submodule `third_party/whisper.cpp` at the pinned commit `96ec4d9…` (`.gitmodules`), built by the app's Gradle build; OpenAI Whisper weights (MIT) and KBLab KB-Whisper (Apache-2.0) as downloaded data. No new JavaScript dependency. Capacitor 8 plugin API (the app already has a local plugin, `AppSettingsPlugin`).

**Storage**: models in the app's private files directory; the recording and its state stay in the existing app-private storage (`Directory.Data`). Server: one new column on `pending_items`. Nothing new in Drive.

**Testing**: Vitest. The engine is behind a port (`LocalTranscriber`), so every flow test uses a fake engine and a fake file server. Server: integration tests with `buildTestServer`. Native code (plugin, service, JNI) is checked by building it and by device checks, because the suite cannot run Android native code; the spike's scoring script (`server/test/eval/transcribe-eval.ts`) scored the spike's recordings; running it through the app (SC-005) was closed by the owner as not measured. No real network or journal data in the suite.

**Target Platform**: Android phone and tablet, `arm64-v8a`, API 26 and newer for the engine (the app's minimum stays 24 and older devices use the cloud).

**Project Type**: mobile app + web API.

**Performance Goals**: a 60 s recording transcribed in at most 30 s with the default models (spike: base models about 11 to 16 s on the tablet). One recording at a time.

**Constraints**: audio never leaves the phone in the local path; a native crash must not kill the app; no model in the app package and no downloaded code; no content in logs; the cloud path keeps working unchanged.

**Scale/Scope**: one owner, two devices.

## Constitution Check

*GATE: passes before research. Re-checked after design.*

| Principle | Result |
|---|---|
| I Test-first | Pass for the TypeScript flow, model manager and server (fake engine, fake file server). The native layer cannot be unit-tested in the suite; it is covered by a thin interface that is, by building it in a documented step, and by device checks listed in `quickstart.md`. **Recorded in Complexity Tracking.** |
| II Coverage gate | Pass for `app/src` and `server/src`. The Kotlin/C code is outside the Vitest coverage; the same rule that excludes `app/android/**` today applies, and the native part is kept small. |
| III Author's voice | Not affected: the transcript is passed on unchanged; composition is unchanged. |
| IV Explicit approval | Pass. Downloading models needs the owner's action; nothing is written to the journal differently. |
| V Google Docs is the journal | Pass. No change to what is written to Drive. |
| VI Recovery without silent loss | Pass by design: the recording stays on the phone until saved or discarded; an entry waiting to be transcribed survives restarts; every failure ends in the cloud path or a plain message. |
| VII Privacy & security | **Improves**: no audio to a provider in the normal case. New outbound traffic is only model downloads from Hugging Face (no journal data); checksums fixed in the app; the privacy information is updated; no transcript or audio in logs; the new endpoint is owner-only. |
| VIII Replaceable providers & simple architecture | Pass. The local engine is a second implementation of "turn a recording into text" behind a port; the cloud adapter stays. Native code is isolated behind the plugin. One new dependency (the vendored engine) is justified by the measured need (spec 006). |
| IX Thadeus LCARS & accessibility | Pass by design: the new Settings section and the transcribing step use the existing components, state in words, touch targets, axe tests. |

**Re-check after design**: no change. One justified exception below.

## Project Structure

### Documentation (this feature)

```text
specs/007-on-device-transcription/
├── plan.md  research.md  data-model.md  quickstart.md  tasks.md
├── contracts/
│   ├── http-api.md        # PUT /api/items/{id}/transcript, item fields
│   └── plugin.md          # the Capacitor plugin and the model catalogue
└── checklists/requirements.md
```

### Source Code (repository root)

```text
shared/src/api.ts                         # TranscribedBy, transcript request, item status field
server/
├── src/http/routes/items.ts              # PUT /api/items/:id/transcript
├── src/pending/{pipeline,store}.ts       # start an item from a transcript; transcribed_by
├── src/db.ts                             # migration: pending_items.transcribed_by
├── src/http/routes/privacy.ts            # privacy information text
└── test/…
app/
├── src/transcribe/                       # port, model catalogue, manager, router (local or cloud), fake engine
├── src/screens/{JournalFlow,SettingsTranscription}.tsx
├── src/api/client.ts                     # uploadTranscript
├── src/main.tsx                          # wires the plugin
└── android/                              # native: engine library, :whisper process service, plugin
    └── app/src/main/{java,cpp}/…         # plugin, service and JNI, from the spike's patched example (spikes/whisper-android); the engine itself is the submodule third_party/whisper.cpp
spikes/whisper-android/                   # reference only; not built by the app
```

**Structure Decision**: TypeScript logic (the choice between local and cloud, the model manager, the state machine) sits in `app/src/transcribe` behind ports so it is fully testable; Android native code is a thin plugin plus a service in its own process, ported from the spike.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| Native engine, service and plugin are not covered by the Vitest suite | The suite cannot run Android native code | An emulator test would need an emulator and real models, which the project does not have; a thin native layer behind a tested port plus the device checks in `quickstart.md` is the smallest honest alternative |
| A second Android process for the engine | A native abort (seen in the spike) kills the whole app | Running in-process would let one bad segment take down a recording in progress |
