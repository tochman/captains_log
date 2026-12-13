# Feature Specification: Browse the journal by year and month

**Feature Branch**: `005-journal-index`

**Created**: 2026-12-12

**Status**: Implemented and converged (2026-12-13)

**Input**: User description: "In the app under Journal we want to see an index of entries based on years and months, each deep linking to the Google Doc they appear in." (story US-0308, planned for v0.0.2). Linking to a single day is a separate, later story (US-0309) and is out of scope here.

**Source requirements**: `docs/features/epic-03-google-docs-integration.md` (US-0308), `docs/FEATURES.md`. Builds on spec 001 (the journal layout, the manifest, the Journal screen).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Open any month of the journal from the app (Priority: P1)

The owner opens the Journal screen and sees their journal laid out by year, with the months of each year inside it. Tapping a month opens the Google Doc that holds it, so they can read or edit older entries without going to Drive and looking for the right folder and document.

**Why this priority**: it is the whole point of the feature. The journal is split into one document per month, and a journal that has run since 2021 has dozens of them. Finding one by hand in Drive is the problem this solves.

**Independent Test**: with a journal of several years and months, open the Journal screen, open a year, tap a month, and land in the right document.

**Acceptance Scenarios**:

1. **Given** a journal with documents in 2023 to 2026, **When** the owner opens the Journal screen, **Then** the years are listed newest first and the most recent year is open, showing its months newest first.
2. **Given** an older year is collapsed, **When** the owner taps it, **Then** its months are shown, and tapping it again hides them.
3. **Given** a listed month, **When** the owner taps it, **Then** that month's Google Doc opens, and coming back to Captain's Log shows the Journal screen as it was left (the same years open).
4. **Given** the current calendar month has a document, **When** the index is shown, **Then** that month is marked as the current one.
5. **Given** months written by the app and months made by the archive import, **When** the index is shown, **Then** both appear in the same list, with no difference between them.

---

### User Story 2 - Understand and recover when the index cannot be shown (Priority: P2)

When the index cannot be built, or a month's document is gone, the owner is told in plain words what is wrong and what to do, instead of seeing an empty list or a link that fails.

**Why this priority**: an empty index would read as "my journal is gone", which is the worst thing this screen could say. It is secondary to the main flow because it only matters when something is wrong.

**Independent Test**: simulate no Google connection, a failure reading the journal's record, a document that was deleted in Drive, and a journal with no documents yet; check what the screen says in each case.

**Acceptance Scenarios**:

1. **Given** Google is not connected or its access has ended, **When** the Journal screen loads, **Then** the index area says so and points to Settings, and does not show an empty index.
2. **Given** the journal's record cannot be read for a temporary reason, **When** the screen loads, **Then** it says so and offers to try again; trying again shows the index once the problem has passed.
3. **Given** a month whose document was deleted or moved to the trash in Drive, **When** the index is shown, **Then** that month is listed as unavailable and cannot be tapped, and the other months work.
4. **Given** a journal with no documents yet, **When** the screen loads, **Then** a short message says nothing has been written yet.

---

### User Story 3 - Use the index with a thumb, a keyboard and a screen reader (Priority: P3)

The index follows the app's established look and is easy to hit and to hear.

**Why this priority**: required by the project's standards (accessibility, mobile-first look) but it refines rather than defines the feature.

**Independent Test**: automated accessibility checks on the index, plus the measurements the app already makes for touch size and phone fit.

**Acceptance Scenarios**:

1. **Given** the index is shown, **When** a screen reader reads a month, **Then** it reads the month and year (for example "March 2024") and says whether it is current or unavailable.
2. **Given** the index is shown, **When** the owner uses only a keyboard, **Then** every year and month can be reached and activated, with a visible focus.
3. **Given** the index is shown on a phone and on a tablet, **Then** it uses the app's look, controls are large enough for a thumb, and it does not widen the screen.

---

### Edge Cases

