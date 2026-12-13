---
description: "Task list for creating a journal entry for a past date"
---

# Tasks: Create a journal entry for a past date

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: REQUIRED (constitution I). Tests first and seen failing, in every phase. Coverage stays at 85% or more on all four metrics in every workspace. No real journal data: fictional text only, the fake store for every automated test, a test folder for any by-hand run.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel
- **[Story]**: US1 to US4 from spec.md

---

## Phase 1: The reader (pure, no I/O)

- [x] T001 [P] [US2][US3] Tests first, then `server/src/processing/date-words.ts` (tables for sv and en: months and abbreviations, weekdays, ordinals 1 to 31 as words and as `14th`/`14:e`, relative words) and `spoken-date.ts` (the grammar of research R2, the readings of R3): every row of contracts/spoken-date.md, both lists (read as stated, left alone), the future and before-2000 cases, the candidates in order, `rest` exact, no throw on any input (a property-style test over odd strings), no logging
- [x] T002 [US2] Test first: the reader against the example sentences once more with another `today` and the journal's time zone at a day boundary (the date comes from the `today` it is given, never a clock)

## Phase 2: Placement (server, fake store)

- [x] T003 [US1] Tests first, then `insertion-planner.ts` and `structure.ts`: the `dated` mode of research R5 for each document shape: the date's heading present (append at the end of its section, also when it is the last section), between two days, older than all, newer than all but not today, an empty document, a document whose last paragraph has text, hand text between days, an introduction; refusals without writing: the date's heading twice, an unreadable heading before the spot; hand disorder after the spot ignored; the existing `latest` mode unchanged (all existing planner tests still pass)
- [x] T004 [US1][US4] Tests first, then `save.ts`: chooses `latest` for the journal's today and `dated` otherwise; re-reads, re-plans and writes again when the write is refused for a stale revision, up to the existing limit; the same operation saved twice appears once; text outside the inserted range is byte-for-byte unchanged (fixture comparison); success only after the store confirms
- [x] T005 [US1] Tests first, then `target.ts`: a past month's document is created once (also under two concurrent saves) and does not move `activeDocumentId`; a new current month still does; a year folder that does not exist is created

## Phase 3: Entry, API and pipeline (server, shared)

- [x] T006 [P] [US1] Shared schemas in `shared/src/api.ts`: `journalDate` on `ApproveRequest` (optional, `YYYY-MM-DD`) and `JournalDateState` on `ReviewPayload` (optional with a default for older servers); test first in `shared/test/api.test.ts`
- [x] T007 [US2] Migration adding `pending_items.date_reading` (null) in `server/src/db.ts`, store support in `server/src/pending/store.ts`; test first (an old database gains the column; the value round-trips; null by default)
- [x] T008 [US2][US3] Tests first, then `pipeline.ts`: at `AWAITING_COMPOSITION` read the date once and keep the reading (a retry reuses it, also across a midnight), pass `rest` to the composer, an empty remainder goes to `COMPOSITION_NEEDS_ACTION` with `EMPTY_TRANSCRIPT`, the original transcript blob untouched, no transcript text in any log, the same for the cloud path and the phone path
- [x] T009 [US1][US3] Tests first, then `review` and `approve` in `pipeline.ts` and the route: the review payload's `journalDate` for none, heard and question; approval rules of contracts/http-api.md (sent date, heard date, today, open question refused, invalid, future, before 2000), judged in the manifest's time zone with the configured one as fallback; the date is stored in `save_date` at approval and not recomputed on retry; an approval without a date is saved as before (all existing approval tests pass)
- [x] T010 [US1][US4] Integration tests through `buildTestServer`: approve a heard date into an existing month, into a month and year that do not exist, between two days, into an awkward document (needs attention, nothing written, text kept, retry after the document is fixed works), concurrent approvals for the same new month (one document)

## Phase 4: The review screen (app)

- [x] T011 [P] [US1] Tests first, then `api/client.ts`: `approve(id, text, journalDate?)` sends the date only when given; the review payload without `journalDate` is read as today
- [x] T012 [US1][US3] Tests first, then `app/src/screens/ReviewDate.tsx`: the date in words with the weekday and its source (today, heard, chosen); **Change date** reveals a date input (max today, min 2000-01-01) and, for a question, the question and the candidates as buttons; choosing clears the question; 48 dp targets, every control named, the question announced (`role="status"`), no colour-only meaning, axe clean, readable at the largest text size
- [x] T013 [US1][US3] Tests first, then `JournalFlow.tsx`: the date block above the draft, Approve disabled with the reason while a question is open, the chosen date sent with the approval, the server's plain error for a refused date shown, an older server without `journalDate` still works
- [x] T014 [US2] Test that the review shows the original transcription with the date sentence and the draft without it

## Phase 5: Documentation and checks

