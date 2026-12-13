# Captain's Log

**A personal journal, captured by voice.**

Captain's Log is a voice-first personal journaling application. Speak naturally, review the words, and keep the entry in your own Google Docs journal. The idea is simple: your journal should sound like you. AI helps turn spoken thoughts into readable text, but it should not turn a personal reflection into a formal report or replace your way of expressing yourself.

It is an open-source project, built in the open with [SpecKit](https://github.com/github/spec-kit) (see [How we build it](#how-we-build-it-speckit)), and it is **working software**: the owner uses it on an Android phone and tablet against a live server. It is also unfinished, and there is a lot of planned work you are welcome to pick up (see [Contributing](#contributing-and-the-work-that-is-still-open)).

<p align="center">
  <img src="docs/screenshots/record-ready.png" alt="The Record screen, ready to record" width="30%">
  <img src="docs/screenshots/record-recording.png" alt="The Record screen while recording: a red ring, a live level meter, the elapsed time and a solid stop symbol" width="30%">
  <img src="docs/screenshots/review.png" alt="The review step with a fictional entry and the date it will be saved under" width="30%">
</p>

_Screenshots from a Samsung Galaxy A56, with invented text. No real journal content appears in this repository._

## Contents

- [What works today](#what-works-today)
- [How it works](#how-it-works)
- [Your journal stays yours](#your-journal-stays-yours)
- [How we build it: SpecKit](#how-we-build-it-speckit)
- [How requirements are documented](#how-requirements-are-documented)
- [Contributing, and the work that is still open](#contributing-and-the-work-that-is-still-open)
- [For developers](#for-developers)
- [Design references](#design-references)
- [Project policies](#project-policies)

## What works today

Status as of 13 December 2026. Release [v0.0.1](docs/releases/0.0.1.md) (24 stories) is tagged. A set of stories for v0.0.2 and v0.0.3 is done and merged but not yet tagged; the version in the code is `0.0.2-dev`.

**Released in v0.0.1**

- Owner-only sign-in with Google and a separate, least-privilege Google Drive connection.
- Recording on Android (tap to start, tap to stop, up to 10 minutes), with a play-back before anything is sent and handling of recording and upload failures.
- Transcription and composition into readable prose that keeps your voice, in Swedish and English, with the original transcription kept next to the proposed text.
- Review and approval: nothing is saved without your approval.
- Saving into year folders and one Google Docs document per month, newest day first, with later entries of the same day appended in order, and a safe stop when the document's structure is unclear.
- Recovery: bounded retries, no duplicate entries after an uncertain save, pending items kept for 30 days with reminders, and a Pending list to retry or discard.
- Detection of unexpected changes to a journal document, which pauses saving until you have reviewed it.
- A journal metadata manifest in Drive, and a one-off import of an older single-document diary into the monthly structure.
- A mobile-first LCARS-inspired interface and a privacy page listing every external provider.

**Done and merged, to be tagged**

- **Journal index** by year and month, opening each month's document ([spec 005](specs/005-journal-index)).
- **Transcription on the device** with [whisper.cpp](https://github.com/ggml-org/whisper.cpp), so that only the text leaves the device, with the cloud as fallback ([spec 006](specs/006-whisper-spike) spike, [spec 007](specs/007-on-device-transcription)).
- **A software bill of materials** written beside every Android build, with the version, the exact source revision and the APK's checksum, and shown in Settings ([spec 008](specs/008-software-bill-of-materials)).
- **Entries for a past date**: say "create a journal entry for 14 October 2024" and the review shows the date for you to confirm or change; the entry is placed under that day in that month's document ([spec 009](specs/009-past-date-entry)).
- **The screen stays on while you record** (US-0607), and the recording state is easier to see.

**Not built yet** (see the list below): spoken editing and deletion of paragraphs, adding an update to an existing entry, a weekly text backup, opening a specific day from the index, and the rest of the open stories.

The automated test suite has more than 1,300 tests across four workspaces, with an enforced coverage gate of 85% in each. What has and has not been checked on real devices is recorded honestly in [docs/testing.md](docs/testing.md).

## How it works

1. Open Captain's Log in the installed Android app.
2. Tap the record control and speak.
3. The recording is transcribed (on the device when it can be, otherwise in the cloud) and lightly improved for readability.
4. Review the proposed entry next to the original transcription, correct it if needed and check the date it will be saved under.
5. Approve it. It is saved to your journal in Google Docs.

If anything fails, the entry is kept safely and the app says what to do next, instead of losing it.

## Your journal stays yours

- **Your voice matters.** The application may correct obvious transcription errors and improve readability, but it should preserve your meaning, tone and characteristic expressions.
- **You stay in control.** Review an entry before it is saved. Commands that change existing content must identify the target and ask for confirmation.
- **Google Docs is the journal.** Your journal remains readable in your own Google Drive: year folders, one document per month, the newest day at the top. Captain's Log does not keep a second, permanent journal database; the server holds only protected, temporary state for work in progress.
- **Reliability is part of the experience.** A failed transcription or save keeps the pending work and makes recovery clear.
- **Privacy by design.** It is a private, owner-only application: sign-in is required, Google credentials stay on the server, traffic is encrypted, the journal text sent to external AI services is kept to a minimum, and no journal text is written to logs. Providers are replaceable and listed in the app's privacy page. Their retention terms must still be verified by whoever runs a server; these are design requirements, not a compliance claim.

## How we build it: SpecKit

This project is developed with [**SpecKit**](https://github.com/github/spec-kit), spec-driven development with an AI coding assistant. Every non-trivial feature goes through the same steps, and each step leaves a file in the repository under [`specs/`](specs):

| Step | Skill | What it produces |
|---|---|---|
| Principles | `speckit-constitution` | The project [constitution](.specify/memory/constitution.md): test-first, an 85% coverage gate, the author's voice, explicit approval, recovery without silent loss, privacy, mobile-first accessibility. |
| Specify | `speckit-specify` | `spec.md`: what and why, user scenarios, requirements, success criteria. |
| Clarify | `speckit-clarify` | Targeted questions whose answers are written back into the spec. |
| Plan | `speckit-plan` | `plan.md`, `research.md`, `data-model.md`, `contracts/`, `quickstart.md`. |
| Tasks | `speckit-tasks` | `tasks.md`: dependency-ordered tasks, tests first. |
| Check | `speckit-analyze`, `speckit-checklist` | Cross-checks of spec, plan and tasks, and requirement checklists. |
| Implement | `speckit-implement` | The code, task by task, with each test seen failing first. |
| Converge | `speckit-converge` | Compares the finished code with the spec, plan and tasks and appends any unbuilt work as new tasks. |

The skills live in [`.claude/skills`](.claude/skills) and the templates and workflows in [`.specify`](.specify). The assistant instructions for this repository are in [CLAUDE.md](CLAUDE.md). You do not need Claude to contribute: the specs, plans and tasks are plain Markdown, and any editor or agent can follow them.

A finished spec such as [009 past-date entry](specs/009-past-date-entry) shows the whole trail: spec, research, data model, contracts, quickstart and a task list with every task checked off. Two rules from the constitution matter to everyone who contributes:

- **Test first.** A failing test comes before the code; a bug gets a regression test before the fix.
- **No journal text, ever, in tests, fixtures, logs or screenshots.** All test data is invented.

## How requirements are documented

The requirements are organised by product area, not by release, so that a release can take stories from several areas.

- **Epics** are in [`docs/features/`](docs/features), one file per area (context, voice capture, transcription and composition, Google Docs integration, entry management and voice commands, authentication and security, application foundation). [`docs/FEATURES.md`](docs/FEATURES.md) is the overview.
- **User stories** live inside their epic with an ID `US-XXYY` (`XX` is the epic, `YY` the story), the form "As a ..., in order to ..., I would like ...", a priority, a complexity, dependencies and **acceptance criteria as checkboxes**.
- **Status** is in each story's heading: 📋 Planned, 🚧 In progress, ✅ Done, or ✅ Released in vX.Y.Z. A planned story gets `, for vX.Y.Z` once it is assigned to a release.
- **Releases** are planned in [`docs/releases/`](docs/releases), one file per version, with the stories and the order.
- **Specs** in [`specs/`](specs) hold the detailed design and tasks for the stories that have been taken through SpecKit. A story's heading names its spec once there is one.
- **Decisions** are in [`docs/adr/`](docs/adr), real-device and test records in [`docs/testing.md`](docs/testing.md), and changes in [CHANGELOG.md](CHANGELOG.md).

```
docs/features/epic-04-…md   the story and its acceptance criteria   (what the owner wants)
specs/009-past-date-entry/  spec, plan, research, tasks              (how it is built)
docs/releases/0.0.x.md      which stories ship together
```

## Contributing, and the work that is still open

Contributions are welcome, and there is a lot to choose from. Everything below is a planned story with acceptance criteria already written in its epic, so you can start from a clear definition of done. Open an issue first for anything substantial, say which story you want to take, and read [CONTRIBUTING.md](CONTRIBUTING.md).

| Story | What | Where |
|---|---|---|
| US-0401 | Interpret a spoken journal command (create, add, find, edit, delete) | [EPIC-04](docs/features/epic-04-entry-management-and-voice-commands.md) |
| US-0403 | Edit a selected journal paragraph, with preview and confirmation | EPIC-04 |
| US-0404 | Delete a selected journal paragraph, with confirmation | EPIC-04 |
| US-0405 | Add a supplementary update to an existing entry | EPIC-04 |
| US-0306 | Create a weekly readable text backup of the journal | [EPIC-03](docs/features/epic-03-google-docs-integration.md) |
| US-0309 | Open a day directly from the journal index | EPIC-03 |
| US-0004 | Verify reminders on the device clock | [EPIC-00](docs/features/epic-00-context.md), v0.0.2 |
| US-0005 | Verify the app with TalkBack | EPIC-00, v0.0.2 |
| US-0006 | Check that the composed text keeps the author's voice | EPIC-00, v0.0.2 |
| US-0007 | Assess and configure the AI providers' data handling | EPIC-00, v0.0.2 |
| US-0008 | Expire unsent recordings on the device | EPIC-00, v0.0.2 |
| US-0009 | Read heading styles in the journal document | EPIC-00, v0.0.2 |
| US-0603 | Build and distribute the Android application | [EPIC-06](docs/features/epic-06-application-foundation.md) |
| US-0002, US-0010 | Hosting and operations platform; preparing the project for public release | EPIC-00 |

Also welcome: bug reports with steps to reproduce, accessibility and wording fixes, and checks on devices we do not have (other phones, other Android versions). Each of those can be written up as an issue or a short change to `docs/testing.md`.

**Taking a story through the flow**

1. Pick a planned story and comment on or open an issue so that nobody duplicates it.
2. Read its epic entry, the [constitution](.specify/memory/constitution.md) and a finished spec of a similar size.
3. Run `speckit-specify`, then `speckit-clarify`, `speckit-plan` and `speckit-tasks` (or write the same files by hand in `specs/NNN-name/`).
4. Implement task by task, tests first. Keep coverage at 85% or more in every workspace.
5. Run `speckit-converge` and fix what it finds, then update the story's status and the release plan.
6. Open a pull request that links the story and the spec, and says what you ran and what you could not run.

Never include real journal entries, recordings, transcripts, personal data or credentials in an issue, test, screenshot or pull request.

## For developers

### Architecture

- **App** (`app/`): a hybrid Android app: React and Vite packaged with [Capacitor](https://capacitorjs.com/), a few native plugins in Java (the on-device transcription engine, the build checksum, keep-awake and app settings), and an LCARS-inspired interface. Android only for now (arm64).
- **Server** (`server/`): a small Fastify service in Node 22 with SQLite for protected, temporary operational state. It talks to Google (OAuth, Drive, Docs), to the transcription provider and to the language-model provider through replaceable adapters, and it owns all Google credentials. Deployed with Docker and Caddy ([`deploy/`](deploy/README.md)).
- **Shared** (`shared/`): the request and response schemas used by both sides.
- **Tools** (`tools/`): the software bill of materials generator.
- **Google Docs is the journal**, with a plain-text JSON manifest in the project's Drive folder describing the document organisation. The server's state is never a second source of truth.
- **Providers**: [OpenAI](https://openai.com) for cloud transcription, [Anthropic Claude](https://www.anthropic.com) for composition, and on-device [whisper.cpp](https://github.com/ggml-org/whisper.cpp) as the first choice for transcription. All are replaceable.

### Engineering principles

- **Preserve user data.** Read and understand the current Google Docs structure before writing, and never assume an insertion position from stale state.
- **Make writes recoverable.** Stable operation identities and reconciliation of uncertain outcomes, so a lost response never creates a duplicate.
- **Separate workflow from providers.**
- **Minimise sensitive data** sent to external services.
- **Fail safely.** Ambiguous structure or unclear commands lead to a question or a safe stop, never a guessed change.

### Run the checks

```sh
npm install
git submodule update --init   # whisper.cpp, for the Android build
npm test                      # all workspaces
npm run coverage              # enforces the 85% gate in every workspace
npm run lint
npm run typecheck
```

Setting up and updating a server: [deploy/SETUP-GUIDE.md](deploy/SETUP-GUIDE.md) and [deploy/README.md](deploy/README.md). Building and installing the Android app, and checking the installed build against its software bill of materials: [deploy/DEVICE-GUIDE.md](deploy/DEVICE-GUIDE.md). The old single-document diary can be imported with [deploy/ARCHIVE-IMPORT.md](deploy/ARCHIVE-IMPORT.md).

## Design references

These concept images illustrate the intended visual direction. They are design references, not screenshots; the screenshots are at the top of this page.

![Captain's Log — futuristic journal views](docs/Captain%E2%80%99s%20Log_%20Futuristiska%20journalvyer-1.png)

![Captain's Log — Swedish app interface](docs/Kaptenens%20logg%20%E2%80%93%20Svenskt%20appgra%CC%88nssnitt-3.png)

![Captain's Log — recording, review and archive](docs/Kaptenens%20logg_%20inspelning,%20granskning%20och%20arkiv-2.png)

## Project policies

Captain's Log is released under the [MIT License](LICENSE). You are welcome to use, study, modify and distribute it under that license.

- [Contributing](CONTRIBUTING.md)
- [Code of Conduct](CODE_OF_CONDUCT.md)
- [Security policy](SECURITY.md)
- [Support](SUPPORT.md)
- [MIT License](LICENSE)
