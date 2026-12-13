# Research: Transcribe on the phone, with the cloud as fallback

Measurements are in `specs/006-whisper-spike/results.md`.

## R1. Engine and where it runs

- **Decision**: `whisper.cpp` v1.9.6 at a pinned commit, built for `arm64-v8a`, with the spike's changes: optimised native build (the example's library module built unoptimised and was 25 times too slow), language and thread parameters, UTF-8-safe text (a segment can end inside å, ä or ö and `NewStringUTF` aborts the VM). It runs in a **separate Android process** (a bound service with `android:process=":whisper"`).
- **Rationale**: it ran every model on the tablet at 6 threads with predictable speed and memory (peak under 620 MB). The abort in the spike shows a native failure can kill the host process; a separate process keeps the app and the recording alive and lets the app fall back to the cloud.
- **Alternatives**: TFLite Whisper (rejected: tiny-class models only, poor Swedish); in-process engine (rejected: crash risk); Google's on-device speech service (not evaluated; Swedish and mixed-language behaviour unknown).

## R2. What is bundled and what is downloaded

- **Decision**: the engine (native `.so` libraries and the plugin) is in the app. Models are downloaded.
- **Rationale**: the owner does not want models in the app; they are data (30 to 190 MB). Google Play's policy forbids downloading executable code, so the engine, which is code, has to ship with the app; it is small by comparison (about 33 MB unstripped in the spike's debug build, less when stripped, `arm64-v8a` only).

## R3. Models

- **Decision**: three files by default (5-bit quantised, whisper.cpp format):
  - detection: OpenAI `tiny` multilingual (`ggml-tiny-q5_1.bin`, 32,152,673 bytes, MIT);
  - Swedish: KB-Whisper base (`ggml-model-q5_0.bin`, 55,295,450 bytes, Apache-2.0);
  - English: OpenAI `base.en` (`ggml-base.en-q5_1.bin`, 59,721,011 bytes, MIT).
  Optional: KB-Whisper small (175,209,680 bytes) for Swedish. About 147 MB for the defaults; the exact total is in the catalogue and shown to the owner.
- **Rationale**: the spike's best fit per language that meets the speed limit on the tablet. `tiny.en` gave the same word error as `base.en` on the owner's English recordings (4.8%) at half the time and size, and may replace it after the phone is measured. SHA-256 values are in `spikes/whisper-android/NOTES.md` and in the catalogue.

## R4. Language detection (measured 2026-12-12, tablet)

- **Decision**: the small multilingual model (`tiny`, 32 MB) runs `whisper_lang_auto_detect` on the first 30 seconds (about 1.4 s on the tablet). The app **compares only Swedish and English**: as first decided the language with the higher probability won, and **since 2026-12-13 English wins only when it is the likelier and at least 0.5** (see "Found 2026-12-13" below; the table and the result paragraph describe the first rule). If the two together are below 0.10, the recording is in some other language and goes to the cloud. Swedish with a few English words must come out as Swedish.
- **Rationale**: the owner chose automatic detection; the Swedish and English-only models cannot detect. Asking for the top of all 99 languages is wrong too often on short clips, because the top guess can be Finnish or Norwegian.
- **Measurement** (`spikes/whisper-android/detect-all.sh`, 20 recordings; probabilities of Swedish and English):

| Recording | Swedish | English | Result with the Swedish-or-English rule |
|---|---|---|---|
| owner sv-1, sv-2, sv-3, sv-4 (about 7 s) | 0.68, 0.79, 0.23, 0.74 | 0.04, 0.00, 0.07, 0.01 | all Swedish ✓ |
| owner mix-1 (Swedish with English words, 6 s) | 0.12 | 0.02 | Swedish ✓ (the top of all languages was Latvian) |
| owner sv-min1 (42 s) | 0.95 | 0.01 | Swedish ✓ |
| owner en-1, en-2, en-min1 | 0.00, 0.00, 0.00 | 0.98, 0.91, 0.98 | all English ✓ |
| text-to-speech sv-1 to sv-4, min1, min5 | 0.78 to 0.98 | 0.00 to 0.02 | all Swedish ✓ |
| text-to-speech en-1, en-2, min1, min5 | 0.00 | 1.00 | all English ✓ |
| text-to-speech mix-1 | 0.05 | 0.35 | English ✗ (the synthetic voice made the English words dominate) |

