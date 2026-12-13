# Feature Specification: MVP Core Journaling Flow

**Feature Branch**: `001-mvp-journaling-flow`

**Created**: 2026-12-11

**Status**: Implemented and released in v0.0.1; converged again 2026-12-13 (what was added after the release is in the Unreleased section of CHANGELOG.md and in the Phase "Saved means found" and the Convergence phase of tasks.md)

## Clarifications

### Session 2026-12-11

- Q: Date marker forms? → A: Read both smart chips and typed dates; markers the app creates are smart chips. (FR-025)
- Q: Behaviour at day 30? → A: Deleted automatically a set time after the day-30 notice; grace period set to 7 days (configurable). (FR-034)
- Q: How is an unexpected-change flag cleared? → A: Tapping "I've reviewed this" in the app. (FR-041)
- Q: Should entries carry a time? → A: No time, only dates. Entries are plain paragraphs under the day's date marker. This overrides the timestamp criterion in US-0303, and EPIC-03 is updated to match. (FR-022)
- Q: Where is the recording kept after upload, and can the owner listen to it? → A: On the phone, in app-private storage, until the entry is saved to Google Docs, discarded, or no longer pending on the server. The owner can play it after stopping (before submitting), during review, and from the pending list. (FR-012, FR-012a; owner decision, follow-up session)
- Q: Should the waveform follow the voice? → A: Yes. It shows the live microphone level; the level is only measured, never stored or sent. (FR-009a)
- Q: Where is Google connected? → A: In Settings. Other screens show only a one-line notice pointing there. The header shows the owner's Google display name (`profile` scope; kept only with the session). (FR-004, FR-047)
- Q: May the main screens scroll? → A: Avoid it: the record, review and Journal screens fit one phone screen where the content allows; only long text scrolls inside its panel. (FR-048)
- Q: The existing journal is a single document (Aug 2021 – Sep 2026), not monthly documents. What happens to it? → A: It is kept untouched as an archive. New entries go into new monthly documents in year folders from the first save. (FR-019, Assumptions)

### Session 2026-12-12

- Q: May the launch splash delay the record control? → A: A short splash (at most 2 s) may show first; once signed in, no sign-in step or menu stands between launch and the record control. (FR-008)
- Q: Where is the Google connection state shown? → A: As a small badge beside the owner's name on every screen, with an icon and an accessible label; the destination card and connect action stay in Settings. (FR-047; owner request)
- Q: Does an unknown modifier pause writes? → A: Yes. If another account made the change, or Google does not say who did, writes to that document pause until the owner has reviewed it; the two cases are worded differently. (FR-041)
- Q: May a declined composition be re-run on another model? → A: Yes, once, on a second model from the same provider that the adapter names explicitly and that is never a Covered Model; the privacy information says so. (FR-045)
- Q: How should the header show the owner's name, and how big may things be on a phone? → A: The name has a line of its own under the title (where the subtitle sits without one), on one line and never broken mid-word; the title, screen titles, buttons and nav are sized for a 384 dp wide phone, and a button label wraps only between words. (FR-047, FR-048; owner feedback on the phone)
- Q: Should the app stay in portrait? → A: Yes, locked to portrait. Android 16 ignores that lock on screens 600 dp or wider for apps that target API 36, so on such a tablet the app can still rotate. (FR-048)
- Q: Is the account email needed? → A: No. Sign-in asks for `openid profile`; the Drive grant for `openid` and `drive.file`. (FR-005; ADR 0001 D4)

**Input**: User description: "MVP core journaling flow for Captain's Log, derived from docs/FEATURES.md and docs/features/epic-0*.md. Scope: the owner signs in to the Android hybrid app (US-0501), connects Google (US-0301), records an entry with the push-to-talk control (US-0101..0103), the recording is transcribed (US-0201) and lightly composed in the author's own voice (US-0202), the user reviews/edits and approves it (US-0203), and the approved entry is inserted at the top of today's date section in the correct year/month Google Doc (US-0302..0305), with the captains-log-manifest.json metadata manifest (US-0307), pending-item recovery with 30-day retention and day-23 reminder (US-0204, US-0305, US-0604), security/privacy requirements (US-0502, US-0503, US-0504, US-0505) and the Thadeus LCARS mobile UI (US-0601, US-0602, US-0605). Out of scope for this feature (separate later specs): voice commands for supplementary updates/find/edit/delete (EPIC-04), weekly text backup (US-0306), stack/hosting/tooling selection (EPIC-00, handled in plan), app distribution (US-0603). Use the epics' acceptance criteria as the requirements source; carry their outstanding questions as NEEDS CLARIFICATION."

