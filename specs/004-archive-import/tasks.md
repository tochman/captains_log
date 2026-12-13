# Tasks: Split the archive into monthly documents

Tests first for every behaviour (constitution I). Tests use synthetic, fictional documents only; the real archive is never a fixture (constitution, product constraints).

- [x] T001 Export the paragraph reader from `server/src/journal/docs-model.ts` so the archive reader can reuse it
- [x] T002 Read an archive body into an introduction and dated sections with rich paragraphs; count unsupported elements by kind, in `server/src/archive/read-archive.ts` (FR-A05, FR-A06, FR-A07, FR-A08)
- [x] T003 Plan the months: group by month, merge repeated dates, sort newest first, report merged and moved dates, in `server/src/archive/plan.ts` (FR-A05, FR-A07)
- [x] T004 Build the Docs requests for a month, with a request simulator in the tests to prove the result matches the plan, in `server/src/archive/requests.ts` (FR-A05, FR-A06)
- [x] T005 A small Docs client: get a document with tabs, batchUpdate in chunks with backoff, trash, in `server/src/archive/docs-api.ts` (FR-A01)
- [x] T006 The import: skip, adopt, complete or create each month, verify by read-back, record in the manifest, in `server/src/archive/import.ts` (FR-A04, FR-A09, FR-A10, FR-A12)
- [x] T007 The structural report, with no entry text, in `server/src/archive/report.ts` (FR-A02, FR-A03)
- [x] T008 Sign in on the owner's computer through a loopback redirect, check the owner and scopes, keep tokens in memory, in `server/src/archive/login.ts` (FR-A01, FR-A11)
- [x] T009 The command: `npm run import-archive -w server -- --doc <id> [--apply] [--drop=...]`, in `server/scripts/import-archive.ts`
- [x] T010 Instructions for the owner: `deploy/ARCHIVE-IMPORT.md`

## Phase 1: Convergence

- [x] T011 Record `null` as the trusted revision for a month that was adopted (found by name, not written by this run), and keep the written revision for created and completed months, with a test that fails first, in `server/src/archive/import.ts` per FR-A04 and spec 001 FR-040 (contradicts)
- [x] T012 State in `spec.md` that the command makes sure the journal root has a valid manifest (creating or rebuilding it as the app does) before writing or undoing, and pin it with a test in `server/test/archive/cli.test.ts`, per FR-A12 (unrequested)

## Phase 2: Convergence (2026-12-13)

Assessed again against the spec, plan and tasks (a read-only audit, each finding checked against the code). T012 above cites FR-A12 for the manifest guarantee, which is FR-A17 in the spec as it stands; the task is left as written.

- [x] T013 Tests first, then `undoMonth`: refuse a month the app has saved an entry to since the import (its named range `cl-op-…` is in the document) unless `--force`, because the trusted revision moves on with every save the app makes and so cannot show it (FR-A14, Constitution IV). FR-A14 amended.
- [x] T014 Tests first, then `undoMonth`: a document that cannot be read just now (a failure that is not "gone") changes nothing and says so; only a document that is gone is taken out of the manifest, with nothing trashed (FR-A14).
- [x] T015 Tests first, then `undoMonth`: a month that was already in Drive when the import ran (no trusted revision) is refused with its own message, not "changed since it was imported" (FR-A14).
- [x] T016 Tests first, then `createMonthWriter.batchUpdate`: Google not reporting the new revision is an error, so the next write is never sent without the revision it must be pinned to (Constitution V).
- [x] T017 Tests first, then `extractEnvFile` in `cli.ts`, used by `scripts/import-archive.ts`: `--env-file` has tests in both forms and when the path is missing (FR-A16); `contracts/cli.md` says where it is handled.
- [x] T018 A command-level test that a sign-in refused for a non-owner account writes and reads nothing and returns 1 (FR-A11); a comment in `server/vitest.config.ts` says why `scripts/` is not counted.

