# Claude Code Instructions — Captain's Log

These instructions apply to all work in this repository. Treat them as the project's standing engineering guidance. The README explains the product; `docs/FEATURES.md` and the epic files define the accepted requirements.

## 1. Product purpose

Captain's Log is a private, voice-first personal journaling application. Its intended core workflow is:

1. Capture a thought by voice on a mobile device.
2. Transcribe the recording.
3. Lightly compose readable journal prose while preserving the author's meaning and personal voice.
4. Let the user review and approve the proposed text.
5. Save the approved entry to the user's Google Docs journal.

The product should make journaling easier, not turn personal reflections into formal reports or generic AI-generated prose.

Do not describe planned functionality as implemented. The product is built and in use: release v0.0.1 is tagged, and later stories are merged but not yet tagged. Status is recorded in the story headings of `docs/features/`, in `docs/releases/`, in `CHANGELOG.md` and in each spec's status line, but verify the actual code and tests before making claims about implementation status. What has and has not been checked on real devices is recorded in `docs/testing.md`; do not claim a device check that was not run.

## 2. Sources of truth and requirements

Before implementing a feature or changing behaviour:

- Read `README.md` for product purpose and architecture direction.
- Read `docs/FEATURES.md` and the relevant epic and user story in `docs/features/`, and `docs/releases/` for what is planned together.
- Read the spec for the feature if there is one (`specs/NNN-name/`: `spec.md`, `plan.md`, `research.md`, `tasks.md`) and the constitution in `.specify/memory/constitution.md`. Where a spec exists, it holds the detailed design and the task list; see section 14.
- Treat acceptance criteria as the behavioural contract.
- Check existing code, tests, documentation and open project conventions before choosing an implementation.
- If requirements conflict, identify the conflict and propose a resolution rather than silently choosing one.
- Do not invent product requirements. For material gaps, explain the assumption and seek clarification when it affects user-visible behaviour, privacy, data loss or irreversible actions.
- Keep documentation and tests aligned with implemented behaviour. Update relevant documentation when a change alters accepted behaviour or architecture.

Epics are organised by product area, not release. Do not assume that an epic's full scope belongs in the MVP; use the explicit MVP scope in `docs/FEATURES.md`.

## 3. Engineering workflow: test-driven development

Test-driven development is the default and required workflow for feature and bug-fix work.

Use the Red–Green–Refactor cycle:

1. **Red:** Write or update a focused test that expresses the expected behaviour and demonstrate that it fails for the intended reason.
2. **Green:** Implement the smallest change that makes the test pass.
3. **Refactor:** Improve the implementation while keeping the tests passing.
4. Run the relevant focused tests, then the broader required test suite and quality checks.
5. Summarise what changed and the exact checks run, including any failures or checks not run.

Additional rules:

- Do not implement first and add tests afterwards as a substitute for TDD.
- For a bug, reproduce the defect with a regression test before fixing it whenever practical.
- Tests must verify observable behaviour and meaningful edge cases, not merely mirror implementation details.
- Include negative, boundary and failure-path tests, especially around permissions, interrupted processing, retries, duplicate requests and external service failures.
- Keep tests deterministic. Avoid real network calls, real user accounts, real Google Drive documents and real AI-provider calls in the normal automated test suite.
- Use fakes, mocks or local test doubles at external boundaries. Add integration or contract tests where they provide meaningful confidence.
- Never use real personal journal entries or private recordings as fixtures. Use synthetic, clearly fictional test data.

## 4. Test coverage requirement

Maintain **at least 85% test coverage**. Configure the coverage tool to enforce a minimum of 85% for each of these metrics across the application code:

- Statements: 85%
- Branches: 85%
- Functions: 85%
- Lines: 85%

Coverage is a minimum quality gate, not a target to optimise at the expense of useful tests. Do not exclude difficult or untested application code merely to make the percentage pass. Any exclusions must be narrowly justified (for example, generated files) and documented in the coverage configuration.

For each change:

- Add tests for new and changed behaviour.
- Check coverage for affected code and the overall project.
- Do not reduce coverage below the required thresholds.
- If the repository is not yet configured for coverage, establish the configuration as part of the testing-tooling work before treating the requirement as satisfied.
- If a threshold cannot reasonably be met during an intermediate step, report the exact gap and do not claim the work is complete or compliant.

