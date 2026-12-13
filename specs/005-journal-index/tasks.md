---
description: "Task list for Browse the journal by year and month"
---

# Tasks: Browse the journal by year and month

**Input**: Design documents from `specs/005-journal-index/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/http-api.md](contracts/http-api.md), [quickstart.md](quickstart.md)

**Tests**: REQUIRED (constitution I). In every phase the test tasks are written and shown failing before the implementation that follows them. Coverage stays at 85% or more on all four metrics in every workspace.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an incomplete task)
- **[Story]**: US1 to US3 from spec.md
- Paths follow plan.md § Project Structure (`shared/`, `server/`, `app/`)

---

## Phase 1: Foundational (shared by every story)

- [x] T001 Add the `JournalIndex` and `IndexMonth` schemas (data-model.md) to `shared/src/api.ts`, with a schema test in `shared/test/` that accepts the contract's example, rejects a `url` on an unavailable month, and rejects extra fields
- [x] T002 [P] Test first, then implement `buildJournalIndex(manifest, listedByFolder, today)` in `server/src/journal/index-view.ts` (red tests in `server/test/unit/journal/index-view.test.ts`): newest first, years without months omitted, empty journal, availability from the listing, current month, no document IDs outside `url` (V1, V2, V3, V4; FR-J01, FR-J04, FR-J05, FR-J07, FR-J09)

**Checkpoint**: the shared schema and the pure builder exist.

---

## Phase 2: User Story 1 - Open any month from the app (Priority: P1) 🎯 MVP

**Goal**: the Journal screen lists the journal by year and month, and a month opens its Google Doc.

**Independent Test**: V1 to V5, V7, V8 and V11 in quickstart.md.

### Tests for User Story 1 ⚠️ (write first, see them fail)

- [x] T003 [P] [US1] Integration test `server/test/integration/journal-index.test.ts` with `buildTestServer`: several years including months from the archive import; the response matches the schema; read-only (no store or manifest writes); no entry text and no logged content; unauthenticated gives 401 (V1, V4, V5, V7)
- [x] T004 [P] [US1] API client test in `app/test/api/`: `journalIndex()` calls `GET /api/journal/index` and parses the schema, and rejects a malformed body
- [x] T005 [P] [US1] Component test `app/test/screens/journal-index.test.tsx`: newest year open, the rest collapsed, a year toggles, a month calls the link opener with its `url`, the current month is marked, order is newest first (V8; FR-J01, FR-J02, FR-J03, FR-J04)

### Implementation for User Story 1

- [x] T006 [US1] Implement `server/src/http/routes/journal.ts` (`GET /api/journal/index`: `ensureRoot`, `loadManifest`, parallel `listChildren` per year, `buildJournalIndex`, current month from `saveDateFor(now, manifest.timezone)`), register it in `server/src/compose.ts` and in `server/test/helpers/test-server.ts` (FR-J01, FR-J05, FR-J06, FR-J10; contract)
- [x] T007 [P] [US1] Add `journalIndex()` to `app/src/api/client.ts` (T004)
- [x] T008 [US1] Implement `app/src/screens/JournalIndex.tsx` and its styles in `app/src/ui/app.css` using only existing tokens and components (T005)
- [x] T009 [US1] Show the index below the Pending panel in `app/src/screens/JournalScreen.tsx` and pass `openLink` from `app/src/main.tsx` (`Browser.open` on the phone, a new tab otherwise); extend `app/test/screens/journal-screen.test.tsx`
- [x] T010 [US1] Check the Journal screen still fits a phone with the index (`app/test/ui/phone-fit.test.ts`) and that returning from a link keeps the open years (V11, FR-J03)

**Checkpoint**: a journal of several years can be browsed and a month opens its document. Spec 005 US1 is complete.

---

## Phase 3: User Story 2 - Recover when the index cannot be shown (Priority: P2)

**Goal**: every failure says what is wrong and what to do; no empty list reads as a lost journal.

**Independent Test**: V6 and V9.

### Tests for User Story 2 ⚠️

- [x] T011 [P] [US2] Extend `server/test/integration/journal-index.test.ts`: not connected gives 409 `AUTH_REVOKED` with `RECONNECT_GOOGLE`; a failing store gives 503 `TRANSIENT` with `RETRY`; a quota error gives 503 `RETRY_LATER`; a deleted document is `available:false` with no `url`; an empty journal gives `{years: []}`; messages are the fixed texts and carry nothing from the store (V3, V6, V9)
- [x] T012 [P] [US2] Extend `app/test/screens/journal-index.test.tsx`: the loading, empty, reconnect (points to Settings, no empty index), temporary failure (try again reloads), no-connection and unavailable-month states (V9; FR-J07, FR-J08, FR-J09)

### Implementation for User Story 2

- [x] T013 [US2] Map `ProviderError` to the existing error shape in `server/src/http/routes/journal.ts` using `FAILURE_MESSAGES` and `actionFor` (T011; research R6)
- [x] T014 [US2] Add the states to `app/src/screens/JournalIndex.tsx` (T012)

**Checkpoint**: all failure cases show a plain message and a next action.

---

## Phase 4: User Story 3 - Thumb, keyboard and screen reader (Priority: P3)

**Goal**: the index meets the project's accessibility and look rules.

**Independent Test**: V10 and V11.

- [x] T015 [P] [US3] Test first: accessible names ("March 2024", "current month", "unavailable"), `aria-expanded` on years, keyboard operation and visible focus, and no `vitest-axe` violations, in `app/test/ui/` or `app/test/screens/journal-index.test.tsx` (V10; FR-J11)
- [x] T016 [US3] Make it pass in `app/src/screens/JournalIndex.tsx` and `app/src/ui/app.css`; confirm touch-target sizes with the existing measurement helpers (FR-J11)

**Checkpoint**: accessibility and phone-fit checks pass.

---

## Phase 5: Polish and documentation

- [x] T017 [P] List the endpoint in `specs/001-mvp-journaling-flow/contracts/http-api.md`
- [x] T018 [P] Update `CHANGELOG.md`, `docs/testing.md` (what is checked by the suite and what is by hand) and `docs/features/epic-03-google-docs-integration.md` (US-0308 criteria and status) and add the day-level story US-0309 (planned, no release) beside it
- [x] T019 Run the full suite, `npm run coverage` (all four metrics at 85% or more in every workspace), `npm run lint` and `npm run typecheck`; report exactly what was and was not verified, including the by-hand device checks in quickstart.md

---

## Dependencies

- T001 before T003 to T014. T002 before T006.
- Within a story: tests, see them fail, then implement.
- Phase 3 builds on the route and component from Phase 2; Phase 4 on the component.

## Phase 6: Convergence

- [x] T020 Reconcile FR-J10 ("MUST NOT change the manifest") with the journal-root set-up that every Google-backed route shares: amend FR-J10 and the contract to say the index never creates or changes a month, a year folder or a document, and that, as for every other screen, a missing manifest is rebuilt from the folder contents; pin it with a test in `server/test/integration/journal-index.test.ts` (FR-J10; contradicts)

## Phase: Convergence (2026-12-13)

Assessed again after later changes (a read-only audit, each finding checked against the code).

- [x] T021 Test that the route logs neither the document id nor the link (FR-J06, SC-005, Constitution VII).
- [x] T022 Test that an unreadable manifest (not only a missing one) is rebuilt and nothing else is written (FR-J10).
- [x] T023 Test that a deleted year folder shows its months as unavailable and the route still answers 200 (edge case); the fake store gained `deleteFolder`. What real Drive answers is not verified.
- [x] T024 Test that the API client gives up on `journalIndex()` after three network failures with `NETWORK` and `RETRY` (FR-J08).
- [x] T025 Test, on the Journal screen, that "Open the document" after a save opens the month's document with the screen's opener (the screen passes `openLink` on).
- [x] T026 FR-J10 amended: the first use after Google is connected also creates the root folder and its manifest (research R2 already said so); the epic criterion no longer says the response has a document title; `plan.md` has the right branch name and says what the retry does to "nothing is retried silently"; `quickstart.md` step 4 says the message comes after about 3 seconds.
- Not done, by decision: SC-002 (the index within 3 seconds for 60 documents) has no timing test and was not measured.
