# Changelog

All notable changes to Captain's Log are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project aims to follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Fixed

- Saying only today's weekday after "Kaptenens logg" ("Kaptenens logg, söndag." on a Sunday) now gives today's date instead of a question whose answers were all in the past, which showed as "No date chosen yet". "Last Sunday", "förra söndagen" and "i söndags" are still asked about.
- A Swedish dictation that started with a spoken date could be taken for English, because the language model's Swedish collapses when a sentence has a month and a year in it; the text came out as garbage and the date was not read, so the entry would have gone under today. English now has to be clear (at least 0.5 and the likelier) to win; otherwise the recording is Swedish, and a recording where neither language is plausible still goes to the cloud. Measured with a text-to-speech voice, not with the owner's own recording, so please say if it still happens (`spikes/detect-host`, spec 007 research R4).
- An entry is reported as saved only after the journal document has been read back and the entry found in it, as approved, under the day it was saved for. Before, Google answering "done" was enough. If it cannot be confirmed, the entry stays in Pending with "review the document" and the reason is logged as a code. After a save the app says which day it was saved under and offers to open that month's document. Needs the server and the app both updated; an older server still says only "Saved to your journal". (An owner report: an entry added to a day that already had one was reported saved and could not be found. The cause is not known; this makes that visible instead of silent.)

### Changed

- The screen stays on while a recording is in progress and is released as soon as it ends, however it ends (US-0607). The recording state is easier to see: a solid red stop symbol and a blinking red dot beside the time.
- A read that finds no network is tried again twice (after 0.8 and 2 seconds) before the app says "No connection". This is meant for the moment right after returning from another app, when the device may need a moment; saving and other requests that change something are never repeated.
- Settings has one Account block for who is signed in and where the journal goes: the Google Docs card (with its Connected state) is inside it, instead of a separate card above a block that said the same.
- The app now says "device" instead of "phone" in what it shows, since it runs on tablets too: "Transcribed on this device", "Transcribing on this device", "Recordings on this device", and the privacy text.

### Added

- A public landing page at the site root (spec 010). `GET /` now serves one static HTML document to anyone, with no session, no cookie, no JavaScript and no request to another origin: what Captain's Log is, how it works, screenshots with invented text, what is released in v0.0.1 and what is done but untagged or still planned, what happens to a journal, and links to the repository, the contributing guide, the code of conduct, the security policy, the MIT licence and the specification folder. The page is the owner's own instance and offers no sign-up or download. It uses the app's LCARS frame and the Auctum mark beside the title, with Antonio served from the same origin; it fits in the size budget, and its release block is checked against `CHANGELOG.md` so it cannot silently drift. The server serves the screenshots from an allow-list and the two font files, and the Docker image now carries `docs/screenshots`.
- Entries for a past date (spec 009, US-0406). The review shows the date the entry will be saved under, in words with the weekday, and a **Change date** control; an entry can be saved under any date from 2000 to today, in the right month's document (created, with its year folder, if it does not exist) and in the right place among the days already there, newest day first; an entry for the same day goes after the ones already there. A date can also be said at the start of the recording, in Swedish or English ("Create a journal entry for 14 October 2024", "Skapa ett journalinlägg för den 14 oktober 2024", "Igår"): it is recognised by ordinary code, taken out of the draft, shown as the date (with no label), and the original transcription is untouched. A date that is not one date (no year, "3/4/2024", "last Tuesday" / "förra tisdagen") is asked about with its candidates, and the entry cannot be approved until one is chosen; a future date is refused. If the place in the document is not certain (the date's heading twice, an unreadable heading where the new one belongs) nothing is written and the entry needs attention, as before. Entries for today behave exactly as before. A past month's document is created without becoming the journal's current document. API: `journalDate` on the review and on approval.
- A software bill of materials for every Android build (spec 008, US-0606). Building the release APK writes `app-release.cdx.json` beside it: CycloneDX 1.6 JSON with the version name and code, the UTC build time, the source revision (and whether the tree was clean), the APK's SHA-256, and every component in the app with version, identifier and licence (the Android libraries with their dependencies, the bundled web libraries, whisper.cpp and ggml, the font) plus the downloadable speech models as separate, optional data. It is validated against the schema on every build, and the build fails, naming the check, rather than leave an incomplete or stale file. Settings has a quiet **Software information** section with the same build information, the component list, and the checksum of the installed package worked out on the phone, so it can be compared with the file. New workspace `tools` holds the generator; the Android build now also uses the Gradle Plugin Portal for the CycloneDX plugin.
- Transcribing on the phone (spec 007, US-0206). Recordings are turned into text on the phone with whisper.cpp, and only the text is sent to the server; the cloud transcribes only when the phone cannot (no models yet, "cloud only", another language, an unsupported phone, low memory, or the engine failing), and the entry says which one made the text. The speech models are not part of the app: after sign-in the app offers a one-time download (about 147 MB: language detection, Swedish KB-Whisper base, English base), from Hugging Face over Wi-Fi unless you allow mobile data, with progress, cancel, resume and a checksum on every file. Settings has a Transcription section to download, remove, switch to "cloud only", allow mobile data, and download and use KB-Whisper small for better Swedish. The engine runs in its own process, so a crash in it cannot take the app down. The server accepts a transcript with `PUT /api/items/{id}/transcript`, and the privacy information lists the speech model downloads and says audio goes to the provider only when the phone cannot transcribe. Building the app now needs `git submodule update --init` (whisper.cpp is vendored at v1.9.6).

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