- [x] T015 [P] Update `docs/features/epic-04-…` (US-0406: criteria and status, what is and is not covered of the voice command), `docs/FEATURES.md`, the release plan (v0.0.3), `CHANGELOG.md`, `docs/testing.md`, `specs/001-mvp-journaling-flow/data-model.md` (save_date is the journal date)
- [x] T016 (DONE 2026-12-13: the spoken date was read and shown on the tablet without anything being saved; the owner then created an entry for another month on the live server and it worked, as the owner reports; the exact heading, position and chip in Docs were not inspected by me) Device checks of quickstart.md on the phone (and the tablet) against a test folder only; record run or not run in `docs/testing.md`
- [x] T017 Run the full suite, `npm run coverage` (85% or more in every workspace), `npm run lint` and `npm run typecheck`; report exactly what was and was not verified

---

## Dependencies

- T001 before T008; T003 before T004; T004 and T005 before T010.
- T006 before T008, T009, T011.
- T007 before T008.
- T008 and T009 before T010 and T013.
- T012 before T013.
- T015 to T017 last.

## MVP

Phases 2, 3 and 4 with only the picker (T003 to T007, T009 to T013) deliver User Story 1. Phase 1 and T008 add the spoken date (User Story 2) and the question (User Story 3); T003, T004 and T010 carry User Story 4.

---

## Phase 6: Convergence (2026-12-13)

Found by assessing the code against spec, plan and tasks (speckit converge). The first four came from probing the reader with what a speech recogniser plausibly writes.

- [x] T018 Defect: "three days ago" and "tre dagar sedan" read as the date `0NaN-NaN-NaN` (a count word was looked up after `Number()`), which made the review unloadable; read the count from the word table, treat an unknown count as not a date, and add table rows per FR-D11 (partial)
- [x] T019 A full stop after a month abbreviation ("14 okt. 2024", "Oct. 14, 2024") ended the sentence and left the year in the text, asking for a year that was already said; keep that full stop with the date per FR-D09, FR-D10 (partial)
- [x] T020 A complete date after an introduction with no full stop (or a dash) was not read, so the date silently stayed today's; accept it per FR-D09 and SC-004 (partial)
- [x] T021 The grammar missed "Kaptens logg", "journal inlägg", "create an entry" and "October the 14th"; add them with table rows per FR-D09 (partial)
- [x] T022 Correcting a date took three or four taps; add a one-tap "Yesterday" shortcut and amend SC-004 per SC-004 (partial)
- [x] T023 FR-D07 said "around that place" but the planner and research R5 ignore disorder below it, with a test pinning that; amend FR-D07 to match per FR-D07 (contradicts)
- [x] T024 The past-date fixtures did not use the suite's "fictional" marker, so the log-leak check could not catch a logged date sentence; use it per FR-D14 (partial)
- [x] T025 Remove the dead whitespace line in the reader and align the stated window (400 characters) with research R2 per plan (unrequested)
- [x] T026 Record that "today" is judged at approval, so an entry for today approved after midnight is saved under the new day, per FR-D03 (partial; decided, documented in research R7)
- [x] T016 closed as above

## Phase: Convergence (2026-12-13)

Assessed again after later changes (a read-only audit, each finding checked against the code). T012 above says the review shows the date's source as "today, heard, chosen"; the review labels only Today and "Chosen by you" (the heard label was removed on 2026-12-13); the task is left as written because this file is append-only.

- [x] T027 A test that readable headings out of order above the place are not refused, and where the entry goes; FR-D07 amended to say what research R5 and the code have always done (only an unreadable heading above, or the date's heading twice, makes the place uncertain). Refusing would also stop dated entries in the owner's real journal, which has a few order reversals.
- [x] T028 Test rows pinning the reader: "Captain's log. On 14 October 2024 we walked…" is the date and the draft starts at "we walked…"; a year spoken in words ("tjugo tjugofyra") is left alone (FR-D09, FR-D13, edge case).
- [x] T029 Tests that a day whose heading is typed text takes an entry after its entries, and that a chip heading is added between typed ones, both confirmed by the read-back (FR-D05, FR-D07, FR-D08).
- [x] T030 FR-D04 says that today's date is not sent; `savedUnder` is in spec 001 (FR-028, `contracts/http-api.md`); the heard label is gone from US2 and FR-D10; the branch name, "phone" and the grammar added in T019 to T021 are corrected in the spec, the plan, the quickstart and `contracts/spoken-date.md`; EPIC-04's story no longer depends on US-0401.
- [x] T031 (DONE 2026-12-13: the owner said yes; a bare weekday that is today's weekday is today, `introducedDateAt` in `spoken-date.ts`, with tests, and the spec, research R2/R4 and the contract amended) **Owner decision:** "Kaptenens logg, söndag." (a lead-in and a bare weekday) is read as a question, "Which day did you mean?", with the last two Sundays; **today's own weekday is not offered**, so on a Sunday saying "Sunday" gives a question whose answers are all in the past. One way to find the owner's "No date chosen yet" that could not be reproduced from plain talk. Options: a weekday that is today's weekday means today; or keep asking.

