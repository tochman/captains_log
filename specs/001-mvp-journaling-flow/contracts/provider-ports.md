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

## ProviderError

Adapters throw `ProviderError` (`server/src/errors.ts`) with `kind` ∈ `TRANSIENT` | `QUOTA_EXHAUSTED` | `AUTH_REVOKED` | `PERMISSION_DENIED` | `UNKNOWN` and an optional `retryAfterMs`. The journal store additionally throws `RevisionConflict`.

Adapters map vendor errors to these kinds and **must not** include vendor response bodies (which may echo content) in errors or logs.

## JournalStore (Google Drive + Docs)

```ts
readDocument(documentId): Promise<{ revisionId: string; body: DocsBody; namedRanges: string[] }>
applyInsert(documentId, requiredRevisionId, plan: InsertPlan, operationId): Promise<{ revisionId: string }>
    // rejects with RevisionConflict | ProviderFailure | PermissionDenied
getRevisionMetadata(documentId): Promise<{ modifiedTime?: string; modifiedByOwner?: boolean | null }>
ensureFolder(parentId, name): Promise<{ id: string; created: boolean }>   // lookup-then-create, never duplicates
ensureMonthlyDocument(yearFolderId, title): Promise<{ id: string; created: boolean }>
listChildren(folderId): Promise<Array<{ id; name; kind: "folder" | "document" }>>   // app-visible items only (drive.file); used by manifest reconcile
readManifest(rootFolderId)   // parsed JSON, raw text if not JSON, or null if missing
writeManifest(rootFolderId, manifest)
```

`InsertPlan` is produced by the pure insertion planner from `DocsBody` and contains the date-marker request (if needed), the entry text requests, and the `cl-op-<operationId>` named range — applied in a single atomic batch.
