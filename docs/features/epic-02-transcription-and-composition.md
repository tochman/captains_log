# EPIC-02: Transcription & Journal Composition

> Epic file — for an overview of all epics see [FEATURES.md](../FEATURES.md).

---

> Convert spoken recordings into readable journal entries. The result should be coherent written language, but it must still sound like a personal diary written by the user—not a business document, formal report or generic AI-generated text. Correct obvious transcription errors and improve readability without changing meaning, inventing details or erasing the author's personality.

**Stories:** US-0201, US-0202, US-0203, US-0204, US-0205, US-0206

**Status (2026-12-12):** ✅ US-0201 released in v0.0.1. ✅ US-0202 released in v0.0.1. ✅ US-0204 released in v0.0.1. ✅ US-0203 released in v0.0.1. ✅ US-0205 done, for v0.0.2. ✅ US-0206 done for v0.0.3: accepted by the owner on the Galaxy A56 after using it. Checked on the Galaxy A56 and the Galaxy Tab A9+ (2026-12-13). The word-error rate (SC-005) is the spike's result and was not measured through the app, by the owner's decision.

## User Stories

**US-0201: Transcribe recorded speech** ✅ Released in v0.0.1
- As a **journal user**, in order to **turn my spoken thoughts into text**, I would like to **have each submitted recording transcribed automatically**.
- **Epic:** EPIC-02
- **Priority:** High
- **Complexity:** Medium
- **Acceptance Criteria:**
  - [x] The backend accepts an audio recording from the capture flow.
  - [x] Speech-to-text processing returns the spoken content as text.
  - [x] The user is informed when transcription is in progress or fails.
  - [x] The transcription is associated with the recording request until the user saves or discards it.
  - [x] The implementation uses a replaceable speech-to-text provider so the application is not unnecessarily coupled to one service.
- **Dependencies:** US-0101

**US-0202: Preserve the author's personal voice when composing the entry** ✅ Released in v0.0.1
- As a **journal user**, in order to **keep my diary personal and authentic**, I would like to **have the transcription lightly edited into coherent prose without losing my way of expressing myself**.
- **Epic:** EPIC-02
- **Priority:** High
- **Complexity:** Medium
- **Acceptance Criteria:**
  - [x] Obvious speech-recognition errors, duplicated words and broken sentence fragments may be corrected.
  - [x] The original transcription remains available for comparison during the review step.
- **Dependencies:** US-0201

**US-0204: Recover from transcription or AI processing failures** ✅ Released in v0.0.1
- As a **journal user**, in order to **avoid losing a recording when an external processing service is unavailable**, I would like **the application to retain the audio or transcription needed to resume processing safely**.
- **Epic:** EPIC-02
- **Priority:** High
- **Complexity:** High
- **Acceptance Criteria:**
  - [x] If speech-to-text transcription fails or cannot be started, the captured audio is retained securely so the user does not have to record it again.
  - [x] If transcription succeeds but AI composition fails, the original transcription is retained and can be used to retry composition; the audio is no longer required for that retry.
  - [x] The application distinguishes temporary provider outages, exhausted usage/quota and other failures where the available response allows it, and explains the next action in plain language.
  - [x] Retained audio or text is associated with the correct pending journal operation and cannot be accidentally mixed with another entry.
  - [x] The application supports a safe retry, manually initiated by the user and automatically when appropriate, without creating duplicate journal entries or duplicate processing results.
  - [x] Automatic retries are limited to failures that may resolve without user intervention, such as transient network or provider outages; quota exhaustion, revoked credentials and other action-required failures are surfaced for user action rather than retried continuously.
  - [x] Retry attempts use bounded backoff and do not repeatedly submit the same recording while an earlier attempt may still be running.
  - [x] Each pending recording and processing attempt has a stable operation identity so retries and uncertain provider responses can be reconciled safely.
  - [x] The user can see that an entry is waiting for processing and can explicitly discard it.
  - [x] Retained audio and text survive application or server restarts until processing resumes or the user discards the pending item.
  - [x] Audio is deleted as soon as successful transcription makes it unnecessary; retained text is deleted or handed off to the next approved stage according to the documented lifecycle.
  - [x] A maximum retention period and expiry behaviour for abandoned pending recordings are defined before production use; the user is informed before data is automatically discarded.
  - [x] The default retention period for unresolved audio or text processing items is 30 days.
  - [x] The user receives a reminder on day 23 while an item remains unresolved. *(Scheduled as a device notification and shown in the app; the device-clock check (D-1) was deferred by the owner and has not been run.)*
  - [x] Reaching the 30-day expiry threshold is clearly surfaced to the user; pending content is never silently discarded. The exact final expiry/discard interaction must be defined before production. *(The day-30 notice and a 7-day grace period before deletion are shown in the app; the device-clock check (D-1) was deferred and has not been run.)*
