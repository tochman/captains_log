# Feature Specification: Transcribe on the phone, with the cloud as fallback

**Feature Branch**: `007-on-device-transcription`

**Created**: 2026-12-12

**Status**: Implemented and converged (2026-12-13); SC-005 (word-error rate) is the spike's result, not measured through the app

**Input**: owner decision (2026-12-12), after the whisper.cpp spike (spec 006, `results.md`): "I think this is enough for a go. Run on this. We keep OpenAI transcription as a fallback. I do not want to distribute whisper with the app but let it be downloaded once the app is installed. That means we avoid trouble with Google Play, and if it is not downloaded or does not work we run OpenAI."

**Source requirements**: `docs/features/epic-02-transcription-and-composition.md` (new story US-0206; US-0201, US-0204), `docs/features/epic-05-authentication-and-security.md` (US-0505), spec 001 (the journaling flow), spec 006 (measurements).

## Clarifications

### Session 2026-12-12 (owner)

- Q: Which Swedish model is the default? → A: KB-Whisper **base** as the default, KB-Whisper **small** as an opt-in for faster devices once measured on the phone. (FR-L12)
- Q: How is the language chosen, given the owner dictates in Swedish and English and the app now uses automatic detection? → A: **Automatically**: a small multilingual model listens to the start of the recording and decides the language, then the matching model transcribes. (FR-L09)
- Q: When does the cloud take over? → A: **Only on failure, and say so**: when the local way is not available or fails, the recording is sent to OpenAI as today, and the entry says it was transcribed in the cloud. It does not take over because the local way is slow. (FR-L07, FR-L08)
- Q: Where are the model files fetched from? → A: **Hugging Face directly**, with the size and checksum of each file fixed in the app. (FR-L03)

## Amends spec 001

This feature changes what happens before and during transcription. Spec 001's requirements stay in force except as follows, and the conflicts are named here rather than chosen silently:

- **FR-012, FR-013, FR-037**: in the local path, the recording is never uploaded. It stays in app-private storage on the phone until the entry is saved or discarded, as it does after receipt today, and the server receives only the transcript. The cloud path is unchanged.
- **FR-016** ("only the recording is sent for transcription"): true only in the cloud path. In the local path nothing is sent for transcription; only the transcript is sent, for composition.
- **FR-015** (replaceable provider integrations): the on-device engine is a second implementation behind the same idea; the journaling flow does not depend on a vendor.
- **FR-033** (pending stages): an entry can wait on the phone for transcription before the server knows it. That phone-side step is visible to the owner (FR-L05).
- **FR-045** (privacy information): updated by FR-L13.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Dictate and get the transcript without the audio leaving the phone (Priority: P1)

Once the speech models are on the phone, the owner records and submits as always. The phone turns the recording into text itself and sends only the text for composition. The review screen shows the text, labelled as transcribed on this device.

**Why this priority**: this is the point of the feature: the owner's voice stays on the phone, and the cloud transcription cost goes away in the normal case.

**Independent Test**: with the models present, record a fictional dictation in Swedish and in English, submit, and see the review text; confirm the server never received any audio.

**Acceptance Scenarios**:

1. **Given** the Swedish and English models are on the phone, **When** the owner submits a 60-second Swedish recording, **Then** the review text appears within 30 seconds on a supported device, labelled "Transcribed on this device", and no audio was sent to the server.
2. **Given** the same, **When** the owner dictates in English, **Then** the English model is used and the result is shown the same way.
3. **Given** a recording that mixes Swedish with a few English words, **When** it is transcribed, **Then** it is treated as Swedish.
4. **Given** the recording is being transcribed, **When** the owner looks at the screen, **Then** it says so in words ("Transcribing on this device") with progress, distinct from uploading and composing.
5. **Given** the app is closed or the phone restarts while a recording is waiting to be transcribed, **When** the app opens again, **Then** the transcription resumes or restarts and the recording is not lost.
6. **Given** the transcript was sent, **When** the entry is later saved or discarded, **Then** the recording on the phone is deleted as it is today.

---

### User Story 2 - Download the speech models after installing the app (Priority: P1)

The app ships without any speech model. The owner starts the download from Settings (the app offers it once after sign-in) and sees what is downloading, how big it is and how far it has come. The files are checked before they are used.

**Why this priority**: without models the feature does nothing, and shipping them in the app is ruled out (size and store rules).

**Independent Test**: start a download on a fake file server, interrupt it, resume it, and tamper with a file; check each outcome.

**Acceptance Scenarios**:

1. **Given** no model is installed, **When** the owner opens Settings, **Then** a "Transcription" section lists the models needed (their sizes, about 150 MB in total for the defaults) and a button to download them.
2. **Given** the owner starts the download, **When** it runs, **Then** progress is shown, it works only on Wi-Fi unless the owner allows mobile data, and it can be cancelled.
3. **Given** the download is interrupted (network lost, app closed), **When** the owner resumes, **Then** it continues where it stopped rather than starting again.
4. **Given** a downloaded file does not match its fixed size and checksum, **When** it finishes, **Then** it is deleted, never used, and the owner is told plainly.
5. **Given** there is not enough free space, **When** the owner starts the download, **Then** it does not start and the message says how much space is needed.
6. **Given** models are installed, **When** the owner removes them in Settings, **Then** the files are deleted and the app uses the cloud until they are downloaded again.

