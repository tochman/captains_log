# Data model: Create a journal entry for a past date

## Pending entry (server, `pending_items`)

| Column | Meaning | Change |
|---|---|---|
| `save_date` | **the journal date**: the calendar date (YYYY-MM-DD, in the journal's time zone) the entry is saved under. Set at approval from the owner's choice, else the heard date, else today. | meaning clarified; no schema change |
| `date_reading` | the result of reading the start of the transcript, as JSON, null until read: `{ kind: 'NONE' }` or `{ kind: 'DATE', date }` or `{ kind: 'QUESTION', question, candidates[] }` | **new** (migration adds a nullable TEXT column) |
| `approved_at`, `created_at`, `saved_revision_id`, … | technical timestamps and ids | unchanged, and never used to choose the journal date |

`date_reading` never holds the transcript or the date sentence's text, only the resulting date or the candidate dates and a fixed question string.

## Date reading (reader output)

```text
none                                  # nothing at the start names a date: today's date, text unchanged
date      { date, rest }              # rest = the transcript without the date sentence
question  { question, candidates[], rest }   # incomplete, ambiguous or weekday-relative; nothing assumed
```

`rest` is passed to composition and is not stored with the reading.

## Review payload (API)

`journalDate: { today, date | null, source: TODAY | HEARD | QUESTION, question?, candidates? }`: `date` is the date currently selected (today's, or the heard one); null while a question is open.

## Approval (API)

`{ text, journalDate? }`. Rules in contracts/http-api.md.

## Document model (Google Docs)

Unchanged: one document per month, newest day first, a date chip heading per day, entries as paragraphs each followed by a blank paragraph. The only new thing is where a heading can be inserted (anywhere that keeps the order), described in research R5.

## Rules

- The journal date is fixed at approval together with the text; it is not recomputed on retry.
- Technical timestamps never change the journal date.
- A past month's document is created once and never becomes the "current" document by being created.
