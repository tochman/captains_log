---
description: "Task list for MVP Core Journaling Flow"
---

# Tasks: MVP Core Journaling Flow

**Input**: Design documents from `specs/001-mvp-journaling-flow/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: REQUIRED. Constitution Principle I (Test-First) is non-negotiable. In every phase, the test task(s) MUST be written and shown failing before the implementation tasks that follow them. Coverage gate: ≥85% on statements, branches, functions and lines (Principle II).

**Organization**: grouped by user story (spec.md US1–US6) so each story can be built and verified on its own.

**Field citations**: constrained fields are cited as `data-model.md` `Entity.field`. data-model.md is canonical; tasks do not restate its constraints.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on incomplete tasks)
- **[Story]**: US1–US6 from spec.md
- Paths follow plan.md § Project Structure (`shared/`, `server/`, `app/`)

---

## Phase 0: Decision gate

- [x] T001 Record proposals D1–D5 from plan.md § Decisions awaiting owner acceptance as `PROPOSED` in docs/adr/0001-stack-hosting-tooling.md (alternatives, consequences, open questions, per US-0001/0002/0003), and get the owner's explicit acceptance of D1 (stack), D3 (tooling) and D4 (OAuth scope) before starting T002. D2 (hosting) and D5 (providers) may stay open; they block only T104 and T105

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Workspaces, tooling and coverage gate.

- [x] T002 Create root package.json with npm workspaces `shared`, `server`, `app`; add .nvmrc (Node 22) and extend .gitignore (node_modules, coverage, dist, server data dir, app/android build output)
- [x] T003 [P] Initialise shared workspace: shared/package.json, shared/tsconfig.json, shared/src/index.ts
- [x] T004 [P] Initialise server workspace with Fastify 5, zod, better-sqlite3, googleapis and TypeScript: server/package.json, server/tsconfig.json
- [x] T005 [P] Initialise app workspace with Vite + React 19 + TypeScript and Capacitor 7 (`@capacitor/app`, `@capacitor/filesystem`, `@capacitor/browser`, `@capacitor/local-notifications`); add the Android platform: app/package.json, app/vite.config.ts, app/capacitor.config.ts, app/android/
- [x] T006 Configure Vitest with `@vitest/coverage-v8` and thresholds `{statements:85, branches:85, functions:85, lines:85}` in shared/vitest.config.ts, server/vitest.config.ts and app/vitest.config.ts (jsdom + Testing Library + vitest-axe). Exclude only `app/android/**` and `server/src/main.ts`, each with a justification comment (Principle II)
- [x] T007 [P] Configure ESLint, Prettier and the root scripts `test`, `coverage`, `lint`, `typecheck` in package.json
- [x] T008 [P] Document the test and coverage commands, environment variables (`PROVIDERS`, `JOURNAL_STORE`, `FAKE_FAIL`, `PENDING_GRACE_DAYS`) and fake-only test policy in docs/testing.md

**Checkpoint**: `npm test` and `npm run coverage` run (no tests yet), and the gate is configured.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Infrastructure every story needs. **No story work starts before this phase is complete.**

### Tests first

- [x] T009 [P] Write failing tests for config validation in server/test/unit/config.test.ts. Cover: rejects missing secrets, rejects invalid IANA zone for `data-model.md` `Owner.timezone`, requires `data-model.md` `Owner.googleSub`, defaults `PENDING_GRACE_DAYS` to 7; after bootstrap `Manifest.timezone` wins over a differing config value
- [x] T010 [P] Write failing tests for the redacting logger in server/test/unit/log.test.ts. Log request/response objects containing a synthetic marker string (in body, headers and error) and assert the marker never appears in the captured output (FR-043)
- [x] T011 [P] Write failing tests for the blob vault in server/test/unit/crypto/vault.test.ts. Cover: round trip; decrypting with another operation ID as additional authenticated data fails; tampered ciphertext fails; a fresh IV per write (research.md §R10)
- [x] T012 [P] Write failing tests for the SQLite schema in server/test/unit/db.test.ts. CHECK constraints must reject values outside the enums for `data-model.md` `PendingItem.stage`, `PendingItem.lastFailure`, `RetainedBlob.kind`, `GoogleConnection.status`, and reject a second blob with the same (`RetainedBlob.pendingItemId`, `RetainedBlob.kind`)
- [x] T013 [P] Write failing tests for sessions in server/test/unit/auth/sessions.test.ts. Cover: idle and absolute expiry from `data-model.md` `Session.lastSeenAt` and `Session.absoluteExpiresAt`; only `Session.idHash` is stored; revoke on sign-out
- [x] T014 [P] Write failing tests for the shared API schemas in shared/test/api.test.ts. Cover: error shape and codes per contracts/http-api.md § Error shape; approve text validation per data-model.md § Text validation
- [x] T015 [P] Write failing tests for the in-memory journal store fake in server/test/unit/google/fake-store.test.ts. Cover: a revision ID per write; `requiredRevisionId` mismatch raises RevisionConflict; named ranges persist; injectable faults `docs:lost-confirmation` and `docs:changed-by-other`; `ensureFolder` and `ensureMonthlyDocument` never duplicate (contracts/provider-ports.md § JournalStore)
- [x] T016 Write a failing integration test in server/test/integration/auth-guard.test.ts. Enumerate every registered route and assert that all non-`/api/auth/*` routes return `401 UNAUTHENTICATED` without a session cookie (FR-001, SC-006)

### Implementation

- [x] T017 [P] Implement env config with zod in server/src/config.ts
- [x] T018 [P] Implement the pino logger with redaction and no body serialisation in server/src/log.ts
- [x] T019 [P] Implement the AES-256-GCM blob vault in server/src/crypto/vault.ts
- [x] T020 [P] Implement an injectable clock in server/src/clock.ts and a fake clock in server/test/helpers/fake-clock.ts
- [x] T021 Implement the SQLite schema and open/migrate in server/src/db.ts. Tables for all entities in data-model.md: `data-model.md` `PendingItem.*`, `RetainedBlob.*`, `Session.*`, `GoogleConnection.*`, `DocumentTrust.*`
- [x] T022 Implement the session store and owner-session guard in server/src/auth/sessions.ts, server/src/http/guard.ts. Fields: `data-model.md` `Session.idHash`, `Session.createdAt`, `Session.lastSeenAt`, `Session.absoluteExpiresAt`
- [x] T023 Implement the shared zod schemas and types in shared/src/api.ts
- [x] T024 Implement the Fastify app factory, error mapper (plain-language messages, never echoing payloads) and the guard registration in server/src/http/app.ts, server/src/http/errors.ts. Add a test helper that builds the app with an owner session in server/test/helpers/test-app.ts
- [x] T025 [P] Define the ports `Transcriber`, `Composer`, `ProviderFailure` in server/src/processing/ports.ts and `JournalStore`, `InsertPlan` in server/src/journal/store.ts, per contracts/provider-ports.md (FR-015)
- [x] T026 [P] Implement the fake transcriber and composer with `FAKE_FAIL` injection (`stt:transient:N`, `stt:quota`, `llm:transient:N`) in server/src/providers/fake/transcriber.ts, server/src/providers/fake/composer.ts
- [x] T027 Implement the in-memory journal store fake in server/src/google/fake-store.ts
- [x] T028 [P] Create synthetic Docs JSON fixtures mirroring the real journal's shape: chips alone in `NORMAL_TEXT` with `DATE_FORMAT_MONTH_DAY_YEAR_ABBREVIATED`/`en`, timestamps at `T12:00:00Z`, blank-paragraph layout (research.md §R5). Use fictional text only, in server/test/fixtures/docs/: two-days.json, empty.json, duplicate-newest-marker.json, old-disorder.json, future-newest-marker.json, chip-with-text.json, typed-dates-sv-en.json, ambiguous-numeric-date.json, with-introduction.json
- [x] T029 [P] Write failing a11y and token tests for the base LCARS components in app/test/ui/components.test.tsx: Panel, Button (touch target ≥ 48 dp, visible focus), StatusBadge (text + icon, never colour only), using vitest-axe
- [x] T030 Implement design tokens (near-black canvas, slate panel hierarchy, steel-blue accents, condensed display type, reduced-motion media query) and the base components in app/src/ui/tokens.css, app/src/ui/Panel.tsx, app/src/ui/Button.tsx, app/src/ui/StatusBadge.tsx (FR-047, FR-048)
- [x] T031 [P] Implement the typed API client over shared schemas using Capacitor native HTTP (cookies kept in the native store) in app/src/api/client.ts, with its test in app/test/api/client.test.ts written first
- [x] T032 Implement the app shell with screen routing and a signed-out redirect in app/src/App.tsx, app/src/main.tsx

**Checkpoint**: guard test T016 passes; fakes and fixtures are ready; coverage is ≥85%.

---

## Phase 3: User Story 1 — Record, review and save a journal entry (P1) 🎯 MVP

**Goal**: dictate → transcribe → compose → review → approve → entry saved under today's date in the right monthly doc, newest day first and same-day entries in recorded order, no time.

**Independent Test**: spec.md US1. Uses fake STT, fake LLM and the fake journal store (quickstart V1, V2).

### Tests first

- [x] T033 [P] [US1] Write a failing state-machine test in server/test/unit/pending/state-machine.test.ts. Cover happy-path transitions for `data-model.md` `PendingItem.stage`. Approve is allowed only from `READY_FOR_REVIEW`; illegal transitions throw; `PendingItem.stageChangedAt` updates
- [x] T034 [P] [US1] Write a failing blob-lifecycle test in server/test/unit/pending/blobs.test.ts. Retained kinds per stage follow data-model.md § Retained material by stage (FR-037). Size limits for `data-model.md` `RetainedBlob.sizeBytes`; ciphertext-only files at `RetainedBlob.path`
- [x] T035 [P] [US1] Write a failing structure-parser test (chip markers) in server/test/unit/journal/structure.test.ts. On two-days.json and with-introduction.json: markers found from `DateElement` timestamps; content before the first marker is the introduction (FR-024)
- [x] T036 [P] [US1] Write a failing insertion-planner test in server/test/unit/journal/insertion-planner.test.ts. Cover: today's marker exists → append at the end of that day's section, after earlier entries; no marker → new chip (`data-model.md` `Manifest.conventions.markerChip`) below the introduction and above the newest marker; empty doc; each paragraph followed by a blank paragraph; no time text; named range `cl-op-<id>` covers the entry; the plan leaves all other indexes untouched (FR-022, FR-023)
- [x] T037 [P] [US1] Write a failing target-resolution test in server/test/unit/journal/target.test.ts. Cover: `data-model.md` `PendingItem.saveDate` computed in `Owner.timezone` at approval (23:58/00:03 boundary); year folder `2026` and monthly doc `2026-12 December` (data-model.md § Drive naming) created exactly once; `PendingItem.targetDocumentId` fixed at approval (FR-019, FR-020)
- [x] T038 [P] [US1] Write a failing manifest test in server/test/unit/journal/manifest.test.ts. Cover: create on first use with `data-model.md` `Manifest.schemaVersion`, `Manifest.projectId`, `Manifest.rootFolderId`, `Manifest.timezone`, `Manifest.dateLocales`, `Manifest.conventions.newMarkerForm`, `Manifest.conventions.markerChip`; append `Manifest.years[].months[].documentId`; `Manifest.activeDocumentId` moves only after the new doc is read back; extra properties and content fields are rejected (FR-029, FR-030)
- [x] T039 [P] [US1] Write a failing composition test in server/test/unit/processing/composition.test.ts. The request built for the Composer contains only the transcript and fixed instructions (FR-016). The instructions state the FR-014 voice rules. `uncertainSpans` are passed through to review
- [x] T040 [US1] Write a failing integration test for the happy path in server/test/integration/us1-happy-path.test.ts. Cover: `PUT /api/items/{id}/audio` → poll → `GET /review` → `POST /approve` → `SAVED` only after the fake store confirms. The entry is placed correctly and the rest of the doc is byte-identical. Audio is deleted after transcription; the approved blob is deleted after save. An empty fake transcription ends in `TRANSCRIPTION_NEEDS_ACTION` with `EMPTY_TRANSCRIPT`, and no review text is offered (spec Edge Cases). Repeating PUT and approve with the same `data-model.md` `PendingItem.id` creates nothing new (contracts/http-api.md § Pending items) (FR-013, SC-004)
- [x] T041 [P] [US1] Write a failing recorder test in app/test/capture/recorder.test.ts with MediaRecorder and Capacitor mocked. Cover: mic permission requested on the first record press only; denied/revoked gives an explanation and a settings action; `appStateChange` to background during recording leaves the recording not captured recording stops automatically at the 10-minute limit with a message, and the recording stays submittable (FR-009, FR-010, spec Edge Cases)
- [x] T042 [P] [US1] Write a failing local-audio test in app/test/capture/local-audio.test.ts. Cover: app-private Directory.Data only; the app generates `data-model.md` `PendingItem.id` (UUID v4) when recording stops; the file is deleted on server receipt or discard (FR-012) *(Receipt now moves the file to `kept-audio/` instead of deleting it; see T110, FR-012 as amended.)*
- [x] T043 [P] [US1] Write failing screen tests in app/test/screens/record-review.test.tsx. Cover: the record control is visible on open without navigation; the recording state is shown in text and colour; stopped → discard or submit; submit and save ignore double taps; review shows editable composed text beside the original transcript with uncertain spans highlighted; save is disabled when the text is empty; status reads "Saving" until confirmed, then "Saved" (FR-008, FR-011, FR-017, FR-018, FR-028, FR-046) (SC-002: start, stop, submit, save)

### Implementation

- [x] T044 [US1] Implement the pending-item store in server/src/pending/store.ts. Fields: `data-model.md` `PendingItem.id`, `PendingItem.stage`, `PendingItem.createdAt`, `PendingItem.stageChangedAt`, `PendingItem.approvedAt`, `PendingItem.saveDate`, `PendingItem.targetDocumentId`, `PendingItem.savedRevisionId` (FR-032)
- [x] T045 [US1] Implement the retained-blob store over the vault in server/src/pending/blobs.ts. Fields: `data-model.md` `RetainedBlob.pendingItemId`, `RetainedBlob.kind`, `RetainedBlob.path`, `RetainedBlob.sizeBytes`
- [x] T046 [US1] Implement the state machine in server/src/pending/state-machine.ts (FR-033)
- [x] T047 [P] [US1] Implement the composition prompt and request builder in server/src/processing/composition.ts
- [x] T048 [P] [US1] Implement the chip-marker structure parser in server/src/journal/structure.ts
- [x] T049 [P] [US1] Implement the insertion planner (single atomic batch: optional `insertDate` marker, paragraphs, named range) in server/src/journal/insertion-planner.ts (FR-020)
- [x] T050 [US1] Implement the manifest model, zod schema mirroring contracts/manifest.schema.json, and the write-then-read-back update in server/src/journal/manifest.ts
- [x] T051 [US1] Implement target resolution (`ensureFolder`, `ensureMonthlyDocument` using the names in data-model.md § Drive naming, manifest append) in server/src/journal/target.ts
- [x] T052 [US1] Implement the save service in server/src/journal/save.ts. Steps: read → plan → `applyInsert` with `requiredRevisionId` → on confirm, set `data-model.md` `PendingItem.savedRevisionId` and `Manifest.years[].months[].lastTrustedRevisionId`, then delete the approved blob (FR-021, FR-028)
- [x] T053 [US1] Implement the processing pipeline (transcribe → compose → ready for review → after approval save; an empty transcript stops with `EMPTY_TRANSCRIPT`) in server/src/pending/pipeline.ts
- [x] T054 [US1] Implement the routes `PUT /items/{id}/audio`, `GET /items/{id}`, `GET /items/{id}/review`, `POST /items/{id}/approve` in server/src/http/routes/items.ts
- [x] T055 [P] [US1] Implement the recorder wrapper (MediaRecorder + lifecycle interruption + 10-minute auto-stop) in app/src/capture/recorder.ts
- [x] T056 [P] [US1] Implement local pending audio storage in app/src/capture/local-audio.ts
- [x] T057 [US1] Implement the Record, Processing and Review states as one flow component in app/src/screens/JournalFlow.tsx (wired in app/src/main.tsx)

**Checkpoint**: quickstart V1 and V2 pass with fakes; US1 is demonstrable end to end.

---

## Phase 4: User Story 2 — Sign in and connect Google securely (P1)

**Goal**: owner-only sign-in; a separate least-privilege Google connection; no secrets on the client.

**Independent Test**: spec.md US2 (quickstart V3, V4).

### Tests first

- [x] T058 [P] [US2] Write a failing owner sign-in test in server/test/integration/us2-signin.test.ts with a fake Google OIDC server. Cover: state and PKCE validated; `sub` ≠ `data-model.md` `Owner.googleSub` → FORBIDDEN; the App Link code is single-use, expires after 60 s and grants nothing by itself (FR-003 exception); the session cookie is HttpOnly, Secure, SameSite=Strict; sign-out revokes; in production mode, plain-HTTP requests are refused or redirected to HTTPS, and no cookie is ever set without `Secure` (FR-001…FR-003, FR-042)
- [x] T059 [P] [US2] Write a failing Google-connection test in server/test/integration/us2-google-connect.test.ts. Cover: callback stores `data-model.md` `GoogleConnection.refreshTokenEnc` encrypted; `GoogleConnection.grantedScopes` must equal the configured minimum set (`drive.file`, `openid`, `email`), with any extra scope rejected; `GoogleConnection.status` and `GoogleConnection.connectedAt` update; disconnect revokes and deletes the token; `GET /api/me` never contains a token; an expired or revoked token gives `AUTH_REVOKED` with action `RECONNECT_GOOGLE` (FR-004…FR-007)
- [x] T060 [P] [US2] Write a failing first-connection setup test in server/test/integration/us2-root-setup.test.ts. Cover: first connection creates the `Captain's Log` root folder and the manifest once; reconnecting reuses the existing root by its ID from the manifest (research.md §R1)
- [x] T061 [P] [US2] Write failing app tests in app/test/screens/signin.test.tsx and app/test/auth/app-link.test.ts. Cover: sign-in opens Custom Tabs; the App Link return exchanges the code; a missing or revoked Google connection shows a reconnect prompt

### Implementation

- [x] T062 [US2] Implement shared OAuth helpers (state, PKCE, single-use flow store; redirect URIs are built from `PUBLIC_URL` only, never from the request) and the `GoogleOAuth` port in server/src/auth/oauth.ts, with the real client in server/src/google/oauth-client.ts and the dev/test fake in server/src/auth/fake-google-oauth.ts
- [x] T063 [US2] Implement owner sign-in and the code exchange in server/src/http/routes/auth.ts
- [x] T064 [US2] Implement the Google connection token vault and connect/disconnect in server/src/auth/google-connection.ts, and routes in server/src/http/routes/google.ts. Fields: `data-model.md` `GoogleConnection.status`, `GoogleConnection.refreshTokenEnc`, `GoogleConnection.grantedScopes`, `GoogleConnection.connectedAt` (FR-005, FR-006)
- [x] T065 [US2] Implement root folder and manifest bootstrap on first connection in server/src/journal/bootstrap.ts
- [x] T066 [US2] Implement `GET /api/me` (owner, google status, attentionCount) in server/src/http/routes/me.ts
- [x] T067 [P] [US2] Implement the sign-in gate, Google reconnect banner and Account screen in app/src/screens/SignIn.tsx, and the App Link parser in app/src/auth/app-link.ts. Add the verified App Link intent filter in app/android/app/src/main/AndroidManifest.xml

**Checkpoint**: T016 still passes with all new routes; US1 now runs behind real sign-in.

---

## Phase 5: User Story 3 — Never lose an entry when something fails (P1)

**Goal**: every failure is recoverable, bounded, visible and duplicate-free. Retention is 23/30/37 days with device notifications.

**Independent Test**: spec.md US3 (quickstart V5–V8).

### Tests first

- [x] T068 [P] [US3] Write a failing failure-classification test in server/test/unit/pending/failures.test.ts. Each `ProviderFailure` kind and store error maps to `data-model.md` `PendingItem.lastFailure` and its action; `EMPTY_TRANSCRIPT` maps to the discard action; messages contain no provider body
- [x] T069 [P] [US3] Write a failing retry-policy test in server/test/unit/pending/retry-policy.test.ts with the fake clock. Cover: only `TRANSIENT` auto-retries, with backoff 1/2/5/10/20/30 min; `data-model.md` `PendingItem.attemptCount` stops at 6 then gives `RETRIES_EXHAUSTED`; `PendingItem.nextAttemptAt` is set only for scheduled retries; `PendingItem.attemptLeaseUntil` prevents overlapping attempts (FR-035)
- [x] T070 [P] [US3] Write a failing reconciliation test in server/test/unit/journal/reconcile.test.ts. With `docs:lost-confirmation`, a retry finds `cl-op-<id>` and marks SAVED without a second insert (FR-036, quickstart V6)
- [x] T071 [P] [US3] Write a failing retention test in server/test/unit/pending/retention.test.ts with the fake clock. Cover: `data-model.md` `PendingItem.remindAt`, `PendingItem.noticeAt`, `PendingItem.deleteAt` (grace from config); `PendingItem.reminderShownAt` and `PendingItem.noticeShownAt` recorded; at deleteAt the item becomes `EXPIRED` and its blobs are deleted; the tombstone is purged after 30 days; an upload with a tombstoned ID gets 409 (FR-034, SC-009)
- [x] T072 [P] [US3] Write a failing durability test in server/test/integration/us3-restart.test.ts. Close and reopen the server over the same data dir mid-`AWAITING_SAVE` and mid-`AWAITING_TRANSCRIPTION`; each item resumes and saves exactly once (quickstart V7)
- [x] T073 [P] [US3] Write a failing integration test for list, retry and discard in server/test/integration/us3-recovery.test.ts. Cover: `GET /items` contains no content; retry only from allowed stages; `GET /discard-preview` lists blob kinds; `DELETE` without `confirm:true` → 400, with it → blobs gone (FR-038, FR-039); `FAKE_FAIL=stt:transient:2` → two automatic retries then READY_FOR_REVIEW (V5); quota and revoked failures are not auto-retried. Add a parametrised matrix over every `data-model.md` `PendingItem.stage` that can fail × every failure kind: each case ends saved exactly once or recoverable, never lost or duplicated (SC-003)
- [x] T074 [P] [US3] Write failing app tests in app/test/screens/pending.test.tsx, app/test/capture/upload-retry.test.ts and app/test/notifications/reminders.test.ts. Cover: a failed upload keeps the audio and retries without re-recording; the attention indicator does not displace the record control or show content; the pending list shows stage and action only; notifications are scheduled at remindAt and noticeAt and cancelled when resolved; notification text is content-free; when permission is denied, a "reminders are off" banner appears

### Implementation

- [x] T075 [US3] Implement failure classification in server/src/pending/failures.ts
- [x] T076 [US3] Implement the retry policy with leases in server/src/pending/retry-policy.ts. Fields: `data-model.md` `PendingItem.attemptCount`, `PendingItem.nextAttemptAt`, `PendingItem.attemptLeaseUntil`, `PendingItem.lastFailure`
- [x] T077 [US3] Implement save reconciliation (named-range lookup before every save attempt, re-plan on revision conflict at most 3 times) in server/src/journal/save.ts
- [x] T078 [US3] Implement retention and expiry (in `tick()` and `list()` of server/src/pending/pipeline.ts). Fields: `data-model.md` `PendingItem.remindAt`, `PendingItem.noticeAt`, `PendingItem.deleteAt`, `PendingItem.reminderShownAt`, `PendingItem.noticeShownAt`
- [x] T079 [US3] Implement the 60 s in-process scheduler (due retries, retention, restart resume) in server/src/pending/scheduler.ts, with a `ponytail:` single-instance note
- [x] T080 [US3] Implement the routes `GET /items`, `POST /items/{id}/retry`, `GET /items/{id}/discard-preview`, `DELETE /items/{id}` in server/src/http/routes/items.ts
- [x] T081 [P] [US3] Implement upload retry in app/src/capture/upload.ts, and the Pending screen in app/src/screens/Pending.tsx, with the attention count badge on the Pending nav item in app/src/App.tsx
- [x] T082 [P] [US3] Implement device reminder scheduling and the permission banner in app/src/notifications/reminders.ts

**Checkpoint**: quickstart V5–V8 pass; zero lost or duplicated items under fault injection (SC-003).

---

## Phase 6: User Story 4 — Respect the existing journal document (P2)

**Goal**: robust structure reading, a safe stop when unsure, the real Google adapter, and manifest reconcile.

**Independent Test**: spec.md US4 (quickstart V9) against fixtures; the adapter is tested against mocked googleapis.

### Tests first

- [x] T083 [P] [US4] Write a failing date-marker test in server/test/unit/journal/date-markers.test.ts. Cover: typed dates in sv-SE, en-GB and en-US per `data-model.md` `Manifest.dateLocales`; ISO dates; an ambiguous numeric date gives `STRUCTURE_AMBIGUOUS`; a chip sharing its paragraph with text is a marker only if the other text is punctuation or whitespace (research.md §R5)
- [x] T084 [P] [US4] Write a failing scoped-ambiguity test in server/test/unit/journal/structure-ambiguity.test.ts. duplicate-newest-marker.json and future-newest-marker.json → stop with the document unchanged; old-disorder.json → save succeeds (FR-026, spec Edge Cases)
- [x] T085 [P] [US4] Write a failing revision-conflict test in server/test/unit/journal/save-conflict.test.ts. A RevisionConflict re-reads and re-plans at most 3 times, then gives `SAVE_NEEDS_ACTION`; nothing is ever written at a stale index (FR-027)
- [x] T086 [P] [US4] Write a failing manifest-reconcile test in server/test/unit/journal/manifest-reconcile.test.ts. Cover: a missing, malformed or stale manifest is rebuilt from app-created IDs only; no duplicate folders or docs; an interrupted update leaves `data-model.md` `Manifest.activeDocumentId` on a verified document; when it cannot be reconciled, the save stops with an explanation (FR-031)
- [x] T087 [P] [US4] Write a failing adapter contract test in server/test/contract/docs-store.test.ts against mocked googleapis responses. Cover: `batchUpdate` sends `writeControl.requiredRevisionId`; `insertDate` uses the `markerChip` properties; `createNamedRange` is in the same batch; a 400 revision mismatch maps to RevisionConflict; 401/403/429 map to failure kinds; no response body reaches errors or logs

### Implementation

- [x] T088 [P] [US4] Implement date-marker recognition in server/src/journal/date-markers.ts and extend server/src/journal/structure.ts with the scoped ambiguity check (enforced by the insertion planner) (FR-025)
- [x] T089 [US4] Add conflict re-plan to server/src/journal/save.ts
- [x] T090 [US4] Implement manifest validation and reconcile in server/src/journal/manifest-reconcile.ts (invoked from bootstrap before every save; `JournalStore.listChildren` added)
- [x] T091 [US4] Implement the real Drive v3/Docs v1 `JournalStore` in server/src/google/docs-store.ts
- [x] T092 [US4] Manual spike: against a scratch (non-journal) Google Doc, confirm that `InsertDateRequest` accepts `DATE_FORMAT_MONTH_DAY_YEAR_ABBREVIATED`/`en`. Record the outcome in specs/001-mvp-journaling-flow/research.md §R5 and adjust T091 if needed

**Checkpoint**: quickstart V9 passes; the real adapter is verified against a scratch doc.

---

## Phase 7: User Story 5 — Notice unexpected changes (P2)

**Goal**: changes made by another account are flagged neutrally and pause writes until the owner acknowledges them.

**Independent Test**: spec.md US5 (quickstart V10).

- [x] T093 [P] [US5] Write a failing revision-trust test in server/test/unit/journal/revision-trust.test.ts. Cover: a revision differing from `data-model.md` `Manifest.years[].months[].lastTrustedRevisionId` fetches metadata; a change by the owner updates trust and proceeds; a change by another account sets `DocumentTrust.flagged`, `DocumentTrust.flaggedAt`, `DocumentTrust.observedRevisionId`, `DocumentTrust.modifiedTime`, `DocumentTrust.modifiedByOwner` and the save fails with `DOCUMENT_FLAGGED`; `DocumentTrust.modifiedByOwner` = null is never treated as unchanged; acknowledging sets `DocumentTrust.acknowledgedAt`, clears the flag and trusts the observed revision (FR-040, FR-041)
- [x] T094 [P] [US5] Write failing app and route tests in server/test/integration/us5-flags.test.ts and app/test/screens/flags.test.tsx. Cover: `GET /flags` returns `historyMayBeIncomplete:true`; the wording is neutral (no "malicious", "attack" or "intruder"); "I've reviewed this" calls acknowledge
- [x] T095 [US5] Implement revision trust in server/src/journal/revision-trust.ts, keyed by `data-model.md` `DocumentTrust.documentId`, and call it from server/src/journal/save.ts before every write
- [x] T096 [US5] Implement the `GET /flags` and `POST /flags/{documentId}/acknowledge` routes in server/src/http/routes/flags.ts, and the Flags screen in app/src/screens/Flags.tsx (shown at the top of Pending, where the attention badge points)

**Checkpoint**: quickstart V10 passes.

---

## Phase 8: User Story 6 — Mobile-first Thadeus LCARS interface (P3)

**Goal**: the full screen set is in the established Thadeus LCARS identity and accessible.

**Independent Test**: spec.md US6 (quickstart manual checklist item 6).

- [x] T097 [P] [US6] Write failing responsive and a11y tests in app/test/ui/screens-a11y.test.tsx. Every screen at 320 px and 412 px width has no horizontal overflow, passes vitest-axe contrast and labels, has visible focus, and has no animation under `prefers-reduced-motion` (FR-048, SC-008)
- [x] T098 [US6] Apply the LCARS framing (segmented bars, rounded elbows, panel hierarchy) to all screens against the design references in docs/*.png, in app/src/ui/LcarsFrame.tsx and the app/src/screens/*.tsx files
- [x] T099 [US6] Manual TalkBack and reduced-motion pass on the emulator per quickstart.md § Manual emulator checklist; record the results in docs/testing.md *(Reduced motion and the accessibility tree checked on a tablet on 2026-12-12, see docs/testing.md. Listening with TalkBack on is out of MVP scope, see D-2 under Deferred checks.)*

---

## Phase 9: Polish & Cross-Cutting

- [x] T100 [P] Write failing tests for `GET /api/privacy` and the Privacy screen in server/test/integration/privacy.test.ts and app/test/screens/privacy.test.tsx; implement in server/src/http/routes/privacy.ts, app/src/screens/Privacy.tsx. List each provider, the data sent and its purpose; make no unverified retention claims (FR-045)
- [x] T101 [P] Add a suite-wide log-leak check: a Vitest setup file captures all logger output and fails if any fixture marker string appears, in server/test/setup/log-leak.ts (SC-005)
- [x] T102 [P] Add content-free stage timing logs (durations only) and measure SC-001 manually with a 1-minute synthetic dictation; record the result in docs/testing.md. *(Done 2026-12-12: 60-second synthetic dictation with the real providers in the production container and a fake journal store — transcription 2.6 s, composition 4.4 s, submit → `READY_FOR_REVIEW` 7.0 s. Server-side part of SC-001; app upload and review render were not separately timed.)*
- [x] T103 [P] Build a synthetic (fictional) Swedish/English dictation set and a manual evaluation script for the real composer in server/test/eval/ (SC-007). It is not part of `npm test`
- [x] T104 Real STT and composer adapters in server/src/providers/<vendor>/ with contract tests against mocked HTTP. **Blocked on D5** (provider assessment, US-0505). *(D5 chosen 2026-12-11: `server/src/providers/openai/transcriber.ts` and `server/src/providers/anthropic/composer.ts`, with `PROVIDERS=vendor`. The provider-aware privacy list and the assessment are in ADR 0001 D5. Production use waits for the owner's account checks listed there.)*
- [x] T105 Deployment config (container, volume, secrets, HTTPS) per accepted D2 in deploy/. **Blocked on D2**. *(D2 chosen 2026-12-11: Hetzner VM + Docker Compose + Caddy, see deploy/README.md. The image steps were checked without Docker; the Docker build and a real VM run are not done, see docs/testing.md.)*
- [x] T106 Run the full quickstart.md validation (V1–V11 + manual checklist); run `npm run coverage` and confirm all four metrics are ≥85% in every workspace. *(V1–V11 and coverage done. Coverage re-run 2026-12-12 after T125: statements 98.6%, branches 94.8%, functions 96.8%, lines 99.6% across workspaces. Manual checklist run on a tablet on 2026-12-12, see docs/testing.md; items 5 (device clock) and the TalkBack listening part of item 6 are out of MVP scope, see D-1 and D-2 under Deferred checks.)*
- [x] T107 Update docs: README development status, docs/FEATURES.md story statuses, and the plan/research if implementation diverged

---

## Phase 10: Owner feedback on the first device runs (follow-up, 2026-12-11)

**Goal**: the screens follow the README design drafts on a phone without scrolling, and the owner can listen to recordings.

**Independent Test**: on a phone with fake providers: record (the waveform moves with sound), stop and play, discard; Journal lists a pending entry with playback; Settings connects Google.

- [x] T108 [US6] UI drafts: Antonio display face bundled, header with the owner's Google display name (`profile` scope, `data-model.md` `Session.displayName` (nullable), `GET /api/me` `name`), Record / Journal / Settings navigation, record stage, review panels, confirmation before discard at review (PR #8)
- [x] T109 [US2] Write failing tests, then move the Google connect action to Settings and show a one-line notice elsewhere (hidden on Settings), in app/src/screens/SignIn.tsx, app/src/App.tsx (FR-004)
- [x] T110 [US3] Write failing tests, then keep received recordings in `kept-audio/` until saved, discarded or no longer pending, in app/src/capture/local-audio.ts, app/src/capture/upload.ts, app/src/screens/JournalFlow.tsx, app/src/screens/Pending.tsx (FR-012)
- [x] T111 [US1] Write failing tests, then add playback after stop, during review and on pending entries, in app/src/ui/Playback.tsx (FR-012a)
- [x] T112 [US1] Write failing tests, then drive the waveform from the live microphone level (Web Audio analyser, never stored) in app/src/capture/level-meter.ts, app/src/capture/recorder.ts (FR-009a)
- [x] T113 [US6] One LCARS frame (rail, elbow, top bar, foot; steel blue, amber only for attention), a screen-high layout, compact destination strip without a voice-capture row, folded privacy entries; checked on a Galaxy A56 (FR-047, FR-048)
- [x] T114 [P] Privacy list states that the display name is kept with the session, in server/src/http/routes/privacy.ts (FR-045)
- [x] T115 [P] Write a failing manifest test, then set `android:allowBackup="false"` so pending and kept recordings are never copied by Android backup, in app/android/app/src/main/AndroidManifest.xml (FR-012, FR-044)
- [x] T116 [US6] Write a failing test, then wrap long unbroken text inside the frame (`overflow-wrap: anywhere`, no sideways scroll) in app/src/ui/app.css (FR-048; found on a tablet)
- [x] T117 [US3] Write failing tests, then schedule day-23/day-30 reminders inexact and remove the plugin's `SCHEDULE_EXACT_ALARM` permission, so opening Journal never opens Android's "Alarms & reminders" settings, in app/src/notifications/reminders.ts and app/android/app/src/main/AndroidManifest.xml (FR-034)
- [x] T118 [US1] Write a failing test, then show the discard confirmation at review in place of the action row, buttons side by side, in app/src/screens/JournalFlow.tsx and app/src/ui/app.css (FR-046; found on a tablet)
- [x] T119 [US6] Write a failing test, then close the splash frame's bottom-left corner like the top (rounded foot, bars on its bottom edge) in app/src/ui/Splash.tsx and app/src/ui/app.css (FR-047; owner)
- [x] T120 [US1] Write failing tests, then after a denied microphone offer an "Open app settings" button that opens the app's Android settings page (quickstart manual checklist item 1), through a local Capacitor plugin with no new dependency, in app/src/screens/JournalFlow.tsx, app/src/main.tsx and app/android/app/src/main/java/org/captainslog/app/AppSettingsPlugin.java (FR-009)
- [x] T121 [US2] Write failing tests, then accept body-less POST/DELETE requests that carry a Content-Type with an empty or missing body (Capacitor's native HTTP sends them), so "Connect Google", "Retry", "Sign out" and "Disconnect" work on a device, in server/src/http/app.ts and server/test/integration/empty-body.test.ts (FR-004; found against the live server)
- [x] T122 [US2] Write failing tests, then stop asking Google for previously granted scopes, and ask for offline access with consent only when connecting Drive, so the grant holds exactly the required scopes and always carries a refresh token, in server/src/google/oauth-client.ts, server/src/auth/oauth.ts and the sign-in and Google routes (FR-004, FR-005; found against real Google)
- [x] T123 [US6] Write failing tests, then show a busy spinner (aria-busy, disabled) on any button while its action runs, and return each action's promise from Pending, Flags, sign-in and Settings, in app/src/ui/Button.tsx and the screens (FR-046; owner feedback)
- [x] T124 [US3] Write failing tests, then refresh the account after every reload of the Journal list, so the attention badge follows retries, discards and flags, in app/src/screens/Pending.tsx, app/src/screens/SignIn.tsx and app/src/main.tsx (FR-046; owner feedback)
- [x] T125 [US1] Write failing unit and integration tests, then append a later same-day entry to the end of today's date section instead of directly below the marker, so each day reads in recorded order, in server/src/journal/insertion-planner.ts, server/test/unit/journal/insertion-planner.test.ts and server/test/integration/us1-happy-path.test.ts (FR-022; owner decision 2026-12-12)

---

## Deferred checks (out of MVP scope)

Decided 2026-12-12: these two manual checks need equipment this project does not have (an emulator, a person using a screen reader). They do not block the MVP or `speckit-implement`. They are now stories US-0004 (D-1) and US-0005 (D-2), planned for v0.0.2. **They have not been run, and nothing in the repository claims they pass.** Run them before relying on the behaviour they cover.

- **D-1 Device-clock reminders** (quickstart manual item 5): set the device clock 23 and then 30 days ahead with the app closed and see a content-free notification each time, and with notifications denied see that the main screen says reminders are off. Needs an emulator (or a spare device). The notifications are confirmed as scheduled (`dumpsys alarm`), and SC-009 is covered by the time-simulation tests (V8).
- **D-2 TalkBack listening** (quickstart manual item 6, second half): with TalkBack on, listen to the record → review → save path and confirm each control is announced and reachable. Needs a person. Done instead: the accessibility tree on the tablet (readable names, focusable controls), automated axe tests, and reduced motion on the device. SC-008 is therefore verified for contrast and labels, not for the spoken experience.

---

## Dependencies & Execution Order

- **Phase 0 → 1 → 2** are strictly sequential. Phase 2 blocks all stories.
- **US1 (Phase 3)** depends only on Phase 2. This is the MVP slice.
- **US2 (Phase 4)** depends on Phase 2. It can run in parallel with US1, since it touches different files apart from `routes/me.ts` and the app shell.
- **US3 (Phase 5)** depends on US1 (pipeline, save, items routes).
- **US4 (Phase 6)** depends on US1 (structure, planner, save). T091 also needs US2 (token for the real adapter).
- **US5 (Phase 7)** depends on US1 (save) and US4 (real adapter for metadata).
- **US6 (Phase 8)** depends on the screens existing (US1–US3, US5).
- **Polish**: T104 was blocked on D5 and T105 on D2 (both chosen 2026-12-11); the others can start after US3.

## Parallel Examples

- **Phase 2 tests**: T009–T015 together (separate files).
- **US1 tests**: T033–T039 and T041–T043 together; T040 after T033–T039 exist.
- **US1 implementation**: T047, T048, T049, T055 and T056 in parallel once their tests are red.
- **US3 tests**: T068–T074 together.
- **US4 tests**: T083–T087 together.

## Implementation Strategy

1. **MVP**: Phases 0–3 give a full record→save demo with fakes. Stop and validate quickstart V1/V2.
2. **Usable by the owner**: add US2 (real sign-in), US3 (recovery), then US4 T091/T092 (real Google). At this point the owner can use it for real once D5 adapters (T104) exist.
3. **Hardening**: US5, US6 and Polish.
4. After each phase, run `npm run coverage`. A phase is not done below 85% on any metric (constitution Principle II).

---

## Phase 11: Convergence

Assessed 2026-12-12 against spec.md, plan.md and the constitution (v1.0.0), from the code as it stands (task checkboxes were not taken as evidence). T126 and T128 were reproduced by running the code. Everything else comes from reading the code and tests. Items marked *(owner decision)* cannot be settled by implementation alone: record the owner's answer in the spec or plan, then act on it. Order: CRITICAL, HIGH, MEDIUM, LOW. Tests first for every behaviour change (Principle I).

### CRITICAL

- [x] T126 [CRITICAL] Write a failing regression test, then guard every `/api` route on the matched route or a normalised path instead of the raw `req.url`, with default-deny and an explicit public allow-list. Today `GET /%61pi/items` returns 200 without a session, on the live server too; `/api/items` returns 401. Cover encoded prefixes, case and double slashes on every verb, in server/src/http/app.ts and server/test/integration/auth-guard.test.ts per FR-001, SC-006, Constitution VII (contradicts) *(Done 2026-12-12: the guard decides on `req.routeOptions.url` with default deny and an explicit `isPublicRoute` list in server/src/http/app.ts. A path that matches no route is now a plain 404, and non-API routes are guarded unless public. Checked over a real socket: `/%61pi/items` now gives 401. Needs a redeploy to take effect on the live server.)*
- [x] T127 [CRITICAL] Write failing tests that register the real route sets, enumerate the route table and assert that only the documented public routes answer without a session (the guard test today enumerates two synthetic routes). Add 401 checks for `GET/PUT/DELETE /api/items…`, `/review`, `/approve`, `/retry`, `/discard-preview`, `POST /api/flags/:id/acknowledge` and `DELETE /api/google/connection`, assert `/dev/fake-google/*` and assetlinks are absent in production wiring, and add the smoke test of `server/src/main.ts` that research R9 describes, in server/test/integration/auth-guard.test.ts per FR-001, SC-006 (partial) *(Done 2026-12-12: the wiring moved from `main.ts` into `composeApp` in server/src/compose.ts, and server/test/integration/composition-root.test.ts checks the real route table in development and production configurations: every non-public route answers 401 in plain and encoded spelling, the public routes are exactly the documented six, the dev consent page is absent in production, and assetlinks appears only with a fingerprint.)*

### HIGH

- [x] T128 [HIGH] Write failing planner tests on bodies whose final paragraph has text (a day section with no trailing blank paragraph, an introduction-only document, an empty document), then insert after that text with one blank separator and the document's final newline preserved. Today the entry lands before the last paragraph (before "Noon.", or above the introduction). Existing tests use `bodyFromBlocks`, which always adds a blank terminator. In server/src/journal/structure.ts (`endIndex`), server/src/journal/insertion-planner.ts and server/test/unit/journal/insertion-planner.test.ts per FR-022, FR-023, FR-024 (contradicts) *(Done 2026-12-12: structure now reports `endsWithText` and where the text ends; the planner inserts after the last paragraph's text (the first block is the newline that ends it, `InsertPlan.afterText`), the fake store and the Docs requests handle it, and the Docs adapter leaves that paragraph's style alone. Tests build bodies with no blank terminator (`bodyEndingInText`).))*
- [x] T129 [HIGH] Write a failing concurrency test (two items saved at once, with an `await` between find and create in the fake store), then serialise journal writes and manifest read-modify-write in-process so year folders, monthly documents and the manifest are never duplicated or lost, in server/src/journal/target.ts, server/src/journal/save.ts, server/src/google/fake-store.ts and server/src/pending/pipeline.ts per FR-020, data-model.md "Update rule", spec Edge Cases "two devices" (missing) *(Done 2026-12-12: an in-process lock (server/src/journal/lock.ts) serialises the whole save step (target lookup or creation, entry insert, manifest update) in the pipeline. The fake store has a `slow` mode that yields between look-up and write, which reproduced SAVE_NEEDS_ACTION with three simultaneous saves before the fix. The flag acknowledgement route still needs the same lock (T137).))*
- [x] T130 [HIGH] Write failing tests for discarding an item while transcription, composition or save is in flight, then re-check the stage after every await and never write blobs for a terminal item, so no transcript is retained after discard, no illegal-transition error escapes `fail()`, and `kick()` cannot produce an unhandled rejection that stops the process; also stop Google accepting a write for an entry discarded during `AWAITING_SAVE`, in server/src/pending/pipeline.ts per FR-038, FR-037, FR-032, Constitution VII (contradicts) *(Done 2026-12-12: every step re-checks that the item is still at its stage after the provider call (and again inside the journal lock before a save), writes nothing for a discarded item, `fail()` ignores an item that moved on, and `kick()` catches anything left so it cannot become an unhandled rejection. A discard during the Google write itself cannot be undone if Google already accepted it; the item stays discarded. Tests gate the transcriber, composer and journal write (server/test/integration/discard-in-flight.test.ts).)*
- [x] T132 [HIGH] Write a failing config test, then require `JOURNAL_STORE=google` in production (the default `fake` currently loads and would report SAVED for entries held in memory), in server/src/config.ts and server/test/unit/config.test.ts per Constitution V "Saved means confirmed", FR-028 (partial) *(Done 2026-12-12: production now refuses `JOURNAL_STORE` other than `google` (server/src/config.ts).)*
- [x] T133 [HIGH] Write failing tests, then make leaving the Record screen while recording safe: block or stop-and-keep on navigation, guard `start()` against a second start, remove the `limit` and `interrupted` handlers on unmount, and write a stopped recording to app-private storage at stop instead of only on submit, in app/src/App.tsx, app/src/capture/recorder.ts, app/src/screens/JournalFlow.tsx and app/src/main.tsx per FR-008, FR-010, FR-012, Constitution VI (partial) *(Done 2026-12-12: Record now stays mounted (hidden) while Journal or Settings is shown, so a recording in progress or stopped is never orphaned, and its handlers stay attached; `recorder.start()` is a no-op while recording. **Not done here:** writing a stopped, unsubmitted recording to storage at stop, because `pending-audio/` is uploaded automatically at start-up and would submit it without the owner's choice; that needs the separate listing in T143, which now covers it.)*
- [x] T134 [HIGH] Write failing tests, then sync device reminders at app start, on resume and after every action that resolves an item (save, discard, expiry), not only when Journal is opened, so reminders exist for items never viewed and stale "will be deleted" notices are cancelled, in app/src/main.tsx, app/src/notifications/reminders.ts and app/src/screens/Pending.tsx per FR-034 (partial) *(Done 2026-12-12: a reminder keeper (app/src/notifications/keep-current.ts) refreshes at start, on every resume and after a save or discard, folds overlapping calls into one follow-up run and keeps the existing schedule when the list cannot be fetched; wired in main.tsx.)*

### MEDIUM

- [x] T131 [MEDIUM] Write a failing concurrent test, then make `approve` idempotent per item (re-check the stage after its awaits, or serialise per item) so a second concurrent approve returns the same result, not 500, and cannot overwrite the `APPROVED` blob, in server/src/pending/pipeline.ts per spec Edge Cases "double-taps", contracts/http-api.md (partial) *(Done 2026-12-12: `approve` shares one in-flight result per item (a second concurrent call returns the first's status and cannot overwrite the approved text) and re-checks the stage after reading the manifest, so a discard during approval keeps nothing. Tests: double-approve.test.ts and discard-in-flight.test.ts.)*
- [x] T135 [MEDIUM] Write failing tests, then show the "reminders are off" banner on the main (Record) screen with an action to turn notifications on (request permission or open app settings), in app/src/screens/JournalFlow.tsx, app/src/screens/Pending.tsx and app/src/main.tsx per FR-034, Edge Cases "notifications turned off" (partial) *(Done 2026-12-12: a `ReminderStatus` notice (app/src/notifications/ReminderStatus.tsx) shows "Reminders are off, so the notices about waiting entries cannot reach you outside the app" with **Turn on reminders** on every screen except Settings; the button asks for permission and, if Android will not ask again, opens the app's settings page. The keeper reports the status (`onStatus`); the Journal screen's own banner was removed so it is not shown twice.)*
- [x] T136 [MEDIUM] Write failing tests, then check the Google connection when the app opens, so a grant revoked in Google shows as revoked before the owner records and approves; set `EXPIRED` where it applies or remove it from the enum, in server/src/http/routes/me.ts and server/src/auth/google-connection.ts per FR-007, US2/AC4 (partial) *(Done 2026-12-12: `/api/me` asks Google whether the grant still stands (`connection.verify()`, at most once every five minutes; a network failure leaves the status alone), so a withdrawn grant shows as REVOKED when the app opens. Google reports expired and revoked grants the same way, so `EXPIRED` stays unused in the contract (comment in google-connection.ts).)*
- [x] T137 [MEDIUM] Write a failing test (manifest update throws), then make "I've reviewed this" atomic with the manifest update, so a failure leaves the flag set and retryable, in server/src/http/routes/flags.ts and server/src/journal/revision-trust.ts per FR-041, FR-031 (partial) *(Done 2026-12-12: the acknowledgement now records the trusted revision in the manifest first, under the shared journal lock, and clears the flag only afterwards (`trust.observed` peeks, `trust.acknowledge` clears); a failed manifest write leaves the flag set and the same tap works again.)*
- [x] T138 [MEDIUM] Write a failing test with a non-revision 400 from Docs, then map only a stale-revision error to `RevisionConflict`, so a malformed batch is not retried three times and reported as `RETRIES_EXHAUSTED`, in server/src/google/docs-store.ts and server/test/contract/docs-store.test.ts per FR-027 (partial) *(Done 2026-12-12: rather than guess from Google's error body (its docs say only "400"), `saveEntry` re-reads after a refused write and compares revisions: unchanged means a bad request (`UNKNOWN`, not retried), changed means a real conflict and a re-plan. Tests now change the document for real, including a test that the entry lands after what the other writer added.)*
- [x] T139 [MEDIUM] Write failing fixtures and tests for a newest marker that is not first in document order (for example Dec 8 above Dec 10 with today Dec 9), then decide "newest" by date, or stop with `STRUCTURE_AMBIGUOUS`, in server/src/journal/structure.ts per FR-026 (partial) *(Done 2026-12-12: `assertSafeToInsert` takes the newest marker as the latest date wherever it sits: a newer day below the first marker, or the newest date twice, now stops with `STRUCTURE_AMBIGUOUS`; deeper disorder older than today is still ignored.)*
- [x] T140 [MEDIUM] Write failing tests, then bring manifest validation in line with contracts/manifest.schema.json and data-model.md: valid IANA `timezone` (a bad value currently makes approve return 500), unique `dateLocales`, `activeDocumentId` among the listed documents, unique document IDs and year/month, offset date-times, a test that compares the zod schema with the JSON schema, and use or drop `dateLocales`, in server/src/journal/manifest.ts and server/test/unit/journal/manifest.test.ts per FR-029, FR-031 (partial) *(Done 2026-12-12: the manifest schema now rejects a timezone that is not an IANA zone, repeated locales, repeated years, months or document ids, an active document that is not listed, and accepts offset date-times; a test compares it with contracts/manifest.schema.json (properties, enums, ranges, closed objects). `dateLocales` is validated and kept but still not read: all three locales are recognised (comment in manifest.ts).)*
- [x] T141 [MEDIUM] Write failing tests, then make manifest reconciliation verify the active document by a successful read, reconcile a manifest that parses but points at a deleted or trashed document (a 404 must not say "reconnect Google"), and assert the active pointer in the interrupted-update and read-back-mismatch cases, in server/src/journal/manifest-reconcile.ts, server/src/journal/bootstrap.ts and server/src/google/docs-store.ts per FR-031, data-model.md (partial) *(Done 2026-12-12: a rebuilt manifest points only at the newest document that could be read (none if none can); a manifest-listed document that is gone from its folder now stops the save with `STRUCTURE_AMBIGUOUS` ("needs a look") instead of "reconnect Google", while a listed but unreadable one stays `PERMISSION_DENIED`; the interrupted-update test now asserts the active pointer. It does not silently create a replacement month document.)*
- [x] T142 [MEDIUM] Write failing tests, then stop silently trusting documents with no trusted revision: after a manifest rebuild, and for a document found by name in `resolveTarget`, treat the first revision as unverified per FR-041, and make `trust` a required dependency of `saveEntry` and `createPipeline` so the check cannot be skipped, in server/src/journal/save.ts, server/src/journal/target.ts, server/src/journal/manifest-reconcile.ts and server/src/pending/pipeline.ts per FR-040, FR-041 (partial) *(Done 2026-12-12: `check` now treats a never-trusted revision like a changed one (Google is asked who changed it last); a month document found by name is recorded as unverified instead of trusted; `trust` is required by `saveEntry` and `createPipeline`. data-model.md's trust rule is updated.)*
- [x] T143 [MEDIUM] Write failing tests, then list recordings still queued for upload as individual Journal rows with playback and a confirmed discard, count them in the attention indicator, and retry the upload more than at start-up. Also keep a recording that was stopped but not yet submitted (from T133): write it to storage at stop, in its own folder that start-up does not upload, and list it as "not yet submitted" with Submit and Discard, in app/src/screens/Pending.tsx, app/src/App.tsx, app/src/capture/local-audio.ts and app/src/main.tsx per FR-012a, FR-038, FR-039 (partial) *(Done 2026-12-12: a recording is written to its own `held-audio/` folder the moment it stops (never uploaded on its own; `holdLocal`/`listHeld`), the Journal tab lists every recording on the phone as its own row (`OnPhone`: "Not yet submitted" or "Waiting to upload", Play, Submit for transcription or Upload again, Discard with confirmation) and the old all-or-nothing "Upload N recordings" button is gone, a tracker counts them into the attention badge and retries the upload queue at every return to the front, not only at start-up. Tests for each layer.)*
- [x] T144 [MEDIUM] Write a failing test, then show "nothing was heard" with discard or re-record as the next action on the Record screen when a submitted recording ends as `EMPTY_TRANSCRIPT`, in app/src/screens/JournalFlow.tsx per spec Edge Cases "empty transcription" (partial) *(Done 2026-12-12: a silent recording now ends in a "Nothing was heard" state with **Discard and record again** (discards on the server and the phone, refreshes reminders); any other stop shows the plain failure message, and the stale "retry it from Pending" now says Journal.)*
- [x] T145 [MEDIUM] Write failing tests, then leave the processing and saving screens with a retry or Journal action when polling fails on a network error, instead of an endless spinner, in app/src/screens/JournalFlow.tsx per Constitution IX, FR-046 (partial) *(Done 2026-12-12: a failed check while processing or saving moves to a "Waiting for the connection" state with **Try again** (re-polls; saving does not approve twice); no endless spinner.)*
- [x] T146 [MEDIUM] Write a failing test, then give the `<summary>` elements of the transcript fold and the Privacy list a 48 px minimum height and fix the wrong "≥ 44 px" comment, in app/src/ui/app.css and app/test/ui/components.test.tsx per FR-048 (partial) *(Done 2026-12-12: the transcript fold and the Privacy rows have `min-height: 48px`; test in phone-fit.test.ts.)*
- [x] T147 [MEDIUM] Write a failing test, then offer "Disconnect Google" in every state where a connection record exists (expired or revoked too), in app/src/screens/SignIn.tsx per FR-004, US2 intro "disconnect at any time" (partial) *(Done 2026-12-12: Disconnect Google is offered in every state except NOT_CONNECTED (revoked and expired grants keep stored credentials).)*
- [x] T148 [MEDIUM] Owner decided 2026-12-12: keep the refusal fallback (ADR 0001 D5, spec FR-045). Write a failing privacy test, then say on the Anthropic composition entry that if the model declines a request the same transcription may be re-run once on a second Claude model, never a Covered Model, and extend the forbidden-claims check so it still makes no retention promise, in server/src/http/routes/privacy.ts and server/test/integration/privacy.test.ts. Leave the composer's pinned fallback list as it is per FR-016, FR-045 (unrequested) *(Done 2026-12-12: the Anthropic entry on the Privacy screen now says a declined request may be re-run once on a second Claude model with the same text, that the same unconfirmed terms apply to it, and the forbidden-claims check still passes. The pinned fallback list is unchanged.)*
- [x] T149 [MEDIUM] Owner decided 2026-12-12: keep the Google badge; shorten the splash (spec FR-008, FR-047). Write failing tests, then set `SPLASH_MIN_MS` to 800 and `SPLASH_MAX_MS` to 2000, correct the splash comment that cites a Thadeus 2.5 s timing in CLAUDE.md §9 (CLAUDE.md has no such text), delete the dead `.cl-strip` CSS and update the splash line in docs/testing.md, in app/src/ui/Splash.tsx, app/test/ui/splash.test.tsx, app/src/ui/app.css per FR-008, FR-047 (unrequested) *(Done 2026-12-12: splash now 0.8 s to 2 s (FR-008), its comment no longer cites a Thadeus timing that CLAUDE.md does not contain, the dead `.cl-strip` CSS is gone (test), and docs/testing.md notes the change. The header badge stays (FR-047).)*

### LOW

- [x] T150 [LOW] Write a failing test, then keep the upload's `Content-Type` with the item and pass it to the transcriber (or reject unsupported types), so an mp4 upload is not sent as `audio/webm`, in server/src/pending/pipeline.ts, server/src/http/routes/items.ts and server/src/pending/store.ts per FR-013, contracts/provider-ports.md (partial) *(Done 2026-12-12: the type is read from the audio's first bytes (`audio-type.ts`: MP4 `ftyp` or WebM) and passed to the transcriber instead of a hard-coded `audio/webm`; no database change. The app records WebM, so MP4 is unreachable from it today.)*
- [x] T151 [LOW] Write a failing test with a level meter that throws mid-recording, then guard the level reads and sampling so only the waveform stops, in app/src/capture/recorder.ts and app/src/screens/JournalFlow.tsx per FR-009a (partial) *(Done 2026-12-12: `recorder.level()` and the meter's `close()` are guarded, so a meter that fails mid-recording stops only the waveform.)*
- [x] T152 [LOW] Write failing tests, then also treat a microphone track ending or muting and a MediaRecorder error as an interruption, or record the limitation in docs/testing.md, in app/src/capture/recorder.ts per FR-010 (partial) *(Done 2026-12-12: a microphone track that ends (call, another app) or a MediaRecorder error now counts as an interruption (one report, partial audio discarded), through the same path as backgrounding; `mute` is deliberately not treated as one because it is often momentary.)*
- [x] T153 [LOW] Write failing config tests, then require `PENDING_GRACE_DAYS` to be at least 1 and reject an empty value (0 makes deletion coincide with the day-30 notice), in server/src/config.ts per FR-034 (partial) *(Done 2026-12-12: `PENDING_GRACE_DAYS` must be at least 1 and an empty value is refused.)*
- [x] T154 [LOW] Write a failing test, then wait at least the provider's `Retry-After` before an automatic retry, in server/src/pending/failures.ts and server/src/pending/retry-policy.ts per FR-035 (partial) *(Done 2026-12-12: `afterFailure` waits the longer of the backoff and the provider's `Retry-After`, and the pipeline passes it through.)*
- [x] T155 [LOW] Write a failing test with a failing blob write, then create the pending row and its audio together, or let a repeat upload supply missing audio, so a retry after a 5xx is not left with no audio, in server/src/pending/pipeline.ts and server/src/pending/blobs.ts per FR-032, FR-012 (partial) *(Done 2026-12-12: a failed audio write now removes the new entry so the app's retry of the same id starts clean, and a repeat upload fills in the audio of an entry an earlier attempt left without it (`pending.remove`).)*
- [x] T156 [LOW] Write failing tests, then sweep blobs left on terminal items at start-up or in `tick()`, and delete the files when tombstones are purged, in server/src/pending/pipeline.ts and server/src/pending/store.ts per FR-037 (partial) *(Done 2026-12-12: `blobs.sweep()` runs at the start of every scheduler tick: it removes material the item's stage no longer needs (or that has no item) and ciphertext files no record points at, before tombstones are purged.)*
- [x] T157 [LOW] Owner decided 2026-12-12: drop the `email` scope (ADR 0001 D4 amended, spec FR-005). Write failing tests, then ask Google for `openid profile` at sign-in and `openid drive.file` for the Drive grant (`openid` stays so the grant's `sub` is matched to the owner), and update `REQUIRED_SCOPES`, `SIGNIN_SCOPES`, `hasExactScopes`, the scope aliases for `profile` and the scope tests, in server/src/auth/google-connection.ts, server/src/http/routes/auth.ts, server/src/google/oauth-client.ts and server/test/. Check it against real Google on the tablet (exact-scope handling failed there before, T122) and reconnect Google once per FR-005 (unrequested) *(Done 2026-12-12: sign-in asks `openid profile` and the Drive grant `openid drive.file`; the exact-scope check, the long-name alias for `profile`, the Privacy text and tests are updated. **Not yet checked against real Google:** after redeploying, reconnect Google once from Settings on the phone and confirm it connects (exact-scope handling failed against real Google before, T122).)*
- [x] T158 [LOW] Owner decided 2026-12-12: keep pausing writes when Google does not say who changed a document; spec FR-041 and US5 now say so. The remaining work is the missing test: make the fake store able to report an unknown modifier (`modifiedByOwner: null`), then test end to end that the document is flagged with the "Google did not say who made the change" wording, writes pause, and "I've reviewed this" resumes them, in server/src/google/fake-store.ts, server/test/integration/us5-flags.test.ts and app/test/screens/flags.test.tsx per FR-041 (contradicts) *(Done 2026-12-12: FR-041, US5 and data-model.md already said so; the fake store can now report an unknown modifier (`simulateEditByUnknown`) and an end-to-end test covers pause, the `null` flag and resume (the app test for the wording already existed).)*
- [x] T159 [LOW] Write a failing test, then log a content-free warning when the configured timezone differs from the manifest's, in server/src/journal/target.ts and server/test/unit/journal/target.test.ts per data-model.md `Owner.timezone` (missing) *(Done 2026-12-12: the pipeline logs `{event:'warning', code:'TIMEZONE_DIFFERS'}` (no values) when the manifest's zone differs from config, and the manifest's zone decides the date.)*
- [x] T160 [LOW] Add the server tests the assessment found missing: a document changed between read and write is re-planned against the new content (FR-027); approve on 31 December, fail the save, retry in January, entry stays in December (FR-022); a chip test whose `displayText` differs from its timestamp (FR-025); a sign-in log-leak test with `code=` and `state=` in the query (FR-003, FR-043); a route-level test of the audio upload at 25 MiB and 25 MiB + 1 (FR-012), in server/test/ per the cited requirements (partial) *(Done 2026-12-12: added: the re-plan after another writer's change (in save-conflict.test.ts, T138), approve on 31 December and retry in January stays in December (month-boundary.test.ts), a chip whose displayed text disagrees with its value (date-markers.test.ts), a sign-in log-leak test for the code, state, exchange code and session token (us2-signin.test.ts), the 25 MiB and 25 MiB + 1 upload limit through the real route (audio-limit.test.ts), and the unknown-modifier flow (T158). All passed on first run: the code was already right.)*
- [x] T161 [LOW] Add the app tests the assessment found missing: "Saving" is shown while the stage is `AWAITING_SAVE` (US1/AC10), and axe runs on the recording, stopped, processing and review states including the transcript fold (SC-008), in app/test/screens/record-review.test.tsx and app/test/ui/screens-a11y.test.tsx per US1/AC10, SC-008 (partial) *(Done 2026-12-12: app/test/ui/flow-states-a11y.test.tsx runs axe on recording, stopped, processing, review (folded and opened), the discard confirmation, saving, silent and offline, and asserts the status says "Saving" and not "Saved" while the stage is AWAITING_SAVE. All passed on first run. "Fits one phone screen" is not testable without layout and was checked on the phone instead (docs/testing.md).)*
- [x] T162 [LOW] Narrow the coverage exclusion of `app/src/main.tsx` (now about 150 lines of logic, not only mounting) and fix its comment, move testable logic out of it, and add a manifest test for the verified App Link intent filter (`autoVerify`, https, `/app/oauth-return`), in app/vitest.config.ts, app/src/main.tsx and app/test/android/manifest.test.ts per Constitution II, T067 (partial) *(Done 2026-12-12: the App Link listener, the "turn on reminders" action and the Journal tab's composition moved out of `main.tsx` into tested modules (listen-app-link.ts, turn-on.ts, JournalScreen.tsx, with tests); `main.tsx` (156 lines) only builds the real Capacitor and browser dependencies, and the exclusion comment says so. A manifest test now asserts the verified App Link filter (https, `${appLinkHost}`, only /app/oauth-return).)*
- [x] T163 [LOW] Fix documentation that no longer matches the code: add `PENDING_GRACE_DAYS` to deploy/server.env.example; complete the variable table in docs/testing.md (`OWNER_GOOGLE_SUB`, `BLOB_KEY`, `OWNER_TIMEZONE`, `DATA_DIR`, `ANDROID_CERT_SHA256`) and drop its stale "`JOURNAL_STORE=google` is refused until T091" note; correct the Caddyfile comment (audio limit 25 MiB, not 26); update contracts/provider-ports.md (`applyInsert` signature, `ProviderError` kinds, `InsertPlan` shape, lookup by name), plan.md and ADR D1 (raw `fetch` instead of `googleapis`, an allow-list logger instead of pino redaction, `tsx` at run time); the minimum API level is settled at 24 (ADR D1, plan.md, quickstart.md) per FR-045, plan.md, Constitution "Documentation is updated" (partial) *(Done 2026-12-12: added `PENDING_GRACE_DAYS` to deploy/server.env.example; the variable table in docs/testing.md now lists `OWNER_GOOGLE_SUB`, `BLOB_KEY`, `OWNER_TIMEZONE`, `DATA_DIR` and `ANDROID_CERT_SHA256` and no longer says `JOURNAL_STORE=google` is refused; the Caddyfile comment gives the real limits (25 MiB audio); contracts/provider-ports.md has the real `applyInsert` signature, the error kinds, the `InsertPlan` shape including `afterText`, the lookup-by-name note and how a stale revision is told from a bad request; plan.md and ADR D1 describe direct `fetch` calls to Google, the allow-list logger and `tsx`. The minimum API level was settled earlier (24).)*
- [x] T164 [LOW] *(owner decision)* Android 16 ignores the portrait lock on screens of at least 600 dp for apps that target API 36, and the documented opt-out does not restore it, so a tablet on Android 16 can rotate into a layout nobody has designed or checked. Decide between a portrait-width column centred in landscape (cap `.cl-shell` width and keep the rail), or accepting the rotated layout; then write the failing tests and do it, and check on a tablet or emulator, in app/src/ui/app.css and app/test/ui/phone-fit.test.ts per FR-048 (missing) *(Done 2026-12-12 on the owner's go-ahead: in landscape on a screen of 600 px or more, `.cl-shell` is a 480 px column centred on the screen (app.css, pinned in phone-fit.test.ts). Looked at in headless Chrome at 1280×800 and 1920×1200, because the owner's tablets (Android 15) honour the portrait lock and cannot be rotated; not seen on a real Android 16 tablet.)*

## Phase: Saved means found (2026-12-13, after an owner report)

The owner added an entry for a day that already had one (a date in March 2026), the app said it was saved, and the text could not be found in any document. The cause is **not found**: the save path, run against the fake store and against Google's real response recorded in T092, puts the entry under the right day. What was missing is that a save was reported on Google's "done" alone, with no look at the document afterwards (FR-028 asks for confirmation).

- [x] T165 Tests first, then `server/src/journal/verify-entry.ts`: after a write, read the document back and check that the operation's named range exists, that the text in it is what was approved (whitespace ignored), and that the closest heading above it is the day it was saved for; the answer is a reason code, never any text. The check is run against Google's real recorded response too (`server/test/contract/docs-store.test.ts`).
- [x] T166 Tests first, then `saveEntry`: read again after the write and before the manifest is updated, and also check an entry that an earlier attempt landed (reconciliation). A failed check is `SaveNotConfirmed`, classified as `STRUCTURE_AMBIGUOUS` so no new failure kind is added to databases that already hold the old list; the entry stays pending with "review the document", the log gets `SAVE_NOT_CONFIRMED_<reason>`, and a retry writes it once. The fake store gained `docs:drops-write` and `docs:wrong-day` faults and reports where each entry's named range is.
- [x] T167 Tests first, then `ItemStatus.savedUnder` (the day and the month's document link, only once saved) and, in the app, "Saved under Sunday 29 March 2026" with an "Open the document" button; an older server that does not say shows just "Saved to your journal". A save that is not confirmed now says why (the failure message) and that the entry is kept.
- [x] T168 (DONE 2026-12-13 on the owner's report, not inspected by me: with the updated server and app, an entry for a past date worked on the phone and on the tablet) After the owner updates the server and the app: add an entry to a day that already has one, and see that either "Saved under <that day>" with the entry in the document, or a message saying it could not be confirmed.

## Phase: Convergence (2026-12-13)

Assessed again against the spec, plan and tasks (a read-only audit, each finding checked against the code). Notes on tasks above that are left as written because this file is append-only: T022 and T024 name `server/src/http/guard.ts` and `server/src/http/errors.ts`, which do not exist (the owner-only guard is in `http/app.ts` and `HttpError` is in `server/src/errors.ts`); T005 says Capacitor 7 and the project uses Capacitor 8 (plan.md and the device guide say so).

- [x] T169 **HIGH.** Tests first, then `Pending.tsx`: an entry whose action is `REVIEW_DOCUMENT` (the entry could not be confirmed in the document, or the structure is unclear) gets a Retry button beside Discard. Before, only Discard was offered, while the messages told the owner to retry from Journal; the server accepts the retry. `REVIEW_CHANGE` keeps its own flow and gets no Retry (FR-033, FR-035, US3/AC4).
- [x] T170 FR-028 amended in `spec.md` (read-back, `savedUnder`), the `GET /items/{id}` contract and the failure table in `data-model.md` say what the code does: the reason code is only in the log, and the owner sees a fixed sentence (`STRUCTURE_AMBIGUOUS`, no new kind).
- [x] T171 FR-010a added for the screen staying on during a recording (US-0607), and a sentence in FR-046 for the read that is tried again twice; both were built without a line in this spec.
- [x] T172 SC-007 says it is **not verified** (the real model's output has not been reviewed; US-0006 is planned). Offered as a decision for the owner whether to run `compose-eval.ts --real`.
- [x] T173 `SettingsTranscription`: "Transcribing on this device is not available on this device." now reads "Transcribing here is not available.", pinned by the test (FR-046).
- [x] T174 Documents brought in line with the code: spec Status, "phone" in FR-009a, FR-012 and FR-012a, back-pointers in FR-013 and FR-022 to specs 007 and 009, `quickstart.md` (the commands work; the fake store starts empty), `plan.md` (allow-list logger, D4 accepted, tasks exist), `docs/testing.md` (the fault names, `--real`), `CHANGELOG.md` (one Added list), the epic-06 status line, the device guide's heading.