**Source requirements**: `docs/FEATURES.md`, `docs/features/epic-01` … `epic-06`. Story IDs (US-XXYY) in brackets trace each requirement to its accepted acceptance criteria.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Record, review and save a journal entry (Priority: P1)

The journal owner opens Captain's Log on their Android phone, is already signed in and connected to Google, presses the prominent record control, speaks, and stops. The app shows that recording has stopped; the owner submits it. The recording is transcribed and lightly composed into readable first-person diary prose. The owner sees the proposed text next to the original transcription, makes a quick correction, and approves it. The entry appears under today's date, appended after today's earlier entries, in the correct monthly journal document, and only then does the app say "saved".

**Why this priority**: This is the product. Every other story protects or enables this flow.

**Independent Test**: With a fake transcription provider, a fake composition provider and a fake journal document store, a tester records synthetic audio, approves the proposed text, and verifies that the text appears as a new entry at the end of today's date section, after any earlier entries for today, with all other document content unchanged.

**Acceptance Scenarios**:

1. **Given** the owner is signed in and Google is connected, **When** the app opens, **Then** the record control is visible without navigating any menu, after a launch splash of at most 2 seconds. [US-0101, US-0601, US-0605]
2. **Given** microphone permission has never been requested, **When** the owner first presses record, **Then** the app requests microphone permission at that moment and not earlier. [US-0101]
3. **Given** recording is active, **When** the owner looks at the screen, **Then** the active-recording state is clear without relying on colour alone. [US-0101, US-0605]
4. **Given** a recording has stopped, **When** the owner chooses discard, **Then** the recording is deleted and nothing is submitted; **When** the owner chooses submit, **Then** it is submitted once, and further submit presses are ignored while it is processing. [US-0102]
5. **Given** a transcription has been composed, **When** the review screen opens, **Then** the composed text is editable, the original transcription is available for comparison, and the only ways forward are an explicit save or discard. [US-0202, US-0203]
6. **Given** the dictation mentioned no feelings or events beyond what was said, **When** the text is composed, **Then** the proposed text stays first-person, keeps the owner's tone and expressions, adds no events, opinions, emotions or facts, and marks passages it could not make out instead of guessing at them. [US-0202]
7. **Given** today's date marker already exists with earlier entries, **When** the owner approves an entry, **Then** the new entry is appended to the end of that day's section, after the earlier entries, as plain paragraphs without any time, and no duplicate date marker is created. [US-0303]
8. **Given** today's date marker does not exist, **When** the owner approves an entry, **Then** a date marker for today is created below the fixed introduction and above the most recent existing date marker, and the entry is placed beneath it. [US-0303, US-0304]
9. **Given** no year folder or monthly document exists yet for today, **When** the owner approves an entry, **Then** the missing folder and/or document is created exactly once inside the Captain's Log root folder, and the manifest is updated to point at it. [US-0302, US-0307]
10. **Given** the save request has been sent, **When** the journal store has not yet confirmed the write, **Then** the entry is shown as "saving", never as "saved". [US-0303, US-0305]

---

### User Story 2 - Sign in and connect Google securely (Priority: P1)

Before any journal function is available, the owner signs in to Captain's Log. Separately, the owner connects their Google account, granting only the access needed to find and edit the journal documents. The owner can sign out and disconnect Google at any time.

**Why this priority**: The journal is private; no part of Story 1 may be reachable without it.

**Independent Test**: Against a fake identity provider and fake Google authorization server, verify that every journal function rejects unauthenticated requests, that a second non-owner account is refused, that the Google connection completes through a validated return path, and that no secret or long-lived token is ever present in data delivered to the app or written to logs.

**Acceptance Scenarios**:

1. **Given** the owner is not signed in, **When** any journal function or protected endpoint is requested, **Then** it is refused and the sign-in screen is shown. [US-0501]
2. **Given** a person who is not the configured owner signs in, **When** sign-in completes, **Then** access is refused. [US-0501]
3. **Given** the owner starts the Google connection from the app, **When** authorization completes, **Then** the app receives control back through an expected, validated return path and the Google connection is shown as connected. [US-0301, US-0502]
4. **Given** the Google connection is missing, expired or revoked, **When** the owner opens the app or tries to save, **Then** the app states this in plain language and offers to reconnect. [US-0301]
5. **Given** the owner is signed in, **When** they sign out or disconnect Google, **Then** the session or Google connection ends and stored Google credentials for the owner are removed. [US-0301, US-0501]