---

### User Story 3 - Fall back to the cloud, and say so (Priority: P1)

When the local way is not available or does not work, the recording is sent to OpenAI exactly as before, so the owner is never stuck. The entry says it was transcribed in the cloud.

**Why this priority**: the owner relies on dictation working every time; the local way is new and runs on phone hardware.

**Independent Test**: cause each failure (no model, corrupt model, engine error, unsupported device, unsupported language) and see the recording reach review through the cloud.

**Acceptance Scenarios**:

1. **Given** no model is installed, **When** the owner submits a recording, **Then** it is uploaded and transcribed in the cloud, and the review says "Transcribed in the cloud".
2. **Given** the local engine fails or crashes while transcribing, **When** that happens, **Then** the app does not crash, the recording is uploaded and transcribed in the cloud, and the owner is told that the cloud was used.
3. **Given** the language heard is neither Swedish nor English, **When** the recording is transcribed, **Then** it is transcribed in the cloud.
4. **Given** the phone cannot run the engine (not a 64-bit ARM phone, or too little memory), **When** the owner submits, **Then** the cloud is used from the start and Settings explains why on-device transcription is off.
5. **Given** the local way works but is slow, **When** it takes longer than the owner expected, **Then** the cloud does **not** take over; progress stays visible and the owner may wait.
6. **Given** the owner chooses "cloud only" in Settings, **When** they submit, **Then** the cloud is used and the models are not touched.

---

### User Story 4 - Better Swedish where the phone is fast enough (Priority: P3)

The owner may download the larger Swedish model (KB-Whisper small), which transcribes more accurately but more slowly, and choose it in Settings.

**Why this priority**: the spike showed it is accurate but too slow on the tablet. It is an option, not the default, until it has been measured on the phone.

**Independent Test**: download the larger model and see it used for Swedish when selected, and the default restored when it is not.

**Acceptance Scenarios**:

1. **Given** the larger Swedish model is downloaded and selected, **When** a Swedish recording is transcribed, **Then** that model is used.
2. **Given** it is not selected, **When** a Swedish recording is transcribed, **Then** the default Swedish model is used.

---

### Edge Cases

