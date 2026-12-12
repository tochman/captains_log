# Captain's Log

**A personal journal, captured by voice.**

Captain's Log is a voice-first personal journaling application. It is being designed to make it easy to capture thoughts as they happen: speak naturally, review the words, and keep the resulting entry in your own Google Docs journal.

The idea is simple: your journal should sound like you. AI can help turn spoken thoughts into readable text, but it should not turn a personal reflection into a formal report or replace your way of expressing yourself.

## For journal users

### Speak, review, keep

The intended everyday experience is deliberately straightforward:

1. Open Captain's Log in the installed Android app.
2. Record a thought using the prominent voice control.
3. Let the application transcribe the recording and lightly improve readability.
4. Review and, if needed, correct the proposed entry.
5. Approve it and save it to your journal in Google Docs.

You remain in control of what becomes part of your journal. Generated text is not meant to be saved without your approval.

### Your journal stays yours

Captain's Log is designed around a few important principles:

- **Your voice matters.** The application may correct obvious transcription errors and improve readability, but it should preserve your meaning, tone and characteristic expressions.
- **You stay in control.** Review an entry before it is saved. Commands that change existing content must identify the target and provide appropriate confirmation.
- **Google Docs is the journal.** Your journal remains readable and accessible in your own Google Drive. Captain's Log does not intend to create a separate permanent journal database.
- **Your entries stay organised.** The planned structure uses year folders and one Google Docs document per month, with the newest day at the top and each day's entries in the order they were recorded.
- **Reliability is part of the experience.** If transcription or saving fails, the application is designed to retain the pending work safely and make recovery clear rather than silently losing it.

### More than dictation

Voice commands are part of the planned first release. The intended command capabilities include:

- Creating a new journal entry.
- Adding a supplementary update to an existing entry.
- Finding journal content.
- Editing a selected paragraph.
- Deleting a selected paragraph.

The application must not guess which entry or paragraph you mean. Editing and deletion require the target to be identified and confirmed before changes are made.

### Privacy by design

A personal journal can contain sensitive information. Captain's Log is therefore being designed as a private, owner-only application.

The current requirements include secure authentication, server-side handling of Google credentials, encrypted data transport, minimising the journal content sent to external AI services, and avoiding journal text or audio in application logs. Temporary audio and processing data should be retained only as long as needed for the workflow and recovery.

External transcription and AI providers are still to be selected and assessed. Their retention, deletion and data-use terms must be verified before production. These are design requirements, not a claim that the application is already implemented or security-certified.

### Why use Captain's Log?

Most people do not think in polished paragraphs, and a useful journal should not require them to. Captain's Log is intended for the moments when a thought is easier to say than to type. It gives you a quick way to capture that thought, keeps you involved in shaping the written entry, and stores the result in a familiar document format that remains accessible in your own Google Drive.

It is being developed as an open-source project. That means the code, product direction and design decisions can be inspected, discussed and improved in the open. The project is not yet a finished or production-ready service; contributions and thoughtful feedback can help shape it as it develops.

## Development status

Captain's Log is under development and is not yet usable as a real journal. The first feature, the core flow from voice capture to an approved entry saved in Google Docs ([spec 001](specs/001-mvp-journaling-flow/spec.md)), is built and tested (merged from the `001-mvp-journaling-flow` branch):

- owner-only sign-in with Google and a separate, least-privilege Google Drive connection;
- recording, review with the original transcription alongside, and approval before anything is saved;
- saving into year folders and monthly Google Docs, appending same-day entries after earlier ones under today's date, with a safe stop when the document's structure is unclear;
- recovery: bounded retries, no duplicate entries after an uncertain save, pending items kept for 30 days with reminders;
- unexpected changes to a journal document are flagged and pause saving until you have reviewed them;
- a mobile-first LCARS interface and a privacy page listing each provider.

Transcription (OpenAI) and composition (Anthropic Claude) adapters and a Hetzner + Caddy deployment setup ([`deploy/`](deploy/README.md)) exist. Still missing before real use: the provider account checks in [ADR 0001 D5](docs/adr/0001-stack-hosting-tooling.md) (data retention, EU processing, DPAs), a first real deployment, and testing on an Android device. Voice commands and the weekly text backup are later features.