## 5. Test framework and tooling

The tooling is chosen and in place; do not replace it without a concrete benefit and a migration plan.

- **Vitest** for the four npm workspaces (`shared`, `server`, `app`, `tools`), with the coverage provider and the 85% thresholds configured in each workspace and in `vitest.shared.ts`.
- **JUnit** for pure native Android code (`cd app/android && ./gradlew :app:testDebugUnitTest`). Native plugin wiring that jsdom cannot test is checked by source-level tests in `app/test/android/`.
- **ESLint, Prettier and TypeScript** for static checks.
- Run from the repository root: `npm test`, `npm run coverage`, `npm run lint`, `npm run typecheck`. A single workspace: `npx vitest run --root server` (or `app`, `shared`, `tools`).

Do not add another test framework or dependency without explaining the need and the maintenance and security implications. Record choices with lasting consequences in `docs/adr/`.

## 6. Product and data integrity principles

These principles take precedence over convenience or implementation shortcuts.

### Preserve the author's voice

- Preserve first-person perspective, meaning, tone and characteristic expressions.
- Correct clear transcription errors and improve readability lightly.
- Never invent events, facts, opinions, emotions, intentions or details.
- Do not rewrite personal reflections as corporate, formal or generic prose.
- Keep the original transcription available during review where the requirements call for it.
- Treat uncertain passages as uncertain; do not silently guess.

### User approval and command safety

- A proposed journal entry must be reviewed and approved by the user before it is saved.
- Voice commands in the MVP include creating an entry, adding a supplementary update, finding content, editing a selected paragraph and deleting a selected paragraph. Of these, creating an entry (including one for a past date, spec 009) exists; the rest are planned stories in EPIC-04.
- Never guess which entry or paragraph a command refers to.
- Resolve the target unambiguously and preview changes before editing or deleting.
- Require explicit confirmation for destructive changes.
- If intent or target is ambiguous, ask for clarification or stop safely.

### Google Docs is the journal

- Google Docs in the user's Google Drive is the permanent source of truth for journal content.
- Do not create a separate permanent application-owned journal database.
- A limited, protected operational store may be used for pending work and recovery, but it must not become an alternative journal or content source of truth.
- Use a dedicated Captain's Log project root folder, identified by its stable Google Drive folder ID rather than its display name.
- The planned organisation is year folders containing monthly Google Docs documents.
- Keep the newest day at the top, and append later same-day entries after earlier ones, as specified by the requirements.
- The `captains-log-manifest.json` file belongs in the Captain's Log project root folder. It is a human-readable UTF-8 JSON text file containing metadata about the document structure and active document, never journal entries or transcript copies.
- Read and understand existing document structure before writing. Preserve user-created content and formatting.
- Check document revisions before modifying existing content. Handle unexpected changes conservatively.
- Use stable operation identities and reconcile uncertain write outcomes before retrying. Prevent duplicate entries when requests are retried.

### Backup and recovery

- Weekly export of the journal to a readable text backup is part of the MVP.
- Do not assume backup destination, retention or restoration policy where the requirements have not decided them.
- Preserve pending recordings and text securely when needed to recover interrupted processing or saving.
- Make processing and save states explicit. Never show an entry as saved until Google Docs confirms the write.
- Use bounded retries with backoff for transient failures. Do not endlessly retry failures requiring user action, such as revoked credentials or exhausted quotas.
- Do not silently discard pending user content. Respect the documented retention and expiry requirements.

## 7. Privacy and security

A personal journal may contain highly sensitive information. Apply privacy and security by default.

- Keep the initial product owner-only. Do not introduce sharing or multi-user access without an approved requirement.
- Enforce authentication before exposing journal functions.
- Keep OAuth client secrets, refresh tokens and external provider credentials on the server; never expose them to browser code.
- Request the minimum Google OAuth scopes required.
- Store credentials and tokens using encrypted or managed secret storage appropriate to the deployment.
- Use HTTPS for production traffic and secure session handling.
- Never write journal text, audio, transcripts, access tokens or secrets to application logs.
- Avoid including sensitive content in exception messages, analytics, telemetry, screenshots, test output or issue reports.
- Minimise data sent to external transcription and AI providers. Send only task-relevant material.
- Keep transcription and language-model integrations behind replaceable provider adapters. Do not couple core workflows to one vendor's SDK.
- Do not claim that a provider offers no training, zero retention or deletion unless the exact product, plan, settings and current terms have been verified.
- Assess provider retention, abuse-monitoring, subprocessors, deletion options and data-processing terms before production use.
- Delete temporary audio as soon as it is no longer required, consistent with recovery requirements. Delete temporary text only after the next approved stage has safely accepted it or the user has discarded it.
- Treat security-sensitive changes as requiring explicit tests and careful review.

