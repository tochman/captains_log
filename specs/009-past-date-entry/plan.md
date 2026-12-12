# Implementation Plan: Create a journal entry for a past date

**Branch**: `041-past-date-entry` | **Date**: 2026-12-12 | **Spec**: [spec.md](spec.md)

## Summary

An entry gets a **journal date**: today's by default, the date the owner says at the start of the recording, or the date the owner picks on the review screen. The journal date decides the heading and the monthly document. Four parts:

1. **Spoken date reader** (server, pure code): looks only at the first sentence of a transcript, in Swedish and English, and answers *none*, a *date* (with the transcript minus the sentence) or a *question* (with candidate dates). It runs once, where a transcript is turned into composition input, for the cloud and the phone path alike, and its answer is kept with the entry.
2. **Placement** (server): the insertion planner today writes only at the top of the document, under today's date. It gets a second mode that finds the right place for any date in a newest-first document (append to the date's section; or a new heading before the first older day; or at the end), and refuses with the existing structure-ambiguity error when the place is not certain. Today's date keeps its current rules, unchanged. Creating the month's folder and document for a past date does not move the journal's "current month" pointer.
3. **API** (shared + server): the review payload carries the journal date state (`today`, the date and where it came from, or the question and its candidates); the approval carries an optional `journalDate`, validated against the journal's time zone.
4. **Review screen** (app): the date in words above the draft, a Change date control (a date input plus the candidates as buttons), the question when the date is unclear, and approval held back until a date is chosen.

## Technical Context

**Language/Version**: TypeScript throughout; Node 22 server, React 19 app, Vitest. No new dependency: the date reader is hand-written with fixed tables for the two languages.

**Primary Dependencies**: none new. Existing: Fastify, zod (`@captains-log/shared`), better-sqlite3, the Google Docs store behind `JournalStore` (with the in-memory fake used by tests).

**Storage**: one new column on `pending_items`: `date_reading` (JSON text, null until read). The chosen date goes in the existing `save_date` column, which already means "the calendar date in the journal's time zone" (this story makes it the *journal date*, set from the choice). No change to Drive or the manifest format.

**Testing**: Vitest, test first. Reader: a table of sentences in both languages with fixed "today" and time zone. Planner: documents built from structured fixtures. Save: `buildTestServer` with the fake store, including awkward documents and concurrent saves. App: component tests with axe. Device checks by hand, reported as run or not run.

**Target Platform**: server on the owner's host, Android app (phone and tablet).

**Project Type**: mobile app + web API.

**Performance Goals**: reading the date is microseconds; the save path is the existing one (one read, one write).

**Constraints**: no AI call for the date (FR-D14); nothing logged from a transcript or a date sentence; no change to entries without a date (SC-006); the journal is never written when the place is uncertain.

**Scale/Scale**: one owner; a journal of years of monthly documents.

## Constitution Check

*GATE: passes before research. Re-checked after design.*

| Principle | Result |
|---|---|
| I Test-first | Pass: reader table tests, planner fixtures and save tests are written first; every other layer has a failing test first. |
| II Coverage gate | Pass: all new code is under `server/src`, `shared/src`, `app/src`. |
| III Author's voice | Pass: only the date sentence is removed, nothing else in the text changes; the original transcription is untouched and shown. |
| IV Explicit approval | Pass and strengthened: the date is part of what the owner approves, and an open question blocks approval. |
| V Google Docs is the journal | Pass: the structure (monthly documents, newest day first, date chip headings) is kept; manual content is never touched; success is reported only after Docs confirms. |
| VI Recovery without silent loss | Pass: an uncertain place means nothing is written and the entry is kept; a stale write is re-read and re-planned; a repeated save does not duplicate. |
| VII Privacy & security | Pass: no new data leaves the server; the date sentence is never logged; the reader calls no provider. |
| VIII Replaceable providers & simple architecture | Pass: no provider involved, one small module, one column. |
| IX Thadeus LCARS & accessibility | Pass by design: date in words, 48 dp targets, candidates as buttons (no picker needed), the question announced, axe tests, text scaling. |

**Re-check after design**: no change.

## Project Structure

### Documentation (this feature)

```text
specs/009-past-date-entry/
├── plan.md  research.md  data-model.md  quickstart.md  tasks.md
├── contracts/
│   ├── http-api.md       # the review payload's journal date, approve's journalDate, errors
│   └── spoken-date.md    # what the reader accepts, the candidates, the examples
└── checklists/requirements.md
```

### Source Code (repository root)

```text
shared/src/api.ts                       # JournalDateState, ApproveRequest.journalDate, ReviewPayload.journalDate
server/src/
├── processing/spoken-date.ts           # the reader (pure): none | date | question, in sv and en
├── processing/date-words.ts            # month names, weekdays, ordinals, relative words for sv and en
├── journal/insertion-planner.ts        # a dated mode beside the existing latest mode
├── journal/structure.ts                # the certainty rules for a dated insertion
├── journal/save.ts                     # chooses the mode from the journal's "today"
├── journal/target.ts                   # saveDateFor stays; resolveTarget leaves the current-month pointer alone for a past month
├── pending/pipeline.ts                 # read once at composition; review payload; approve with journalDate
├── pending/store.ts + db.ts            # date_reading column and migration
└── http/routes/items.ts                # approve body
app/src/
├── screens/JournalFlow.tsx             # the date block in the review, approve with the date
├── screens/ReviewDate.tsx              # date in words, Change date, the question and its candidates
└── api/client.ts                       # approve(id, text, journalDate?)
docs: epic-04 (US-0406), FEATURES, release plan, CHANGELOG, testing.md, data-model note, privacy (nothing new)
```

**Structure Decision**: the reader is isolated and pure so every reading is a table row; the planner keeps its existing mode untouched so entries for today cannot change behaviour; the app gets one new component for the date.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| A second planner mode | A past date needs a place in the middle of the document; the existing mode only writes at the top | Generalising the existing mode would change when entries for today are refused (SC-006) |
| Hand-written Swedish and English date tables | The owner dictates in both, and a provider reading dates could guess (spec FR-D14) | A library or an AI call cannot promise "never silently assume" and is harder to test |
