# EPIC-01: Voice Capture

> Epic file — for an overview of all epics see [FEATURES.md](../FEATURES.md).

---

> Capture personal journal entries by speaking naturally into a mobile browser. The recording experience should be immediate, simple and reliable: the user opens the application, presses the voice control, speaks, and finishes the recording. Voice is the primary input method; typing is not required for the core flow.

**Stories:** US-0101, US-0102, US-0103

**Status:** 📋 Planned

## User Stories

**US-0101: Record a journal entry using push to talk** 📋 Planned
- As a **journal user**, in order to **capture thoughts without typing**, I would like to **record an entry by pressing a prominent voice control in the mobile web application**.
- **Epic:** EPIC-01
- **Priority:** High
- **Complexity:** Medium
- **Acceptance Criteria:**
  - [ ] The recording control is immediately visible when the application opens.
  - [ ] The user can start and stop an audio recording using the control.
  - [ ] The interface clearly indicates when recording is active.
  - [ ] The browser requests microphone permission only when recording is first requested.
  - [ ] The application handles denied or unavailable microphone access with a clear explanation.
  - [ ] The captured audio is sent to the application backend for transcription.
- **Dependencies:** US-0601, US-0501

**US-0102: Review the captured recording before processing** 📋 Planned
- As a **journal user**, in order to **avoid submitting an accidental recording**, I would like to **see that a recording has completed and be able to discard it or continue**.
- **Epic:** EPIC-01
- **Priority:** High
- **Complexity:** Low
- **Acceptance Criteria:**
  - [ ] The interface indicates that recording has stopped.
  - [ ] The user can discard the recording before transcription.
  - [ ] The user can submit the recording for transcription with one clear action.
  - [ ] The interface prevents accidental duplicate submissions while a recording is being processed.
- **Dependencies:** US-0101

**US-0103: Handle recording and upload failures** 📋 Planned
- As a **journal user**, in order to **know whether my spoken entry has been captured**, I would like to **receive clear feedback when recording or upload fails**.
- **Epic:** EPIC-01
- **Priority:** High
- **Complexity:** Medium
- **Acceptance Criteria:**
  - [ ] Microphone, recording and upload errors are presented in plain language.
  - [ ] A failed upload does not silently discard the captured recording.
  - [ ] The user can retry an upload without recording the entry again when the audio is still available.
  - [ ] Processing state is visible until the backend confirms receipt.
- **Dependencies:** US-0101, US-0102
