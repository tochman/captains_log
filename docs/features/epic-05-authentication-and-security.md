# EPIC-05: Authentication & Security

> Epic file — for an overview of all epics see [FEATURES.md](../FEATURES.md).

---

> Protect access to a personal journal that may contain sensitive information. The application has its own user authentication and a separate Google authorization connection. Secrets and tokens must remain on the server, access must be restricted to the authenticated user, and data should only be transmitted over secure connections.

**Stories:** US-0501, US-0502, US-0503, US-0504, US-0505

**Status (2026-12-12):** ✅ US-0501 released in v0.0.1. ✅ US-0502 released in v0.0.1. 🚧 US-0503 in progress, for v0.0.1. ✅ US-0504 released in v0.0.1. 🚧 US-0505 in progress, for v0.0.1.

## User Stories

**US-0501: Authenticate the journal owner** ✅ Released in v0.0.1
- As a **journal owner**, in order to **prevent other people from accessing my journal application**, I would like to **sign in before using the application**.
- **Epic:** EPIC-05
- **Priority:** High
- **Complexity:** Medium
- **Acceptance Criteria:**
  - [x] The application requires authentication before exposing journal functions.
  - [x] Unauthenticated requests to protected backend endpoints are rejected.
  - [x] The initial deployment can be restricted to a single authorised owner.
  - [x] Session handling uses secure, HTTP-only cookies or an equivalently secure mechanism.
  - [x] The selected session approach works with the installed Android app without exposing session credentials in URLs, logs or insecure client storage.
  - [x] The user can sign out.
- **Dependencies:** US-0601

**US-0502: Protect Google credentials and tokens** ✅ Released in v0.0.1
- As a **journal owner**, in order to **protect access to my Google Drive**, I would like to **have Google OAuth credentials handled securely by the backend**.
- **Epic:** EPIC-05
- **Priority:** High
- **Complexity:** High
- **Acceptance Criteria:**
  - [x] OAuth client secrets and refresh tokens are never sent to the browser or Android app.
  - [x] Tokens are stored using encrypted or managed secret storage appropriate to the deployment.
  - [x] OAuth redirect URIs are explicitly configured and validated.
  - [x] The application requests the minimum Google scopes needed for the journal workflow.
  - [x] Token revocation or expiry is handled without exposing credentials in logs.
- **Dependencies:** US-0301, US-0501

**US-0503: Protect journal content in transit and in application logs** 🚧 In progress, for v0.0.1
- As a **journal owner**, in order to **keep personal journal content private**, I would like to **have the application protect journal text and audio during processing**.
- **Epic:** EPIC-05
- **Priority:** High
- **Complexity:** Medium
- **Acceptance Criteria:**
  - [ ] All production traffic uses HTTPS. *(Not done: the server redirects HTTP, sends HSTS and refuses a non-https PUBLIC_URL in production, but the Caddy/Hetzner deployment has not been built or run, so HTTPS in production is unverified.)*
  - [x] Audio and journal text are not written to application logs by default.
  - [x] Temporary audio files and pending journal text are stored only in protected server-side storage when required for recovery; access is restricted to the authenticated journal owner and authorised processing components.
  - [x] Temporary audio is deleted as soon as successful transcription makes it unnecessary; temporary approved journal text is deleted only after Google Docs confirms the save.
  - [ ] Pending audio and text have a defined maximum retention period and expiry behaviour before production use; expiry must not silently discard a pending item without clear user-facing information. *(Not done: expiry is defined (day 30 notice, deletion at day 37) and shown in the app, but the device notification that keeps it from being silent is unverified, deferred check D-1.)*
  - [ ] The default retention period for unresolved audio or text processing items is 30 days, with a user reminder on day 23. *(Not done: 30 days and the day-23 reminder are implemented and covered by time-simulation tests, but device notifications on day 23 and day 30 were never run, deferred check D-1.)*
  - [ ] The 30-day expiry threshold is surfaced clearly; pending content is never silently discarded. The exact final expiry/discard interaction must be defined before production. *(Not done: the day-30 notice is shown in the app and scheduled as a device notification, but notification delivery is unverified, deferred check D-1.)*
  - [x] Error messages do not expose tokens, secrets or journal content.
  - [x] The application documents which external services receive audio or text for processing.
- **Dependencies:** US-0101, US-0201

**US-0504: Detect unexpected changes to journal documents** ✅ Released in v0.0.1
- As a **journal owner**, in order to **notice changes to my journal that I did not make**, I would like the application to **detect document changes and surface available information about who made them**.
- **Epic:** EPIC-05
- **Priority:** High
- **Complexity:** High
- **Acceptance Criteria:**
  - [x] The application stores the latest known Google Docs revision identifier for each journal document after a verified read or write.
  - [x] Before a write, the application checks whether the document revision has changed since the last trusted state.
  - [x] When a change is detected, the application retrieves available Google Drive revision metadata, such as modification time and modifying user, where the API makes it available.
  - [x] If metadata indicates that another user modified the document, the application clearly flags the change for the journal owner to review.
  - [x] The application can pause further automated writes to the affected document until the owner has reviewed the unexpected change.
  - [x] Missing, incomplete or unavailable revision metadata is never treated as proof that the document is unchanged or trusted.
  - [x] The application explains that Google revision metadata may not expose every individual edit or a complete history of all changes.
  - [x] The application does not accuse another user of malicious activity; it presents the event as an unexpected change requiring review.
