# Quickstart: validating the journal index

## Automated

```sh
npx vitest run --root server test/unit/journal/index-view.test.ts test/integration/journal-index.test.ts
npx vitest run --root app test/api test/screens/journal-index.test.tsx test/screens/journal-screen.test.tsx test/ui
npm run coverage
```

| # | Scenario | Spec |
|---|---|---|
| V1 | Several years and months come out newest first; years without months are omitted; an empty journal gives no years | FR-J01, FR-J09 |
| V2 | The current month is flagged using the journal's time zone, including at a month boundary | FR-J04 |
| V3 | A month whose document is not in its year folder is unavailable and has no link; the others have links built from their IDs | FR-J07, FR-J03 |
| V4 | Months made by the archive import appear like any other | FR-J05 |
| V5 | The response holds no entry text, names or separate IDs; the captured logs hold nothing about it | FR-J05, FR-J06, SC-005 |
| V6 | Not connected → 409 reconnect; a failing store → 503 retry; no session → 401 | FR-J08 |
| V7 | The index is read-only: no write reaches the store or manifest | FR-J10 |
| V8 | The screen shows the newest year open and the rest collapsed; years open and close; months open their link; the state survives the open | FR-J02, FR-J03 |
| V9 | The screen shows its states: loading, empty, error with try again or the Settings pointer, unavailable month | FR-J08, FR-J09 |
| V10 | Accessible names read "March 2024", "current month", "unavailable"; no axe violations; keyboard and focus | FR-J11 |
| V11 | The Journal screen still fits a phone | FR-J11 |

## By hand on a device (not part of the suite)

1. Install the build, open Journal: the index shows the real years and months.
2. Tap a month: its Google Doc opens (note whether in the Docs app or a browser tab), then come back: the Journal screen is as left.
3. Delete a test month document in Drive, reopen Journal: that month shows as unavailable.
4. Turn on aeroplane mode, reopen Journal: after about 3 seconds of "Loading the journal…" (the read is tried twice more first), a "no connection" message with try again.

Report these as run or not run.
