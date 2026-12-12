# EPIC-00: Context

> Epic file — for an overview of all epics see [FEATURES.md](../FEATURES.md).

---

> Establish and record the technical context needed to implement Captain's Log consistently. Stack choices must fit the accepted product, architecture, privacy and reliability requirements. This epic defines how choices are evaluated and documented; it does not preselect technologies.

**Stories:** US-0001, US-0002, US-0003

**Status (2026-12-12):** 🚧 US-0001 in progress, for v0.0.1. 📋 US-0002 planned. ✅ US-0003 released in v0.0.1.

## User Stories

**US-0001: Select and document the core application stack** 🚧 In progress, for v0.0.1
- As a **project maintainer**, in order to **build Captain's Log on a maintainable technical foundation**, I would like to **evaluate and select the core technologies for its Android hybrid application and backend**.
- **Epic:** EPIC-00
- **Priority:** High
- **Complexity:** High
- **Acceptance Criteria:**
  - [ ] Evaluation criteria trace to accepted requirements, including the Android hybrid app MVP, supported Android versions, microphone capture and permissions, owner-only authentication, Google APIs, replaceable transcription and language-model providers, and the absence of a permanent application-owned journal database. *(Not done: ADR 0001 D1 and plan.md's Constitution Check cover most requirements, but no explicit list of evaluation criteria traces them, and microphone capture and Google API fit are not assessed as criteria.)*
  - [ ] Candidate technologies are assessed for compatibility, security support, maintainability, accessibility, and fit with the project's open-source development model. *(Not done: ADR D1 gives one-line reasons per alternative; there is no assessment of security support, licensing or open-source fit.)*
  - [ ] Hybrid app candidates are assessed for Android packaging, access to required device capabilities, app lifecycle behaviour, and a maintainable boundary between the client and backend. *(Not done: the ADR's Kotlin, Flutter and React Native rows give one-line reasons and name lifecycle only as a consequence; no per-candidate assessment of packaging, device capabilities, lifecycle or the client/backend boundary.)*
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

## Outstanding Questions

- [ ] Which candidate technologies best satisfy the accepted product and security requirements?
- [ ] Which hosting and operational platform meets the recovery and privacy requirements at an acceptable cost?
- [ ] What operational policies, including backup destination and retention, must be decided before production?
