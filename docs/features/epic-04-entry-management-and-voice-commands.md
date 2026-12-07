# EPIC-04: Entry Management & Voice Commands

> Epic file — for an overview of all epics see [FEATURES.md](../FEATURES.md).

---

> Allow the user to manage journal content through simple spoken commands. This epic builds on the initial voice-to-text-to-document flow. Commands such as editing or deleting a particular paragraph must be interpreted against the current document structure and applied safely. The first MVP does not depend on these advanced commands; new entries are added after review and approval.

**Stories:** US-0401, US-0402, US-0403, US-0404, US-0405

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

**US-0405: Add a supplementary update to an existing entry** 📋 Planned
- As a **journal user**, in order to **continue or expand something I have already recorded**, I would like to **dictate a supplementary update that is appended to the end of a selected existing entry**.
- **Epic:** EPIC-04
- **Priority:** Medium
- **Complexity:** Medium
- **Acceptance Criteria:**
  - [ ] The voice workflow distinguishes a new journal entry from a supplementary addition to an existing entry.
  - [ ] “Captain's Log” (or the normal new-entry flow) creates a separate entry under the current date; this remains the default when no supplementary intent is expressed.
  - [ ] “Supplementary” indicates that the dictated text should be appended to an existing entry, not inserted as a separate entry.
  - [ ] The application identifies and presents the intended target entry before writing when the target is not unambiguous.
  - [ ] The user can confirm or choose a different target entry.
  - [ ] The supplementary text is appended to the end of the selected entry without replacing or rewriting its existing text.
  - [ ] The application verifies the current document revision before applying the change and confirms success only after the update is accepted.
  - [ ] The journal document is not given extra “Supplementary” headings or labels solely to represent this command.
- **Dependencies:** US-0401, US-0304, US-0303

## Outstanding Questions

- [ ] Decide whether the user should say “Supplementary” as a spoken prefix, select a supplementary mode in the review step, or be able to use either method.
- [ ] Define how the application should identify the target when there are several entries on the same date; the latest entry may be suggested, but must not be silently assumed.
- [ ] Confirm the preferred spoken wording and whether “Edit log” should be a supported command phrase or simply an example of an edit intent.
- [ ] Decide whether a supplementary addition should preserve the original entry's timestamp only, or also record a separate internal/auditable timestamp for the addition.
