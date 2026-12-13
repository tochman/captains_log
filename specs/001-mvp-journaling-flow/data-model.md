# Data Model: MVP Core Journaling Flow

Operational entities live in the server's SQLite file (and encrypted blob files). Journal content lives only in Google Docs. Field names are canonical; tasks cite them as `Entity.field`.

## Owner (configuration, not stored)

| Field | Type | Constraints |
|---|---|---|
| `Owner.googleSub` | string | Required; from config `OWNER_GOOGLE_SUB`; the only identity allowed to sign in (FR-002) |
| `Owner.timezone` | IANA tz string | Required; default `Europe/Stockholm`; must be a valid IANA zone. Used **only** to seed `Manifest.timezone` at bootstrap. After that, `Manifest.timezone` is authoritative; a differing config value is logged as a content-free warning and ignored |

## Session

| Field | Type | Constraints |
|---|---|---|
| `Session.idHash` | string | Primary key; SHA-256 of a 256-bit random token; raw token only in the HttpOnly cookie |
| `Session.createdAt` | timestamp | Required |
| `Session.lastSeenAt` | timestamp | Required; idle expiry 30 days |
| `Session.absoluteExpiresAt` | timestamp | Required; `createdAt + 90 days` |
| `Session.displayName` | string, nullable | The owner's Google display name for the header (≤ 100 chars), from the ID token's `name` claim. Deleted with the session; never logged. Added 2026-12-11; older databases get the column on start. |

## GoogleConnection (singleton)

| Field | Type | Constraints |
|---|---|---|
| `GoogleConnection.status` | enum | `NOT_CONNECTED` \| `CONNECTED` \| `EXPIRED` \| `REVOKED` |
| `GoogleConnection.refreshTokenEnc` | bytes | Nullable; AES-256-GCM ciphertext; never returned by any API, never logged (FR-006) |
| `GoogleConnection.grantedScopes` | string[] | Required when `CONNECTED`; must equal the configured minimum set (research.md §R1) |
| `GoogleConnection.connectedAt` | timestamp | Nullable |
| `GoogleConnection.rootFolderId` | string | Nullable; the app-created `Captain's Log` root folder, by Drive ID. Metadata, not a credential, so it is kept across disconnect/reconnect (research.md §R1) |

Disconnect: revoke at Google, then delete `refreshTokenEnc`, `grantedScopes` and `connectedAt`, then set status `NOT_CONNECTED`. If Google cannot confirm the revocation, the local token is still deleted and the owner is told.

## PendingItem

| Field | Type | Constraints |
|---|---|---|
| `PendingItem.id` | UUID v4 | Primary key; generated **by the app** when recording stops; immutable operation identity (FR-032) |
| `PendingItem.stage` | enum | See state machine below |
| `PendingItem.createdAt` | timestamp | Required; set on first receipt |
| `PendingItem.stageChangedAt` | timestamp | Required |
| `PendingItem.remindAt` | timestamp | `createdAt + 23 d` |
| `PendingItem.noticeAt` | timestamp | `createdAt + 30 d` |
| `PendingItem.deleteAt` | timestamp | `createdAt + 30 d + PENDING_GRACE_DAYS` (default 7) |
| `PendingItem.reminderShownAt` | timestamp | Nullable; set when the day-23 reminder was first displayed |
| `PendingItem.noticeShownAt` | timestamp | Nullable; set when the day-30 notice was first displayed |
| `PendingItem.attemptCount` | integer | ≥ 0; reset on stage change; max 6 automatic attempts per stage |
| `PendingItem.nextAttemptAt` | timestamp | Nullable; null unless an automatic retry is scheduled |
| `PendingItem.attemptLeaseUntil` | timestamp | Nullable; while in the future, no other attempt may start (FR-035) |
| `PendingItem.lastFailure` | enum | Nullable; see Failure categories |
| `PendingItem.approvedAt` | timestamp | Nullable; set on approval |
| `PendingItem.saveDate` | date (YYYY-MM-DD) | Nullable; **the entry's journal date** (spec 009): set on approval in `Owner.timezone` to the date the owner chose, else the date heard in the recording, else today's; never changed afterwards |
| `PendingItem.targetDocumentId` | string | Nullable; monthly doc for `saveDate`, resolved on approval |
| `PendingItem.savedRevisionId` | string | Nullable; revision returned by the confirmed write |

