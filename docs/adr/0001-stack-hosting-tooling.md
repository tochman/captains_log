# ADR 0001: Core stack, hosting and tooling

- **Status**: PARTIALLY ACCEPTED. D1, D3 and D4 were accepted by the owner on 2026-12-11. D2 and D5 remain PROPOSED (EPIC-00 US-0001, US-0002, US-0003).
- **Date**: 2026-12-11
- **Context**: [spec 001](../../specs/001-mvp-journaling-flow/spec.md), [plan](../../specs/001-mvp-journaling-flow/plan.md), [research](../../specs/001-mvp-journaling-flow/research.md)

Each decision can be accepted or rejected on its own. D1, D3 and D4 block implementation (tasks.md T002 onwards). D2 and D5 block only deployment (T105) and real providers (T104).

## D1. Core stack (US-0001)

**Proposal**: TypeScript everywhere, in npm workspaces `shared/`, `server/` and `app/`.

- **App**: Capacitor Android shell (proposed as 7; the project runs on **Capacitor 8**, because Capacitor 9's CLI requires Node 24) + Vite + React 19. Audio is recorded with the browser's `MediaRecorder`, and OAuth runs through Custom Tabs (`@capacitor/browser`). Reminders use `@capacitor/local-notifications`. Session cookies are kept in the native store via CapacitorHttp.
- **Server**: Node.js 22 LTS + Fastify 5. Validation uses zod; Google access uses `googleapis`. Encryption at rest uses `node:crypto` AES-256-GCM. Operational state is one `better-sqlite3` file.

**Alternatives considered**:

| Option | Why not chosen |
|---|---|
| Native Kotlin app | Best device integration, but no web reuse, a second language, and slower iteration on the LCARS UI |
| Flutter | Strong cross-platform toolkit, but Dart and a custom rendering layer make it harder to reuse the Thadeus web design language |
| React Native | Closer to native than Capacitor, but more native build complexity for a one-screen-heavy app |
| Svelte or vanilla TS instead of React | Smaller, but React has the broadest testing and accessibility tooling (Testing Library, vitest-axe) |
| Python/FastAPI server | Fine technically, but a second language beside the TypeScript client; no shared API schemas |
| Postgres or a managed DB | Unnecessary infrastructure for one owner (constitution VIII). SQLite holds operational state only, never journal content |

**Consequences**: one language, with shared validation on both ends of the API. The WebView limits low-level audio control, which is acceptable for dictation. Android lifecycle edge cases (backgrounding mid-recording) need manual emulator checks.

**Open questions**: minimum Android version (proposed API 26 / Android 8.0); whether Capacitor's cookie handling meets FR-003 in practice (research.md §R2, verify in the first US2 task).

## D2. Hosting (US-0002)

**Proposal**: a single container with a persistent encrypted volume in an EU region, either Fly.io (`arn`, Stockholm) or a small Hetzner VM (Helsinki/Falkenstein) with Caddy for HTTPS. Secrets come from the platform secret store, and volume snapshots provide durability.

**Alternatives**: serverless (Cloud Run, Lambda) needs a managed database plus object storage for pending items, which is more infrastructure. A home server has no managed TLS or backups and depends on uptime at home.

**For the owner to review before acceptance**: monthly cost; data location (EU); who can access volume snapshots; snapshot retention (pending audio and text may be in snapshots for up to 37 days plus snapshot retention).

**Open questions**: backup destination and retention for the weekly text export (US-0306) are **not** decided by this ADR.

## D3. Development and test tooling (US-0003)

**Proposal**: Vitest + `@vitest/coverage-v8` in every workspace, with thresholds of 85% for statements, branches, functions and lines. Testing Library + jsdom + vitest-axe for the UI; Fastify `inject()` for HTTP. In-memory fakes cover Google, transcription and the language model. Synthetic Docs fixtures copy the shape of the owner's journal, never its content. Android-only behaviour gets a manual emulator checklist. ESLint + Prettier.

**Alternatives**: Jest (no existing usage; Vitest fits Vite, per CLAUDE.md §5); Playwright or an automated emulator suite (deferred until regressions appear in device-only behaviour).

**Coverage exclusions**: `app/android/**` (generated) and `server/src/main.ts` (wiring only), each justified in the config.

## D4. Google OAuth scopes

**Proposal**: `openid email` for owner sign-in, and `drive.file` for the journal, granted separately (incremental authorization). All journal folders and documents are created by the app, so `drive.file` covers them. The existing journal document stays an untouched archive and needs no access.

**Alternatives**: `documents` (sensitive; grants every Doc in the account); `drive` (restricted; needs a yearly security assessment, and refresh tokens in Testing mode expire after 7 days).

**Consequence**: a document the owner creates by hand inside the Captain's Log folder is invisible to the app. If a later feature (e.g. find in the archive, EPIC-04) needs the archive, it adds a one-time Google Picker grant at that point.

## D5. Transcription and language-model providers (US-0505)

**Not proposed yet.** The shortlist is in research.md §R6:

- Transcription: OpenAI transcription models; Google Cloud Speech-to-Text (EU); later, a self-hosted Swedish Whisper (KB-Whisper).
- Composition: an Anthropic Claude Haiku- or Sonnet-class model, or an equivalent.

Each must be assessed for Swedish quality, no-training settings, retention and zero-data-retention eligibility, abuse-monitoring logs, EU data location and subprocessors before acceptance. No retention claims are made until verified.

## Acceptance

| Decision | Accepted? | Date | Notes |
|---|---|---|---|
| D1 Stack | ☑ | 2026-12-11 | Accepted by owner |
| D2 Hosting | ☐ | | Deferred by owner; blocks T105 only |
| D3 Tooling | ☑ | 2026-12-11 | Accepted by owner |
| D4 OAuth scopes | ☑ | 2026-12-11 | Accepted by owner |
| D5 Providers | ☐ | | Deferred by owner; blocks T104 only |