---

### User Story 3 - Never lose an entry when something fails (Priority: P1)

Recordings and approved text survive failures. If upload, transcription, composition or saving to Google fails, the owner sees which stage the item is stuck at, why (in plain language), and what to do. Transient failures retry automatically within limits; failures that need the owner (revoked Google access, exhausted provider quota) wait for the owner. The owner can open a short list of pending items, retry, continue, or discard each one. Nothing is duplicated and nothing is silently thrown away.

**Why this priority**: Losing a spoken journal entry, or writing it twice, breaks trust in the product. The epics treat recovery as part of the MVP.

**Independent Test**: Using fakes that fail on demand, inject each failure type at each stage, restart the app and server between steps, and verify the item is recoverable, retains only the material needed for its next step, produces exactly one journal entry once the fault clears, and is never shown as saved before confirmation.

**Acceptance Scenarios**:

1. **Given** an upload fails, **When** the owner retries, **Then** the same recording is uploaded without re-recording; the local copy is kept only in app-private storage, and after receipt only until the entry is saved, discarded or no longer pending. [US-0103, FR-012]
2. **Given** transcription fails, **When** the provider recovers, **Then** processing resumes from the retained audio. **Given** transcription succeeded but composition fails, **Then** composition is retried from the retained transcription and the audio has already been deleted. [US-0204]
3. **Given** a transient provider or network outage, **When** retries happen, **Then** they are automatic, bounded, back off between attempts, and never run while an earlier attempt for the same item may still be in progress. [US-0204, US-0305]
4. **Given** quota exhaustion, revoked credentials or lost document permissions, **When** the failure occurs, **Then** automatic retries stop and the item shows the action the owner needs to take. [US-0204, US-0305]
5. **Given** Google accepted a write but the confirmation was lost, **When** the save is retried, **Then** the system first checks whether the entry already exists in the document and does not insert it again. [US-0305]
6. **Given** a pending item exists, **When** the app or server restarts, **Then** the item is still listed with its stage. [US-0204, US-0305, US-0604]
7. **Given** a pending item is unresolved, **When** 23 days have passed since it was created, **Then** the owner is reminded; **When** 30 days have passed, **Then** the owner is told the item will be deleted automatically in 7 days; **When** day 37 passes unresolved, **Then** the item and its retained material are deleted. [US-0204, US-0305, US-0503]
8. **Given** the owner chooses to discard a pending item, **When** they confirm, **Then** the app first states which retained material (audio, transcription, approved text) will be deleted, and deletes it only after confirmation. [US-0604]
9. **Given** one or more items need attention, **When** the main screen is shown, **Then** a simple indicator is visible that does not displace the record control and does not reveal entry content. [US-0604]

---

### User Story 4 - Respect the existing journal document (Priority: P2)

Monthly documents follow the owner's established layout: an optional introduction, then date-chip markers (newest day first), then ordinary paragraphs separated by blank lines. Within a day, entries read in the order they were recorded. The owner may also edit them by hand. Captain's Log reads that structure before every write, recognises dates whether written in Swedish, British English or US English, never treats the introduction as an entry, and stops rather than writing somewhere unsafe when the structure is unclear.

**Why this priority**: Inserting in the wrong place or damaging hand-written content is a data-integrity failure, but Story 1 can be demonstrated against a clean document first.

**Independent Test**: Against synthetic fixture documents (clean, introduction-only, mixed date languages, ambiguous numeric dates, duplicated and out-of-order markers), verify the computed insertion point or a safe stop for each, and that no content outside the inserted range changes.

**Acceptance Scenarios**:

1. **Given** a document with the fixed introduction and date markers, **When** the structure is read, **Then** everything before the first recognised date marker is treated as the introduction and preserved. [US-0304]
2. **Given** date markers written as "3 december 2026", "3 December 2026" and "December 3, 2026", **When** the structure is read, **Then** each is recognised as the same date regardless of the Google account's display language. [US-0304]
3. **Given** a date is available as a structured date value, **When** it is read, **Then** that value is used in preference to its displayed text. [US-0304]
4. **Given** a marker such as "03/12/2026" whose day/month order cannot be determined with confidence, **When** it is read, **Then** the system does not guess, and the save stops with an explanation. [US-0304]
5. **Given** the document changed since it was last read, **When** a write is about to be applied, **Then** the system re-reads the document and recalculates the insertion point before writing, and never writes against a stale view. [US-0303, US-0305]

