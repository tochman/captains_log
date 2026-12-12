# Changelog

All notable changes to Captain's Log are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project aims to follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- Groundwork on the server for transcribing on the phone (spec 007): `PUT /api/items/{id}/transcript` starts an entry from a transcript the phone made, and each entry says whether the phone or the cloud transcribed it. The privacy information now lists the speech model downloads and says audio goes to the transcription provider only when the phone cannot transcribe. Nothing in the app uses it yet.

### Added

- The Journal screen shows an index of the journal by year and month. The newest year is open, each month opens its Google Doc, and a month whose document is gone is shown as unavailable. If Google is not connected or the journal cannot be read, it says so with a next action (US-0308; `GET /api/journal/index`). Linking to a single day is a separate, later story (US-0309).

## [0.0.1] - 2026-12-12

First tagged release: 24 stories, all released. What was left open became six planned stories for v0.0.2 in EPIC-00. Contents and stories: [docs/releases/0.0.1.md](docs/releases/0.0.1.md).

### Added

- A one-off command (`npm run import-archive -w server`) that reads the old single-document diary and creates the year folders and monthly documents in the Captain's Log folder. It dry-runs by default with a report that holds no entry text, keeps text, bold, italic, underline, strikethrough, links, headings and bullet lists, merges repeated dates, writes each month newest day first, verifies each month by reading it back, can be re-run and can undo one month. See `deploy/ARCHIVE-IMPORT.md` and `specs/004-archive-import/`.
- Initial product requirements and MVP scope.
- Open-source contribution and community policy documents.

### Fixed

- A new entry went before the last paragraph of a day (or above the introduction) when the document ended in text.
- Simultaneous saves could create duplicate folders or documents; they are now serialised.
- Discarding an entry while a step was running could keep its text and crash the server.
- Leaving the Record screen mid-recording orphaned the microphone.
- Security: a percent-encoded path such as `/%61pi/items` skipped the owner-session guard and answered without a sign-in. The guard now decides on the matched route and denies by default.

### Added

- Recordings that are stopped but not yet submitted are kept on the phone and listed in Journal, with every recording still on the phone, each with Play, Submit or Upload again, and a confirmed Discard; they count in the attention badge and the upload queue is retried whenever the app returns to the front.
- A notice on every screen when reminders are off, with a button to turn them on; reminders are scheduled at start, on resume and after a save or discard.
- Silent recordings, a lost connection and a withdrawn Google grant each have their own plain state; Disconnect Google is offered whenever a connection record exists.

### Changed

- If a tablet rotates anyway (Android 16 ignores the portrait lock on screens of 600 dp or more), the app stays a 480 px column in the middle of the screen.
- The app is locked to portrait; the owner's name has its own line in the header; type, buttons and navigation are sized for a phone; the splash is 0.8 to 2 seconds.
- The Google `email` scope is no longer requested.
- Production requires the real journal store (`JOURNAL_STORE=google`); `PENDING_GRACE_DAYS` must be at least 1.
- A document that was never verified (found in Drive by name, or after a manifest rebuild) is checked before the first save, and the manifest is validated against its schema.

- Same-day journal entries are now appended to the end of today's date section in the order they were recorded, instead of being inserted above earlier entries.
- README describes the intended product, development status, and contributor entry points.

### Notes

- First tagged release. The Android app is version 0.0.1 (versionCode 6), replacing the untagged 1.4 (versionCode 5) build. Voice commands (EPIC-04), the weekly backup (US-0306) and the distribution story (US-0603) are not in it.

[Unreleased]: https://github.com/tochman/captains_log/compare/v0.0.1...HEAD
[0.0.1]: https://github.com/tochman/captains_log/releases/tag/v0.0.1
