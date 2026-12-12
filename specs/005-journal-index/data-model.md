# Data Model: Browse the journal by year and month

Nothing is stored. The index is built on request and exists only in the response and on the screen.

## JournalIndex (response)

```text
{ years: [ { year: number, months: [ IndexMonth ] } ] }
```

- `years` is newest first; each `months` is newest first. A year with no months is left out.

## IndexMonth

| Field | Type | Meaning |
|---|---|---|
| `month` | 1–12 | The calendar month. |
| `available` | boolean | The monthly document is still in its year folder. |
| `current` | boolean | It is the current month in the journal's time zone. |
| `url` | string, only if `available` | `https://docs.google.com/document/d/<id>/edit`. Absent when not available. |

The response carries no document ID separately, no document name, and no text of any kind.

## Source

The manifest (`years[].year`, `years[].folderId`, `years[].months[].month`, `.documentId`, spec 001 data model) and one folder listing per year. The manifest is not changed.

## Errors

The existing error body `{ error: { code, message, action } }` with `AUTH_REVOKED` / `PERMISSION_DENIED` (reconnect), `TRANSIENT` / `QUOTA_EXHAUSTED` (retry), using the fixed messages shared by server and app.

## Screen state (app)

`loading` → `ready(index)` | `empty` (no years) | `error(code, action, message)`; plus which years are open (default: the newest).
