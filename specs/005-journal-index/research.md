# Research: Browse the journal by year and month

## R1. Where the index comes from

- **Decision**: build it on the server from the manifest (years → months → document IDs) and send the app only what it shows.
- **Rationale**: the manifest is the journal's record of its documents (constitution V), already includes months made by the archive import, and holds no content. Building on the server keeps Google access and tokens off the phone and lets the response be tested end to end.
- **Alternatives**: listing Drive folders from the phone (rejected: the phone has no Google token by design); reading document titles (rejected: needs a read of each document, and names are not identity).

## R2. Getting the manifest

- **Decision**: use `ensureJournalRoot` (as the other Google-backed routes do), then `loadManifest`.
- **Rationale**: it returns the known root, rebuilds a missing or damaged manifest the same way the app does, and throws `AUTH_REVOKED` when Google is not connected, which the route maps to "reconnect in Settings". Reusing it keeps one rule for how the journal root is found.
- **Note**: this can create the root folder if it is missing on a connected account. That already happens on connect and on every save, and the index never creates months.

## R3. Whether a month's document still exists

- **Decision**: list each year folder once (`listChildren(folderId)`, in parallel) and mark a month available when its document ID is in the listing. A month not found is unavailable and carries no link.
- **Rationale**: about one Drive call per year instead of one per month (59 for the current journal). A document the owner deleted or trashed does not appear in the listing (the store lists non-trashed files only), which is the case the spec wants.
- **Alternatives**: `documents.get` per month (rejected: 59 calls and it reads content); trust the manifest blindly (rejected: a deleted month would show a link that fails).
- **Limit**: a listing is a point in time; a document deleted a second later still opens a Drive error. Acceptable.

## R4. The link

- **Decision**: `https://docs.google.com/document/d/<documentId>/edit`, built on the server from the ID.
- **Rationale**: the stable ID identifies the document regardless of its name; the app never builds URLs.
- **Not in scope**: a link to a single day (needs the day's paragraph to be a heading; story US-0309).

## R5. Which month is current

- **Decision**: the server computes it from `saveDateFor(now, manifest.timezone)` and sends a `current` flag.
- **Rationale**: the journal's time zone decides which day an entry belongs to (spec 001), so it decides which month is current too, and the phone's clock and zone cannot disagree with it.

## R6. Errors

- **Decision**: a `ProviderError` from the store maps to the existing error shape using fixed messages (the shared `FAILURE_MESSAGES` for reconnect and quota, and a specific "try again" text for a temporary failure, because the shared text says "Retrying automatically", which is untrue for a screen load): `AUTH_REVOKED` and `PERMISSION_DENIED` give status 409 with action `RECONNECT_GOOGLE`; `TRANSIENT` and `QUOTA_EXHAUSTED` give 503 with `RETRY` or `RETRY_LATER`. Anything else is the generic internal error.
- **Rationale**: the app already knows how to word and act on these; nothing from a provider is passed through (FR-043 of spec 001).

## R7. Opening the document from the phone

- **Decision**: `Browser.open({ url })` from `@capacitor/browser`, which the app already uses for the Google consent. In a plain browser (development) it opens a new tab.
- **Rationale**: no new dependency (constitution VIII). The app's state survives because the document opens in a separate Custom Tab or app.
- **Alternatives**: `@capacitor/app-launcher` `openUrl`, which asks Android to handle the link and so prefers the Docs app (rejected for now: a new dependency without a demonstrated need). Plain `<a target="_blank">` (rejected: how the WebView handles it is not controlled by the app).
- **Open question, to be checked on a device**: whether the Custom Tab hands a Docs link to the Docs app. The spec only requires that it opens outside the app and that returning keeps the screen.

## R8. The screen

- **Decision**: a panel below the Pending panel on the Journal screen. Years are toggle buttons (`aria-expanded`) in newest-first order; the newest is open. Months are buttons inside a list; an unavailable month is shown as text, with "unavailable" spelled out, not only greyed.
- **Rationale**: matches the existing Journal screen and keeps the first screen short with many years. State is never shown by colour alone (constitution IX).