---

### User Story 5 - Notice unexpected changes to the journal (Priority: P2)

Captain's Log remembers the last version of each journal document it trusted. If a document changed outside the app, the owner is told, along with whatever Google reports about when and by whom. If another account made the change, or Google does not say who did, automated writes to that document pause until the owner has reviewed it.

**Why this priority**: Protects a private journal, but the core flow works without it.

**Independent Test**: With a fake document store reporting a revision made by another account, verify that the change is flagged in neutral language, writes to that document pause, missing metadata is never treated as "unchanged", and writes resume only after the owner clears the flag.

**Acceptance Scenarios**:

1. **Given** a stored trusted revision, **When** a save is attempted and the document's revision differs, **Then** the available revision metadata (time, modifying account) is retrieved. [US-0504]
2. **Given** the metadata shows another account made the change, **When** the owner next opens the app, **Then** the change is shown as an "unexpected change requiring review", without suggesting malicious activity, and writes to that document are paused. [US-0504]
3. **Given** revision metadata is missing or incomplete, **When** the change is evaluated, **Then** it is not treated as proof that the document is unchanged, the owner is told that the history may be incomplete, and writes to that document pause until the owner has reviewed it. [US-0504]

---

### User Story 6 - A mobile-first Thadeus LCARS interface (Priority: P3)

The app looks and feels like part of the Thadeus application family — dark near-black canvas, slate panels, steel-blue accents, segmented bars, LCARS framing and condensed display type — adapted for a phone, with the record control dominant and every state distinguishable for all users.

**Why this priority**: Important to the product identity, but the flow is usable without the final visual treatment.

**Independent Test**: Visual and accessibility review on narrow and common Android phone widths against the EPIC-06 checklist and the design references in `docs/`.

**Acceptance Scenarios**:

1. **Given** a narrow phone screen, **When** any screen in the flow is shown, **Then** there is no horizontal scrolling or clipped content. [US-0605]
2. **Given** the device's reduced-motion setting is on, **When** the app animates, **Then** decorative motion is suppressed. [US-0605]
3. **Given** a screen reader or keyboard is used, **When** the owner moves through the flow, **Then** every control is reachable, labelled and has a visible focus state. [US-0605]

---

### Edge Cases

