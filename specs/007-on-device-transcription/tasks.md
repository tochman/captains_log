---
description: "Task list for on-device transcription with the cloud as fallback"
---

# Tasks: Transcribe on the phone, with the cloud as fallback

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: REQUIRED (constitution I). Tests first and seen failing, in every phase. Coverage stays at 85% or more on all four metrics in every workspace. Native code is checked by building it and by the device checks in quickstart.md.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel
- **[Story]**: US1 to US4 from spec.md

---

## Phase 0: Decision gate

- [x] T001 (DONE 2026-12-12 on the tablet: gate met with the Swedish-or-English rule, see research.md R4) Measure the language-detection accuracy of the multilingual `tiny` model on the spike's recordings (the nine owner recordings and the eleven text-to-speech clips, Swedish, English and the mixed one): add a detect call to the spike harness in `spikes/whisper-android/`, record the result in research.md R4. Go if every owner recording is detected correctly (the mixed one as Swedish) and at most one TTS clip is wrong; otherwise return to the owner for the language-switch alternative

## Phase 1: Foundational (server and shared)

- [x] T002 [P] Shared schemas in `shared/src/api.ts`: `TranscribedBy`, `TranscriptRequest`, `transcribedBy` on the item status and review payload; test first in `shared/test/api.test.ts`
- [x] T003 Server: migration adding `pending_items.transcribed_by` (default `CLOUD`) in `server/src/db.ts`, store support in `server/src/pending/store.ts`; test first (old database gains the column; new items default; value round-trips)
- [x] T004 Server: `PUT /api/items/:id/transcript` in `server/src/http/routes/items.ts` and the pipeline start in `server/src/pending/pipeline.ts` (starts at waiting-for-composition, `PHONE`, idempotent, 409 on conflict, 400 on empty/oversize/unknown language, owner session only, nothing logged), with `transcribedBy` in status and review; tests first in `server/test/integration/transcript-upload.test.ts` including a log-leak check and that composition proceeds (FR-L10, V7)
- [x] T005 [P] Privacy information in `server/src/http/routes/privacy.ts` and the app's Privacy screen: where audio and transcript go in each path, and the Hugging Face download (FR-L13, V8); test first

**Checkpoint**: the server accepts a transcript and labels the entry.

## Phase 2: User Story 1 and 3 - local path with cloud fallback (P1)

### Tests first ⚠️

- [ ] T006 [P] [US1] `app/test/transcribe/router.test.ts`: every route and reason (V1)
- [ ] T007 [P] [US1] `app/test/transcribe/catalogue.test.ts`: every model has a size and a 64-character SHA-256, URLs are HTTPS on the two allowed hosts, roles are covered, and the defaults are the ones in the contract (V9)
- [ ] T008 [P] [US1] `app/test/screens/journal-flow-local.test.tsx` with a fake engine and a recording fetch: local path sends only the transcript and never audio; the transcribing step and its progress; the review label; failures, other language, low memory and an empty transcript each fall back to the cloud with a notice; a slow engine does not hand over; one recording at a time; a restart resumes (V2, V3, V4)
- [ ] T009 [P] [US1] `app/test/api/client.test.ts`: `uploadTranscript`

### Implementation

- [ ] T010 [US1] `app/src/transcribe/` : the `LocalTranscriber` port, a fake engine, the catalogue and the router (T006, T007)
- [ ] T011 [US1] `app/src/api/client.ts` `uploadTranscript` (T009)
- [ ] T012 [US1] Submit flow in `app/src/screens/JournalFlow.tsx`: choose route, show "Transcribing on this phone" with progress, upload transcript or audio, fall back with a reason, per-recording state beside the queued file for resume (T008)
- [ ] T013 [US3] Review label and fallback notice ("Transcribed on this phone" / "Transcribed in the cloud", with the plain reason when the cloud was used unexpectedly), no journal text in either (FR-L08)

**Checkpoint**: with a fake engine, the whole local and fallback flow works and is tested.

## Phase 3: User Story 2 - download the models (P1)

- [ ] T014 [P] [US2] Tests first for the model manager with a fake plugin: download, progress, cancel, resume, verify, wrong checksum deleted and never used, not enough space, Wi-Fi only, removal, and state after restart (V5)
- [ ] T015 [US2] `app/src/transcribe/manager.ts` (T014)
- [ ] T016 [P] [US2] Tests first: Settings "Transcription" section states in words, download, cancel, delete, "cloud only", "allow mobile data", "better Swedish", axe, keyboard, touch sizes (V6)
- [ ] T017 [US2] `app/src/screens/SettingsTranscription.tsx` and styles (T016)
- [ ] T018 [US2] The one-time offer to download after first sign-in; nothing starts without the owner's action (FR-L03)

**Checkpoint**: models can be managed with a fake plugin.

## Phase 4: Native engine and plugin (device-checked)

- [ ] T019 Vendor `whisper.cpp` v1.9.6 at its pinned commit into `app/android/` and build it for `arm64-v8a` with the spike's changes (optimised native build, language and thread parameters, UTF-8-safe segment text), from `spikes/whisper-android/whisper-android-spike.patch`; the app's minimum API stays 24 and the engine is off below API 26
- [ ] T020 The `:whisper` service in its own process, with a bound interface; a crash rejects the call and the service restarts on the next one
- [ ] T021 The `Transcribe` plugin per contracts/plugin.md: `status`, `download` (Range resume, SHA-256, free space, Wi-Fi only), `cancel`, `remove`, `detectLanguage`, `transcribe` (MediaCodec decode to 16 kHz), events; path restriction; no logging of text or paths
- [ ] T022 JS binding and wiring in `app/src/main.tsx`; on a non-native platform the engine is absent and the cloud is used
- [ ] T023 Build, install on the tablet and the phone, and run the device checks in quickstart.md; record what was and was not run in `docs/testing.md` (V-device list)

**Checkpoint**: the real engine runs behind the tested flow.

## Phase 5: User Story 4 - better Swedish (P3)

- [ ] T024 [US4] Tests first, then the catalogue entry, the setting and the router rule: KB-Whisper small is used for Swedish only when downloaded and selected; the default otherwise
- [x] T025 [US4] (DONE 2026-12-12: on the A56, KB-Whisper small takes 16 to 17 s for a 42 s recording and keeps the same quality, so it is worth offering; it is too slow on the tablet, 42 s. Recorded in specs/006-whisper-spike/results.md) Measure KB-Whisper small on the phone (spike harness) and record whether to offer it, in `docs/testing.md`

## Phase 6: Polish and documentation

- [ ] T026 [P] Update `docs/features/epic-02-…` (US-0206), `docs/FEATURES.md`, the release plan, `CHANGELOG.md`, `docs/testing.md`, `deploy/DEVICE-GUIDE.md` (downloading the models) and the privacy documentation
- [ ] T027 [P] Re-run the spike scoring through the app (SC-005) and record the numbers
- [ ] T028 Run the full suite, `npm run coverage` (85% or more on all four metrics in every workspace), `npm run lint` and `npm run typecheck`; report exactly what was and was not verified, including which device checks were run

---

## Dependencies

- T001 before Phase 2's router (T006, T010) is final; T002 to T005 can start at once.
- Phase 2 needs Phase 1 for the upload endpoint; Phase 3 and Phase 2 can run side by side with the fake plugin.
- Phase 4 needs Phases 2 and 3 for the contracts it implements.
