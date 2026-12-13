# EPIC-00: Context

> Epic file — for an overview of all epics see [FEATURES.md](../FEATURES.md).

---

> Establish and record the technical context needed to implement Captain's Log consistently. Stack choices must fit the accepted product, architecture, privacy and reliability requirements. This epic defines how choices are evaluated and documented; it does not preselect technologies.

From v0.0.2 this epic also holds the follow-up checks and settings that v0.0.1 left open (US-0004 to US-0009), so that every released story is complete.

**Stories:** US-0001, US-0002, US-0003, US-0004, US-0005, US-0006, US-0007, US-0008, US-0009, US-0010

**Status (2026-12-12):** ✅ US-0001 released in v0.0.1. 📋 US-0002 planned. ✅ US-0003 released in v0.0.1. 📋 US-0004 planned, for v0.0.2. 📋 US-0005 planned, for v0.0.2. 📋 US-0006 planned, for v0.0.2. 📋 US-0007 planned, for v0.0.2. 📋 US-0008 planned, for v0.0.2. 📋 US-0009 planned, for v0.0.2. 📋 US-0010 planned.

## User Stories

**US-0001: Select and document the core application stack** ✅ Released in v0.0.1
- As a **project maintainer**, in order to **build Captain's Log on a maintainable technical foundation**, I would like to **evaluate and select the core technologies for its Android hybrid application and backend**.
- **Epic:** EPIC-00
- **Priority:** High
- **Complexity:** High
- **Acceptance Criteria:**
  - [x] Evaluation criteria trace to accepted requirements, including the Android hybrid app MVP, supported Android versions, microphone capture and permissions, owner-only authentication, Google APIs, replaceable transcription and language-model providers, and the absence of a permanent application-owned journal database. *(ADR 0001 D1 and plan.md's Constitution Check trace the choice to these requirements.)*
  - [x] Candidate technologies are assessed for compatibility, security support, maintainability, accessibility, and fit with the project's open-source development model. *(ADR 0001 D1 records the reasons and the alternatives, and every selected component is open source.)*
  - [x] Hybrid app candidates are assessed for Android packaging, access to required device capabilities, app lifecycle behaviour, and a maintainable boundary between the client and backend. *(ADR 0001 D1 records the reasons for Capacitor over Kotlin, Flutter and React Native; the packaging, microphone and lifecycle behaviour were then proven on devices.)*
  - [x] The evaluation identifies material trade-offs and avoids choosing technologies solely from familiarity or trend.
  - [x] The proposed core stack and its rationale are recorded in a decision record, including alternatives considered, consequences, and unresolved questions.
  - [x] Choices with material privacy, security, cost, data-location or service-retention implications are presented for explicit review rather than silently treated as accepted.
  - [x] No specific framework, language or runtime is treated as selected until its decision is explicitly accepted.
  - [x] Evaluation and acceptance of specific transcription and language-model providers remains in EPIC-05.
- **Dependencies:** None

**US-0002: Select the hosting and operational platform** 📋 Planned
- As a **project maintainer**, in order to **operate the application without compromising private journal data or recovery**, I would like to **evaluate and select a hosting and operational approach that meets the product's requirements**.
- **Epic:** EPIC-00
- **Priority:** High
- **Complexity:** High
- **Acceptance Criteria:**
  - [ ] Candidate platforms are assessed against production HTTPS, secure server-side secrets and token handling, protected durable storage for pending work, scheduled weekly journal exports, and the build and release needs of the Android app.
  - [ ] The assessment explains how the proposed platform supports bounded retries, recovery after restarts, and the documented pending-content retention and expiry requirements.
  - [ ] The operational design keeps Google Docs as the permanent source of truth and does not introduce a permanent application-owned journal database.
  - [ ] Material service costs, data locations, provider retention and operational responsibilities are documented for review.
  - [ ] The proposed platform and its rationale are recorded in a decision record, including alternatives considered, consequences, and unresolved questions.
  - [ ] Backup destination and retention policies remain open until decided; platform selection does not imply either policy.
- **Dependencies:** US-0001

**US-0003: Select development and test tooling** ✅ Released in v0.0.1
- As a **project contributor**, in order to **make changes safely and reproduce quality checks**, I would like **the development, test and coverage tooling to be selected to fit the accepted application stack**.
- **Epic:** EPIC-00
- **Priority:** High
- **Complexity:** Medium
- **Acceptance Criteria:**
  - [x] The test framework, runner and coverage provider are compatible with the selected application framework and build tooling.
  - [x] The test approach supports deterministic fakes at external service boundaries and does not require real accounts, production credentials or journal data.
  - [x] Coverage checks enforce at least 85% for statements, branches, functions and lines across application code.
  - [x] A contributor can install dependencies and run the documented test and quality checks using reproducible project commands.
  - [x] The test approach covers Android-specific permissions and app lifecycle behaviour using deterministic tests and, where needed, an emulator without production credentials or journal data.
  - [x] Tooling choices and their rationale are recorded alongside the core stack decision, including alternatives considered and any limitations.
- **Dependencies:** US-0001

**US-0004: Verify reminders on the device clock** 📋 Planned, for v0.0.2
- As a **journal owner**, in order to **be sure that no pending item is lost without my knowing**, I would like to **have the day-23 and day-30 reminders checked on a real device**.
- **Epic:** EPIC-00
- **Priority:** High
- **Complexity:** Low
- **Acceptance Criteria:**
  - [ ] With the app closed and the device clock set 23 days ahead, a content-free notification about the unresolved item appears.
  - [ ] With the clock set 30 days ahead, a content-free notification about the expiry appears, and nothing is deleted before the 7-day grace period has passed.
  - [ ] With notifications denied, the main screen says that reminders are off.
  - [ ] The result is recorded in docs/testing.md (this was deferred check D-1).
- **Dependencies:** US-0204, US-0305, US-0503

**US-0005: Verify the app with TalkBack** 📋 Planned, for v0.0.2
- As a **journal owner who may use a screen reader**, in order to **know that the whole journal flow can be used without seeing the screen**, I would like to **have the record, review and save path checked with TalkBack on a real device**.
- **Epic:** EPIC-00
- **Priority:** Medium
- **Complexity:** Low
- **Acceptance Criteria:**
  - [ ] With TalkBack on, every control on the Record, Review, Journal and Settings screens is announced with a meaningful name and can be reached and used.
  - [ ] Status changes (recording, uploading, composing, saved, failed) are announced.
  - [ ] The result is recorded in docs/testing.md (this was deferred check D-2).
  - [ ] *Known 2026-12-13 (accessibility tree on the tablet, not a TalkBack run):* the three switches in Settings > Transcription ("Use the cloud only", "Allow downloads over mobile data", "Use better Swedish") show no name in the tree, since the label is a separate node; check what TalkBack really says and tie the label to the switch if it says nothing.
- **Dependencies:** US-0601, US-0605

**US-0006: Check that the composed text keeps the author's voice** 📋 Planned, for v0.0.2
- As a **journal owner**, in order to **trust that my entries still sound like me**, I would like to **have the real composer evaluated on a fictional Swedish and English dictation set (SC-007)**.
- **Epic:** EPIC-00
- **Priority:** High
- **Complexity:** Medium
- **Acceptance Criteria:**
  - [ ] The evaluation in server/test/eval/ is run with the real transcriber and composer on the fictional dictation set, and the results are recorded in docs/testing.md.
  - [ ] The text remains first-person and retains the user's meaning, tone and characteristic expressions.
  - [ ] The text is not rewritten as formal, corporate or polished professional prose.
  - [ ] The system does not add events, opinions, emotions or facts that were not present in the recording.
  - [ ] Unclear passages are not silently replaced with invented wording.
- **Dependencies:** US-0202, US-0201

**US-0007: Assess and configure the AI providers' data handling** 📋 Planned, for v0.0.2
- As a **journal owner**, in order to **keep my journal content from being retained or used to train models**, I would like to **assess and configure the transcription and language-model providers before relying on them for real entries**.
- **Epic:** EPIC-00
- **Priority:** High
- **Complexity:** Medium
- **Acceptance Criteria:**
  - [ ] Data minimisation must not silently remove relevant context in a way that materially degrades transcription or the meaning and quality of the journal entry. The application uses the smallest task-relevant input that preserves the intended result.
  - [ ] Providers must be configured, where supported, so submitted audio and text are not used to train or improve general-purpose models.
  - [ ] Providers and service plans must be assessed for retention, abuse-monitoring logs, deletion capabilities, subprocessors and applicable data-processing terms before production use.
  - [ ] The selected provider configuration must minimise retention and must not retain content longer than necessary to complete the requested processing, except where a provider's documented and unavoidable retention is explicitly assessed and accepted before use.
- **Dependencies:** US-0505

**US-0008: Expire unsent recordings on the phone** 📋 Planned, for v0.0.2
- As a **journal owner**, in order to **not keep audio on the phone forever**, I would like to **have a recording the server has not received follow the same 30-day rule as other pending items**.
- **Epic:** EPIC-00
- **Priority:** Medium
- **Complexity:** Medium
- **Acceptance Criteria:**
  - [ ] A recording kept on the phone because the server has not confirmed receipt is kept for at most 30 days, with a reminder on day 23 and a clear notice at day 30; it is never discarded silently.
- **Dependencies:** US-0103, US-0204

**US-0009: Read heading styles in the journal document** 📋 Planned, for v0.0.2
- As a **journal owner**, in order to **have entries and dates found correctly in documents that use headings**, I would like to **have the application read heading styles as well as paragraphs and date chips**.
- **Epic:** EPIC-00
- **Priority:** Low
- **Complexity:** Low
- **Acceptance Criteria:**
  - [ ] The application can inspect Google Docs structural elements, including paragraphs and heading styles.
- **Dependencies:** US-0304


**US-0010: Prepare the project for public release under the MIT License** 📋 Planned
- As a **project owner and maintainer**, in order to **publish Captain's Log as an open-source project that others can use, modify and distribute**, I would like **the repository and its release process to be ready for public distribution under the MIT License**.
- **Epic:** EPIC-00
- **Priority:** High
- **Complexity:** Medium
- **Acceptance Criteria:**
  - [ ] The MIT License is present at the repository root, contains the complete approved license text and identifies the copyright holder and year(s) as explicitly confirmed by the project owner.
  - [ ] The README clearly identifies the project as open source under the MIT License and links to the root license file.
  - [ ] Source files, documentation, tests, design assets, images, icons, fonts and other material intended for distribution have been reviewed for ownership, permission and applicable license terms; material without a clear right to redistribute is removed, replaced or separately identified with its terms.
  - [ ] Third-party dependencies and bundled components are inventoried and their licenses reviewed for compatibility with distribution of the project under MIT; required notices and attribution are included.
  - [ ] The repository is reviewed for secrets, credentials, access tokens, private journal content, personal data and other material that must not be made public; sensitive material is removed and any exposed credentials are rotated where necessary.
  - [ ] The contribution policy explains how contributions are submitted and the licensing terms under which they are contributed; the policy does not claim that contributors transfer copyright unless a separate agreement explicitly says so.
  - [ ] The repository includes accessible contribution, code-of-conduct, security-reporting and support guidance appropriate for a public project.
  - [ ] Setup, configuration, build, test and deployment documentation is reviewed so an external developer can understand the requirements without access to private accounts, secrets or unpublished internal material.
  - [ ] The repository's public visibility, default branch, issue/discussion settings and release assets are checked before the public announcement; no private deployment configuration or production data is included in release artefacts.
  - [ ] The first public release identifies the project version and links to the MIT License and relevant third-party notices.
- **Dependencies:** US-0001, US-0003

## Outstanding Questions

- [ ] Which candidate technologies best satisfy the accepted product and security requirements?
- [ ] Which hosting and operational platform meets the recovery and privacy requirements at an acceptable cost?
- [ ] What operational policies, including backup destination and retention, must be decided before production?