- A journal with many years: only the most recent year is open at first, so the screen stays short.
- A year that has no months recorded: it is not listed.
- The manifest lists a month whose year folder was deleted: the month is shown as unavailable.
- Months written by the app between the index being loaded and tapped: the index is rebuilt every time the Journal screen is opened, so it is current at that moment.
- The owner has no network: the screen says there is no connection and offers to try again; it does not show stale data as if it were current.
- The index must never contain, or be derived from, the text of any entry.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-J01**: The Journal screen MUST show an index of the journal's monthly documents, grouped by year, years newest first and months within a year newest first.
- **FR-J02**: The index MUST open the most recent year and collapse the others, and each year MUST open and close with one tap.
- **FR-J03**: Each month MUST show its month and year and, when tapped, open that month's Google Doc outside the app. Returning to the app MUST leave the Journal screen as it was.
- **FR-J04**: The current calendar month MUST be marked, using the journal's time zone to decide which month that is.
- **FR-J05**: The index MUST be built from the journal's record of its documents (the manifest, spec 001 FR-029), so it lists months written by the app and months made by the archive import alike. It MUST NOT read or expose any entry text, transcript or audio.
- **FR-J06**: The data sent from the server to the app for the index MUST be limited to the year, the month, whether the month's document is available, whether it is the current month, and the link to open it. It is available to the signed-in owner only and MUST NOT be written to logs.
- **FR-J07**: A month whose document can no longer be found in its year folder MUST be shown as unavailable, without a link.
- **FR-J08**: When Google is not connected or its access has ended, the index area MUST say so and point to Settings. When the record cannot be read for a temporary reason, it MUST say so and offer to try again. In neither case may it show an empty index as if there were no journal.
- **FR-J09**: A journal with no documents yet MUST show a short empty state.
- **FR-J10**: The index MUST be rebuilt each time the Journal screen is opened. It MUST NOT create or change any month, year folder or document. As for every other screen that uses Google, a missing or damaged manifest is rebuilt from the folder contents first (spec 001 FR-029, FR-031), and, on the very first use after Google is connected, the journal's root folder and its manifest are created (spec 001 FR-029; the manifest then lists no month and no document: `us2-root-setup.test.ts`); those are the only writes it can cause. (Amended 2026-12-13, converge.)
- **FR-J11**: Every year and month control MUST have a thumb-sized touch area, a name that reads the month and year, a visible focus, and keyboard and screen-reader operation. The index MUST follow the app's established look on phone and tablet (spec 001 FR on the interface, EPIC-06).
- **FR-J12**: Linking to a single day, and any change to how dates are laid out in the documents, are out of scope (story US-0309).

### Key Entities

- **Journal index**: the list of years, each with its months, built for display. It holds no entry content.
- **Index year / month**: a calendar year or month of the journal that has a monthly document recorded in the manifest, with whether that document is still available, whether it is the current month, and where to open it.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: From opening the Journal screen, the owner can open any month of a five-year journal in at most three taps (open the year if collapsed, tap the month; the first is skipped for the current year).
- **SC-002**: The index is shown within 3 seconds on a normal connection for a journal of 60 monthly documents.
- **SC-003**: Every month listed that has an available document opens the correct document, and every month without one is clearly shown as unavailable (checked on a fictional journal that includes a deleted document).
- **SC-004**: In every failure case (no connection to Google, temporary failure, deleted document, empty journal) the owner sees a plain explanation and a next action, and never an empty list that reads as a lost journal.
- **SC-005**: No entry text, transcript or audio reaches the index data or the logs (checked by a test over the response and the captured logs).

## Assumptions

- The manifest in the owner's Drive already lists every monthly document, including those made by the archive import (spec 004 records each month in it).
- "Opens the Google Doc" means handing the document's address to the phone, so it opens in the Google Docs app if the phone does that, otherwise in a browser. How the phone chooses is outside this feature.
- The index is shown on the existing Journal screen, below the lists of pending items and recordings on the phone, and is not a new screen or tab.
- The app's language is English; month names are English.
- The owner's Google account has access to the documents (they are the app's own files in the owner's Drive).
- Dependencies: spec 001 (manifest, Journal screen, Google connection state) and spec 004 (the imported months).