Never use production credentials or real journal data in development or automated tests.

## 8. Architecture and maintainability

- Keep application workflows independent of specific transcription and language-model providers.
- Isolate Google Drive and Google Docs API access behind clear integration boundaries.
- Separate domain logic from UI components, transport concerns and external services.
- Prefer small, cohesive modules and explicit interfaces over broad abstractions.
- Avoid unnecessary dependencies, frameworks, services and infrastructure.
- Do not add a database, queue, cache or background service without demonstrating why the requirements need it.
- Make asynchronous operations, state transitions, retries and failure handling explicit.
- Validate untrusted input at system boundaries.
- Use typed interfaces and clear error models where supported by the chosen stack.
- Preserve backwards compatibility where practical; document and test necessary migrations.
- Do not perform broad refactors unrelated to the task.

## 9. User experience and visual identity

- Build mobile-first. The primary recording action must be immediately visible and accessible.
- Keep the main workflow simple: record, transcribe, review and save.
- Clearly distinguish recording, processing, review, saving, saved and recovery states.
- Provide plain-language errors and a useful next action.
- Ensure touch targets, keyboard navigation, focus visibility and accessible contrast.
- Do not rely on colour alone to communicate state.
- Respect reduced-motion preferences; animation must not interfere with recording or other tasks.
- Follow the established Thadeus LCARS design language specified in EPIC-06: dark near-black canvas, slate panel hierarchy, steel-blue accents, segmented structural bars, characteristic LCARS framing and condensed display typography.
- Adapt layout and density for mobile rather than simply scaling down a desktop design.
- Do not independently reinterpret or replace the established visual identity.

## 10. Code quality and scope control

- Follow the conventions and formatting already present in the repository.
- Prefer readable, maintainable code over clever or compressed implementations.
- Use meaningful names and keep functions focused.
- Handle errors explicitly; do not swallow exceptions or report false success.
- Avoid speculative features and premature optimisation.
- Do not add dependencies without explaining the need and considering maintenance and security implications.
- Keep each change focused on the requested issue or story.
- Do not silently change public interfaces, data formats or accepted behaviour.
- Do not commit generated files, local secrets, credentials, personal data or unrelated changes.

## 11. Working with Claude Code

At the beginning of a task:

1. Inspect the repository structure and working-tree state.
2. Read the relevant requirements and existing implementation.
3. Identify dependencies, risks and affected tests.
4. Present a short plan for substantial work before making broad changes.

During work:

- Work autonomously on routine implementation details within the accepted requirements.
- Prefer small, verifiable steps.
- Reuse existing patterns where they are sound.
- Ask for user input when a product decision, material privacy/security trade-off, destructive action or unresolved requirement requires it.
- Do not ask the user to decide routine technical details that can be resolved from the codebase and these instructions.
- Do not overwrite unrelated user changes or discard uncommitted work.
- Never claim to have run tests, inspected files, changed GitHub or verified behaviour unless that action actually succeeded.

Before finishing:

1. Run the relevant tests and quality checks.
2. Run the full test suite and coverage check when feasible.
3. Confirm all four coverage metrics meet the 85% minimum, or report precisely why they do not.
4. Review the diff for unrelated changes, secrets and sensitive data.
5. Update relevant documentation.
6. Summarise the implementation, tests run, coverage result and remaining limitations.

## 12. Definition of done

A feature or bug fix is not complete merely because the code has been written.

Unless the task explicitly concerns documentation or planning only, completion requires:

- The behaviour matches the relevant user story and acceptance criteria.
- Tests were written using TDD and pass.
- The overall coverage thresholds are met: 85% statements, branches, functions and lines.
- Relevant failure paths and security/privacy implications are tested.
- No journal content, personal data, credentials or secrets are exposed.
- Documentation is updated where necessary.
- The change is focused, reviewable and free of unrelated modifications.
- The final report accurately states what was and was not verified.

If any condition is unmet, state that clearly rather than marking the work done.

## 13. Collaborative product inception skill

For new projects or substantial early-stage product discovery, concept development, MVP definition, requirements shaping or inception workshops, use the project skill:

`.claude/skills/collaborative-product-inception/SKILL.md`

Claude Code discovers project skills from the `.claude/skills/` directory. Invoke this skill when its purpose matches the task, and follow its conversational, iterative facilitation method. It supplements these repository-specific engineering instructions; it does not override accepted product requirements, security rules or user decisions.

Do not run the full inception process for routine implementation tasks or small bug fixes. For those, follow the relevant requirements and the engineering workflow above.

## 14. Spec-driven development with SpecKit

The project uses [SpecKit](https://github.com/github/spec-kit). Non-trivial features go through spec, clarify, plan, tasks, analyze, implement and converge, using the skills in `.claude/skills/` (`speckit-specify`, `speckit-clarify`, `speckit-plan`, `speckit-tasks`, `speckit-analyze`, `speckit-checklist`, `speckit-implement`, `speckit-converge`, `speckit-constitution`). Templates and scripts are in `.specify/`. Each feature leaves its files in `specs/NNN-name/`.

- The constitution (`.specify/memory/constitution.md`) is binding. Where it and this file differ, follow the stricter rule and report the difference.
- Tasks are written tests first, and each task is checked off in `tasks.md` only when it is done. A task that was not run or not verified is not checked off; say so in the task and in `docs/testing.md`.
- After implementing, run the converge step: compare the code with the spec, plan and tasks, and append any unbuilt work as new tasks instead of marking the spec done.
- A spec's status line says what is true (for example "Implemented and converged"), and the story heading in the epic is updated to match, with the release it belongs to.
- A small story may be done without a spec folder if it is tested first and the epic entry says how it was built; say so in the story.
- When a story is done, update its epic heading and acceptance-criteria checkboxes, `docs/FEATURES.md`, the release plan in `docs/releases/`, `CHANGELOG.md` and, if a device was involved, `docs/testing.md`.

## 15. Repository map

- `app/`: the Android app (React and Vite packaged with Capacitor). Native plugins in `app/android/app/src/main/java/org/captainslog/app/`. Tests in `app/test/`.
- `server/`: the Fastify service (journal, Google, pending items, providers, archive import). Tests in `server/test/`.
- `shared/`: request and response schemas used by both sides.
- `tools/`: the software bill of materials generator.
- `deploy/`: server setup, the Docker and Caddy files, and `DEVICE-GUIDE.md` for building and installing the app.
- `specs/`, `docs/`, `.specify/`: requirements, specs, decisions, test records and SpecKit files.
- `third_party/whisper.cpp`: a git submodule (run `git submodule update --init`).

User-visible text is English, and says "device" rather than "phone", since the app also runs on tablets. Documentation is English. Reply to the user in the language they write in.

## 16. Real devices, the live server and GitHub

- Device checks are done by driving the app with `adb`. Only one device is connected at a time.
- Never enter a PIN or unlock the owner's device; ask the owner to unlock it. Restore any device setting you changed for a test (screen timeout, stay-awake, volume, "cloud only").
- Never open, read, screenshot or quote the owner's real journal, its Google Docs or Drive contents. Test with invented text only, delete what a test created, and never approve an entry into the real journal without the owner's explicit consent. Screenshots that go into the repository must contain no journal text and no personal data.
- Do not print secrets or the contents of `.env`. The release signing key lives outside the repository.
- Build the installed APK from a clean, merged `main` when it is meant to be the owner's build, so that the software bill of materials (`app-release.cdx.json`, written beside the APK) says the tree was clean, and check the installed APK's SHA-256 against it (see `deploy/DEVICE-GUIDE.md`).
- The live server is updated by the owner, not by the assistant. When a change needs the server updated, say so.
- Every change goes through GitHub: a feature branch, a pull request, a merge commit, the branch deleted, then `main` updated locally. Do not push to `main` directly or rewrite published history.
