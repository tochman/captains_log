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

## R4. Language detection (open: must be measured first)

- **Decision**: the small multilingual model runs `whisper_lang_auto_detect` on the first 30 seconds. Swedish → the Swedish model; English → the English model; anything else, or low confidence → the cloud. Swedish with a few English words must be detected as Swedish.
- **Rationale**: the owner chose automatic detection; the Swedish and English-only models cannot detect.
- **Risk**: the accuracy of `tiny` on the owner's Swedish, English and mixed speech is **not measured**. Task T001 measures it on the spike's fifteen recordings before the router depends on it. If it is not good enough, the fallback is the owner's other options (a language switch on the Record screen).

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
- **Rationale**: it already survives restarts and is shown in the Journal list's "Recordings on this phone".

## R8. Audio into the engine

- **Decision**: the plugin is given the file path inside the app's private storage, decodes with `MediaExtractor` and `MediaCodec`, resamples to 16 kHz mono, and passes floats to the engine in the other process.
- **Rationale**: the spike's decoder took 2 to 3 s per 40 s of Opus and 2 s for AAC, with word error within about 2 points of lossless. Passing a path avoids moving megabytes of audio through the WebView bridge.

## R9. What is not in this feature

On-device composition, an iOS build, a Play Store release (US-0603), mirroring models, and measuring KB-Whisper small on the phone (an owner-run check that decides whether it is offered).