### RetainedBlob

| Field | Type | Constraints |
|---|---|---|
| `RetainedBlob.pendingItemId` | UUID | Required; FK → `PendingItem.id`; also the GCM additional authenticated data |
| `RetainedBlob.kind` | enum | `AUDIO` \| `TRANSCRIPT` \| `COMPOSED` \| `APPROVED`; unique per (`pendingItemId`, `kind`) |
| `RetainedBlob.path` | string | Required; file in the protected volume; ciphertext only |
| `RetainedBlob.sizeBytes` | integer | `AUDIO` ≤ 25 MB (≈10 min); text kinds ≤ 100 KB |

### Text validation

`APPROVED` text must be non-empty after trimming and ≤ 20 000 characters. An empty transcription moves the item to `TRANSCRIPTION_NEEDS_ACTION` with `lastFailure = EMPTY_TRANSCRIPT`.

### Failure categories (`PendingItem.lastFailure`)

| Value | Auto-retry? | Owner action shown |
|---|---|---|
| `TRANSIENT` | yes (bounded) | "Retrying automatically" + Retry now |
| `QUOTA_EXHAUSTED` | no | Provider quota reached; retry later |
| `AUTH_REVOKED` | no | Reconnect Google |
| `PERMISSION_DENIED` | no | Reconnect Google (access to an app-created document was lost) |
| `STRUCTURE_AMBIGUOUS` | no | Document needs attention, or the entry could not be found in it after the write (FR-028): a fixed plain sentence, no content; the specific reason (`RANGE_MISSING`, `TEXT_DIFFERS`, `WRONG_DAY`) is only in the log; action `REVIEW_DOCUMENT`, and the entry can be retried |
| `DOCUMENT_FLAGGED` | no | Review unexpected change |
| `EMPTY_TRANSCRIPT` | no | Nothing heard; discard |
| `RETRIES_EXHAUSTED` | no | Retry manually or discard |
| `UNKNOWN` | no | Retry manually or discard |

### PendingItem state machine

```text
(app upload) ──► AWAITING_TRANSCRIPTION ──ok──► AWAITING_COMPOSITION ──ok──► READY_FOR_REVIEW
                    │fail                          │fail                          │ owner approves (text)
                    ▼                              ▼                              ▼
         TRANSCRIPTION_NEEDS_ACTION      COMPOSITION_NEEDS_ACTION          AWAITING_SAVE ──confirmed──► SAVED
                    │retry ─► AWAITING_TRANSCRIPTION │retry ─► AWAITING_COMPOSITION │fail
                                                                              ▼
                                                                   SAVE_NEEDS_ACTION ─retry (reconcile first)─► AWAITING_SAVE

any non-terminal ──owner discard (confirmed)──► DISCARDED
any non-terminal ──now ≥ deleteAt──► EXPIRED
```

Retained material by stage (FR-037):

| Stage | Retained blobs |
|---|---|
| `AWAITING_TRANSCRIPTION`, `TRANSCRIPTION_NEEDS_ACTION` | AUDIO |
| `AWAITING_COMPOSITION`, `COMPOSITION_NEEDS_ACTION` | TRANSCRIPT (audio deleted on transcription success) |
| `READY_FOR_REVIEW` | TRANSCRIPT, COMPOSED |
| `AWAITING_SAVE`, `SAVE_NEEDS_ACTION` | APPROVED (transcript and composed deleted on approval) |
| `SAVED`, `DISCARDED`, `EXPIRED` | none: content-free tombstone kept 30 days, then row deleted |

`TRANSIENT` failures stay in the `AWAITING_*` stage with `nextAttemptAt` set. They move to `*_NEEDS_ACTION` with `RETRIES_EXHAUSTED` after 6 attempts.

## DocumentTrust

