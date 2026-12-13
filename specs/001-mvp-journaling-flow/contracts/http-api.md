# HTTP API Contract (app ↔ server)

Base path `/api`, JSON, HTTPS only (in production plain HTTP gets 308 to HTTPS, and responses carry HSTS). Every endpoint except `/auth/*` requires a valid owner session cookie; requests without one get `401 UNAUTHENTICATED` (FR-001). Schemas live in `shared/src/api.ts` (zod) and are validated on both sides.

## Error shape

```json
{ "error": { "code": "AUTH_REVOKED", "message": "Google access was revoked.", "action": "RECONNECT_GOOGLE" } }
```

- `code`: `UNAUTHENTICATED` | `FORBIDDEN` | `VALIDATION` | `NOT_FOUND` | `CONFLICT` | `PAYLOAD_TOO_LARGE` | `INTERNAL`, plus the failure categories in [data-model.md](../data-model.md#failure-categories-pendingitemlastfailure).
- `message` is plain language and **never** contains journal text, tokens or provider error bodies (FR-043).

## Auth & Google

| Method & path | Purpose | Notes |
|---|---|---|
| `GET /auth/signin/start` | 302 to Google sign-in (`openid profile`; `profile` only for the display name in the header, owner decision 2026-12-11; `email` dropped 2026-12-12) | Opened in Custom Tabs; `state` + PKCE |
| `GET /auth/signin/callback` | Verifies state, checks `sub == OWNER_GOOGLE_SUB` | Non-owner → `FORBIDDEN` page; owner → 302 to App Link with single-use 60 s code; cancelled at Google → App Link `?error=cancelled` |
| `POST /auth/session` `{code}` | Exchange code for session cookie | Code single-use; 204 sets `cl_session` (HttpOnly, Secure, SameSite=Strict); invalid/expired → 401 |
| `POST /auth/signout` | Revoke session | 204 |
| `GET /me` | `{owner:true, name, google:{status}, attentionCount}` | `name`: the owner's Google display name (≤ 100 chars) or `null`; kept with the session and deleted with it. `attentionCount` drives the main-screen indicator (FR-039) |
| `POST /google/connect/start` | `{url}` of the Google Drive grant (research.md §R1 scopes) | Incremental auth. The signed-in app opens the URL in Custom Tabs, which has no session cookie, so the grant is bound to the session by a single-use `state` + PKCE |
| `GET /auth/google/callback` | Checks state, `sub == OWNER_GOOGLE_SUB` and exact scopes; stores the encrypted refresh token; sets up the root folder and manifest on first use | 302 to App Link `?google=connected\|cancelled\|error\|setup-failed`. Wrong scopes → token revoked, `error` |
| `DELETE /google/connection` | Revoke at Google, then delete the token | 204; or 200 `{revokedAtGoogle:false}` when Google could not confirm (the local token is deleted either way) (FR-004) |

## Pending items

| Method & path | Request | Response | Notes |
|---|---|---|---|
| `PUT /items/{id}/audio` | audio body (`audio/webm` or `audio/mp4`), ≤ 25 MB | `202 {id, stage}` | Idempotent: same `id` again → same result, never a second item. Tombstoned `id` → `409 CONFLICT` |
| `GET /items` | – | `[{id, stage, createdAt, lastFailure, action, remindDue, remindAt, noticeAt, deleteAt}]` | Active items only (not SAVED/DISCARDED/EXPIRED). **No content** (FR-039). `remindDue` is `null` \| `REMINDER` (≥ remindAt) \| `DELETE_NOTICE` (≥ noticeAt); serving it records `reminderShownAt` / `noticeShownAt`. `remindAt`/`noticeAt` let the app schedule device notifications |
| `GET /items/{id}/review` | – | `{id, transcript, composed, uncertainSpans}` | Only in `READY_FOR_REVIEW`, else `409` |
| `POST /items/{id}/approve` | `{text}` (1–20 000 chars, trimmed non-empty) | `202 {stage:"AWAITING_SAVE"}` | Only from `READY_FOR_REVIEW`; repeat → same result |
| `POST /items/{id}/retry` | – | `202 {id, stage, lastFailure, action}` | Only from `*_NEEDS_ACTION` (not `EMPTY_TRANSCRIPT`) or a scheduled `TRANSIENT` retry ("retry now"); else `409`. Every save attempt reconciles first |
| `DELETE /items/{id}` | `{confirm:true}` | `204` | Without `confirm:true` → `400`; response to `GET /items/{id}/discard-preview` lists the blob kinds to be deleted (FR-038) |
| `GET /items/{id}/discard-preview` | – | `{deletes:["AUDIO"]}` | Kinds only, no content |
| `GET /items/{id}` | – | `{id, stage, lastFailure, action, transcribedBy, savedUnder?}` | Poll target while processing. `savedUnder` (`{date, documentUrl}`) is present only when the stage is `SAVED`: the day it is under and the month's document (FR-028). `transcribedBy` is spec 007's field. A server that does not send `savedUnder` is an older one. |

`SAVED` is reported only after Google confirms (FR-028).

## Flags & info

| Method & path | Purpose |
|---|---|
| `GET /flags` | Unacknowledged `DocumentTrust` flags: `{documentId, flaggedAt, modifiedTime, modifiedByOwner, historyMayBeIncomplete:true}` |
| `POST /flags/{documentId}/acknowledge` | "I've reviewed this": clears the flag, trusts the revision observed when it was flagged, and resumes entries paused with `DOCUMENT_FLAGGED` on that document. `204`; `404` if nothing is flagged (FR-041) |
| `GET /journal/index` | The journal by year and month: `{years:[{year, months:[{month, available, current, url?}]}]}`, newest first; metadata and a Google Docs link only, never entry text. Contract: `specs/005-journal-index/contracts/http-api.md` |
| `GET /privacy` | Static list of providers, data sent and purpose (FR-045) |
