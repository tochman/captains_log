# Captain's Log — Features

Overview of all epics. Each epic lives in its own file under [features/](features/). Epics are organised by **topic**, not by release. A release can contain stories from several epics.

| Epic | Topic | Status |
|------|-------|--------|
| [EPIC-00](features/epic-00-context.md) | Context: select and document the application stack, hosting platform and development/test tooling | 🚧 In progress |
| [EPIC-01](features/epic-01-voice-capture.md) | Voice Capture: record journal entries in the Android hybrid app using push to talk | 🚧 In progress |
| [EPIC-02](features/epic-02-transcription-and-composition.md) | Transcription & Journal Composition: turn speech into readable journal prose while preserving the author's personal voice | 🚧 In progress |
| [EPIC-03](features/epic-03-google-docs-integration.md) | Google Docs Integration: authenticate, locate monthly journal documents and append new entries under today's date | 🚧 In progress |
| [EPIC-04](features/epic-04-entry-management-and-voice-commands.md) | Entry Management & Voice Commands: find, edit, remove and manage existing journal entries | 📋 Planned |
| [EPIC-05](features/epic-05-authentication-and-security.md) | Authentication & Security: protect the application, Google connection and personal journal data | 🚧 In progress |
| [EPIC-06](features/epic-06-application-foundation.md) | Application Foundation: Android hybrid app with a strongly Thadeus-aligned LCARS identity and operational foundation | 🚧 In progress |

## Initial MVP scope

The first usable version focuses on one simple flow:

1. Open Captain's Log in the installed Android app.
2. Press and hold (or tap to start and stop) the record control.
3. Transcribe the audio.
4. Lightly edit the transcription into coherent diary prose without removing the author's personal tone.
5. Show the proposed text for a quick review.
6. Save the approved entry under today's date in the correct monthly Google document, keeping the newest day at the top and the day's entries in the order they were recorded.
7. Use spoken commands to create entries, append supplementary updates, find content, edit selected paragraphs and delete selected paragraphs. Changes to existing content require target resolution, preview and the appropriate confirmation.

A weekly export of the journal to a readable text backup is part of the initial MVP; backup destination and retention details remain to be defined. A Google Drive metadata manifest is also part of the MVP: it records the journal's document structure, year/month documents and currently active monthly document, without storing journal entry content. Google Docs remains the source of truth for journal content. The initial version does not require an application-owned journal database. Reliable recovery still requires a small amount of durable operational state for pending processing/save jobs and protected temporary storage for audio or text that must survive restarts. This recovery storage is not a second journal or an alternative source of truth; it exists only to complete, retry or safely discard an unfinished operation. Voice-command support is included in the MVP, including supplementary updates, finding content, editing and deleting selected paragraphs. Editing and deletion require explicit target confirmation and document revision checks.

## Story numbering

`US-XXYY`: `XX` = epic number, `YY` = story number within the epic. Status markers: 📋 Planned, 🚧 In progress (being built), ✅ Done (merged to main; "Released in vX.Y.Z" is added when a release includes it).

## Releases

A story names the release that contains it in a `- **Release:**` line. A story with no such line is not yet in any release. The plan and contents of each release are in [releases/](releases/); the release notes are in the [CHANGELOG](../CHANGELOG.md).

| Release | Date | Contents |
|---|---|---|
| [v0.0.1](releases/0.0.1.md) | 2026-12-12 | 24 stories: 12 done, 12 in progress with open criteria |
