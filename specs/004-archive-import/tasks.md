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
