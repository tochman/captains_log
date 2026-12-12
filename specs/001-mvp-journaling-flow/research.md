# Research: MVP Core Journaling Flow

Phase 0 output for [plan.md](plan.md). Every decision here is a **proposal** until the owner accepts it (EPIC-00). Items marked **Verify** are API behaviours to confirm with a short spike before relying on them. They are believed correct but were not tested in this repository.

---

## R1. Google OAuth scope vs. existing journal documents ⚠️ owner decision (D4)

**Problem**: CLAUDE.md §7 requires the minimum scopes. The journal also already exists as hand-made Google Docs (US-0304). The least-privileged Drive scope, `drive.file`, only sees files the app created or the user explicitly opened with the app.

| Option | Scopes | Reaches existing docs? | Google verification | Notes |
|---|---|---|---|---|
| **A (recommended)** | `drive.file` (non-sensitive) + `openid` (`email` dropped 2026-12-12) | Not needed for this feature: the existing journal stays an untouched archive (spec Clarifications), and the root folder, year folders and monthly docs are all **app-created**, so `drive.file` covers them automatically | Light (non-sensitive) | Least privilege. If a later feature needs the archive (EPIC-04 find), add a one-time Google Picker grant then. Note: picking a folder grants access to the folder only, **not** its existing children (Google engineer on the Apps Script forum; consistent with Picker docs, not stated outright by Google) |
| B | `drive.file` + `documents` (sensitive) | Docs yes (by ID, from manifest); folders only if app-created | Brand verification | `documents` grants every Doc in the account, which is broader than needed |
| C | `drive` (restricted) | Yes | Restricted-scope verification + annual security assessment for production; in **Testing** mode refresh tokens expire after 7 days | Simplest code, worst privilege and operations |

**Decision (proposed)**: Option A, with no Picker step. On first connection the app creates the `Captain's Log` root folder in My Drive (the owner can move it afterwards; it is tracked by ID) and writes the manifest. Year folders and monthly documents are created by the app as needed. A document or folder the owner creates by hand inside the root is invisible under `drive.file`. This feature never needs one, and manifest reconcile never creates a duplicate on the strength of what it cannot see: it only ever looks up IDs it created itself.

**Owner sign-in**: use Google Sign-In (`openid profile`) to identify the owner. The owner's account `sub` goes in an allow-list (FR-002). The Drive grant is a **separate, incremental** authorization (FR-004), which keeps the two concerns apart as EPIC-05 requires. Alternatives considered: a separate password or passkey system adds credential management for one user, and magic-link email adds an email provider.

**OAuth in the app**: Google blocks OAuth inside embedded WebViews. The flow therefore opens in Android **Custom Tabs** (`@capacitor/browser`) and returns through a verified **Android App Link** (`https://<host>/app/oauth-return`) carrying a one-time code. The app exchanges that code for a session cookie (FR-003: no credential in the URL beyond a single-use, 60-second code).

## R2. Session handling in a hybrid app

**Decision**: an HttpOnly, Secure, SameSite=Strict session cookie, sent through Capacitor's native HTTP layer (CapacitorHttp + CapacitorCookies), so cookies live in the Android cookie store and JS cannot read them. Sessions slide: 30 days idle, 90 days absolute. They are stored server-side as random IDs (hashed in SQLite) and revoked on sign-out.
**Alternatives**: a bearer token in secure storage (needs a keystore plugin and is readable from JS), or serving the UI from the server origin (Capacitor discourages `server.url` for production).
**Verify**: the cookie round-trip with CapacitorHttp against an HTTPS dev host.

## R3. Writing without stale indexes (FR-021, FR-027)

**Decision**: each save does the following:
1. `documents.get` captures `revisionId` and the structure.
2. The pure **insertion planner** computes the requests.
3. `documents.batchUpdate` runs with `writeControl.requiredRevisionId = revisionId`.
4. On a revision-mismatch error: re-read and re-plan, at most 3 times, then fall to `SAVE_NEEDS_ACTION`.

