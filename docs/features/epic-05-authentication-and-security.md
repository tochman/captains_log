# EPIC-05: Authentication & Security

> Epic file — for an overview of all epics see [FEATURES.md](../FEATURES.md).

---

> Protect access to a personal journal that may contain sensitive information. The application has its own user authentication and a separate Google authorization connection. Secrets and tokens must remain on the server, access must be restricted to the authenticated user, and data should only be transmitted over secure connections.

**Stories:** US-0501, US-0502, US-0503

**Status:** 📋 Planned

## User Stories

**US-0501: Authenticate the journal owner** 📋 Planned
- As a **journal owner**, in order to **prevent other people from accessing my journal application**, I would like to **sign in before using the application**.
- **Epic:** EPIC-05
- **Priority:** High
- **Complexity:** Medium
- **Acceptance Criteria:**
  - [ ] The application requires authentication before exposing journal functions.
  - [ ] Unauthenticated requests to protected backend endpoints are rejected.
  - [ ] The initial deployment can be restricted to a single authorised owner.
  - [ ] Session handling uses secure, HTTP-only cookies or an equivalently secure mechanism.
  - [ ] The user can sign out.
- **Dependencies:** US-0601

**US-0502: Protect Google credentials and tokens** 📋 Planned
- As a **journal owner**, in order to **protect access to my Google Drive**, I would like to **have Google OAuth credentials handled securely by the backend**.
- **Epic:** EPIC-05
- **Priority:** High
- **Complexity:** High
- **Acceptance Criteria:**
  - [ ] OAuth client secrets and refresh tokens are never sent to the browser.
  - [ ] Tokens are stored using encrypted or managed secret storage appropriate to the deployment.
  - [ ] OAuth redirect URIs are explicitly configured and validated.
  - [ ] The application requests the minimum Google scopes needed for the journal workflow.
  - [ ] Token revocation or expiry is handled without exposing credentials in logs.
- **Dependencies:** US-0301, US-0501

**US-0503: Protect journal content in transit and in application logs** 📋 Planned
- As a **journal owner**, in order to **keep personal journal content private**, I would like to **have the application protect journal text and audio during processing**.
- **Epic:** EPIC-05
- **Priority:** High
- **Complexity:** Medium
- **Acceptance Criteria:**
  - [ ] All production traffic uses HTTPS.
  - [ ] Audio and journal text are not written to application logs by default.
  - [ ] Temporary audio files are deleted after processing or after a documented short retention period.
  - [ ] Error messages do not expose tokens, secrets or journal content.
  - [ ] The application documents which external services receive audio or text for processing.
- **Dependencies:** US-0101, US-0201