- **Result** (under the first rule, before 2026-12-13): the gate set in the tasks (every owner recording right, the mixed one as Swedish, at most one text-to-speech clip wrong) is met with this rule: 19 of 20 right, and the one wrong is a synthetic mixed clip. It is **not** met by simply taking the top language (the owner's mixed clip comes out as Latvian).
- **Found 2026-12-13, after an owner report** (a Swedish dictation that began with a spoken date was transcribed as English, which gave garbage text and "today" as the date): the model's Swedish **collapses when the sentence has a spoken month and year in it**, and the rule "the likelier of the two wins" then decides on noise. Measured on a computer with the same model, the same call and the text-to-speech voice Alva (`spikes/detect-host`; invented sentences; **not the owner's voice, and the owner's own recording was not measured**):

| Swedish sentence | Swedish | English | Old rule | New rule |
|---|---|---|---|---|
| "Idag gick jag längs hamnen och såg färjan komma in." (3 s) | 0.54 | 0.18 | sv | sv |
| "Skapa ett journalinlägg för igår." (2 s) | 0.52 | 0.13 | sv | sv |
| "Journalinlägg för den fjortonde oktober." (3 s) | 0.34 | 0.07 | sv | sv |
| "Skapa ett journalinlägg för den tjugonde mars tjugohundratjugosex." (4 s) | 0.06 | 0.14 | **en** | sv |
| "Skapa ett inlägg för den tjugonionde mars. Det var en kall dag och jag drack kaffe vid kiosken." (6 s) | 0.05 | 0.15 | **en** | sv |
| "Skapa ett inlägg för den tjugonionde mars tjugotjugosex. Idag gick jag längs hamnen." (6 s) | 0.00 | 0.07 | en | cloud |
| English sentences, two of them (3 to 4 s) | 0.00 | 1.00 | en | en |

- **New rule (spec FR-L09 amended)**: below 0.10 together is still "other" (the cloud). Otherwise **English wins only when it is both the likelier and at least 0.5**; anything else is Swedish. This matches every earlier measurement (the owner's English clips were 0.91 to 0.98; the text-to-speech mixed clip, 0.05 against 0.35, is now Swedish, as it should be) and the new ones. **The cost**: an English dictation that the model scores below 0.5 would now be decoded as Swedish and come out wrong; none of the measured English clips was near that, but the sample is small.
- **What stays uncertain**: short clips are the weak spot (the owner's sv-3 has only 0.23 for Swedish, still three times English). Nine owner recordings are a small sample. A very short or mixed dictation can be mis-detected; the result is then a poor transcript, not a crash. The phone has not been measured.

## R5. Downloads

- **Decision**: Hugging Face `resolve/main` URLs over HTTPS, an HTTP `Range` resume, a `.part` file renamed after the SHA-256 and size match, a free-space check first, Wi-Fi only by default (the plugin asks the network type), cancel, and removal. Progress is reported to the app.
- **Rationale**: the owner's choice; no server work. A third party hosts the files, so a missing or moved file only means the cloud keeps working.
- **Not done here**: mirroring the files on the owner's server or in a GitHub release.

## R6. How the app and the server meet

- **Decision**: a new `PUT /api/items/{id}/transcript` takes the transcript and starts the entry at "waiting for composition" with `transcribed_by = PHONE`. The audio endpoint stays and sets `CLOUD`. The same entry identity is used for both, so if the local way fails after the phone has started, the same entry is uploaded as audio.
- **Rationale**: it reuses the existing stages, retention and recovery (spec 001 FR-032 to FR-038) with the smallest server change. A transcript is already a retained blob kind.
- **Constraint**: the transcript is composed in the same way, so spec 001 FR-014 and the author's-voice rules are untouched.

## R7. Where the work waits

- **Decision**: a recording the owner submitted but the phone has not finished transcribing stays in the existing phone-side queue (`pending-audio`) with a state of "to transcribe", and is resumed on the next app start. One recording at a time.
- **Rationale**: it already survives restarts and is shown in the Journal list's "Recordings on this device".

## R8. Audio into the engine

- **Decision**: the plugin is given the file path inside the app's private storage, decodes with `MediaExtractor` and `MediaCodec`, resamples to 16 kHz mono, and passes floats to the engine in the other process.
- **Rationale**: the spike's decoder took 2 to 3 s per 40 s of Opus and 2 s for AAC, with word error within about 2 points of lossless. Passing a path avoids moving megabytes of audio through the WebView bridge.

## R9. What is not in this feature

On-device composition, an iOS build, a Play Store release (US-0603), mirroring models, and measuring KB-Whisper small on the phone (an owner-run check that decides whether it is offered).

## Convergence decisions (2026-12-13)

- **Added at the second convergence (2026-12-13):** a device with less than 2.5 GB of RAM is reported as unsupported (`memory`) and uses the cloud: the threshold sits in `TranscribePlugin.java` and was not in any artifact until now; "Wi-Fi only" means an **unmetered** connection (a hotspot or a metered Wi-Fi counts as mobile data), and the message says so; files in the models folder that are not in the catalogue are removed automatically when the app starts (the spec said "offered for removal"; it is amended).

- **The APK is arm64-only**, so a 32-bit or x86 device cannot install it at all; "unsupported phone, use the cloud" applies to a 64-bit ARM phone without half-precision arithmetic, with Android older than 8 (API 26), or with too little memory. Settings now says which.
- **A stuck engine is ended.** `WhisperClient` no longer waits for ever: with no message from the `:whisper` process for 180 seconds (progress arrives at every percent) it ends that process and the recording goes to the cloud; the next request starts the engine again. Slowness that still makes progress is never a failure.
- **A refused transcript falls back to the cloud.** If the server answers the phone's text with 400, 404, 405, 413 or 422 (an older server without the route, text that is too long) the kept text is deleted and the recording is uploaded for the cloud, with the notice "The server could not take the text from this device". Network errors and 5xx keep the text and retry.
- **A recording discarded while the phone works on it is not sent.** The deliverer checks that it is still queued before saving a transcript, before sending one and before uploading audio; a kept transcript is deleted with it.
- **Order and one run at a time.** The queue lists recordings oldest first (by when each was written) and the upload run is shared if asked twice.
- **Wi-Fi only means all the way**: the download re-checks the network each second and stops (keeping what is fetched) if Wi-Fi goes; an early end of the stream is a lost connection, not a damaged file; a second download of the same model is refused; a model being downloaded cannot be removed under the download; a model the engine cannot load is removed so it shows as not downloaded.
- **The offer stays** after Download as a progress line with Cancel, and says why a download stopped; the review of an entry says why the cloud was used on every screen that opens it (the reason is remembered by id); a recording on the Journal list shows "Transcribing on this device, 40%" or "Sending to the server"; the engine's process may use a large heap; the libraries' own logging is silenced.
- **Done later the same day**: a recording is decoded in a stream (`MonoResampler`, 16 kHz mono straight away; about 38 MB for ten minutes instead of several times that); each verified model has a record of its SHA-256 beside it, a model downloaded before that is checked once when the app starts (shown as "Checking the file…"), a catalogue change invalidates an old file, files that are not in the catalogue are removed; a request-level test shows that nothing but the text goes over the network on the local path.
- **Not done**: SC-005 through the app (T027).

