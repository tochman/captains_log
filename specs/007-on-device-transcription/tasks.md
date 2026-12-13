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

- [x] T006 [P] [US1] `app/test/transcribe/router.test.ts`: every route and reason (V1)
- [x] T007 [P] [US1] `app/test/transcribe/catalogue.test.ts`: every model has a size and a 64-character SHA-256, URLs are HTTPS on the two allowed hosts, roles are covered, and the defaults are the ones in the contract (V9)
- [x] T008 [P] [US1] `app/test/screens/journal-flow-local.test.tsx` with a fake engine and a recording fetch: local path sends only the transcript and never audio; the transcribing step and its progress; the review label; failures, other language, low memory and an empty transcript each fall back to the cloud with a notice; a slow engine does not hand over; one recording at a time; a restart resumes (V2, V3, V4)
- [x] T009 [P] [US1] `app/test/api/client.test.ts`: `uploadTranscript`

### Implementation

- [x] T010 [US1] `app/src/transcribe/` : the `LocalTranscriber` port, a fake engine, the catalogue and the router (T006, T007)
- [x] T011 [US1] `app/src/api/client.ts` `uploadTranscript` (T009)
- [x] T012 [US1] Submit flow in `app/src/screens/JournalFlow.tsx`: choose route, show "Transcribing on this device" with progress, upload transcript or audio, fall back with a reason, per-recording state beside the queued file for resume (T008)
- [x] T013 [US3] Review label and fallback notice ("Transcribed on this device" / "Transcribed in the cloud", with the plain reason when the cloud was used unexpectedly), no journal text in either (FR-L08)

**Checkpoint**: with a fake engine, the whole local and fallback flow works and is tested.

## Phase 3: User Story 2 - download the models (P1)

- [x] T014 [P] [US2] Tests first for the model manager with a fake plugin: download, progress, cancel, resume, verify, wrong checksum deleted and never used, not enough space, Wi-Fi only, removal, and state after restart (V5)
- [x] T015 [US2] `app/src/transcribe/manager.ts` (T014)
- [x] T016 [P] [US2] Tests first: Settings "Transcription" section states in words, download, cancel, delete, "cloud only", "allow mobile data", "better Swedish", axe, keyboard, touch sizes (V6)
- [x] T017 [US2] `app/src/screens/SettingsTranscription.tsx` and styles (T016)
- [x] T018 [US2] The one-time offer to download after first sign-in; nothing starts without the owner's action (FR-L03)

**Checkpoint**: models can be managed with a fake plugin.

## Phase 4: Native engine and plugin (device-checked)

- [x] T019 Vendor `whisper.cpp` v1.9.6 at its pinned commit into `app/android/` and build it for `arm64-v8a` with the spike's changes (optimised native build, language and thread parameters, UTF-8-safe segment text), from `spikes/whisper-android/whisper-android-spike.patch`; the app's minimum API stays 24 and the engine is off below API 26
- [x] T020 The `:whisper` service in its own process, with a bound interface; a crash rejects the call and the service restarts on the next one
- [x] T021 The `Transcribe` plugin per contracts/plugin.md: `status`, `download` (Range resume, SHA-256, free space, Wi-Fi only), `cancel`, `remove`, `detectLanguage`, `transcribe` (MediaCodec decode to 16 kHz), events; path restriction; no logging of text or paths
- [x] T022 JS binding and wiring in `app/src/main.tsx`; on a non-native platform the engine is absent and the cloud is used
- [x] T023 (DONE 2026-12-13: phone 2026-12-12, tablet 2026-12-13, the new build checked on the tablet after the older models were verified once; see docs/testing.md) Build, install on the tablet and the phone, and run the device checks in quickstart.md; record what was and was not run in `docs/testing.md` (V-device list)

**Checkpoint**: the real engine runs behind the tested flow.

## Phase 5: User Story 4 - better Swedish (P3)