- **Dependencies:** US-0102, US-0201, US-0202, US-0503

**US-0203: Review and approve a journal entry** ✅ Released in v0.0.1
- As a **journal user**, in order to **stay in control of what is written in my journal**, I would like to **review and make a quick correction to the composed text before saving it**.
- **Epic:** EPIC-02
- **Priority:** High
- **Complexity:** Low
- **Acceptance Criteria:**
  - [x] The composed journal text is shown before it is saved.
  - [x] The user can edit the text directly.
  - [x] The user can save or discard the proposed entry.
  - [x] Saving is an explicit action; generated text is never written to the journal without approval.
  - [x] The review flow is short and usable on a phone.
- **Dependencies:** US-0202

**US-0205: Evaluate on-device transcription** ✅ Done, for v0.0.2
- As a **journal owner**, in order to **keep my recordings on my own devices and be able to dictate without a connection**, I would like to **find out whether the phone or tablet can transcribe my Swedish and English dictation well and quickly enough on its own**.
- **Epic:** EPIC-02
- **Priority:** Medium
- **Complexity:** Medium
- **Acceptance Criteria:**
  - [x] A time-boxed spike of `whisper.cpp` on the Galaxy Tab A9+ measures quality (word error rate against the cloud transcriber, Swedish and English), speed (one-minute and five-minute recordings), memory, model and library size, decoding of the app's recorded audio, and the cost of wrapping it as a Capacitor plugin. *(Quality, speed, memory, size and decoding were measured; the plugin was not built and its cost is an estimate.)*
  - [x] The measurements use only fictional recordings, with the owner's own readings of fictional scripts as the deciding set; no real journal content is used.
  - [x] The library revision, every model's hash and every licence are recorded; nothing without a clear permissive licence is used.
  - [x] The result is recorded in `specs/006-whisper-spike/results.md` with a recommendation (go, conditional or no-go) against the criteria the owner confirmed before the spike.
  - [x] No spike code is merged into the app or the server. A "go" leads to a separate specification that covers the API and pending-item changes.
- **Dependencies:** US-0201, US-0006, US-0007
- **Outcome (2026-12-12):** the spike was conditional (English passes with `tiny.en` or `base.en`; Swedish passes on quality only with KB-Whisper small, too slow on the tablet). **The owner decided to go** with KB-Whisper base for Swedish and a base English model, the cloud as fallback and the models downloaded after install: US-0206, spec 007. See `specs/006-whisper-spike/results.md`.

**US-0206: Transcribe on the phone, with the cloud as fallback** ✅ Done, for v0.0.3
- As a **journal owner**, in order to **keep my recordings on my own phone and stop paying for cloud transcription in the normal case**, I would like to **have my dictation turned into text on the phone itself, with the cloud transcription as a safety net when that does not work**.
- **Epic:** EPIC-02
- **Priority:** High
- **Complexity:** High
- **Spec:** [specs/007-on-device-transcription](../../specs/007-on-device-transcription/spec.md)
- **Acceptance Criteria:**
  - [x] When the speech models are on the phone, a submitted recording is transcribed on the phone and only the transcript is sent to the server; no audio is sent to the server or any provider in that case.
  - [x] The app contains no speech model and downloads no executable code. The owner downloads the models after installing, from Settings (offered once after sign-in), over Wi-Fi unless allowed otherwise, with progress, cancel and resume.
  - [x] Every model file is checked against its fixed size and checksum before use; a file that does not match is deleted and never used; the owner can see what is installed and remove it.
  - [x] The language is decided automatically from the start of the recording; Swedish (also with a few English words) uses the Swedish model, English the English model, anything else the cloud.
  - [x] When the local way is not available or fails (no or damaged model, engine failure or crash, another language, an unsupported phone, low memory, or "cloud only"), the recording is transcribed in the cloud as today, the app does not crash, and the entry says it was transcribed in the cloud. Slowness alone does not hand a recording to the cloud.
  - [x] The speech engine runs so that a crash in it cannot take the app down.
  - [x] Transcribing on the phone is shown in words with progress, survives the app being closed or the phone restarting, and processes one recording at a time.
  - [x] A 60-second recording is turned into text on the device within 30 seconds with the default models, and reaches review within 60 seconds in total (checked on the tablet: 54 seconds of speech took about 15 seconds on the device and about 38 seconds to review; a 60-second dictation on the phone was not run); the spike's word error rates (Swedish 8.5% or less, English 5.5% or less) are the spike's results and were **not measured through the app** (owner's decision, 2026-12-13).
  - [x] The review labels the entry "Transcribed on this device" or "Transcribed in the cloud"; the privacy information says what goes where in each path; the owner can switch to "cloud only".
  - [x] The owner can download KB-Whisper small and choose it for Swedish.
- **Dependencies:** US-0201, US-0204, US-0205, US-0505