- **Dependencies:** US-0301, US-0501, US-0502

## Outstanding Questions

- [ ] Decide whether the application should monitor document sharing permissions in addition to revision changes.
- [ ] Define how the owner reviews and clears a flagged change, including whether a manual comparison with Google Docs version history is required.
- [ ] Confirm the practical availability and granularity of revision metadata for the chosen Google API scopes and document types.

## Accepted Security Decisions

The following decisions were explicitly accepted during the requirements discussion and are the baseline for the initial release:

- The journal is personal and owner-only in the initial version. Sharing or collaborative access is outside the initial scope.
- Captain's Log authentication and Google account authorization are separate concerns; both must be handled deliberately.
- Google access follows the principle of least privilege. Request only the scopes required for the journal workflow.
- OAuth client secrets and tokens remain on the server. Stored tokens must be encrypted or held in an appropriate managed secret store.
- Journal text and audio content must not be written to application logs.
- Temporary audio files are deleted immediately after transcription/processing is complete, subject to the operational limits of the transcription provider and any explicitly documented processing requirement.
- Journal content and audio are transmitted only over encrypted connections.
- Unexpected document changes are surfaced for owner review; automated writes may be paused until the change is reviewed.

These are accepted product/security requirements, not a claim that an implementation or security verification has already been completed.

## Accepted Architecture Decisions

The following architecture direction was explicitly accepted during the requirements discussion:

- The initial implementation may use external services for speech transcription and AI-assisted journal composition.
- Transcription and language-model capabilities must be accessed through replaceable provider integrations or adapters. Application workflows and journal storage must not depend directly on a specific AI vendor's SDK or API.
- This separation must allow a future move to locally hosted or self-hosted AI services without redesigning the journal workflow or Google Docs integration.
- Provider replacement must preserve the same privacy requirements: task-based data minimisation, no model training using journal content, secure transport and minimal retention.
- This is an architectural direction for implementation; it does not mean a local model has been selected or that local processing is part of the initial MVP.

**US-0505: Minimise and protect data shared with external AI services** 🚧 In progress, for v0.0.1
- As a **journal owner**, in order to **receive high-quality transcription and journal composition without unnecessary exposure of private information**, I would like **audio and journal text to be shared with external processing services only to the extent required for the requested task, under strict retention and no-training conditions**.
- **Epic:** EPIC-05
- **Priority:** High
- **Complexity:** High
- **Acceptance Criteria:**
  - [x] The application documents each external provider used for audio transcription, language processing or other AI-assisted functions, and specifies what data each provider receives and for what purpose.
  - [x] Audio is sent only to the transcription service required for the requested transcription; journal text is sent only to the language model or other service required for the requested text operation.
  - [x] The application does not send the entire journal, unrelated entries, or additional personal context to an external service unless the requested operation genuinely requires it.
  - [ ] Data minimisation must not silently remove relevant context in a way that materially degrades transcription or the meaning and quality of the journal entry. The application uses the smallest task-relevant input that preserves the intended result. *(Not done: only the whole transcript is sent, but the quality check with the real composer and transcriber (SC-007) has not been run; the eval ran only against the offline stand-in.)*
  - [ ] Providers must be configured, where supported, so submitted audio and text are not used to train or improve general-purpose models. *(Not done: no no-training or zero-retention setting is configured or verified; this depends on the owner's OpenAI and Anthropic account settings, ADR 0001 D5.)*
  - [ ] Providers and service plans must be assessed for retention, abuse-monitoring logs, deletion capabilities, subprocessors and applicable data-processing terms before production use. *(Not done: ADR 0001 D5 lists the assessment, but the account checks, DPAs and subprocessor records are still open.)*
  - [ ] The selected provider configuration must minimise retention and must not retain content longer than necessary to complete the requested processing, except where a provider's documented and unavoidable retention is explicitly assessed and accepted before use. *(Not done: retention is not minimised or accepted yet; ZDR and EU residency are pending in the owner's accounts, ADR 0001 D5.)*
  - [x] The application does not claim that data is never retained or never used for training unless the applicable provider terms, product configuration and account settings have been verified.
  - [x] Data is transmitted using encrypted connections, and credentials used to access external providers are stored securely on the server.
  - [x] The user-facing privacy information explains which categories of data leave the application, which providers receive them, why they are needed and any verified retention limitations.
- **Dependencies:** US-0101, US-0201, US-0202, US-0502, US-0503


## Outstanding Questions

- [ ] Select the transcription and language-model providers and verify their current API-specific no-training commitments, retention behaviour, abuse-monitoring policies and deletion options.
- [ ] Decide whether any journal context beyond the newly dictated entry is needed for composition, and define the narrowest useful context window.
- [ ] Determine whether the application should offer a user-visible processing mode that avoids sending journal text to an external language model, accepting that this may reduce AI-assisted editing quality.
- [ ] Confirm whether audio should be streamed directly to the transcription provider or temporarily buffered by the application, and document the resulting retention and deletion behaviour.