- The engine crashes in native code: the app process must survive (FR-L06).
- A second recording is submitted while the first is still being transcribed: they are processed one at a time, in order, each visible.
- A download is running when the owner submits a recording: that recording uses the cloud; the download carries on.
- Hugging Face is unreachable or a file has moved: the download fails with a plain message and the cloud keeps working.
- The phone's memory is low while transcribing: the engine stops and the cloud is used.
- The recording is silent or empty: the existing "nothing was heard" behaviour applies (spec 001 FR-033's empty-transcript case).
- A recording is longer than the 10-minute limit: unchanged (spec 001 assumptions).
- The model list changes in a later app version: files that are no longer wanted are removed automatically when the app starts (decided at convergence, 2026-12-13); a model whose checksum is not the one the app expects is not used.
- The owner has no network at all: recording and transcribing on the phone still work; the transcript waits to be sent, as an unsent recording does today (spec 001 FR-012).

## Requirements *(mandatory)*

### Functional Requirements

- **FR-L01**: When the models needed are installed and verified, the phone MUST transcribe a submitted recording itself and send only the transcript to the server for composition. No audio of that recording may be sent to the server or to any provider. [US-0206]
- **FR-L02**: The app MUST NOT contain any speech model. The speech engine (code) is part of the app; only model files are downloaded after installation, and no executable code is ever downloaded. [US-0206]
- **FR-L03**: Models MUST be downloaded only when the owner asks for it (an offer after first sign-in and a button in Settings), from Hugging Face, over HTTPS. The app MUST hold, for each model, its expected size and SHA-256 checksum, MUST refuse and delete a file that does not match, and MUST NOT use a file that has not been verified. [US-0206]
- **FR-L04**: Downloads MUST show progress, MUST be cancellable and resumable, MUST run on Wi-Fi only unless the owner allows mobile data, and MUST check free space first. The owner MUST be able to see what is installed and its size, and delete it. [US-0206]
- **FR-L05**: Transcribing on the phone MUST be visible in words as its own step, with progress, distinct from recording, uploading and composing. An entry waiting to be transcribed MUST survive the app being closed, killed or the phone restarting. [US-0206, spec 001 FR-033]
- **FR-L06**: The speech engine MUST run so that a crash or out-of-memory kill in it cannot take the app down; after such a failure the cloud path is used. [US-0206]
- **FR-L07**: The cloud transcription path MUST remain as it is today and be used, with the audio uploaded, when the local way is not available or fails: no model installed or verified, a model that cannot be loaded, an engine failure, a recognised language other than Swedish or English, a phone that cannot run the engine, low memory, or the owner choosing "cloud only". Slowness alone MUST NOT hand a recording to the cloud. [US-0206, US-0204]
- **FR-L08**: An entry MUST say how it was transcribed: "Transcribed on this device" or "Transcribed in the cloud". When the cloud was used although the owner expected the local way (a failure, not their choice), the review MUST say so in plain words. The wording MUST NOT contain any journal text. [US-0206]
- **FR-L09**: The language MUST be decided automatically from the start of the recording by a small multilingual model, by comparing Swedish with English: Swedish wins unless English is both the likelier and clear, at least 0.5 (so Swedish with a few English words, or with a spoken date in it, is Swedish; amended 2026-12-13, research R4), and a recording where neither is plausible (their probabilities together below 0.10) goes to the cloud (FR-L07). [US-0206]
- **FR-L10**: The server MUST accept a transcript for an entry from the phone (with the entry's stable identity, so a repeat changes nothing), start the entry at "waiting for composition", validate its size, keep it only as long as spec 001 FR-037 allows, and never write it to logs. The entry MUST also record that it was transcribed on the phone. [US-0206]
- **FR-L11**: The recording MUST stay in app-private storage on the phone until the entry is saved or discarded, as it does after receipt today, so the owner can still play it back (spec 001 FR-012a). In the local path it is never uploaded. [US-0206]
- **FR-L12**: The default models are the Swedish KB-Whisper base, an English-only base model, and a small multilingual model for language detection. The owner MAY download KB-Whisper small and choose it for Swedish. A 60-second recording MUST be transcribed within 30 seconds on a supported phone or tablet with the default models (measured, spec 006). [US-0206]
- **FR-L13**: The privacy information MUST say that, in the local path, audio stays on the phone and only the transcript goes to the server and on to the composition provider; that audio goes to the transcription provider only when the cloud is used; and that downloading a model contacts Hugging Face and sends no journal data. [US-0505, spec 001 FR-045]
- **FR-L14**: The owner MUST be able to turn local transcription off ("cloud only") and on again in Settings. [US-0206]
- **FR-L15**: One recording at a time is transcribed on the phone, in the order submitted. [US-0206]

### Key Entities

- **Speech model**: a downloadable file with a name, the language it serves (detection, Swedish, English), a size, a checksum, a source, whether it is installed and verified, and whether it is the owner's choice.
- **Download**: a model being fetched, with progress, a state (running, paused, failed, done) and the Wi-Fi choice.
- **Transcription method** (on an entry): "phone" or "cloud", shown to the owner and kept with the entry on the server.
- **Waiting-to-transcribe entry** (on the phone): a recording the owner submitted that the phone has not yet turned into text.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: With the default models, a 60-second recording is turned into text on the device in at most 30 seconds on the owner's tablet and phone, and reaches the review screen in at most 60 seconds in total including composition. *(Measured 2026-12-13 on the tablet: 54 seconds of speech took about 15 seconds on the device and about 38 seconds to the review with the cloud composing. A 60-second dictation on the phone was not run.)*
- **SC-002**: In the local path, the server and the transcription provider receive no audio: checked by a test that records every request made while a recording is transcribed and submitted.
- **SC-003**: In each failure case (no model, damaged model, engine crash, unsupported language, unsupported phone, "cloud only"), the owner reaches review through the cloud, and the app does not crash.
- **SC-004**: A download that is interrupted and resumed ends with a file whose checksum matches; a tampered file is never used.
- **SC-005**: On the spike's recordings, the default models give at most 8.5% word error on Swedish and at most 5.5% on English (the spike's measured results). **Closed by the owner on 2026-12-13 as not measured through the app**: these remain the spike's numbers.
- **SC-006**: The app package contains no speech model, and no downloaded file is executable code.
- **SC-007**: No transcript, audio path or recording content appears in logs, notifications or error messages.

## Assumptions

- The owner's phone and tablet are 64-bit ARM (`arm64-v8a`) running Android 8 or newer; other devices use the cloud.
- The app is installed outside Google Play for now (US-0603 covers distribution); the design keeps to Play's rules (data downloaded, code bundled) so that a store release is possible later.
- The default models are those measured in spec 006: KB-Whisper base (Swedish, Apache-2.0), OpenAI Whisper `base.en` (English, MIT) and `tiny` (multilingual, MIT), all 5-bit quantised. Their licences and checksums are fixed in the app.
- Composition still runs on the server with the language model provider, so an entry still needs a connection to be composed and saved; only transcription becomes local.
- The spike measured the tablet and the phone (Galaxy A56). Per spec 006, a 60 s recording takes about 11 to 16 s on the tablet and about 6 to 7 s on the phone with the default models. KB-Whisper small takes about 16 to 17 s per 42 s recording on the phone but 42 s on the tablet, so it is offered as an option, not the default.
- Language detection quality of the small multilingual model was measured on the owner's speech and on a synthetic voice (T001, research R4); a Swedish dictation with a spoken date was found weak on 2026-12-13 and the rule changed (FR-L09). The owner's own voice with a spoken date was not measured; the app does not record the probabilities.
- The OpenAI transcription settings (US-0007) still matter, because the cloud path stays.
