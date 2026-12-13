# Implementation Plan: MVP Core Journaling Flow

**Branch**: `001-mvp-journaling-flow` | **Date**: 2026-12-11 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/001-mvp-journaling-flow/spec.md`

> **Status of technology choices** (updated 2026-12-11): the stack, tooling and OAuth scopes (D1, D3, D4) are **accepted**. Hosting (D2, Hetzner VM + Caddy) and providers (D5, OpenAI + Anthropic) were chosen later the same day; D5's production use waits for the account checks in the ADR. Originally, everything in *Technical Context* was a **proposal** for EPIC-00 (US-0001 stack, US-0002 hosting, US-0003 tooling). Nothing is accepted until the owner explicitly approves it — see [Decisions awaiting owner acceptance](#decisions-awaiting-owner-acceptance). Reasoning and alternatives are in [research.md](research.md).

## Summary

An Android hybrid app (a web UI in a native shell) records a dictation and uploads it to a small owner-only backend. The backend runs each recording through a durable **pending item** state machine: transcribe → compose → wait for review → approved → save to Google Docs → delete the retained material. Transcription and composition sit behind provider ports. Google Docs access sits behind a journal-store port. Fakes implement every port, so the whole flow can be tested without network access.

Three Google Docs API features make the save step safe:
- **Every write is pinned to a revision.** `requiredRevisionId` rejects any write against a stale view of the document (FR-027).
- **Every entry carries its operation ID.** It goes in an invisible named range, written atomically with the text, so a retry can check whether the entry is already there (FR-036).
- **The insertion point is recalculated each time.** A pure, fixture-tested parser reads the document structure before every write (FR-021…026).

The only server-side state is one SQLite file holding pending items, sessions and flags, plus encrypted blob files for retained audio and text. It is an operational store, not a journal.

## Technical Context

**Language/Version**: TypeScript 5.x on Node.js 22 LTS (server), TypeScript in the WebView (app). *Proposed.*

**Primary Dependencies** (*proposed*):
- App: Capacitor 8 (all `@capacitor/*` packages aligned on 8.x on 2026-12-11: Capacitor 9's CLI needs Node 24 and the existing Android project is the Capacitor 8 template; Android shell; `@capacitor/app` for lifecycle, `@capacitor/filesystem` for app-private storage, built-in CapacitorHttp/CapacitorCookies for HttpOnly session cookies, `@capacitor/browser` for OAuth via Custom Tabs, `@capacitor/local-notifications` for day-23/day-30 reminders). Vite, React 19, browser `MediaRecorder` for audio.
- Server: Fastify 5 (with its built-in pino logger, an allow-list of fields instead of redaction), Drive v3 and Docs v1 called directly with `fetch` (no `googleapis` package), `tsx` to run the TypeScript sources in the container, `zod` for boundary validation, `node:crypto` (AES-256-GCM) for encryption at rest, `better-sqlite3`.
- Providers: adapters for one speech-to-text service and one language model. Candidates are listed in research.md §R6, and selecting them belongs to EPIC-05/US-0505.

**Storage**: Google Docs is the journal, with `captains-log-manifest.json` in the root folder. The server keeps one SQLite file with pending items, sessions, Google connection and document flags, plus encrypted blob files on the same protected volume. It holds no journal record after a save is confirmed.

**Testing**: Vitest + `@vitest/coverage-v8` in both workspaces, with the 85% thresholds for statements, branches, functions and lines enforced in config. The app uses Testing Library + jsdom. The server uses Fastify `inject()` for HTTP and in-memory fakes for Google, STT and the LLM. Synthetic Docs JSON fixtures drive the structure parser. A short manual emulator checklist covers what jsdom can't reach: mic permission, backgrounding, Custom Tabs return. See research.md §R9.

**Target Platform**: Android phones, minimum API 24 (Android 7.0), decided 2026-12-12 (ADR 0001 D1); run so far on Android 15 and 16 only. The server is a Linux container in an EU region.

**Project Type**: Mobile app (hybrid) + web API.

**Performance Goals**: SC-001: a 1-minute dictation reaches the review screen in under 60 s. Most of that budget goes to provider latency. Our own processing overhead should stay under 2 s.

**Constraints**: Online-only; recordings capped at 10 min / 25 MB *(assumption)*. No journal content in logs. Secrets stay server-side. Automatic retries are bounded with backoff (max 6 attempts over about 1 h for transient errors). Retention is 30 days with a day-23 reminder.

**Scale/Scope**: One owner, one device, a handful of entries per day. About 8 screens and 15 API endpoints.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design.*

Gates are from the ratified constitution, `.specify/memory/constitution.md` v1.0.0 (2026-12-11), which is derived from `CLAUDE.md` §3–§10. Column 1 cites the matching CLAUDE.md section.

| Gate (CLAUDE.md) | Pre-research | Post-design | Evidence |
|---|---|---|---|
| §3 TDD (Red–Green–Refactor) | ✅ planned | ✅ | Each task pairs a failing test with its implementation (tasks phase); every port has a fake |
| §4 Coverage ≥85% (4 metrics) | ✅ planned | ✅ | Vitest thresholds in both workspaces; no exclusions except generated Capacitor/Android files (documented) |
| §5 Framework chosen after stack inspection | ✅ | ✅ | No existing code; Vite → Vitest per §5; rationale in research.md §R9 |
| §6 Author's voice, no invention | ✅ | ✅ | Composition contract (contracts/provider-ports.md) + synthetic evaluation set (SC-007) |
| §6 Explicit approval before save | ✅ | ✅ | `READY_FOR_REVIEW → APPROVED` only via `POST /approve` (data-model.md state machine) |
| §6 Google Docs is the journal; no journal DB | ✅ | ✅ | SQLite holds pending/operational state only; content deleted on confirmed save |
| §6 Manifest location/content | ✅ | ✅ | contracts/manifest.schema.json: metadata only, root folder |
| §6 Revision checks, idempotent writes | ✅ | ✅ | `requiredRevisionId` + named-range operation marker (research.md §R3, §R4) |
| §6 Bounded retries, no silent discard | ✅ | ✅ | Retry policy + failure categories (data-model.md); retention §R7 |
| §7 Owner-only auth, server-side secrets | ✅ | ✅ | Owner allow-list by Google account `sub`; HttpOnly cookie; refresh token encrypted at rest |
| §7 Minimum OAuth scopes | ✅ | ✅ | `drive.file` + `openid` (sign-in: `openid profile`); all journal files app-created; archive untouched (research.md §R1) |
| §7 No sensitive data in logs | ✅ | ✅ | Pino allow-list (only named fields are written) + log-capture test asserting no synthetic content leaks (SC-005) |
| §7 Replaceable providers | ✅ | ✅ | `Transcriber` / `Composer` ports; no vendor SDK outside `server/src/providers/<vendor>/` |
| §8 No unneeded infra | ✅ | ✅ | One process, one SQLite file, in-process scheduler; no queue/cache/extra DB |
| §9 Thadeus LCARS, mobile-first, a11y | ✅ planned | ✅ | Design tokens in `app/src/ui/tokens.css`; a11y checks in component tests |

**Result**: PASS. Scope choice D4 was accepted by the owner (ADR 0001); there is no conflict with existing documents.

## Project Structure

### Documentation (this feature)

```text
specs/001-mvp-journaling-flow/
├── plan.md              # This file
├── research.md          # Phase 0: decisions, alternatives, risks
├── data-model.md        # Phase 1: entities, constraints, state machine
├── quickstart.md        # Phase 1: how to run and validate
├── contracts/
│   ├── http-api.md            # App ↔ server API
│   ├── provider-ports.md      # Transcriber / Composer / JournalStore ports
│   └── manifest.schema.json   # captains-log-manifest.json (JSON Schema)
├── checklists/requirements.md
└── tasks.md             # Phase 2 (/speckit-tasks, created and implemented)
```

### Source Code (repository root)

```text
package.json                 # npm workspaces: app, server, shared
shared/
└── src/api.ts               # zod schemas + types for the HTTP contract (single source for both sides)

server/
├── src/
│   ├── main.ts              # wiring: config → adapters → app
│   ├── config.ts            # env validation (zod); secrets only from env/secret store
│   ├── http/                # Fastify routes, owner-session guard, error mapper
│   ├── auth/                # owner sign-in, sessions, Google connection (OAuth, token vault)
│   ├── pending/             # PendingItem store (SQLite), state machine, scheduler, retention
│   ├── processing/          # Transcriber + Composer ports, composition prompt
│   ├── providers/           # vendor adapters + fakes (fake/, <vendor>/)
│   ├── journal/             # structure parser, date markers, insertion planner, manifest, revision trust
│   ├── google/              # Drive/Docs adapter implementing JournalStore + in-memory fake
│   ├── crypto/              # AES-256-GCM blob vault
│   ├── compose.ts           # the composition root (tested); main.ts only starts it
│   └── log.ts               # pino with an allow-list of fields
└── test/
    ├── fixtures/docs/       # synthetic Google Docs JSON (fictional content only)
    ├── unit/
    └── integration/         # full flow through inject() with all fakes

app/
├── src/
│   ├── main.tsx
│   ├── api/                 # typed client over shared/ schemas
│   ├── capture/             # MediaRecorder wrapper, lifecycle interruption, local pending audio
│   ├── screens/             # SignIn, Record, Processing, Review, Pending, Privacy, Flags
│   └── ui/                  # LCARS tokens + components
├── android/                 # generated by Capacitor (excluded from coverage, documented)
└── test/
```

**Structure Decision**: Three npm workspaces. `shared/` exists only to keep the API contract in one place: the client and the server validate against the same zod schemas. The domain logic in `server/src/journal` and `server/src/pending` is pure and has no I/O, so it can be unit-tested directly against fixtures and fake clocks.

## Delivery order (input to /speckit-tasks)

1. **Foundation**: workspaces, Vitest + coverage gates, config, redacting logger, crypto vault, SQLite schema.
2. **US1 (P1) Happy path**: capture → upload → fake STT/LLM → review → approve → save into the fake JournalStore, behind a test owner session.
3. **US2 (P1) Sign-in & Google connection**: can run in parallel with US1.
4. **US3 (P1) Recovery**: failure categories, retry scheduler, reconciliation, retention/reminders, pending list.
5. **US4 (P2) Real document structure**: parser hardening against fixtures, real Google adapter, manifest reconcile.
6. **US5 (P2) Unexpected-change flags.**
7. **US6 (P3) LCARS polish** and a11y audit. The tokens and base components land in step 1, so this step is refinement only.

## Decisions awaiting owner acceptance

Recorded in [docs/adr/0001-stack-hosting-tooling.md](../../docs/adr/0001-stack-hosting-tooling.md). **2026-12-11: D1, D3, D4 and D8 accepted by the owner; later that day the owner chose D2 (Hetzner VM + Caddy) and D5 (OpenAI transcription + Anthropic composition).**

| # | Decision | Proposal | Blocks |
|---|---|---|---|
| D1 | Core stack (US-0001) | Capacitor + Vite/React app, Node/Fastify server, TypeScript throughout | All implementation |
| D2 | Hosting (US-0002) | **Chosen**: Hetzner Cloud VM (EU) + Docker Compose + Caddy, pending data on a Hetzner Volume; `deploy/` (T105), research.md §R8 | Deploy only; dev runs locally |
| D3 | Tooling (US-0003) | Vitest + coverage-v8, Testing Library, manual emulator checklist | Foundation |
| D4 | Google OAuth scope (R1) | `drive.file` + `openid` (sign-in `openid profile`; `email` dropped 2026-12-12); no Picker needed (archive untouched) | US2 |
| D5 | STT + LLM providers (US-0505) | **Chosen**: OpenAI `gpt-transcribe` + Anthropic Claude (`claude-opus-5-5` default); assessment and pre-production checks in ADR 0001 D5 | Real adapters only (fakes unblock development) |
| D8 | Drive names | Year folder `YYYY`; monthly doc `YYYY-MM Month` (English), data-model.md § Drive naming | T037, T051 only; trivial to change |
| D6 | Day-30 grace period length | 7 days (FR-034 resolved; value is a default) | Expiry handler config only |
| ~~D7~~ | ~~Entry time style~~ | Resolved: no time, dates only; existing journal kept as untouched archive | — |

## Complexity Tracking

| Item | Why Needed | Simpler Alternative Rejected Because |
|------|------------|-------------------------------------|
| SQLite operational store | FR-032: pending items must survive restarts and keep a stable identity | Plain JSON files give no atomic updates, so a crash during a state transition could duplicate a save |
| In-process scheduler (retries, day-23/30) | FR-034, FR-035 | External cron or queue adds infrastructure for a single-owner app; a 60 s tick over a few rows is enough. `ponytail:` single process only; move to a lease column/queue if ever run as >1 instance |
| `shared/` workspace | Same validation on both ends of the API | Duplicated hand-written types drift silently |