- [x] T024 [US4] Tests first, then the catalogue entry, the setting and the router rule: KB-Whisper small is used for Swedish only when downloaded and selected; the default otherwise
- [x] T025 [US4] (DONE 2026-12-12: on the A56, KB-Whisper small takes 16 to 17 s for a 42 s recording and keeps the same quality, so it is worth offering; it is too slow on the tablet, 42 s. Recorded in specs/006-whisper-spike/results.md) Measure KB-Whisper small on the phone (spike harness) and record whether to offer it, in `docs/testing.md`

## Phase 6: Polish and documentation

- [x] T026 [P] Update `docs/features/epic-02-…` (US-0206), `docs/FEATURES.md`, the release plan, `CHANGELOG.md`, `docs/testing.md`, `deploy/DEVICE-GUIDE.md` (downloading the models) and the privacy documentation
- [x] T027 [P] (CLOSED 2026-12-13 by owner decision, NOT MEASURED through the app: the app cannot take a file in, so the scoring would need the owner's recordings read into it or a test-only hook; the same engine, models and decoding were scored in the spike, and the owner uses the app) Re-run the spike scoring through the app (SC-005) and record the numbers
- [x] T028 (DONE 2026-12-13, after the convergence phase: 12 + 673 + 507 + 85 tests, coverage above 85% everywhere, lint and typecheck clean) Run the full suite, `npm run coverage` (85% or more on all four metrics in every workspace), `npm run lint` and `npm run typecheck`; report exactly what was and was not verified, including which device checks were run

---

## Dependencies

- T001 before Phase 2's router (T006, T010) is final; T002 to T005 can start at once.
- Phase 2 needs Phase 1 for the upload endpoint; Phase 3 and Phase 2 can run side by side with the fake plugin.
- Phase 4 needs Phases 2 and 3 for the contracts it implements.

---

## Phase 7: Convergence (2026-12-13)

Found by assessing the code against spec, plan, contracts and tasks (speckit converge).

- [x] T029 A stalled engine blocked every later recording for ever; add a stall watchdog that ends the `:whisper` process and sends the recording to the cloud per FR-L06, FR-L07, FR-L15 (missing)
- [x] T030 A transcript the server refused for good (a 404 from an older server, a 400 for too long a text) was re-sent for ever and the cloud never used; fall back to the cloud and forget the text per FR-L07, SC-003, constitution VI (partial)
- [x] T031 A recording discarded while the phone worked on it could leave its text on the phone or create an entry on the server; check it is still queued before each step per FR-L11, constitution VI, VII (partial)
- [x] T032 Recordings were handled in directory order and an upload run could be started twice at once; list oldest first and share a run already going per FR-L15 (partial)
- [x] T033 Wi-Fi-only was checked once, before connecting; re-check while downloading and stop when it goes per FR-L04 (partial)
- [x] T034 After Download the offer vanished, so progress, "needs Wi-Fi", "not enough space" and failed checksums were only visible in Settings; keep it as a progress line and say why it stopped per FR-L04, US2 (partial)
- [x] T035 A recording delivered from the Journal list or the queue showed no step or progress; show "Transcribing on this device, N%" and "Sending to the server" per FR-L05, US1.4 (partial)
- [x] T036 The reason the cloud was used was lost when the review was opened from another screen; remember it by id per FR-L08, US3.2 (partial)
- [x] T037 "Transcribing and composing" was shown while the text was being sent; add "Sending to the server" per FR-L05 (partial)
- [x] T038 Settings said only "not available on this device"; say why per US3.4 (partial)
- [x] T039 A half-downloaded model could not be removed; allow it per FR-L04 (partial)
- [x] T040 A model the engine could not load stayed "Ready" and failed for every recording; remove it so it can be downloaded again per FR-L07 (partial)
- [x] T041 A stream that ended early was reported as a damaged file and the partial file deleted; keep it as a lost connection, refuse a second download of the same model and a removal under a download per FR-L04 (partial)
- [x] T042 A long recording could run the engine process out of memory; allow a large heap per FR-L06, edge case "long recordings" (partial)
- [x] T043 The native libraries logged the model path to logcat; silence them per constitution VII, FR-L06 (partial)
- [x] T044 The contract promised `cancelTranscription` and a different `detectLanguage` shape, and the spec a non-arm64 fallback the APK cannot give; amend the contract and research per contracts/plugin.md, US3.4 (contradicts)
- [x] T045 (DONE 2026-12-13: `MonoResampler`, with JUnit tests against the whole-array version) Decode and resample a long recording in a stream instead of whole (partial, low; the large heap is the mitigation)
- [x] T046 (DONE 2026-12-13: a record beside each verified file, files from before it checked once on start, strangers removed, a `verifying` state) Store each verified model's SHA-256 beside it, list files that are not in the catalogue, and emit a `verifying` state per FR-L03, FR-L04 (partial, low)
- [x] T047 (DONE 2026-12-13: `app/test/transcribe/no-audio-request.test.ts`) A request-level recorder test that no audio request is made on the local path per SC-002, quickstart V2 (partial, low)
- [x] T023 (DONE 2026-12-13 on the Galaxy Tab A9+ and, earlier, the Galaxy A56; see docs/testing.md for what was and was not run)
- [x] T027 closed as above: SC-005 stays a result of the spike, not of the app

## Phase 8: Language choice, after an owner report (2026-12-13)

- [x] T048 Tests first, then `chooseLanguage` (`app/src/transcribe/language.ts`): English wins only when it is the likelier and at least `CLEAR_ENGLISH` (0.5); a Swedish sentence with a spoken date scored 0.06 for Swedish and 0.14 for English and was taken for English. Measured with `spikes/detect-host` and a text-to-speech voice, table in research R4. FR-L09 amended.
- [x] T049 (CLOSED 2026-12-13 on the owner's report: a Swedish dictation with a spoken date now gives the right date and Swedish text on the phone and on the tablet; the probabilities for the owner's voice were **not measured**, since the app does not record them) Measure the owner's own recording of a Swedish dictation with a spoken date.

## Phase 9: Convergence (2026-12-13)

Assessed again after later changes (a read-only audit, each finding checked against the code). T019 above says the engine was vendored "into `app/android/`"; it is the git submodule `third_party/whisper.cpp` (`.gitmodules`), and the task is left as written because this file is append-only.

- [x] T050 **MEDIUM, privacy.** Tests first, then `TranscriptionOffer.tsx`: it said "so the audio never leaves your device", but the cloud is the fallback (FR-L07, FR-L13). It now says "normally stays on your device".
- [x] T051 Tests first, then the privacy page's transcription entry: it says that when the device transcribes, only the resulting text comes to the server (FR-L13).
- [x] T052 A test that no speech model is among the app's assets, libraries or raw resources, and that a downloaded model is written only as `<id>.bin` (with `.bin.part` while it downloads) in its own folder (SC-006, FR-L02).
- [x] T053 Tests that an upload of audio or of text is tried once and never repeated by the client's retry of reads (the retry is for reads only).
- [x] T054 "The download needs Wi-Fi" now says "an unmetered Wi-Fi connection", since a metered Wi-Fi or a hotspot counts as mobile data (FR-L04); the test pins it.
- [x] T055 `SettingsTranscription` no longer says "Transcribing on this device is not available on this device" (done with spec 001 T173).
- [x] T056 Documents brought in line: research R4 and the spec's "not measured yet" lines, SC-005 (closed as not measured), SC-001 (on-device time and total time apart, with what was measured), the edge case on unwanted model files, the memory threshold, data-model and plugin contract (record files, no state file, the real fields, the real cloud reasons), quickstart, plan (submodule, SC-005), `docs/testing.md`, EPIC-01 US-0101 and EPIC-02's timing criterion.
- [x] T057 (CLOSED 2026-12-13 by the owner's decision: **not run, accepted**; the 60-second dictations on the phone and the interrupted, tampered and Wi-Fi-less downloads are listed as not run in `docs/testing.md`) **Owner decision (device):** a 60-second Swedish and English dictation on the phone, timed; model download interrupted and resumed, a tampered file, and Wi-Fi lost, on a device. Not run; offered to the owner as a decision (run them, or accept them as not run).