The initial scope also includes voice commands, recovery from interrupted processing and saving, and a weekly readable text backup. Some implementation details and operational policies remain to be resolved before production.

All feature epics and user stories are tracked in the [feature overview](docs/FEATURES.md).

## Visual design references

The following concept images illustrate the intended mobile experience. They are design references for the product's visual direction and workflow, not screenshots of an implemented application.

### Voice-first journal experience

![Captain's Log — futuristic journal views](docs/Captain%E2%80%99s%20Log_%20Futuristiska%20journalvyer-1.png)

### Swedish application interface

![Captain's Log — Swedish app interface](docs/Kaptenens%20logg%20%E2%80%93%20Svenskt%20appgra%CC%88nssnitt-3.png)

### Recording, review and archive

![Captain's Log — recording, review and archive](docs/Kaptenens%20logg_%20inspelning,%20granskning%20och%20arkiv-2.png)

## Open source

Captain's Log is released under the [MIT License](LICENSE). You are welcome to use, study, modify and distribute the project in accordance with that license.

Contributions are welcome. Before opening an issue or pull request, please read [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md). Please do not publish private journal data, credentials, access tokens or unreported security vulnerabilities in issues or discussions. See [SECURITY.md](SECURITY.md) for responsible vulnerability reporting.

## For developers

### Product and architecture direction

The initial architecture is intentionally modest:

- The MVP client is a hybrid application for Android phones. Its interface is mobile-first and packaged to run as an Android app; the hybrid framework remains to be selected.
- A standalone browser application and iOS application are outside the MVP.
- Voice is the primary input method.
- Speech transcription and AI-assisted composition are accessed through replaceable provider integrations, avoiding direct coupling between the journal workflow and one AI vendor.
- Google Drive and Google Docs provide the permanent journal storage and readable document interface.
- A plain-text JSON manifest, `captains-log-manifest.json`, in the dedicated Captain's Log project folder describes the journal's document organisation and identifies the active monthly document. It contains metadata, not journal entries.
- A small amount of protected operational state may be used for pending processing and save recovery. This is not a second journal or source of truth.

The planned Drive organisation is a dedicated project root folder, year folders beneath it, and one Google Docs document per month. The application should preserve existing journal content and structure rather than rebuilding or reformatting the user's documents.

### Engineering principles

- **Preserve user data.** Read and understand the current Google Docs structure before writing. Never assume an insertion position based on stale document state.
- **Make writes recoverable.** Use stable operation identities and reconcile uncertain write outcomes before retrying, so a lost response does not create duplicate entries.
- **Separate workflow from providers.** Transcription and language-model providers should be replaceable without redesigning the journal workflow or storage integration.
- **Minimise sensitive data.** Send only task-relevant content to external services and verify provider terms and configuration before production use.
- **Fail safely.** Ambiguous document structure, unclear voice commands and uncertain targets must lead to clarification or a safe stop, not a guessed change.

### Requirements and planning

The repository organises requirements by product area rather than release:

- [EPIC-00 — Context](docs/features/epic-00-context.md)
- [EPIC-01 — Voice Capture](docs/features/epic-01-voice-capture.md)
- [EPIC-02 — Transcription & Journal Composition](docs/features/epic-02-transcription-and-composition.md)
- [EPIC-03 — Google Docs Integration](docs/features/epic-03-google-docs-integration.md)
- [EPIC-04 — Entry Management & Voice Commands](docs/features/epic-04-entry-management-and-voice-commands.md)
- [EPIC-05 — Authentication & Security](docs/features/epic-05-authentication-and-security.md)
- [EPIC-06 — Application Foundation](docs/features/epic-06-application-foundation.md)

See [docs/FEATURES.md](docs/FEATURES.md) for the current MVP scope and story index.

## Project status

Captain's Log is a work in progress. The descriptions above explain the intended product and accepted direction; they should not be read as a list of features that are already available.

## Community and project policies

- [Contributing](CONTRIBUTING.md)
- [Code of Conduct](CODE_OF_CONDUCT.md)
- [Security policy](SECURITY.md)
- [Support](SUPPORT.md)
- [MIT License](LICENSE)
