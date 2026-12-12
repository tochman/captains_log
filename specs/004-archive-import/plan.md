# Implementation Plan: Split the archive into monthly documents

**Branch**: `004-archive-import` | **Date**: 2026-12-12 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/004-archive-import/spec.md`

> **Status**: written after the tool was built and run (the spec and tasks came first, the plan was not written before the code). It records the design as built and the checks that were and were not made. Converge (`/speckit-converge`) assesses the code against it.

## Summary

A one-off command-line tool, run on the owner's computer, reads the owner's single archive Google Doc and creates the year folders and monthly documents of spec 001 inside the Captain's Log Drive folder. It signs in once as the owner with the app's own Google client, so every document it makes belongs to the app (`drive.file`) and stays visible to it. The archive is read-only (`documents.readonly`) and is never modified.

The work is a pipeline of small pure steps with the Google calls at the edges:

1. **Read** (`read-archive.ts`): one document tab becomes an introduction count and a list of dated days with rich paragraphs; what cannot be copied is counted by kind and never kept.
2. **Plan** (`plan.ts`): days are grouped by month, repeated dates merged, each month sorted newest day first; merged and reordered dates are listed.
3. **Report** (`report.ts`): counts, dates, month names and kinds only; the blockers for `--apply`.
4. **Build** (`requests.ts`): the Docs `batchUpdate` requests that fill a new empty document with one month.
5. **Import** (`import.ts`): per month skip, adopt, complete or create; read back; record in the manifest; trash and stop on a failure; undo one month.
6. **Edges**: `docs-api.ts` (Docs and Drive calls with backoff), `login.ts` (loopback sign-in), `cli.ts` (arguments and orchestration), `scripts/import-archive.ts` (wiring).

Dry run is the default. Nothing is written without `--apply`.

## Technical Context

**Language/Version**: TypeScript 5.x on Node.js 22, run with `tsx` (the server workspace's existing tooling).

**Primary Dependencies**: none new. `fetch`, `node:http` and `node:crypto` only. Reuses `server/src/journal/*` (`markerFor`, `paragraphOf`, manifest, bootstrap, `monthlyDocumentTitle`), `server/src/google/oauth-client.ts` and `docs-store.ts`.

**Storage**: Google Drive only. The manifest (`captains-log-manifest.json`) records each month by ID with the written revision as its trusted revision. Nothing is kept on disk except the optional report (counts and dates). Tokens live in memory.

**Testing**: Vitest in `server/test/archive/`. Synthetic, fictional archives are built by `test/helpers/archive.ts`. A small in-memory Google Docs (`test/helpers/docs-sim.ts`) applies `batchUpdate` requests and throws on any index outside the document, so index mistakes fail tests. `sim-writer.ts` puts the simulated result into the fake journal store so the import's own read-back runs. The real Docs API is **not** called by any test.

**Target Platform**: the owner's computer (macOS), run by hand, once. It is not deployed and is not part of the server at run time.

**Project Type**: command-line tool inside the `server` workspace (`npm run import-archive -w server`).

**Performance Goals**: none beyond finishing. About 1,100 days in 59 months, a few hundred requests per month, sent in batches of at most 400 requests, with Google's rate limits handled by backoff.

**Constraints**: the owner's diary text never reaches the assistant, logs, reports, tests or fixtures. The archive is read-only. Only `documents.readonly` and `drive.file` (plus `openid`) are requested. Re-runnable. A month is never recorded before it has been read back.

**Scale/Scope**: one document, one owner, one run (plus re-runs).

## Constitution Check

*GATE: passes before Phase 0. Re-checked after Phase 1 design.*

| Principle | Result |
|---|---|
| I Test-first | Pass. Each module has its tests written first and seen failing. The thin wiring file `scripts/import-archive.ts` has no test; see Complexity Tracking. |
| II Coverage gate | Pass with one justified exclusion. `src/archive/**` is covered (server suite above 85% on all four metrics). `scripts/import-archive.ts` is outside `src/` and so outside the coverage `include`; it holds no logic. Recorded in `docs/testing.md`. |
| III Author's voice | Not applicable: nothing is composed. Text is copied, never edited. |
| IV Explicit approval & command safety | Pass. Nothing is written without `--apply`; the owner approves the report first, tries one month with `--only`, and can `--undo` it. A month that holds other content stops the run instead of being overwritten. |
| V Google Docs is the journal | Pass. No second store. Months are recorded in the manifest by stable ID, metadata only. Every write is pinned to the revision just read (`requiredRevisionId`), only brand-new or empty documents are written, existing months are never touched, and a month counts as written only after read-back. **Note**: a document in a year folder is found by name when it is not yet in the manifest (adopt or complete). The manifest still tracks it by ID, and the app's own `ensureMonthlyDocument` finds documents the same way. |
| VI Recovery without silent loss | Pass. A failed month is trashed (it is the tool's own), reported, and the run stops. Re-running carries on. Nothing the owner wrote is discarded. |
| VII Privacy & security | Pass. Tokens are in memory only. Scopes are the minimum for read-only archive access and the app's own files. Response bodies are never read on errors (an error body can echo text). Report and log lines carry no entry text, headings or link addresses; a test checks this. No real journal data in tests. HTTPS only (Google endpoints); the loopback redirect is `http://127.0.0.1`, as Google allows for installed apps. |
| VIII Simple architecture | Pass. No new dependency or service. The Docs/Drive boundary is `docs-api.ts`. Domain logic (read, plan, build) is pure and separate from I/O. |
| IX Thadeus LCARS | Not applicable: no UI. |

**Re-check after design**: no change.

## Project Structure

### Documentation (this feature)

```text
specs/004-archive-import/
├── plan.md              # This file
├── research.md          # Decisions and alternatives
├── data-model.md        # The shapes passed between the steps
├── quickstart.md        # How the tool was validated, and how to run it
├── contracts/
│   └── cli.md           # Command line, output, exit codes, Google calls
├── spec.md
└── tasks.md
```

### Source Code (repository root)

```text
server/
├── src/archive/
│   ├── read-archive.ts   # archive body → introduction count, days, counts by unsupported kind
│   ├── plan.ts           # days → months (merge, sort, list merged/reordered)
│   ├── report.ts         # the content-free report and the blockers for --apply
│   ├── requests.ts       # month plan → Docs batchUpdate requests
│   ├── docs-api.ts       # archive reader (GET only), month writer (batches, backoff, trash)
│   ├── import.ts         # importMonths, undoMonth
│   ├── login.ts          # loopback sign-in, owner and scope checks
│   └── cli.ts            # parseArgs, runImportCli
├── scripts/import-archive.ts   # wiring only: browser, files, real clients
├── src/journal/docs-model.ts   # paragraphOf exported (T001)
├── src/journal/manifest.ts     # withoutMonth added (undo)
├── src/google/fake-store.ts    # ownerWrite added (tests)
└── test/archive/, test/helpers/{archive,docs-sim,sim-writer}.ts
deploy/ARCHIVE-IMPORT.md        # owner's instructions
```

**Structure Decision**: the tool lives in the existing `server` workspace so it reuses the journal parsers, the manifest code and the OAuth client without a new package. The run-time entry point is outside `src/` so the server image does not ship it.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| Untested wiring file `scripts/import-archive.ts`, outside the coverage `include` | It only connects the real browser, Google clients and file system to `cli.ts`, which is tested through injected dependencies. | Testing it would need a real browser and real Google, which the constitution forbids in automated tests. Moving the logic into it would be worse. |
| The real Google behaviour of the built `batchUpdate` requests is verified only by the owner's trial month, not by the suite | Tests use a simulator of the Docs requests I rely on; a simulator can be wrong about Google. | A real-API test would break Principle I (no real network or accounts). The trial month (`--only`) and `--undo` exist for exactly this. |
