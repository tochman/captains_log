<!--
Sync Impact Report
- Version change: template (unversioned) → 1.0.0 (initial ratification)
- Principles defined: I Test-First; II Coverage Gate; III Author's Voice; IV Explicit Approval &
  Command Safety; V Google Docs Is the Journal; VI Recovery Without Silent Loss; VII Privacy &
  Security by Default; VIII Replaceable Providers & Simple Architecture; IX Mobile-First Thadeus
  LCARS & Accessibility
- Added sections: Product & Data Constraints; Development Workflow & Quality Gates; Governance
- Removed sections: none
- Source: CLAUDE.md §3–§10, §12 (no new rules introduced)
- Deferred TODOs: none
-->

# Captain's Log Constitution

## Core Principles

### I. Test-First (NON-NEGOTIABLE)

All feature and bug-fix work MUST follow Red–Green–Refactor:

- Write a focused test, and show it failing for the intended reason, before writing the implementation.
- A bug MUST be reproduced with a regression test before it is fixed, whenever practical.
- Tests MUST verify observable behaviour, including negative, boundary and failure paths:
  permissions, interrupted processing, retries, duplicate requests and external-service failures.
- Tests MUST be deterministic. External boundaries (Google, transcription, language models) MUST use fakes or test doubles.
- Automated tests MUST NOT use real network calls, real accounts or real journal data.

Rationale: retry and recovery paths are where journal entries get lost or duplicated. Only tests
written first reliably cover them.

### II. Coverage Gate

Coverage of application code MUST be at least 85% for each of statements, branches, functions and
lines, and the tooling MUST enforce it. Exclusions MUST be narrow (e.g. generated files) and
documented in the coverage configuration. Excluding code because it is hard to test is forbidden.
Work that leaves any metric below 85% MUST NOT be reported as complete.

Rationale: a hard floor stops quality eroding, but it is a minimum, never a target to game.

### III. Author's Voice

Composed journal text MUST:

- Preserve the author's first-person perspective, meaning, tone and characteristic expressions.
- Correct only clear transcription errors and readability problems.
- Never invent events, facts, opinions, emotions, intentions or details.
- Never turn a reflection into formal, corporate or generic prose.
- Keep uncertain passages marked as uncertain.

The original transcription MUST remain available during review.

Rationale: a journal that does not sound like its author has no value to its author.

### IV. Explicit Approval & Command Safety

No text is written to the journal without the owner's explicit approval after review. Commands
that change existing content MUST resolve their target unambiguously and preview the change.
Destructive changes MUST require explicit confirmation. When intent or target is ambiguous, the
system MUST ask or stop. It MUST NOT guess.

Rationale: the owner, not the software, decides what the journal says.

### V. Google Docs Is the Journal

Google Docs in the owner's Drive is the only permanent store of journal content. Specifically:

- **No second journal**: an application-owned journal database MUST NOT exist. A protected operational
  store MAY hold pending work for recovery, but it MUST NOT become a second journal.
- **Tracked by stable ID**: journal folders and documents MUST be identified by stable IDs, never by display names.
- **Manifest is metadata only**: `captains-log-manifest.json` lives in the project root folder. It
  holds metadata only and MUST NOT contain entry text, transcripts or audio.
- **Safe writes**: every write MUST read the current structure first, check the document revision, and preserve
  user-created content and formatting.
- **No duplicates on retry**: writes MUST carry stable operation identities, and an uncertain outcome MUST be reconciled
  before any retry, so that an entry is never duplicated.
- **Saved means confirmed**: an entry MUST NOT be shown as saved until Google confirms the write.

Rationale: the journal must stay readable, portable and owned by the user, independent of this app.

### VI. Recovery Without Silent Loss

Processing and save states MUST be explicit and visible.

- Pending recordings and text MUST be preserved securely until they are saved or the owner discards them, subject to the
  documented retention policy.
- Pending content MUST NOT be discarded without prior notice to the owner.
- Retries for transient failures MUST be bounded and back off.
- Failures that need the owner (revoked credentials, exhausted quota) MUST be surfaced, not retried
  endlessly.
- The weekly readable text backup is part of the MVP. Its destination and retention MUST NOT be assumed
  before they are decided.

