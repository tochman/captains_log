# EPIC-01: Voice Capture

> Epic file — for an overview of all epics see [FEATURES.md](../FEATURES.md).

---

> Capture personal journal entries by speaking naturally into the Android hybrid application. The recording experience should be immediate, simple and reliable: the user opens the app, presses the voice control, speaks, and finishes the recording. Voice is the primary input method; typing is not required for the core flow.

**Stories:** US-0101, US-0102, US-0103

**Status (2026-12-12):** ✅ US-0101 released in v0.0.1. ✅ US-0102 released in v0.0.1. 🚧 US-0103 in progress, for v0.0.1.

## User Stories

**US-0101: Record a journal entry using push to talk** ✅ Released in v0.0.1
- As a **journal user**, in order to **capture thoughts without typing**, I would like to **record an entry by pressing a prominent voice control in the Android application**.
- **Epic:** EPIC-01
- **Priority:** High
- **Complexity:** Medium
- **Acceptance Criteria:**
  - [x] The recording control is immediately visible when the application opens.
  - [x] The user can start and stop an audio recording using the control.
  - [x] The interface clearly indicates when recording is active.
  - [x] The application requests Android microphone permission only when recording is first requested.
  - [x] The application handles denied, revoked or unavailable microphone access with a clear explanation and a useful next action.
  - [x] If the operating system interrupts recording or the app leaves the foreground, the interface does not present an incomplete recording as successfully captured.
  - [x] The captured audio is sent to the application backend for transcription.
- **Dependencies:** US-0601, US-0501

**US-0102: Review the captured recording before processing** ✅ Released in v0.0.1
- As a **journal user**, in order to **avoid submitting an accidental recording**, I would like to **see that a recording has completed and be able to discard it or continue**.
- **Epic:** EPIC-01
- **Priority:** High
- **Complexity:** Low
- **Acceptance Criteria:**
  - [x] The interface indicates that recording has stopped.
  - [x] The user can discard the recording before transcription.
  - [x] The user can submit the recording for transcription with one clear action.
  - [x] The interface prevents accidental duplicate submissions while a recording is being processed.
- **Dependencies:** US-0101

**US-0103: Handle recording and upload failures** 🚧 In progress, for v0.0.1
- As a **journal user**, in order to **know whether my spoken entry has been captured**, I would like to **receive clear feedback when recording or upload fails**.
- **Epic:** EPIC-01
- **Priority:** High
- **Complexity:** Medium
- **Acceptance Criteria:**
  - [x] Microphone, recording and upload errors are presented in plain language.
  - [x] A failed upload does not silently discard the captured recording.
  - [x] The user can retry an upload without recording the entry again when the audio is still available.
  - [ ] Until the backend confirms receipt, a captured recording needed for retry is kept only in protected app-private storage, is not written to logs or shared media, and follows the pending-item retention requirements. *(Not done: storage is app-private with backup off and nothing is logged, but a recording not yet received by the server has no 30-day retention, day-23 reminder or day-30 notice on the phone, so it is never aged out.)*
  - [x] The app deletes its local audio copy once it is no longer needed: when the entry is saved to Google Docs, when the user explicitly discards it, or when the backend no longer lists it as pending. Until then the user can play it back (owner decision, 2026-12-11; previously deleted on receipt).
  - [x] Processing state is visible until the backend confirms receipt.
- **Dependencies:** US-0101, US-0102
