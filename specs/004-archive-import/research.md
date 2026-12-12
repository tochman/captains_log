# Research: Split the archive into monthly documents

Decisions behind `plan.md`. The archive's own structure is recorded, without any content, in spec 001's `research.md` §R5.

## R1. How the tool runs

- **Decision**: a local command, run on the owner's computer, signing in as the owner with the app's own Google client.
- **Rationale**: under the `drive.file` scope an app sees only the files it created. Documents made by any other client are invisible to the app, so a Google Apps Script or a different OAuth client would create months the app could not append to. A local run also keeps the diary on the owner's machine: it travels Google → computer → Google.
- **Alternatives**: Apps Script (rejected: files not visible to the app). An import endpoint on the live server (rejected: a broader Google permission and more attack surface for a one-off job).

## R2. Reading the archive

- **Decision**: `documents.get` with `includeTabsContent=true`, one tab chosen (first by default), scope `documents.readonly`. The reader exposes only `getDocument` and makes only GET requests.
- **Rationale**: a read-only scope means Google itself refuses a write; the code cannot modify the archive even by mistake. Tabs content is requested because documents may have several tabs and the legacy body field is empty or partial then.
- **Alternatives**: exporting the document as text or HTML (rejected: loses date chips, lists and links the plan needs).
- **Error handling**: only the HTTP status is used to classify a failure. A response body is never read, because an error body can echo document text.

## R3. Signing in

- **Decision**: loopback redirect `http://127.0.0.1:<port>/callback` (default 8765, because a Web OAuth client needs the exact URI registered), PKCE (S256) and a random `state`, `access_type=offline` for a refresh token kept in memory. Scopes: `openid`, `documents.readonly`, and `drive.file` only with `--apply`. The account's `sub` must equal `OWNER_GOOGLE_SUB`, and every requested scope must have been granted.
- **Rationale**: reuses `createGoogleOAuthClient`, so the grant is the app's own. The tool does not revoke at the end because a revoke ends the whole grant for this client and user, which the app also uses.
- **Alternatives**: device-code flow (rejected: not available for Web clients with these scopes); pasting a token (rejected: tokens would pass through the terminal history).

## R4. Finding the days

- **Decision**: reuse `paragraphOf` and `markerFor` from the journal parsers. A marker is a paragraph that is a date chip alone or a typed date in the supported languages. Everything before the first marker is the introduction and is not copied. A typed date that cannot be read to one day (for example `03/12/2026`) is ambiguous and blocks `--apply`; it is listed by its order among the markers.
- **Rationale**: the same rules the app uses to read these documents, so what the tool treats as a day is what the app will treat as a day later.

## R5. Building a month document

- **Decision**: the requests for a month are built as: for each chunk of paragraphs (at most 400 requests per batch) insert the text, last paragraph first at one index, so no index has to be tracked; then reset the chunk's paragraph and text style; then apply per-run styles and headings; and finally create bullet lists **from the end of the document to the start**.
- **Rationale**: creating a bullet removes the leading tabs that give its nesting level, which shifts every later index; going from the end keeps the earlier ranges valid. Text lengths are counted in UTF-16 code units, as Docs counts them. The date chip is inserted with `insertDate` at noon UTC with the manifest's format and locale and no time.
- **Alternatives**: pasting HTML or uploading a converted file (rejected: loses control of the layout and of the chip).

## R6. Checking and recording

- **Decision**: after the batches, read the month back and compare the days (in order) and the number of written paragraphs under each with the plan. Only then record the month in the manifest, with the revision just read as `lastTrustedRevisionId`. A month that fails is trashed and the run stops.
- **Rationale**: constitution V (saved means confirmed). A recorded month is trusted, so a half-written one must never be recorded.

## R7. Safe to run again

- **Decision**: a month already in the manifest is skipped. A document of the right name that is not in the manifest is adopted if it matches the plan, completed if empty, and otherwise stops the run. The manifest is re-read before each recording, because the app may have written to it meanwhile.
- **Rationale**: an interrupted run must not create a second document for a month or overwrite one the owner wrote.

## R8. Trying and undoing

- **Decision**: `--only` limits the run to named months; `--undo` trashes a month's document and removes the month from the manifest, refusing if the document's revision differs from the trusted one unless `--force`. If the manifest's active pointer pointed at that month, it is cleared.
- **Rationale**: the real behaviour of the requests can only be seen on a real document. A trial month the owner can inspect and remove makes that safe.

## R9. Testing without Google

- **Decision**: a request simulator applies the `insertText`, `insertDate`, `updateTextStyle`, `updateParagraphStyle` and `createParagraphBullets` requests the builder uses and throws on out-of-range indexes. A test month writer applies the requests to the simulator and writes the result into the fake journal store.
- **Limit**: the simulator encodes my understanding of Docs. Where Google behaves differently (for example how bullet nesting is derived), the suite cannot tell. The owner's trial month (R8) is the check.