- The app is sent to the background, or the OS interrupts the microphone (incoming call), during recording: the partial recording is not presented as successfully captured. [US-0101]
- Microphone permission is denied or later revoked: plain explanation plus the way to grant it in system settings. [US-0101]
- The owner double-taps submit or save: exactly one processing job and at most one journal entry result. [US-0102, US-0305]
- The day changes between recording and saving (e.g. recorded at 23:58, approved at 00:03): the entry is placed under the date on which it was approved for saving, in the configured timezone. *(Assumption — see Assumptions.)*
- The month changes between approval and a delayed retried save: the target document is the one computed at approval time; a retry does not move the entry to a different month.
- The manifest is missing, malformed or disagrees with the folders actually in Drive: the manifest is rebuilt from the real structure where possible; no duplicate folders or documents are created; if it cannot be reconciled safely, saving stops with an explanation. [US-0307]
- Date markers are duplicated or out of chronological order: hand-kept journals contain both (the owner's archive has 4 duplicates and 2 order reversals in 1,134 markers). Only the markers that decide the insertion point are checked: the newest marker, plus any marker for today. If those are duplicated or newer than today, the save stops and the owner is told the document needs attention. Disorder further down is left alone and does not block saving. *(Assumption — see Assumptions.)*
- The transcription is empty or only silence: the owner is told nothing was heard and may discard or re-record; no empty entry is proposed.
- The review text is edited to empty: save is not offered.
- A recording reaches the 10-minute limit: recording stops automatically, the owner is told the limit was reached, and the captured recording can be submitted or discarded as normal.
- Device notifications are turned off: the main screen states that reminders cannot reach the owner outside the app, with a way to turn them on.
- Existing entries have no time and no clear separator: the app never needs to tell old entries apart to insert a new one; it only appends after the last paragraph of today's date section.
- Two devices or sessions try to save at the same time: revision checks ensure the second write re-reads the document before inserting.

## Requirements *(mandatory)*

### Functional Requirements

**Access and Google connection**

- **FR-001**: The system MUST require the owner to be authenticated before exposing any journal function, and MUST reject unauthenticated requests to every protected function. [US-0501]
- **FR-002**: The system MUST restrict access to a single configured owner; other identities MUST be refused. [US-0501]
- **FR-003**: The owner MUST be able to sign out; signing out MUST end the session. Session credentials MUST NOT appear in URLs, logs or insecure client storage. The only exception is the hand-over from the sign-in page back to the app: it MAY carry a single-use exchange code that expires within 60 seconds and is not itself a session credential. [US-0501, US-0502]
- **FR-004**: The owner MUST be able to connect and disconnect a Google account via an authorization flow that returns to the app through a pre-registered, validated return path. [US-0301, US-0502]
- **FR-005**: The system MUST request only the Google permissions needed to locate, create and edit journal documents and the manifest in the Captain's Log root folder. [US-0301, US-0502]
- **FR-006**: Google client secrets and refresh tokens MUST be kept only on the server, in encrypted or managed secret storage, and MUST never be delivered to the app. [US-0301, US-0502]
- **FR-007**: The system MUST tell the owner, in plain language, when the Google connection is missing, expired or revoked, and offer reconnection. [US-0301, US-0502]

**Voice capture**

- **FR-008**: The record control MUST be visible as soon as the app has opened, without navigation. A launch splash MAY show first, for at most 2 seconds, and once signed in no sign-in step or menu stands between launch and the record control. The owner MUST be able to start and stop recording with it. [US-0101, US-0601]
- **FR-009**: Microphone permission MUST be requested only when recording is first requested; denied, revoked or unavailable access MUST produce a plain explanation and next action. [US-0101]
- **FR-009a**: While recording, the waveform MUST follow the live microphone level. The level is only measured on the device, never stored or sent, and recording MUST continue if the level cannot be measured. [owner decision]
- **FR-010**: An interrupted or backgrounded recording MUST NOT be presented as successfully captured. [US-0101]
- **FR-010a**: While a recording is in progress the device MUST be kept from going to sleep by its normal screen timeout, and that request MUST be released the moment the recording ends in any way (stopped, cancelled, failed, interrupted, the time limit, the app leaving the front); outside a recording the app MUST NOT affect the device's sleep. It MUST NOT override the owner's own lock. [US-0607; added 2026-12-13]
- **FR-011**: After recording stops, the owner MUST be able to discard it or submit it with one action; duplicate submission MUST be prevented. [US-0102]
- **FR-012**: The recording MUST be kept only in app-private storage, never in shared media or logs. Until the server confirms receipt it is queued for upload, and upload MUST be retryable without re-recording. After receipt the local copy MUST be kept for playback only until Google Docs confirms the save, the owner discards the entry, or the server no longer lists it as pending (saved elsewhere, discarded or expired); then it MUST be deleted. [US-0103; amended by owner decision]
- **FR-012a**: The owner MUST be able to play the recording after stopping and before submitting, during review, and from the pending list while the device still holds it. Playback MUST read the audio only when the owner asks for it, and MUST say so plainly when the recording is no longer on the device. [owner decision]

**Transcription and composition**

- **FR-013**: (Amended by spec 007: the phone may do it and send only the text.) The system MUST transcribe each submitted recording and keep the transcription associated with that recording's pending operation until it is saved or discarded. [US-0201, US-0204]
- **FR-014**: The system MUST compose the transcription into readable journal prose that: corrects obvious recognition errors, duplicated words and broken fragments; stays first-person; keeps the owner's meaning, tone and characteristic expressions; is not formal or corporate; adds no events, opinions, emotions or facts; and visibly marks uncertain passages instead of replacing them with invented wording. [US-0202]
- **FR-015**: Transcription and composition MUST be performed through replaceable provider integrations; the journaling workflow MUST NOT depend on a specific vendor. [US-0201, EPIC-05 architecture decisions]
- **FR-016**: Only the recording MUST be sent for transcription, and only the newly dictated transcription (plus fixed composition instructions) MUST be sent for composition; no other journal content or personal context is sent. [US-0505]

**Review and approval**

- **FR-017**: Composed text MUST be shown for review before saving, be directly editable, and have the original transcription available for comparison. [US-0202, US-0203]
- **FR-018**: Text MUST be written to the journal only after the owner's explicit save action; the owner MUST be able to discard instead. [US-0203]

**Journal storage in Google Docs**

- **FR-019**: The system MUST use a dedicated Captain's Log root folder, identified by its stable folder ID, containing one folder per year and one document per month. Year folders MUST be named by the four-digit year (e.g. `2026`), and monthly documents `YYYY-MM Month` with the English month name (e.g. `2026-12 December`), so they sort chronologically in Drive. Names are for people only; the app MUST track folders and documents by ID. [US-0302]
- **FR-020**: The system MUST determine the correct year folder and monthly document for the save date in the configured timezone, creating any missing folder or document exactly once. [US-0302]
- **FR-021**: Before every write, the system MUST read the target document's current structure and revision, and MUST calculate the insertion point from that read. [US-0303, US-0304]
- **FR-022**: (Amended by spec 009: for a date other than today the entry is placed among the days that are there.) Each approved entry MUST be inserted as a separate entry at the end of today's date section, after earlier entries for that day, as plain paragraphs with no time added. The save date is determined in the configured timezone (default Europe/Stockholm). If today's marker is missing, it MUST be created below the introduction and above the most recent existing marker. A duplicate date marker MUST NOT be created. [US-0303]
- **FR-023**: The system MUST NOT overwrite, reformat or replace existing content; only the inserted entry (and, when needed, the new date marker) may change. [US-0302, US-0303, US-0304]
- **FR-024**: The system MUST treat everything before the first recognised date marker as the fixed introduction, and MUST NOT assume the document is empty. [US-0304]
- **FR-025**: The system MUST recognise date markers in Swedish, British English and US English display formats, preferring a structured date value when one is available, and MUST NOT guess ambiguous numeric dates; it MUST stop safely and explain instead. Both Google Docs date smart chips and manually typed dates MUST be recognised when reading; date markers the app creates MUST be date smart chips. [US-0304]
- **FR-026**: If the document structure is ambiguous, the system MUST stop and report the problem rather than insert text. [US-0304]
- **FR-027**: If the document revision changed between read and write, the system MUST re-read and recalculate before writing, and MUST NOT write at a stale position. [US-0303, US-0305]
- **FR-028**: The system MUST report an entry as saved only after Google confirms the update **and the document has been read back and the entry found in it, as approved, under the day it was saved for**; if that cannot be confirmed the entry MUST stay pending, with the action "review the document" (failure kind `STRUCTURE_AMBIGUOUS`, no new kind) and a log code naming the reason, never any text. Once saved, the server MUST say which day it was saved under and which document holds it (`savedUnder`), and the app MUST show them. [US-0303, US-0305; amended 2026-12-13 after an owner report that an entry was shown as saved and could not be found]

**Manifest**

- **FR-029**: The system MUST maintain `captains-log-manifest.json` (UTF-8 JSON, versioned, documented structure) in the Captain's Log root folder, recording: a stable project identifier; the configured timezone and date-interpretation settings; known year folders and monthly documents with their IDs; the active monthly document; the last trusted revision per document; and the structural conventions (introduction boundary, date-marker approach, entry organisation) once established. [US-0307]
- **FR-030**: The manifest MUST NOT contain journal entry text, audio, transcripts or other journal content. [US-0307]
- **FR-031**: The system MUST validate the manifest before relying on it, rebuild or reconcile it from the actual Drive structure when it is missing, malformed, stale or inconsistent, and never create duplicate folders or documents in doing so. An interrupted or conflicting manifest update MUST NOT leave the active-document pointer referring to an unverified document. [US-0307]

**Pending work and recovery**

- **FR-032**: Each pending item MUST have a stable operation identity; retained audio and text MUST be tied to exactly one pending item and survive app and server restarts. [US-0204, US-0305]
- **FR-033**: Pending items MUST have explicit stages, at least: waiting for transcription, transcription needs retry/action, waiting for composition, ready for review, approved and waiting to save, save needs retry/action. Each stage MUST offer only actions appropriate to it. [US-0604]
- **FR-034**: Unresolved pending items MUST be retained for 30 days by default, with a reminder to the owner on day 23 and a clear notice at day 30; content MUST NOT be discarded without prior notice. At day 30 the owner MUST be notified that the item will be deleted automatically after a 7-day grace period; if still unresolved at the end of the grace period (day 37), the item and its retained material MUST be deleted automatically. The grace period MUST be a single configurable value. The day-23 reminder and day-30 notice MUST reach the owner as device notifications even if the app has not been opened, and MUST also be shown in the app. If device notifications are disabled, the app MUST say so on the main screen. [US-0204, US-0305, US-0503]
- **FR-035**: Automatic retries MUST be limited to transient failures, bounded, with backoff, and never overlap an in-flight attempt for the same item. Action-required failures (quota exhaustion, revoked credentials, permission loss) MUST stop automatic retries and be surfaced to the owner. The owner MUST be able to retry manually. [US-0204, US-0305]
- **FR-036**: Before retrying a save whose outcome is uncertain, the system MUST reconcile whether the entry already reached the document, so that no entry is ever written twice. [US-0305]
- **FR-037**: Retained audio MUST be deleted once transcription succeeds; retained transcription/composed text MUST be deleted once the next approved stage has accepted it or the owner discards it; approved text MUST be deleted only after Google confirms the save. [US-0204, US-0305, US-0503]
- **FR-038**: The owner MUST be able to discard any pending item after confirming a description of what will be deleted. [US-0204, US-0604]
- **FR-039**: The main screen MUST show a simple indicator when items need attention, opening a concise list of pending items with stage and required action. Status messages and notifications MUST NOT contain journal text or transcription content. [US-0604]

**Unexpected changes**

- **FR-040**: The system MUST store the last trusted revision of each journal document after a verified read or write, and compare it before each write. [US-0504]
- **FR-041**: When the revision changed, the system MUST retrieve available revision metadata; if another account made the change, or Google does not say who did, the system MUST flag it neutrally as an unexpected change, worded differently for the two cases, and pause writes to that document until the owner has reviewed it. Missing metadata MUST NOT be treated as proof the document is unchanged, and the owner MUST be told revision history may be incomplete. The owner clears a flag with a single "I've reviewed this" acknowledgement in the app, after which writes to that document resume and the current revision becomes trusted. [US-0504]

**Privacy and security**

- **FR-042**: All production traffic MUST be encrypted in transit. [US-0503]
- **FR-043**: Audio, journal text, transcriptions, tokens and secrets MUST NOT be written to logs, error messages, analytics or notifications. [US-0503]
- **FR-044**: Retained audio and text MUST be stored only in protected storage accessible to the owner and authorised processing components. [US-0503]
- **FR-045**: The system MUST document each external provider used, what data it receives and why, and present this to the owner as plain-language privacy information. Providers MUST be configured to exclude submitted content from model training where supported, and MUST NOT be described as non-retaining or non-training unless verified. If the composition model declines a request, the same text MAY be re-run once on a second model from the same provider that the adapter names explicitly and that is not a Covered Model, and the privacy information MUST say so. [US-0503, US-0505]

**Interface**

- **FR-046**: The primary flow MUST be record → transcribe → review → save, with no unrelated dashboards or settings in that path; recording, processing, review, saving, saved and recovery states MUST be visually distinct without relying on colour alone. [US-0602, US-0605] A read that finds no network MUST be tried again twice (after 0.8 and 2 seconds) before the app says there is no connection, because the device may need a moment right after the app returns to the front; a request that changes something MUST never be repeated that way. [added 2026-12-13]
- **FR-047**: The interface MUST follow the established Thadeus LCARS design language (near-black canvas, slate panel hierarchy, steel-blue accents, segmented bars, LCARS framing, condensed display type) using Captain's Log's own responsive design tokens and components, adapted for phones. The Google connection state is shown as a small badge beside the owner's name on every screen (an icon and an accessible label, not colour alone); the destination card and connect action live in Settings. [US-0605; owner request]
- **FR-048**: The interface MUST meet accessible contrast, provide comfortable touch targets, keyboard and assistive-technology operability with visible focus, avoid horizontal scrolling on narrow screens, and respect the reduced-motion setting. The record, review and Journal screens SHOULD fit one phone screen without vertical scrolling where the content allows; long text scrolls inside its own panel. The app MUST be locked to portrait wherever Android honours the lock (phones; larger screens before Android 16). The owner's name MUST have a line of its own in the header and MUST NOT break mid-word, and button labels MUST wrap only between words. [US-0601, US-0605; owner request]

### Key Entities *(include if feature involves data)*

- **Owner**: The single authorised person. Has a Captain's Log session and, separately, a Google connection.
- **Google Connection**: The owner's authorization to their Drive; server-held credentials, status (connected, expired, revoked).
- **Pending Item**: One journal operation in progress. Stable operation identity, stage, created time, reminder/expiry dates, last failure category, and references to its retained material. Never a permanent journal record.
- **Retained Material**: Audio, transcription, composed text or approved text belonging to one pending item, held only as long as its stage requires.
- **Journal Entry**: The approved text as written into a monthly document under its date marker, with no time. Lives only in Google Docs.
- **Archive Document**: The owner's existing single journal document (Aug 2021 – Sep 2026). It is never read or written by this feature (the one-off split into monthly documents is spec 004, which only reads it).
- **Journal Root / Year Folder / Monthly Document**: The Drive structure, each identified by stable ID.
- **Date Marker**: The heading or chip in a monthly document that starts a day's section.
- **Manifest**: `captains-log-manifest.json` — metadata only: project ID, timezone/date settings, folders and documents with IDs, active document, last trusted revisions, structural conventions.
- **Document Trust**: The last trusted revision of a document and, when flagged, the unexpected-change details awaiting owner review.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: From opening the app (already signed in) to seeing the review screen for a 1-minute dictation takes under 60 seconds on a connection of at least 10 Mbit/s (typical Wi-Fi or 4G), excluding speaking time.
- **SC-002**: The owner can complete record → review → save in no more than 4 deliberate actions (start, stop, submit, save) when no correction is needed.
- **SC-003**: In fault-injection tests covering every stage and failure category, 100% of items are either saved exactly once or remain recoverable; zero entries are duplicated and zero are lost.
- **SC-004**: In tests against the synthetic document fixtures, 100% of saves either land at the correct position or stop safely; zero changes occur outside the inserted range.
- **SC-005**: Zero occurrences of journal text, audio, transcripts, tokens or secrets in logs, error messages or notifications across the automated test suite's captured output.
- **SC-006**: Zero journal functions are reachable without authentication, verified against every protected function.
- **SC-007**: In a review of composed outputs for a synthetic test set, no output introduces an event, opinion, emotion or fact absent from the transcription, and every output remains first-person. *(Status 2026-12-13: checked only with the offline stand-in; a review of the real model's output is story US-0006, still planned, so this criterion is **not verified**.)*
- **SC-008**: Every screen in the flow passes accessible-contrast checks and is fully operable with a screen reader on a narrow phone screen.
- **SC-009**: In time-simulation tests, 100% of unresolved pending items produce a day-23 reminder and a day-30 deletion notice, and are deleted no earlier than day 37.

## Assumptions

- Out of scope here, specified separately later: voice commands (supplementary update, find, edit, delete — EPIC-04, planned spec 002), weekly text backup (US-0306, planned spec 003). Both are MVP under the constitution, so the MVP is not complete until those specs are delivered too. Also out of scope: stack/hosting/tooling selection (EPIC-00), app distribution (US-0603), standalone browser and iOS clients.
- Android 16 ignores a portrait lock on screens of at least 600 dp for apps that target API 36, and its opt-out does not restore the lock, so a tablet on Android 16 can rotate. No landscape layout has been designed or checked (tasks.md T164). The Galaxy Tab A9+ in use runs Android 15, which honours the lock.
- Two manual device checks are deferred and not part of MVP sign-off: the day-23/day-30 notifications on a device clock moved forward (SC-009 is covered by time-simulation tests), and listening with TalkBack on (SC-008 is verified for contrast, labels and focus, not for the spoken experience). See tasks.md, Deferred checks.
- The app requires connectivity for transcription, composition and saving; offline recording beyond retaining a captured recording for retry is not in scope. [US-0603]
- The save date is the date on which the owner approves the entry, in the configured timezone; a retried save keeps the date and target document computed at approval time.
- Duplicated or out-of-order date markers count as ambiguous (FR-026) only where they decide the insertion point (see Edge Cases).
- Composition sends only the newly dictated transcription; no earlier journal context is used (EPIC-05 open question answered with the narrowest option).
- The configured timezone defaults to Europe/Stockholm and is a single owner-level setting recorded in the manifest.
- The Captain's Log root folder is created by the app during first-time setup and thereafter identified only by its ID. The existing single journal document stays where it is as an archive. Reading it (e.g. for EPIC-04 find, or a later split into monthly documents) is out of scope here.
- New date markers match the owner's current style: a date chip alone on a normal paragraph, abbreviated month-day-year format, locale `en` (as in all of the owner's 2026 markers), followed by a blank paragraph. Entry paragraphs are separated by one blank paragraph, with one blank paragraph before the next date marker.
- App-created monthly documents have no introduction; the date markers start at the top.
- New entries are written as plain paragraphs with no time, matching the existing journal.
- If the owner adds an introduction to a monthly document by hand, detection relies on the first recognised date marker, not on any fixed text.
- Specific transcription and language-model providers are chosen and assessed during planning; this spec only constrains how they are used.
- The owner has a Google account with Drive and Docs available.
