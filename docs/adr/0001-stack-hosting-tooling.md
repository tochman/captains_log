# ADR 0001: Core stack, hosting and tooling

- **Status**: ACCEPTED. D1, D3 and D4 were accepted by the owner on 2026-12-11. The owner chose the D2 host and the D5 providers later that day. D5 is accepted for the vendors only: production use waits for the account checks listed under D5 (EPIC-00 US-0001, US-0002, US-0003; EPIC-05 US-0505).
- **Date**: 2026-12-11
- **Context**: [spec 001](../../specs/001-mvp-journaling-flow/spec.md), [plan](../../specs/001-mvp-journaling-flow/plan.md), [research](../../specs/001-mvp-journaling-flow/research.md)

Each decision can be accepted or rejected on its own. D1, D3 and D4 block implementation (tasks.md T002 onwards). D2 and D5 block only deployment (T105) and real providers (T104).

## D1. Core stack (US-0001)

**Proposal**: TypeScript everywhere, in npm workspaces `shared/`, `server/` and `app/`.

- **App**: Capacitor Android shell (proposed as 7; the project runs on **Capacitor 8**, because Capacitor 9's CLI requires Node 24) + Vite + React 19. Audio is recorded with the browser's `MediaRecorder`, and OAuth runs through Custom Tabs (`@capacitor/browser`). Reminders use `@capacitor/local-notifications`. Session cookies are kept in the native store via CapacitorHttp.
- **Server**: Node.js 22 LTS + Fastify 5. Validation uses zod; Google Drive and Docs are called directly with `fetch` (no `googleapis` package, 2026-12-12 note: fewer dependencies). The container runs the TypeScript sources with `tsx`, with no build step. Encryption at rest uses `node:crypto` AES-256-GCM. Operational state is one `better-sqlite3` file.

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

**Minimum Android version** (owner, 2026-12-12): API 24 (Android 7.0), the Capacitor 8 template default and the floor of current AndroidX and Google Play services. Google's October 2026 data puts API 24 at 99.4% of devices and API 26 at 99.0%. It builds for API 24, but the app has only been run on Android 15 and 16.

**Open questions**: whether Capacitor's cookie handling meets FR-003 in practice (research.md §R2, verify in the first US2 task).

## D2. Hosting (US-0002)

**Decision** (owner, 2026-12-11): **a small Hetzner Cloud VM in an EU location (Helsinki or Falkenstein)**. It runs Docker Compose with two containers: the server, and Caddy for automatic HTTPS. Pending data lives on a separate Hetzner Volume. The configuration is in [`deploy/`](../../deploy/README.md) (T105).

**Rejected**:
- **Fly.io (`arn`)**: managed TLS, secrets and snapshots, but the owner preferred full control of one VM.
- **Serverless (Cloud Run, Lambda)**: no local disk, so it would need a managed database plus object storage.
- **Home server**: no managed TLS or backups, and depends on uptime at home.

**Consequences**:
- There is no platform secret store. Secrets live in a root-owned `0600` env file on the VM's root disk.
- Pending audio and text are encrypted with `BLOB_KEY` and stored on the Volume, so a Volume snapshot alone cannot be read without the key.
- The owner patches the OS, firewalls the VM and decides on backups (deploy/README.md § Owner decisions).

**Still open for the owner**:
- Hetzner Backups or Volume snapshots, and their retention. Pending items may sit in snapshots for up to 37 days plus the snapshot retention.
- Monthly cost.
- The backup destination for the weekly text export (US-0306), which this ADR does not decide.

## D3. Development and test tooling (US-0003)

**Proposal**: Vitest + `@vitest/coverage-v8` in every workspace, with thresholds of 85% for statements, branches, functions and lines. Testing Library + jsdom + vitest-axe for the UI; Fastify `inject()` for HTTP. In-memory fakes cover Google, transcription and the language model. Synthetic Docs fixtures copy the shape of the owner's journal, never its content. Android-only behaviour gets a manual emulator checklist. ESLint + Prettier.

**Alternatives**: Jest (no existing usage; Vitest fits Vite, per CLAUDE.md §5); Playwright or an automated emulator suite (deferred until regressions appear in device-only behaviour).

**Coverage exclusions**: `app/android/**` (generated) and `server/src/main.ts` (wiring only), each justified in the config.

## D4. Google OAuth scopes

**Proposal**: `openid email` for owner sign-in (plus `profile` since 2026-12-11, for the owner's display name in the header; the name is kept only with the session), and `drive.file` for the journal, granted separately (incremental authorization). All journal folders and documents are created by the app, so `drive.file` covers them. The existing journal document stays an untouched archive and needs no access.

**Amended 2026-12-12 (owner)**: `email` is dropped, because nothing reads it and scopes must be the minimum (FR-005). Sign-in asks `openid profile`. The Drive grant asks `openid drive.file`; `openid` stays so the grant's `sub` can be matched to the owner. The owner reconnects Google once after the change, and it is checked against real Google because exact-scope handling has failed there before (T122).

**Alternatives**: `documents` (sensitive; grants every Doc in the account); `drive` (restricted; needs a yearly security assessment, and refresh tokens in Testing mode expire after 7 days).

**Consequence**: a document the owner creates by hand inside the Captain's Log folder is invisible to the app. If a later feature (e.g. find in the archive, EPIC-04) needs the archive, it adds a one-time Google Picker grant at that point.

## D5. Transcription and language-model providers (US-0505)

**Decision** (owner, 2026-12-11): **OpenAI** for transcription and **Anthropic Claude** for composition. Both sit behind the provider ports (`server/src/providers/openai/`, `server/src/providers/anthropic/`), so either can be replaced later.
- Transcription defaults to the `gpt-transcribe` model; Composition defaults to `claude-opus-5-5`. Both can be changed with `TRANSCRIBE_MODEL` / `COMPOSE_MODEL`.
- Anthropic's Covered Models (Fable, Mythos) are refused by configuration, because they require 30-day retention.
- **Refusal fallback** (owner, 2026-12-12: keep): if the composition model's safety classifier declines a request, the API re-runs the same request once on a second model that the adapter names explicitly (`claude-opus-5-5` → `claude-opus-4-8`, `claude-sonnet-5-5` → `claude-sonnet-5`), using the `server-side-fallback-2026-07-01` beta. It never fires on rate limits or errors, never uses Anthropic's own "default" routing, and neither target is a Covered Model. The second model receives the same transcription and instructions and nothing else. Without it a declined entry stays stuck, because a retry meets the same refusal. Retention for the second model is the same open question as for the first (table below). The privacy screen says so.
- The rejected alternative was Google Cloud Speech-to-Text (EU): stronger on data location, but its Swedish quality is unassessed.

**Provider assessment** (official pages read on 2026-12-11; recheck before production):

| Topic | OpenAI (`/v1/audio/transcriptions`) | Anthropic (`/v1/messages`) |
|---|---|---|
| Training on API data | Not by default ([your-data](https://developers.openai.com/api/docs/guides/your-data)) | Not by default for commercial products ([privacy center](https://privacy.claude.com/en/articles/7996868)) |
| Default retention | Abuse-monitoring logs up to 30 days | **Sources disagree**: the privacy center says inputs/outputs are deleted within 30 days ([7996866](https://privacy.claude.com/en/articles/7996866)); the API docs say content is not retained by default except Covered Models ([api-and-data-retention](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention)) |
| Zero data retention | Endpoint listed as ZDR-eligible; needs prior approval from OpenAI | Available by agreement with Anthropic sales, per organization |
| Flagged content | Longer retention where law or harm prevention requires | Kept up to 2 years (scores up to 7 years), even with ZDR |
| EU location | EU data residency (`eu.api.openai.com`) for a project created in the Europe region, once eligibility is granted; account metadata not covered | **No EU option**: `inference_geo` is `global` or `us`, storage is in the US. This is a third-country transfer under the DPA and SCCs |
| DPA / subprocessors | [DPA](https://openai.com/policies/data-processing-addendum/), [subprocessors](https://openai.com/policies/sub-processor-list/) | [legal](https://www.anthropic.com/legal), [subprocessors](https://trust.anthropic.com/subprocessors) |

**Before production, in the owner's own accounts** (none of this is verified yet, and the privacy page makes no retention promise until it is):
1. OpenAI: apply for ZDR and EU data residency. Create a Europe-region project and use its key with `OPENAI_BASE_URL=https://eu.api.openai.com/v1`.
2. Anthropic: decide whether to request ZDR. Get the default retention for `/v1/messages` confirmed in writing. Set the workspace's inference geography deliberately. Accept the US transfer, or choose another composer.
3. Accept both DPAs and record the subprocessor lists with dates.
4. Run `server/test/eval/compose-eval.ts --real` on the synthetic set and read every output (SC-007). Try `gpt-transcribe` on real phone recordings (webm/opus, Swedish) before trusting it.
5. Plan for OpenAI shutting down `whisper-1` and the `gpt-4o-*-transcribe` models on 2027-02-26.

## Acceptance

| Decision | Accepted? | Date | Notes |
|---|---|---|---|
| D1 Stack | ☑ | 2026-12-11 | Accepted by owner |
| D2 Hosting | ☑ | 2026-12-11 | Owner chose Hetzner VM + Caddy |
| D3 Tooling | ☑ | 2026-12-11 | Accepted by owner |
| D4 OAuth scopes | ☑ | 2026-12-11 | Accepted by owner; `email` dropped 2026-12-12 |
| D5 Providers | ☑ (vendors) | 2026-12-11 | Owner chose OpenAI + Anthropic; production waits for the account checks under D5; refusal fallback kept 2026-12-12 |
