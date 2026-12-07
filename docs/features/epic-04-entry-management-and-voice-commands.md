# EPIC-04: Entry Management & Voice Commands

> Epic file — for an overview of all epics see [FEATURES.md](../FEATURES.md).

---

> Allow the user to manage journal content through simple spoken commands. This epic builds on the initial voice-to-text-to-document flow. Commands such as editing or deleting a particular paragraph must be interpreted against the current document structure and applied safely. The first MVP does not depend on these advanced commands; new entries are added after review and approval.

**Stories:** US-0401, US-0402, US-0403, US-0404

**Status:** 📋 Planned

## User Stories

**US-0401: Interpret a spoken journal command** 📋 Planned
- As a **journal user**, in order to **manage my journal without typing**, I would like to **give simple spoken commands in addition to dictating new entries**.
- **Epic:** EPIC-04
- **Priority:** Medium
- **Complexity:** High
- **Acceptance Criteria:**
  - [ ] The system distinguishes a journal dictation from a command to act on existing content.
  - [ ] Supported commands are explicitly defined; unsupported requests are not guessed at.
  - [ ] The system identifies the intended date and target entry or paragraph before proposing a change.
  - [ ] Ambiguous targets result in a clarification request rather than an assumed edit.
  - [ ] The system presents the proposed action in plain language before executing a destructive or material change.
- **Dependencies:** US-0304, US-0501

**US-0402: Add another entry to a day** 📋 Planned
- As a **journal user**, in order to **record several separate thoughts on the same day**, I would like to **add multiple individually timestamped entries under the same date heading**.
- **Epic:** EPIC-04
- **Priority:** Medium
- **Complexity:** Low
- **Acceptance Criteria:**
  - [ ] Multiple entries can exist under one date heading.
  - [ ] Each entry has its own timestamp and paragraph boundary.
  - [ ] A newly added entry appears before older entries for that day.
  - [ ] Adding an entry does not modify neighbouring entries.
- **Dependencies:** US-0303

**US-0403: Edit a selected journal paragraph** 📋 Planned
- As a **journal user**, in order to **correct something I previously wrote**, I would like to **ask the application to edit a specific paragraph in my journal**.
- **Epic:** EPIC-04
- **Priority:** Medium
- **Complexity:** High
- **Acceptance Criteria:**
  - [ ] The system resolves the requested date and paragraph against the latest document structure.
  - [ ] The proposed replacement text is shown before it is applied.
  - [ ] Only the selected paragraph is changed.
  - [ ] The application verifies the document revision before applying the edit.
  - [ ] The user is told whether the edit succeeded.
- **Dependencies:** US-0401, US-0304

**US-0404: Delete a selected journal paragraph** 📋 Planned
- As a **journal user**, in order to **remove an entry I no longer want in my journal**, I would like to **ask the application to delete a specific paragraph**.
- **Epic:** EPIC-04
- **Priority:** Medium
- **Complexity:** Medium
- **Acceptance Criteria:**
  - [ ] The system identifies the target paragraph and states what will be deleted.
  - [ ] The user must confirm the deletion before it is applied.
  - [ ] Only the confirmed paragraph is deleted.
  - [ ] The application verifies the document revision before applying the deletion.
  - [ ] If the target is ambiguous or the document has changed, no deletion is performed.
- **Dependencies:** US-0401, US-0304
