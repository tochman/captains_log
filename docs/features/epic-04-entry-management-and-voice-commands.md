# EPIC-04: Entry Management & Voice Commands

> Epic file — for an overview of all epics see [FEATURES.md](../FEATURES.md).

---

> Allow the user to manage journal content through simple spoken commands as part of the initial MVP. The supported command set covers creating a new entry, adding a supplementary update to an existing entry, finding journal content, editing a selected paragraph and deleting a selected paragraph. Commands that change existing content must be resolved against the latest document structure, previewed and applied safely.

**Stories:** US-0401, US-0403, US-0404, US-0405, US-0406

**Status (2026-12-13):** 📋 US-0401 planned. 📋 US-0403 planned. 📋 US-0404 planned. 📋 US-0405 planned. ✅ US-0406 done, for v0.0.3 (spec 009).

## User Stories

**US-0401: Interpret a spoken journal command** 📋 Planned

- **MVP scope:** Required. This is the command-intent layer for the supported MVP commands described in this epic.
- As a **journal user**, in order to **manage my journal without typing**, I would like to **give simple spoken commands in addition to dictating new entries**.
- **Epic:** EPIC-04
- **Priority:** High
- **Complexity:** High
- **Acceptance Criteria:**
  - [ ] The system distinguishes a journal dictation from a command to act on existing content.
  - [ ] Supported commands are explicitly defined; unsupported requests are not guessed at.
  - [ ] The system identifies the intended date and target entry or paragraph before proposing a change.
  - [ ] Ambiguous targets result in a clarification request rather than an assumed edit.
  - [ ] The system presents the proposed action in plain language before executing a destructive or material change.
- **Dependencies:** US-0304, US-0501

**US-0403: Edit a selected journal paragraph** 📋 Planned

- **MVP scope:** Required. Editing must use preview and explicit confirmation before the existing journal content is changed.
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

- **MVP scope:** Required. Deletion always requires explicit confirmation after the target content has been identified and shown.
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

- **MVP scope:** Required. A supplementary update must never be mistaken for a new entry or silently appended to an assumed target.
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


**US-0406: Create a journal entry for a specified past date** ✅ Done, for v0.0.3 (spec 009)

- **MVP scope:** Required. The user can assign a new entry to a date other than the current date, including dates in earlier months or years.
- As a **journal user**, in order to **record something that happened on an earlier date**, I would like to **say which date the new journal entry belongs to and have it saved under that date**.
- **Epic:** EPIC-04
- **Priority:** High
- **Complexity:** High
- **Acceptance Criteria:**
  - [x] The user can state a target date as part of a spoken command to create a new, separate journal entry, for example: “Create a journal entry for 14 October 2024.”
  - [x] The specified journal date, not the recording date or save date, determines the date heading and the year/month journal document in which the entry is stored.
  - [x] The feature supports dates in the past across existing journal years and months, not only the current month or a short recent period.
  - [x] If the required year/month document does not yet exist, the application uses the established journal organisation to locate or create the correct document without creating duplicates.
  - [x] The entry is inserted under the correct date marker in chronological order, preserving the journal's newest-day-first structure. If entries already exist for that date, the new entry is appended after them.
  - [x] The review step clearly displays the target journal date before saving. The user can correct the date before approving the entry.
  - [x] If the spoken date is incomplete, ambiguous or could refer to more than one calendar date, the application asks a concise clarification question; it never silently assumes a year or interprets an ambiguous numeric date.
  - [x] Relative date expressions such as “last Tuesday” are accepted only when they can be resolved unambiguously using the user's configured journal timezone and a clearly established reference date.
  - [x] The date assigned to the entry is kept separate from technical timestamps such as recording, processing and save timestamps; those timestamps must not change the journal date.
  - [x] Existing journal entries and manually written content are preserved. The application reads the latest document structure and handles revision conflicts safely before inserting the entry.
  - [x] The application confirms success only after Google Docs confirms that the entry was saved in the intended month document and under the intended date.
- **Spec:** [specs/009-past-date-entry](../../specs/009-past-date-entry/spec.md)
- **Status (2026-12-12):** done on the server and in the app, tested with the fake journal store and fake providers. What is covered of the voice command: a date said in a short sentence at the start of the recording (Swedish and English, read by ordinary code), plus the date control in the review; the rest of the command layer (find, edit, delete, supplementary update) stays US-0401. Weekday phrases ("last Tuesday", "förra tisdagen") are always asked about, since they mean different days to different speakers. Checked on the Galaxy Tab A9+ (the date heard and shown) and by the owner on the live server (an entry created for another month, 2026-12-13); the exact heading and position in Docs were not inspected by the assistant; see `docs/testing.md`.
- **Dependencies:** US-0302, US-0303, US-0304 (US-0401, the general voice-command layer, is planned and was not needed: this story reads only one date at the start of the recording)

## MVP command scope

The initial MVP supports these spoken intents:

- Create a new, separate journal entry (the default dictation flow; insertion behaviour is specified in US-0303).
- Add a supplementary update to a selected existing entry.
- Find or retrieve journal content by date or a simple description, without changing it.
- Edit a selected paragraph after showing the proposed replacement and receiving confirmation.
- Delete a selected paragraph only after identifying the target, showing it and receiving explicit confirmation.

The system must not guess when the command intent or target is ambiguous. It must ask a concise clarification question or stop without changing the journal. Voice command interpretation does not bypass the review/approval flow or document revision checks.

## Outstanding Questions

- [ ] Decide whether the user should say “Supplementary” as a spoken prefix, select a supplementary mode in the review step, or be able to use either method.
- [ ] Define how the application should identify the target when there are several entries on the same date; the latest entry may be suggested, but must not be silently assumed.
- [ ] Confirm the preferred spoken wording and whether “Edit log” should be a supported command phrase or simply an example of an edit intent.
- [ ] Decide whether a supplementary addition should preserve the original entry's timestamp only, or also record a separate internal/auditable timestamp for the addition.