| Field | Type | Constraints |
|---|---|---|
| `DocumentTrust.documentId` | string | Primary key |
| `DocumentTrust.flagged` | boolean | Required; while true, saves to this document fail with `DOCUMENT_FLAGGED` |
| `DocumentTrust.flaggedAt` | timestamp | Nullable |
| `DocumentTrust.observedRevisionId` | string | Nullable; revision seen when flagged |
| `DocumentTrust.modifiedTime` | timestamp | Nullable; from Drive revision metadata, if available |
| `DocumentTrust.modifiedByOwner` | boolean \| null | null = metadata unavailable (never treated as "unchanged") |
| `DocumentTrust.acknowledgedAt` | timestamp | Nullable; set by "I've reviewed this" → `flagged=false`, trusted revision := observed |

Trust rule (implemented in `server/src/journal/revision-trust.ts`, checked before every write): the same revision as the trusted one → write. Any other revision, **including one that was never trusted** (a month document found in Drive by name, or any document after the manifest was rebuilt) → Drive metadata; only `modifiedByOwner === true` proceeds, anything else (another account **or unknown**) flags the document. Drive reports only the *last* modifier, so an edit by someone else followed by one by the owner is not detected; and Docs revision IDs are only guaranteed stable for 24 hours, so an older trusted ID costs one metadata lookup.

The **trusted revision** itself is stored once, in the manifest (`documents[].lastTrustedRevisionId`). It is not duplicated here.

## Manifest (`captains-log-manifest.json` in Drive)

Schema: [contracts/manifest.schema.json](contracts/manifest.schema.json). Key fields:

| Field | Constraints |
|---|---|
| `Manifest.schemaVersion` | integer, `1` |
| `Manifest.projectId` | UUID v4, immutable |
| `Manifest.rootFolderId` | Drive folder ID, required |
| `Manifest.timezone` | IANA tz, required |
| `Manifest.dateLocales` | non-empty subset of `["sv-SE","en-GB","en-US"]` |
| `Manifest.conventions.newMarkerForm` | `"smart-chip"` (only value in v1) |
| `Manifest.conventions.markerChip` | `{dateFormat, locale}`; default `{"DATE_FORMAT_MONTH_DAY_YEAR_ABBREVIATED", "en"}`, matching the owner's 2026 markers |
| `Manifest.years[].months[].documentId` | Google Docs ID, unique across manifest |
| `Manifest.years[].months[].lastTrustedRevisionId` | nullable string |
| `Manifest.activeDocumentId` | must equal one listed `documentId` that was verified by a successful read |

Must never contain entry text, transcripts or audio (FR-030); the schema forbids extra properties.

**Update rule** (FR-031): change in memory → validate against schema → write the whole file → re-read it and compare. Only one server process writes it (single-writer lock). The active-document pointer moves only after the new document has been created **and** read back successfully.

## Drive naming

| Item | Name | Notes |
|---|---|---|
| Root folder | `Captain's Log` | Created at bootstrap; tracked by `Manifest.rootFolderId` |
| Year folder | `YYYY` (e.g. `2026`) | Tracked by `Manifest.years[].folderId` |
| Monthly document | `YYYY-MM Month` (e.g. `2026-12 December`, English month name) | Tracked by `Manifest.years[].months[].documentId` |
| Manifest | `captains-log-manifest.json` | In the root folder |

Names are for humans. The app never looks anything up by name, so a rename by the owner is harmless.

## JournalDocument structure (in-memory, parsed per save)

| Element | Meaning |
|---|---|
| Introduction | All content before the first recognised date marker; never modified |
| DateMarker | `{date, startIndex, endIndex, form: chip\|typed}` |
| Day section | All paragraphs between a marker and the next marker. Existing entries carry no time and no reliable separator, so this feature never splits a section into entries; it appends new paragraphs at the end of the section |
| OperationMarker | Named range `cl-op-<PendingItem.id>` over an inserted entry |

**Entry format written** (matches the owner's journal): each approved-text paragraph followed by one empty paragraph. No time, headings or labels are added. A new date marker is a chip alone in a `NORMAL_TEXT` paragraph followed by one empty paragraph.

**Layout of an app-created monthly document**, newest day first, no introduction:

```text
[chip: Dec 11, 2026]
(blank)
first entry paragraph(s) for the day, each followed by (blank)
later entry recorded the same day …
[chip: Dec 10, 2026]
…
```
