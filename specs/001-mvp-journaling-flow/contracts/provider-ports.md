# Provider Ports (server-internal contracts)

Core code depends only on these interfaces. Vendor adapters live in `server/src/providers/<vendor>/`; fakes live in `server/src/providers/fake/` and are the defaults in tests and local dev.

## Transcriber

```ts
transcribe(input: { operationId: string; audio: Uint8Array; mimeType: string; languageHint: "sv" | "en" | "auto" })
  : Promise<{ text: string }>   // throws ProviderError on failure
```

## Composer

```ts
compose(input: { operationId: string; transcript: string; locale: string })
  : Promise<{ text: string; uncertainSpans: Array<{ start: number; end: number }> }>   // throws ProviderError
```

Behavioural contract (FR-014, tested with fake + synthetic evaluation set):
- Output is first person if the input is first person; no new events, opinions, emotions or facts.
- Uncertain passages are kept close to the source and listed in `uncertainSpans`, never replaced with invented wording.
- Input is only the transcript; no other journal content (FR-016).
- Real adapters ask the model to wrap uncertain wording as `[?…]`. `parseUncertainMarkers` (`server/src/processing/uncertain-markers.ts`) strips the markers and turns them into `uncertainSpans`. An unclosed marker stays as literal text.
- A refusal, a cut-off reply (`max_tokens`) or an empty reply is an `UNKNOWN` failure, never a partial proposal.

## ProviderError

Adapters throw `ProviderError` (`server/src/errors.ts`) with `kind` ∈ `TRANSIENT` | `QUOTA_EXHAUSTED` | `AUTH_REVOKED` | `PERMISSION_DENIED` | `STRUCTURE_AMBIGUOUS` | `DOCUMENT_FLAGGED` | `UNKNOWN` (the last three are raised by the journal code, not the vendors) and an optional `retryAfterMs`, which the retry policy honours (never waiting less than the provider asked). The journal store additionally throws `RevisionConflict`.

Adapters map vendor errors to these kinds and **must not** include vendor response bodies (which may echo content) in errors or logs.

Vendor mapping (T104):
- `429` rate limits, `5xx` and network errors are `TRANSIENT`, with `retryAfterMs` taken from `Retry-After` when present.
- OpenAI's billing and spend-limit `429` codes, and Anthropic's `402`, are `QUOTA_EXHAUSTED`.
- `400`, `401`, `403` and other errors are `UNKNOWN`. They are a server configuration problem (for example a bad API key), not the owner's Google access, so they are never `AUTH_REVOKED`.

## JournalStore (Google Drive + Docs)

```ts
readDocument(documentId): Promise<{ revisionId: string; body: DocsBody; namedRanges: string[] }>
applyInsert(documentId, requiredRevisionId, plan: InsertPlan): Promise<{ revisionId: string }>
    // the operation ID is carried by plan.operationRange.name (cl-op-<id>)
    // rejects with RevisionConflict | ProviderError
getRevisionMetadata(documentId): Promise<{ modifiedTime?: string; modifiedByOwner?: boolean | null }>
ensureFolder(parentId, name): Promise<{ id: string; created: boolean }>   // looks up by name, then creates; callers hold the journal lock so it never duplicates
ensureMonthlyDocument(yearFolderId, title): Promise<{ id: string; created: boolean }>
listChildren(folderId): Promise<Array<{ id; name; kind: "folder" | "document" }>>   // app-visible items only (drive.file); used by manifest reconcile
readManifest(rootFolderId)   // parsed JSON, raw text if not JSON, or null if missing
writeManifest(rootFolderId, manifest)
```

`InsertPlan` is produced by the pure insertion planner from `DocsBody`: `{ index, blocks, operationRange, afterText? }`. The blocks are the date marker (if needed), the entry paragraphs and the blank paragraphs; `operationRange` marks the entry with the `cl-op-<operationId>` named range. It is applied in a single atomic batch. `afterText` is set only when the document's last paragraph has text: `index` is then the end of that text and the first block is the newline that ends that paragraph.

A write refused with `400` is either a stale revision or an invalid request, and Docs does not say which. `saveEntry` tells them apart by re-reading the document: a changed revision is a conflict (re-plan, at most three times), an unchanged one is a bad request (`UNKNOWN`, not retried).
