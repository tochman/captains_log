# Feature Specification: Split the archive into monthly documents

**Feature Branch**: `004-archive-import` | **Created**: 2026-12-12 | **Status**: Implemented and converged (2026-12-13)

This is the "later split into monthly documents" that spec 001 left out of scope (its Assumptions, FR-019, and EPIC-03's answered question about the existing journal). It is a one-off tool, not a feature of the app.

## Decisions (owner, 2026-12-12)

- **How it runs**: a local command-line script on the owner's computer, signing in once with the app's own Google client, so the documents it creates belong to the app and stay visible to it (`drive.file`). The archive is read with `documents.readonly`.
- **Fidelity**: text and basic formatting (bold, italic, underline, strikethrough, links, headings, bullet lists). Anything else is reported, and the import refuses to run until the owner names what to leave out.
- **Duplicates and reversals**: entries under a repeated date are merged in their original order under one marker; each month is written newest day first; every merged or moved date is listed.

## Requirements

- **FR-A01**: The tool MUST only read the archive. It MUST NOT modify, move, trash or delete it, and it MUST ask Google for no write access to it.
- **FR-A02**: By default it MUST do a dry run: read the archive and print a structural report, writing nothing to Drive. Writing needs `--apply`.
- **FR-A03**: The report and every log line MUST contain no entry text, headings or link addresses: only counts, dates, month names and element kinds. Nothing derived from the text is written to disk.
- **FR-A04**: `--apply` MUST create the year folders and the monthly documents inside the Captain's Log root folder, named as in spec 001 FR-019, and record them by ID in `captains-log-manifest.json` with the revision just written as the trusted revision (FR-029, FR-040). A month this run only found by name and adopted is recorded with no trusted revision, so the app verifies it before its first save.
- **FR-A05**: Each monthly document MUST follow the app's layout: no introduction; a date smart chip alone in a normal paragraph (format and locale from the manifest conventions), one blank paragraph, then the day's paragraphs, then one blank paragraph; days newest first.
- **FR-A06**: Text and basic formatting MUST be copied. An inline date chip becomes its displayed text. Any other element (images, tables, drawings, footnotes, equations, page breaks, rich links, people and other smart chips) is unsupported: the dry run counts them by kind, and `--apply` MUST refuse unless the owner passes `--drop=<kinds>` naming each kind to leave out.
- **FR-A07**: Everything before the first date marker (the archive's introduction) is not copied, and the report says how many paragraphs that is.
- **FR-A08**: A marker that cannot be read to one date (an ambiguous numeric date) MUST stop `--apply` and be listed by its order among the markers, so the owner can fix it in the archive.
- **FR-A09**: The tool MUST be safe to run again. A month already in the manifest (made by the app or by an earlier run) is left alone. A document found by name but not in the manifest is adopted if it matches the plan, completed if it is empty, and otherwise stops the run for the owner to look at. It MUST NOT create a second document for a month.
- **FR-A10**: Each month MUST be read back and compared with the plan (days in order, paragraph count per day) before it is recorded in the manifest. A month that fails is trashed (it is the tool's own) and reported.
- **FR-A11**: The signed-in Google account MUST be the configured owner (`OWNER_GOOGLE_SUB`). Tokens stay in memory and are never written to disk or logs.
- **FR-A12**: The tool MUST NOT change the manifest's active-document pointer and MUST NOT touch months the app already has.
- **FR-A13**: The owner MUST be able to limit a run to named months (`--only YYYY-MM,…`) to try one month first. A name the archive does not have stops the run before anything is written.
- **FR-A14**: The owner MUST be able to undo one month the tool made (`--undo YYYY-MM`): its document goes to the Drive trash and the month leaves the manifest. It MUST refuse unless `--force` is given if the document has changed since it was written (its revision differs from the trusted one), if the app has saved an entry to it since (the trusted revision moves on with every save the app makes, so the revision alone cannot show this), or if it was already in Drive when the import ran and so is not known to be the import's; and it MUST change nothing when the document cannot be read just now (a document that is gone is taken out of the manifest). It MUST NOT touch a month that is not in the manifest. (Amended 2026-12-13, converge.)
- **FR-A15**: The archive is read from one document tab (the first by default, or `--tab N`). The report states how many tabs the document has.
- **FR-A16**: The owner MAY have the report saved to a file (`--report <path>`). The file holds exactly the lines the report prints (FR-A03). Settings MAY be read from a file named with `--env-file`, and the sign-in listens on a configurable local port (`--port`, default 8765).
- **FR-A17**: Before writing or undoing, the command MUST make sure the journal root folder holds a valid manifest, creating or rebuilding it from the folder contents exactly as the app does (spec 001 FR-029). It MUST NOT otherwise change the manifest except to record or remove months (FR-A04, FR-A12, FR-A14). A dry run never touches Drive.

## Out of scope

Images, tables and comments; deleting or moving the archive; scheduling; any change to the app or server at run time.

## Assumptions

- The archive's structure is as recorded in spec 001's research (§R5): date chips (and a few typed dates) alone in a paragraph, blank paragraphs between entries, newest day first, a few duplicates and reversals.
- The owner does not record entries while the import runs (the manifest has one writer).
