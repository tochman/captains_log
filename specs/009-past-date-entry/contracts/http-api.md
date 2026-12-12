# Contract: HTTP API changes

## GET /api/items/{id}/review (changed)

Adds `journalDate`:

```json
{
  "id": "…", "transcript": "…", "composed": "…", "uncertainSpans": [], "transcribedBy": "PHONE",
  "journalDate": { "today": "2026-12-12", "date": "2024-10-14", "source": "HEARD" }
}
```

- `source`: `TODAY` (nothing was said; `date` is today), `HEARD` (a date at the start of the recording), `QUESTION` (the recording named something that is not one date: `date` is null, `question` is a fixed sentence, `candidates` lists the dates to offer, possibly none).
- `transcript` is exactly what was transcribed, date sentence included. `composed` does not contain the date sentence.
- Older servers do not send `journalDate`; the app treats its absence as "today, no control".

## POST /api/items/{id}/approve (changed)

Body: `{ "text": "…", "journalDate": "2024-10-14" }`. `journalDate` is optional.

| Case | Result |
|---|---|
| `journalDate` sent and valid | 202; saved under that date |
| not sent, reading is a heard date | 202; saved under the heard date |
| not sent, no reading | 202; saved under today (the journal's time zone), as before |
| not sent, a question is open | 409 `CONFLICT`, "Choose a date for this entry first." |
| not a calendar date, or not `YYYY-MM-DD` | 400 `VALIDATION`, "That is not a valid date." |
| after today in the journal's time zone | 400 `VALIDATION`, "A journal entry cannot be dated in the future." |
| before 2000-01-01 | 400 `VALIDATION`, "That date is too far back for this journal." |

Repeated approvals are no-ops as today: the first approval's text and date win.

No other endpoint changes. Nothing about the date appears in any log.
