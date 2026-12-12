# Data Model: Split the archive into monthly documents

Nothing here is stored except in Google Drive (the manifest and the month documents). The shapes below are passed between the steps in memory. They are defined in `server/src/archive/`.

## ArchiveRead (`read-archive.ts`)

| Field | Meaning |
|---|---|
| `introduction` | Number of paragraphs before the first marker. Counted, never kept (FR-A07). |
| `sections[]` | One per marker that reads to one date, in document order: `date` (`YYYY-MM-DD`), `markerOrdinal` (1-based position among all markers), `paragraphs[]`. |
| `unsupported` | Count per kind of element found **inside the days** that the copy cannot carry: `table`, `tableOfContents`, `image`, `pageBreak`, `columnBreak`, `footnote`, `equation`, `horizontalRule`, `richLink`, `person`, `autoText`, `positionedObject`. Counts only. |
| `inlineDateChips` | Date chips in the middle of a paragraph; copied as their displayed text. |
| `ambiguous[]` | Marker ordinals that cannot be read to one date. |

**RichParagraph**: `runs[]` (`text`, optional `bold`, `italic`, `underline`, `strikethrough`, `link`), `style` (`NORMAL_TEXT`, `HEADING_1`…`HEADING_6`, `TITLE`, `SUBTITLE`), optional `bullet` (`level`, `ordered`). The closing newline is not part of the text.

## Plan (`plan.ts`)

| Field | Meaning |
|---|---|
| `months[]` | Oldest month first. `year`, `month`, `title` (`YYYY-MM Month`, spec 001 FR-019), `days[]` newest day first, `dayCount`, `writtenParagraphs`. |
| `merged[]` | Dates that appeared more than once and were joined, in the order their parts appear, with one blank paragraph between parts (FR-A05). |
| `reordered[]` | Dates that came after an older day in the archive and were put where they belong. |

**DayPlan**: `date`, `paragraphs[]`. Blank paragraphs at the start and end of a day are dropped; those inside are kept.

## Report (`report.ts`)

`lines[]` (counts, dates, month names, kinds; no entry text, headings or link addresses) and `blockers[]` (reasons `--apply` must refuse: no dated days; unreadable markers; an unknown kind in `--drop`; unsupported kinds not named in `--drop`).

## Month document (written to Drive)

Per spec 001 and FR-A05: no introduction; for each day, newest first, a date smart chip alone in a normal paragraph, one blank paragraph, the day's paragraphs, one blank paragraph. The document's own closing paragraph stays last.

## Manifest changes (`journal/manifest.ts`)

`withMonth` records `{year, folderId, month, documentId, lastTrustedRevisionId}`: the revision this run wrote for a created or completed month, and `null` for an adopted month (found by name, so the app verifies it before its first save). `withoutMonth` (new) removes one month, keeps its year folder, and clears `activeDocumentId` if it pointed at that month. The import never sets `activeDocumentId`. The manifest schema is unchanged (metadata only).

## Month states (`import.ts`)

```text
                     in manifest ───────────────────────────────▶ skipped
                         │ no
        ┌────────────────┴─────────────────┐
  no document of that name            document of that name
        │                             ┌───────┼───────────────┐
     create                      matches plan  empty     holds other content
        │                             │         │               │
     write ◀──────────────────────────┼─────────┘             failed (stops, nothing trashed)
        │                          adopted
   read back ── mismatch / write error ──▶ trash, failed (stops)
        │ matches
   record in manifest ──▶ created | completed
```

Months after a failure are `not-attempted`.

## ImportResult

`months[]` (`title`, `status`, optional `reason` in words, never content) and `aborted` (why the run stopped, or null).