Rationale: a spoken thought cannot be recaptured. Losing it silently is the worst failure.

### VII. Privacy & Security by Default

- The product is owner-only: authentication is required before any journal function is exposed, and sharing or
  multi-user access needs an approved requirement.
- Secrets and OAuth tokens MUST stay on the server, in encrypted or managed secret storage, and
  MUST never reach client code.
- Google OAuth scopes MUST be the minimum required.
- Production traffic MUST use HTTPS.
- Journal text, audio, transcripts, tokens and secrets MUST NOT appear in logs, exception messages,
  analytics, telemetry, screenshots, test output or issue reports.
- External providers MUST receive only task-relevant data.
- A provider's retention, training or deletion properties MUST NOT be claimed without verifying the exact product, plan, settings and
  terms.
- Temporary audio and text MUST be deleted as soon as the next stage has safely accepted them.

Rationale: a personal journal is among the most sensitive data a person has.

### VIII. Replaceable Providers & Simple Architecture

Transcription and language-model integrations MUST sit behind replaceable adapters. Core workflows
MUST NOT depend on a vendor SDK. Google Drive and Docs access MUST be isolated behind a clear
boundary, and domain logic kept separate from UI, transport and external services. A database,
queue, cache, background service or dependency MUST NOT be added without a demonstrated
requirement. Asynchronous operations, state transitions, retries and failures MUST be explicit,
and untrusted input MUST be validated at system boundaries.

Rationale: providers change and complexity costs maintenance. A small, replaceable design keeps
the project sustainable.

### IX. Mobile-First Thadeus LCARS & Accessibility

The interface is built mobile-first, with the recording action immediately visible. The main flow
stays record → transcribe → review → save.

- Recording, processing, review, saving, saved and recovery states MUST be distinguishable without
  relying on colour alone.
- Touch targets, keyboard navigation, visible focus and accessible contrast are required, and
  reduced-motion preferences MUST be respected.
- The visual identity MUST follow the established Thadeus LCARS language (EPIC-06): dark near-black
  canvas, slate panels, steel-blue accents, segmented bars, LCARS framing and condensed display type.
  It MUST NOT be reinterpreted independently.
- Errors MUST use plain language and offer a next action.

Rationale: capture happens on a phone in the moment, so the app must be fast, clear and usable by
everyone.

## Product & Data Constraints

- MVP scope is defined in `docs/FEATURES.md`. Epics are organised by product area, not release.
- Acceptance criteria in `docs/features/` are the behavioural contract. Conflicts MUST be surfaced
  with a proposed resolution, never chosen silently. Product requirements MUST NOT be invented.
- Real journal entries and recordings MUST NOT be used as fixtures. Test data is synthetic and fictional.
- Production credentials and real journal data MUST NOT be used in development or automated tests.
- Planned functionality MUST NOT be described as implemented.

## Development Workflow & Quality Gates

- Test tooling is chosen only after inspecting the actual stack, preferring the one that fits it best
  (Vitest first for Vite). Choices with lasting consequences are recorded with their rationale.
- Each change stays focused. It MUST NOT include unrelated refactors, silent interface or
  data-format changes, generated files, secrets or personal data.
- **Definition of done**, all of which MUST hold:
  - The behaviour matches its acceptance criteria.
  - Tests were written test-first and pass.
  - All four coverage metrics are at least 85%.
  - Failure paths and privacy/security implications are tested.
  - No sensitive data is exposed.
  - Documentation is updated.
  - The final report states exactly what was and was not verified.

## Governance

This constitution and `CLAUDE.md` express the same rules and MUST stay aligned. A change to one
MUST be mirrored in the other in the same change. Where they appear to conflict, the stricter rule
applies until the conflict is resolved by amendment.

Amendments require the project owner's explicit approval and a Sync Impact Report. Versioning
follows semantic versioning: MAJOR for removing or redefining a principle, MINOR for adding a
principle or section or materially expanding one, PATCH for clarifications. Every spec, plan and
task list MUST pass the Constitution Check in `/speckit-plan` and `/speckit-analyze`. A violation
is either fixed or justified in the plan's Complexity Tracking table. Principles are never
silently weakened.

**Version**: 1.0.0 | **Ratified**: 2026-12-11 | **Last Amended**: 2026-12-11
