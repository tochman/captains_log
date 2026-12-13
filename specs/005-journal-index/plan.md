# Implementation Plan: Browse the journal by year and month

**Branch**: `005-journal-index` | **Date**: 2026-12-12 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/005-journal-index/spec.md`

## Summary

The Journal screen gets an index of the journal: years newest first, each with its months newest first, each month opening its Google Doc. The server builds the index from the manifest (the journal's record of its documents) and checks which documents still exist; the app only displays it and hands a link to the phone.

- **Server**: a read-only endpoint `GET /api/journal/index`. A pure builder turns the manifest plus the list of documents found in each year folder into the index. Google failures map to the app's existing plain-language error shape.
- **Shared**: the response schema, used by both sides.
- **App**: an API call, an index component on the Journal screen, and a link opener that reuses the Capacitor Browser the app already has.

No new dependency, no new storage, no change to the journal, the manifest or any document.

## Technical Context

**Language/Version**: TypeScript 5.x; Node.js 22 (server), React 19 in the Capacitor 8 WebView (app).

**Primary Dependencies**: none new. Fastify routes, `zod` in `shared`, `@capacitor/browser` (already used for Google consent).

**Storage**: none. Reads `captains-log-manifest.json` and Drive folder listings through the existing `JournalStore` port.

**Testing**: Vitest. Server: a unit test for the pure builder, integration tests through `buildTestServer` with the fake journal store (several years, a deleted document, not connected, a failing store, an unauthenticated request, a log check). App: Testing Library for the component, the Journal screen and the API client; `vitest-axe` for accessibility; the phone-fit measurements. No real network, accounts or journal data.

**Target Platform**: Android phone and tablet (min API 24) in the Capacitor shell; the server on the Hetzner VM.

**Project Type**: mobile app + web API (existing workspaces `app`, `server`, `shared`).

**Performance Goals**: SC-002: the index shows within 3 s for 60 documents. The server makes one manifest read and one folder listing per year (about 6 Drive calls for 2021–2026), in parallel.

**Constraints**: no entry text anywhere in the response or logs; owner session required; the screen follows the Thadeus LCARS look and fits the phone without widening; touch targets and accessible names per the existing tests.

**Scale/Scope**: one owner, up to a few dozen years of months (hundreds of rows at most).

## Constitution Check

*GATE: passes before Phase 0. Re-checked after Phase 1 design.*

| Principle | Result |
|---|---|
| I Test-first | Pass. Tasks are ordered test, red, implement. Each failure case in the spec has a test. |
| II Coverage gate | Pass. New code is under `src/`, so it counts and must keep all four metrics at 85% or more. |
| III Author's voice | Not applicable. |
| IV Explicit approval & command safety | Pass. The index is read-only and writes nothing. |
| V Google Docs is the journal | Pass. Months come from the manifest by stable ID; the endpoint reads only (manifest and folder listings). It sends links built from IDs, never document names. It never reads a document's content. It does not use `ensureJournalRoot`'s manifest rebuild beyond what every Google-backed route already does (see research R2). |
| VI Recovery without silent loss | Pass. Failures are explicit and offer a next action. The API client tries a read that finds no network twice more (after 0.8 and 2 seconds) before it says so (spec 001 FR-046), so "no connection" appears after about 2.8 seconds of "Loading the journal…"; nothing else is retried. |
| VII Privacy & security | Pass. Owner-only route (the global guard). The response holds year, month, flags and a link; nothing from entry text. Nothing is logged. A test checks the response and captured logs. HTTPS as everywhere else. Scopes unchanged (`drive.file`). |
| VIII Simple architecture | Pass. No new dependency or storage. Drive access stays behind `JournalStore`. The builder is pure; the route is thin. |
| IX Thadeus LCARS & accessibility | Pass by design. Existing `Panel`, `Button`, `Icon`, tokens; states not conveyed by colour alone; touch targets, focus, accessible names; axe test. |

**Re-check after design**: no change.

## Project Structure

### Documentation (this feature)

```text
specs/005-journal-index/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── http-api.md      # GET /api/journal/index
├── checklists/requirements.md
├── spec.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
shared/src/api.ts                       # + JournalIndex schema
server/
├── src/journal/index-view.ts           # pure: manifest + listed documents + today → index
├── src/http/routes/journal.ts          # GET /api/journal/index
├── src/compose.ts                      # register the route
└── test/{unit/journal,integration}/…   # builder and route tests; test-server registers the route
app/
├── src/api/client.ts                   # + journalIndex()
├── src/screens/JournalIndex.tsx        # the index
├── src/screens/JournalScreen.tsx       # shows it below the Pending panel
├── src/main.tsx                        # openLink: Browser.open on the phone
├── src/ui/app.css                      # index styles (tokens only)
└── test/{api,screens,ui}/…
specs/001-mvp-journaling-flow/contracts/http-api.md   # list the endpoint
docs/features/epic-03-…                 # US-0308 status when done
```

**Structure Decision**: it follows the existing split (pure journal logic in `server/src/journal`, thin routes in `server/src/http/routes`, schemas in `shared`, screens in `app/src/screens`).

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| None | | |

**Not verified by the suite**: how a phone hands a Google Docs link over (Docs app or a browser tab) and what the app looks like after returning. That needs a device; it is listed in `quickstart.md` as a manual check and will be reported as not run if it is not.
