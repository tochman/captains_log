# EPIC-02: Transcription & Journal Composition

> Epic file — for an overview of all epics see [FEATURES.md](../FEATURES.md).

---

> Convert spoken recordings into readable journal entries. The result should be coherent written language, but it must still sound like a personal diary written by the user—not a business document, formal report or generic AI-generated text. Correct obvious transcription errors and improve readability without changing meaning, inventing details or erasing the author's personality.

**Stories:** US-0201, US-0202, US-0203

**Status:** 📋 Planned

## User Stories

**US-0201: Transcribe recorded speech** 📋 Planned
- As a **journal user**, in order to **turn my spoken thoughts into text**, I would like to **have each submitted recording transcribed automatically**.
- **Epic:** EPIC-02
- **Priority:** High
- **Complexity:** Medium
- **Acceptance Criteria:**
  - [ ] The backend accepts an audio recording from the capture flow.
  - [ ] Speech-to-text processing returns the spoken content as text.
  - [ ] The user is informed when transcription is in progress or fails.
  - [ ] The transcription is associated with the recording request until the user saves or discards it.
  - [ ] The implementation uses a replaceable speech-to-text provider so the application is not unnecessarily coupled to one service.
- **Dependencies:** US-0101

**US-0202: Preserve the author's personal voice when composing the entry** 📋 Planned
- As a **journal user**, in order to **keep my diary personal and authentic**, I would like to **have the transcription lightly edited into coherent prose without losing my way of expressing myself**.
- **Epic:** EPIC-02
- **Priority:** High
- **Complexity:** Medium
- **Acceptance Criteria:**
  - [ ] Obvious speech-recognition errors, duplicated words and broken sentence fragments may be corrected.
  - [ ] The text remains first-person and retains the user's meaning, tone and characteristic expressions.
  - [ ] The text is not rewritten as formal, corporate or polished professional prose.
  - [ ] The system does not add events, opinions, emotions or facts that were not present in the recording.
  - [ ] Unclear passages are not silently replaced with invented wording.
  - [ ] The original transcription remains available for comparison during the review step.
- **Dependencies:** US-0201

**US-0203: Review and approve a journal entry** 📋 Planned
- As a **journal user**, in order to **stay in control of what is written in my journal**, I would like to **review and make a quick correction to the composed text before saving it**.
- **Epic:** EPIC-02
- **Priority:** High
- **Complexity:** Low
- **Acceptance Criteria:**
  - [ ] The composed journal text is shown before it is saved.
  - [ ] The user can edit the text directly.
  - [ ] The user can save or discard the proposed entry.
  - [ ] Saving is an explicit action; generated text is never written to the journal without approval.
  - [ ] The review flow is short and usable on a phone.
- **Dependencies:** US-0202