The new date marker (when needed), the entry text and the operation marker (R4) all go in **one** batchUpdate, so it is atomic.
**Alternative**: `targetRevisionId` (merge with collaborators' changes), rejected because CLAUDE.md wants changes handled conservatively.

## R4. Idempotent saves and reconciliation (FR-036)

**Decision**: the same batchUpdate creates a **named range** `cl-op-<operationId>` covering the inserted entry. Before any retry of a save with an uncertain outcome, the server reads the document's `namedRanges`. If the marker exists, the item is marked SAVED without writing again. Named ranges are invisible in the document and add no "supplementary" labels or other visible metadata.
**Limit**: if the owner deletes the entry text by hand, the named range disappears too. A retry would then re-insert it, but retries only happen for outcomes that are seconds or minutes old, so this is accepted.
**Alternatives**: a visible ID in the text (pollutes the journal), or a text-similarity search (fuzzy, can false-match).

## R5. Date markers (FR-025, clarified)

**Decision**:
- **Observed in the owner's real journal** (structure only; no content was copied or stored): 1,134 date chips, 1,132 of them alone in a `NORMAL_TEXT` paragraph (not a heading). `DateElement.dateElementProperties` has `timestamp` (always `T12:00:00Z`, so take the date part), `dateFormat` = `DATE_FORMAT_MONTH_DAY_YEAR_ABBREVIATED`, `locale` = `en` | `sv` | `en-GB` (all 2026 markers are `en`), `timeFormat` = `TIME_FORMAT_DISABLED`, and `displayText`. Newest first; 4 duplicate dates and 2 order reversals; 1 typed date; 2 chips sharing a paragraph with text. Blank paragraphs separate everything (one after a marker, one between entry paragraphs, usually one before the next marker).
- **Read**: date smart chips (`DateElement`, using `timestamp`) **and** typed dates. Typed dates are parsed with an explicit list of patterns per locale (sv-SE, en-GB, en-US): month names, `d MMMM yyyy`, `MMMM d, yyyy`, ISO `yyyy-MM-dd`. A numeric `dd/MM` vs `MM/dd` date is accepted only when unambiguous (day > 12) **and** it agrees with neighbouring markers' order. Otherwise the result is `STRUCTURE_AMBIGUOUS`.
- **Write**: new markers are inserted with `InsertDateRequest`, using the observed properties: format `DATE_FORMAT_MONTH_DAY_YEAR_ABBREVIATED`, locale `en`, time disabled, timestamp `<date>T12:00:00Z`. The read-side field names are confirmed from the real document. **Verify** in the first Google adapter test against a scratch doc that the insert request accepts the same properties.
- **Implemented (Phase 6)**: `server/src/journal/date-markers.ts` (typed dates, optional weekday prefix, Swedish/English month names and 3-letter abbreviations) and `server/src/google/docs-store.ts` (request shape: `insertDate { location, dateElementProperties { timestamp, dateFormat, locale, timeFormat } }`, inserted last-first in one batch with `updateParagraphStyle` NORMAL_TEXT, a text-style reset and `createNamedRange`). Numeric dates are accepted when only one reading is a valid date or both readings agree; the "agrees with neighbouring markers" check is not implemented, because a numeric date only matters when it is the newest or today's marker. **Verified (T092, 2026-12-11)** against a scratch Google Doc: one `batchUpdate` with `writeControl.requiredRevisionId` was accepted; the new revision came back in `writeControl.requiredRevisionId`; the read-back showed the chip (`displayText` "Dec 11, 2026", time disabled) alone in its paragraph, then blank, entry, blank, all `NORMAL_TEXT`, and the `cl-op-…` named range exactly over the entry and its blank. The response is recorded in `server/test/fixtures/google/t092-readback.json` and checked by the contract test. Not covered by the spike: a stale-revision 400 from Google (mapped to RevisionConflict per the API docs) and the Drive endpoints (create folder/file, manifest upload), which the spike tool could not call with the app's own `drive.file` token.
- A chip that shares its paragraph with text counts as a marker only if the text is whitespace or punctuation; otherwise the paragraph is ordinary text (2 such cases in the archive).
- A marker must be a paragraph whose only content is the date, optionally inside a heading style. Dates inside ordinary text are not markers.
- **Scoped ambiguity check**: only the newest marker and any marker for the save date are checked. Duplicates or future dates there give `STRUCTURE_AMBIGUOUS`. Disorder further down is ignored, because the real archive shows that hand-kept journals always contain some.

## R6. Speech-to-text and composition providers (D5, decided in EPIC-05/US-0505)

**Chosen by the owner on 2026-12-11**: OpenAI transcription (`gpt-transcribe`) and Anthropic Claude for composition. The adapters are in `server/src/providers/openai/` and `server/src/providers/anthropic/`; the provider assessment and the checks that remain before production are in [ADR 0001 D5](../../docs/adr/0001-stack-hosting-tooling.md). The real composer marks uncertain passages as `[?…]`; the adapter strips the markers and reports them as `uncertainSpans`. The text below is the original shortlist.

The ports are fixed; only adapters vary ([contracts/provider-ports.md](contracts/provider-ports.md)). The owner journals in Swedish, so Swedish accuracy is the first criterion.

**STT shortlist**: OpenAI transcription models, Google Cloud Speech-to-Text (EU region), and a self-hosted Whisper variant fine-tuned for Swedish (e.g. KB-Whisper) as the later local option.
**Composition shortlist**: Anthropic Claude (a Haiku- or Sonnet-class model) or an equivalent provider. Only the new transcription is sent (spec assumption, FR-016).

**Must be assessed before production**: no-training setting, retention / zero-data-retention eligibility, abuse-monitoring logs, EU data location, and subprocessors. No retention claims are made until verified (CLAUDE.md §7).

**Composition guardrails**:
- A fixed system prompt states the voice rules from FR-014.
- Uncertain passages are marked `[?…]`, and review highlights them.
- A **synthetic** evaluation set (fictional dictations) is run against the real adapter manually (SC-007). The automated suite uses only fakes.

## R7. Pending items, retries and retention

- **State machine**: [data-model.md](data-model.md#pendingitem-state-machine).
- **Retry policy**: only `TRANSIENT` failures retry automatically. The delays are 1, 2, 5, 10 and 20 min, then 30 min, for at most 6 attempts, after which the failure becomes action-required. An `attemptLeaseUntil` column prevents overlapping attempts (FR-035).
- **Retention (FR-034, clarified)**: `remindAt = created + 23 d`, `noticeAt = created + 30 d`, `deleteAt = created + 30 d + grace` (grace = 7 d, config `PENDING_GRACE_DAYS`). A 60 s in-process tick handles due retries and retention. Clock-injected for tests.
- **Reminder delivery**: **on-device scheduled notifications** (`@capacitor/local-notifications`, backed by Android's alarm scheduling) plus the in-app indicator. Every time the app syncs `GET /items`, it (re)schedules one notification per item at `remindAt` and `noticeAt`, and cancels those for resolved items. Notifications fire even if the app is not opened. The text is content-free ("A journal entry is waiting — 7 days until it is deleted"). Android 13+ needs the `POST_NOTIFICATIONS` permission, which is requested when the first pending item appears. If it is denied, the main screen says reminders are off (spec edge case).
  - **Rejected**: FCM push (adds a Google service, device-token storage and server push code), and email (adds a provider and puts metadata in an inbox).
  - **Residual risk**: if the phone is off or the app is uninstalled for the whole of days 30–37, the notice is missed. Accepted, because the deletion was explicitly chosen by the owner.
- **After SAVED or DISCARDED**: retained material is deleted immediately. A content-free tombstone (`id`, `stage`, timestamps) is kept for 30 days so that a re-upload of the same operation ID is rejected rather than reprocessed.

## R8. Hosting (D2)

**Chosen by the owner on 2026-12-11**: the Hetzner option, as one VM with Docker Compose (server + Caddy) and a Hetzner Volume for pending data. Secrets are a root-owned env file, since Hetzner has no secret store. See `deploy/README.md` and ADR 0001 D2. The text below is the original proposal.

**Proposal**: one container plus a persistent volume, in an EU region.
- Candidates: Fly.io (`arn`, Stockholm) or a small Hetzner VM (Helsinki/Falkenstein) with Caddy for HTTPS.
- Secrets (Google client secret, provider keys, blob-encryption key) come from the platform's secret store as environment variables.
- The volume holds the SQLite file and encrypted blobs, with platform snapshots for durability.
- **Alternatives**: serverless (Cloud Run, Lambda) has no local disk, so it would need a managed DB plus object storage, which is more infrastructure for one user.
- Cost and data-location details are documented at acceptance time (US-0002).

## R9. Test tooling (D3)

**Decision**:
- **Vitest** everywhere. The app is Vite-based (CLAUDE.md §5), and using the same runner on the server keeps one config style.
- `@vitest/coverage-v8` with `thresholds: {statements: 85, branches: 85, functions: 85, lines: 85}` per workspace.
- **Coverage exclusions**, documented in config: `app/android/**` (generated) and `server/src/main.ts` (only starts the server; the wiring in `server/src/compose.ts` is covered by `composition-root.test.ts`).
- Testing Library + `vitest-axe` for UI and a11y assertions.
- Fastify `inject()` for HTTP.
- A log-capture test fails if any synthetic marker string from fixtures reaches the log output (SC-005).
- **Android-only behaviour** (permission prompt, backgrounding mid-recording, Custom Tabs return) sits behind tiny wrappers that are unit-tested with mocks. It is verified on an emulator through the manual checklist in [quickstart.md](quickstart.md). An automated emulator suite is skipped for the MVP; add one if regressions appear there.

## R10. Encryption at rest

**Decision**: AES-256-GCM via `node:crypto`. Each blob gets a random 96-bit IV, and the operation ID is used as additional authenticated data, so a blob cannot be swapped onto another item (FR-032). The key comes from a 32-byte secret in the secret store. The Google refresh token is encrypted the same way. There is no KMS for the MVP; key rotation means re-encrypting a handful of rows, documented as an ops note.
