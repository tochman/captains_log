# EPIC-03: Google Docs Integration

> Epic file — for an overview of all epics see [FEATURES.md](../FEATURES.md).

---

> Use Google Drive and Google Docs as the journal's storage and readable interface. The initial product deliberately avoids an application-owned database: the monthly Google Docs documents are the source of truth. The application must find the correct journal document and append each new entry to the end of the current day's section, so a day reads in the order it was recorded while the newest day stays at the top.

**Stories:** US-0301, US-0302, US-0303, US-0304, US-0305, US-0306, US-0307, US-0308, US-0309

**Status (2026-12-12):** ✅ US-0301 released in v0.0.1. ✅ US-0302 released in v0.0.1. ✅ US-0303 released in v0.0.1. ✅ US-0304 released in v0.0.1. ✅ US-0305 released in v0.0.1. ✅ US-0307 released in v0.0.1. 📋 US-0306 planned. ✅ US-0308 done, for v0.0.2. 📋 US-0309 planned.

## User Stories

**US-0301: Connect a Google account** ✅ Released in v0.0.1
- As a **journal user**, in order to **save entries in my own Google Drive**, I would like to **connect my Google account to the application securely**.
- **Epic:** EPIC-03
- **Priority:** High
- **Complexity:** Medium
- **Acceptance Criteria:**
  - [x] The user can start and complete a Google OAuth authorization flow. *(Used with real Google on the owner's devices and by the archive import; reconnecting once after the scope change (T157) is still to do.)*
  - [x] Authorization initiated from the Android app returns to the app through a platform-appropriate redirect, with the redirect validated against the expected flow.
  - [x] The application requests only the Google permissions required to locate and edit the journal documents.
  - [x] The application stores authorization credentials securely on the server and never exposes client secrets or refresh tokens to the browser.
  - [x] The user receives a clear indication when the Google connection is missing, expired or revoked.
  - [x] The user can disconnect the Google account.
- **Dependencies:** US-0501

**US-0302: Organise the journal by year and month** ✅ Released in v0.0.1
- As a **journal user**, in order to **keep a long-running journal manageable**, I would like to **store journal documents in a year-based folder structure with one document per month**.
- **Epic:** EPIC-03
- **Priority:** High
- **Complexity:** Medium
- **Acceptance Criteria:**
  - [x] The application uses a dedicated journal folder in Google Drive.
  - [x] Journal documents are grouped in year folders.
  - [x] Each month has a separate Google Docs document in its year folder.
  - [x] The application identifies the correct year folder and monthly document for the current date.
  - [x] Missing folders or monthly documents can be created without duplicating existing ones.
  - [x] Existing manually written journal content is preserved; the application does not replace or reformat the entire document.
- **Dependencies:** US-0301

**US-0303: Append a new entry to the current day's entries** ✅ Released in v0.0.1
- As a **journal user**, in order to **read each day in the order I recorded it**, I would like to **have each approved entry inserted under today's date and after earlier entries for that day**.
- **Epic:** EPIC-03
- **Priority:** High
- **Complexity:** High
- **Acceptance Criteria:**
  - [x] The application locates the current day's date marker in the monthly document.
  - [x] A new, separate entry is appended to the end of the current day's date section, after earlier entries for that day.
  - [x] If today's date marker does not exist, it is created at the top of the journal content, below the fixed introduction and before the most recent existing date marker.
  - [x] If today's date marker already exists, the application reuses it and does not create a duplicate date marker.
  - [x] The entry carries no time; it is identified only by its date marker. The save date is determined in the user's configured timezone; the initial default is Europe/Stockholm. *(Changed 2026-12-11 by owner decision: "no time, just dates".)*
  - [x] Existing entries and manually written content are not overwritten.
  - [x] The implementation reads the current document structure before calculating Google Docs API insertion indexes.
  - [x] The implementation detects a document revision conflict and retries safely or asks the user to retry; it must not silently write at a stale index.
  - [x] The application confirms success only after Google Docs confirms the update.
- **Dependencies:** US-0302, US-0203

**US-0304: Preserve and work with an existing journal document structure** ✅ Released in v0.0.1
- As a **journal user**, in order to **continue using my handwritten and previously maintained journal**, I would like to **have the application recognise the journal introduction and existing date headings without rebuilding the document**.
- **Epic:** EPIC-03
- **Priority:** High
- **Complexity:** High
- **Acceptance Criteria:**
  - [x] The journal introduction or fixed title area is not treated as a journal entry.
  - [x] Date markers are recognised independently of the Google account's display language or regional settings.
  - [x] The implementation supports at least Swedish, British English and US English date displays, including differences in month names, ordering, separators and numeric formats.
  - [x] When Google Docs exposes a structured date value for a date smart chip, that canonical value is used in preference to parsing its displayed text.
  - [x] When only displayed text is available, parsing uses an explicit locale-aware strategy; ambiguous numeric dates are never guessed. The application must ask for clarification or stop safely when the date cannot be determined with confidence.
  - [x] The initial known document pattern is a short fixed introduction (currently described as “Hej och välkommen till min journal.”), followed by date markers and ordinary journal text; individual entries do not necessarily use Google Docs heading styles.
  - [x] The first recognised date marker establishes the beginning of the journal content; content before it is treated as the fixed introduction and preserved.
  - [x] The application does not assume that the monthly document is empty.
  - [x] If the document structure is ambiguous, the application stops and reports the issue rather than inserting text in an unsafe location.
- **Dependencies:** US-0302, US-0303

**US-0305: Recover safely when Google Docs cannot save an approved entry** ✅ Released in v0.0.1
- As a **journal user**, in order to **avoid losing an entry when Google Docs is temporarily unavailable**, I would like **the approved journal text to remain safely queued until Google confirms that it has been saved**.
- **Epic:** EPIC-03
- **Priority:** High
- **Complexity:** High
- **Acceptance Criteria:**
  - [x] If Google Docs is unavailable or a save request fails, the approved journal text is retained in protected temporary server-side storage.
  - [x] The application clearly indicates that the entry is approved but not yet saved to Google Docs. *(The Journal list names the item "the approved text" at the stage "Saving" with its next action.)*
  - [x] The pending entry survives application and server restarts.
  - [x] The application retries safely, automatically when appropriate and with a user-visible manual retry option.
  - [x] Retries cannot create duplicate entries if Google accepted a write but the confirmation was lost.
  - [x] Each approved entry has a stable operation identity and a reconciliation strategy to determine whether an uncertain write already reached Google Docs before another insertion is attempted.
  - [x] Automatic retries use bounded backoff for transient failures; revoked access, permission changes and other action-required failures are presented to the user instead of being retried continuously.
  - [x] A document revision conflict is re-read and reconciled before retrying; the application never blindly repeats an insertion against a stale document state.
  - [x] The temporary copy is deleted only after the application verifies that Google Docs accepted the write.
  - [x] The application never reports an entry as saved before receiving confirmation of a successful Google Docs update.
  - [x] If the pending entry cannot be saved after repeated attempts, it remains available to the user with a clear explanation and recovery action.
  - [x] Approved text waiting for Google Docs to save follows the same default 30-day pending-item retention period, with a user reminder on day 23. *(Covered by time-simulation tests; the device-clock check (D-1) was deferred and has not been run.)*
  - [x] Reaching the 30-day threshold is clearly surfaced; the approved text is never silently discarded, and the final expiry/discard interaction is defined before production. *(The day-30 notice and the 7-day grace are built and simulated; the device-clock check (D-1) was deferred and has not been run.)*
- **Dependencies:** US-0303, US-0203, US-0503


**US-0307: Maintain a journal metadata manifest in Google Drive** ✅ Released in v0.0.1
- As a **journal user**, in order to **let Captain's Log reliably locate and manage my journal documents**, I would like **a separate metadata document in my Google Drive that describes the journal's organisation and identifies the currently active document**.
- **Epic:** EPIC-03
- **Priority:** High
- **Complexity:** Medium
- **Acceptance Criteria:**
  - [x] A separate metadata manifest is maintained in the Google Drive project root folder dedicated to this Captain's Log project. It is a UTF-8 JSON text file named `captains-log-manifest.json`, separate from journal content documents; JSON is used because it is plain text, human-inspectable and supported by standard parsers without an additional database or metadata service.
  - [x] The manifest identifies the journal and records its year folders and monthly journal documents, including the corresponding Google Drive and Google Docs identifiers.
  - [x] The manifest identifies the currently active monthly journal document.
  - [x] The manifest records the structural conventions needed to interpret the journal, including the introduction boundary, date-marker approach and entry organisation, once these conventions have been established.
  - [x] The manifest records relevant journal-level settings required for consistent interpretation, including the configured timezone and date-format/locale strategy.
  - [x] The manifest uses a documented, versioned JSON structure and can be parsed and validated using standard JSON support; no custom parser or additional database is required.
  - [x] The manifest contains a stable project identifier and the configured journal timezone/date interpretation settings.
  - [x] The manifest lists known year folders and monthly journal documents with their Drive file IDs and, where applicable, Google Docs document IDs.
  - [x] The manifest identifies the active monthly document and records the last known revision identifier for documents where revision checking is supported.
  - [x] The manifest contains no journal entry text, audio, transcripts or other journal content.
  - [x] The manifest does not contain copies of journal entries or become an alternative store for journal content; Google Docs remains the source of truth for entries.
  - [x] The application validates the manifest before relying on it and handles missing, malformed, stale or inconsistent metadata safely.
  - [x] The application can reconcile or rebuild the manifest from the actual Google Drive folder and document structure when possible; it must not silently create duplicate folders or documents.
  - [x] Manifest updates are performed safely so that an interrupted or conflicting update cannot leave the journal pointing to an unverified active document.
- **Dependencies:** US-0301, US-0302, US-0304

**US-0306: Create a weekly readable journal backup** 📋 Planned
- As a **journal owner**, in order to **have an independent safety copy of my journal**, I would like **the application to export the journal document content to a readable text file once a week**.
- **Epic:** EPIC-03
- **Priority:** Medium
- **Complexity:** Medium
- **Acceptance Criteria:**
  - [ ] A scheduled backup runs once per week without requiring the user to remember to start it.
  - [ ] The backup is exported from the current Google Docs journal content as a readable UTF-8 text file.
  - [ ] The export preserves the journal's readable content and ordering, including date markers and entry text.
  - [ ] Creating a backup never modifies, replaces or reformats the source Google Docs document.
  - [ ] A failed or incomplete export is reported as a failed backup and is not presented as a successful safety copy.
  - [ ] Backup files are kept separate from the active journal document so they cannot be mistaken for current journal content.
- **Dependencies:** US-0301, US-0302, US-0304

**US-0308: Browse the journal by year and month** ✅ Done, for v0.0.2
- As a **journal user**, in order to **find and open any part of my journal without searching Google Drive**, I would like to **see an index of my journal by year and month in the app's Journal screen, with each month opening the Google Doc it is in**.
- **Epic:** EPIC-03
- **Spec:** [specs/005-journal-index](../../specs/005-journal-index/spec.md). Month-level links only; linking to a day is US-0309.
- **Priority:** Medium
- **Complexity:** Medium
- **Acceptance Criteria:**
  - [x] The Journal screen shows an index of the journal grouped by year, newest year first, with the months of each year listed newest first.
  - [x] The most recent year is open when the screen loads; the other years are collapsed and open with one tap, so a journal of many years stays short to scroll.
  - [x] Each month shows its name and year and opens the Google Doc that holds it; the current month is marked.
  - [x] Opening a month opens its monthly document outside the app (a Custom Tab on the phone), and returning to Captain's Log leaves the Journal screen as it was. *(Tested with the link opener and the screen state; whether the phone hands the link to the Google Docs app or shows it in a browser tab was not checked on a device.)*
  - [x] The index is built from the journal manifest in Google Drive (US-0307), so it includes months written by the app and months made by the archive import, and it never reads or shows entry text.
  - [x] The server returns only the year, month, whether the document is available, whether it is the current month, and the document link (only when available), to the signed-in owner; the index is not written to logs.
  - [x] A month whose document can no longer be found in Drive is shown as unavailable, with no link, rather than as a broken link.
  - [x] If Google is not connected, or the manifest cannot be read, the screen says so in plain words and offers the next action (connect, or try again); it does not show an empty index as if there were no journal.
  - [x] A journal with no documents yet shows a short empty state.
  - [x] Every year and month control has a touch area large enough for a thumb, a name that says the month and year (for example "March 2024"), and works with keyboard and screen reader.
  - [x] The index follows the LCARS look of the rest of the app on phone and tablet. *(Tokens, touch sizes and wrapping are tested; it has not been looked at on a device yet.)*
  - [x] The index and its links are covered by deterministic tests with the fake Google store, including a manifest of several years.
- **Dependencies:** US-0302, US-0307, US-0604, US-0605

**US-0309: Open a day directly from the journal index** 📋 Planned
- As a **journal user**, in order to **land on the day I want rather than at the top of a month**, I would like to **open a monthly document at a chosen day from the app**.
- **Epic:** EPIC-03
- **Priority:** Low
- **Complexity:** Medium
- **Acceptance Criteria:**
  - [ ] The owner has decided whether each day's date paragraph becomes a heading in the monthly documents (Google Docs links into a document by heading; the API cannot create bookmarks, and a date chip in a normal paragraph has no link target). The decision and its effect on how the documents look and on the Docs outline are recorded.
  - [ ] If headings are chosen, new entries write the day's date paragraph as a heading, and a one-off step brings the existing monthly documents (including the imported ones) to the same layout without changing their text.
  - [ ] The index offers the days of a month; a day opens its document at that day's heading.
  - [ ] The heading identifiers are read from the document when a month is opened, not stored in the manifest, and no entry text is read, shown or logged.
  - [ ] Where the phone's Google Docs app ignores the heading in the link, opening the month at its top is the fallback, and the owner is told.
- **Dependencies:** US-0308, US-0304

## Outstanding Questions

- [x] Inspect a representative sample of the existing Google Docs document to confirm how date smart chips are represented in the Docs API response and how entries are separated (paragraphs, blank lines or other structure). *Answered 2026-12-11: chips are `dateElement`s alone in normal paragraphs; blank paragraphs separate markers and entry paragraphs (specs/001-mvp-journaling-flow/research.md §R5).*
- [x] Confirm whether date markers are consistently inserted as Google Docs date smart chips or whether manually typed dates must also be supported. *Answered: read both; the app writes chips.*
- [x] Decide what happens to the existing journal, which is one document (2021–2026) rather than monthly documents. *Answered: kept untouched as an archive; new entries go to app-created monthly documents.*
- [ ] Confirm the exact boundary of the fixed introduction if the document contains additional introductory text.
- [x] Define the safe behaviour if date markers are duplicated, out of chronological order, or cannot be parsed confidently. *Answered: only markers that decide the insertion point are checked; see spec 001 Edge Cases.*
- [ ] Decide whether weekly backups include every monthly journal document or only the active month.
- [ ] Decide where backup text files are stored in Google Drive and how long backup copies are retained.
- [ ] Define the manifest's ownership and update strategy, including safe handling of concurrent or interrupted updates.
- [ ] Define recovery behaviour when the manifest is missing or disagrees with the actual Drive folder/document structure.
