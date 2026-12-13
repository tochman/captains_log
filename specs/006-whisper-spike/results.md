# Results: On-device transcription spike

**Status**: measured 2026-12-12 on two devices. The assistant's recommendation was **conditional** (see the end); **the owner decided "go"** the same day, and it was built as [spec 007](../007-on-device-transcription/spec.md). Nothing here is part of the product; the spike code is in `spikes/whisper-android/`. The notes below marked *Later* were added at convergence, 2026-12-13.

All text and audio are fictional. The deciding set is the owner reading the fictional scripts aloud into the tablet, recorded in Chrome with the same settings the app uses (`getUserMedia({audio: true})`, default `MediaRecorder`, `audio/webm;codecs=opus`). A clean text-to-speech set (macOS voices Alva and Daniel) is reported as a baseline only: it flatters every model.

## Setup

| Item | Value |
|---|---|
| Device | Galaxy Tab A9+ `SM-X216B`, Snapdragon 695 (8 cores), about 3.4 GB RAM, Android 15, `arm64-v8a`. The phone (A56) was **not** measured. |
| `whisper.cpp` | tag `v1.9.6`, commit `96ec4d9823e9d0211944172da35f9f29134af990`, Kotlin app with JNI from `examples/whisper.android`, changes in `spikes/whisper-android/whisper-android-spike.patch` |
| Toolchain | NDK r29 (`29.0.14206865`), CMake 3.22.1, JDK 21, Gradle 8.14.3, AGP 8.13.0, Kotlin 1.9.0 |
| Models | tiny, base and small, 5-bit quantised (`q5_1` for OpenAI Whisper in whisper.cpp format, MIT; `q5_0` for the KBLab Swedish fine-tunes, Apache-2.0), plus the English-only `tiny.en`, `base.en` and `small.en`. Sizes, SHA-256 and licences are in `spikes/whisper-android/NOTES.md`. |
| Cloud baseline | the production adapter (`createOpenAITranscriber`, model `gpt-transcribe`, the adapter default; `TRANSCRIBE_MODEL` is not set locally, so the production setting is unverified), fictional audio only |
| Settings | 6 threads (2 and 4 threads were 10 to 25% slower on the base model), greedy decoding, language fixed to `sv` or `en` |
| Scoring | word error rate (WER) against the script text after lower-casing and removing punctuation (`server/test/eval/transcribe-eval.ts`, unit-tested). WER counts every dropped "eh" or "um" as an error. |

## Q1 Quality: WER on the owner's recordings (lower is better)

**Swedish**: five short recordings (about 7 s each) and one of about 42 s (119 words).

| Model | All six | The 42 s recording | Versus cloud (all / 42 s) |
|---|---|---|---|
| Cloud (`gpt-transcribe`) | 2.1% | 0.8% | |
| KB-Whisper small | **5.2%** | **3.4%** | +3.1 / +2.6 points |
| KB-Whisper base | 7.3% | 8.4% | +5.2 / +7.6 |
| KB-Whisper tiny | 19.3% | 16.0% | +17 / +15 |
| OpenAI small (multilingual) | 19.8% | 20.2% | |
| OpenAI base (multilingual) | 39.6% | 42.9% | |

**English**: two short recordings (about 8 s) and one of about 48 s (138 words).

| Model | All three | The 48 s recording | Versus cloud (all / 48 s) |
|---|---|---|---|
| Cloud (`gpt-transcribe`) | 3.0% | 2.9% | |
| **tiny.en** | **4.8%** | **5.1%** | +1.8 / +2.2 points |
| **base.en** | **4.8%** | **5.1%** | +1.8 / +2.2 |
| small.en | 9.5% | 5.8% | |
| small (multilingual) | 7.7% | 8.0% | |
| base (multilingual) | 10.7% | 11.6% | |
| tiny (multilingual) | 11.3% | 12.3% | |

On the clean text-to-speech set (secondary) the ranking is the same: Swedish cloud 2.5%, KB small 3.1%, KB base 6.8%, KB tiny 8.3%, OpenAI small 10.9%, base 22.4%, tiny 40.6%; English cloud 0.9%, base 2.4%, small 3.6%, tiny 4.8%.

**What the errors are.** Many of the short-clip errors are the models leaving out the spoken "eh" and "um" (clips sv-1 and en-1), which a diary would not miss, and names (a team called "Gamma" became "gammalt"). The 42 s and 48 s recordings contain no fillers, so they are the cleaner measure of how well each model hears ordinary speech.

## Q2 Speed (transcription time on the tablet, 6 threads, `webm` decoded on the device)

| Model | One recording of 42 to 48 s | Real-time factor | Five minutes (TTS, webm) |
|---|---|---|---|
| tiny / tiny.en | 4.8 to 5.0 s | 0.12 | |
| base / base.en | 10 to 12 s | 0.23 to 0.29 | 66 to 68 s for 187 to 204 s of audio (0.33 to 0.35) |
| small / small.en | 41 to 45 s | 0.86 to 1.07 | 209 s for 204 s of audio (1.02) |

- A 60-second recording is two 30-second windows, so base takes about 11 to 16 s and small about 42 to 57 s. The criterion was 30 s or less: **base passes, small fails**.
- The first minute of a recording costs the same as the second: Whisper always works in 30-second windows, so a 5-second clip costs a whole window (base about 3.7 s, small about 15 s). A cold start in a fresh process adds 0.1 to 1.1 s to load the model and a few seconds to the first run.
- Thread count: on the base model (42 s clip) 2, 4 and 6 threads took 13.3, 12.2 and 10.6 s.
- **The example's debug build is 25 times too slow** (base, 5 s clip: 142 s instead of 5 s) because its `lib` module builds the C code unoptimised. Fixed in the patch; anyone starting from this example hits it.

## Q3 Memory and heat

- Peak resident memory, measured in a fresh process: tiny about 280 to 290 MB, base 310 to 345 MB for a minute and 425 MB for 3.4 minutes, small 510 to 610 MB. All under the 1 GB criterion, on a tablet with 3.4 GB.
- No crash or kill in any run. After the longest run (small, 209 s) the system's thermal status read 0 (none). Battery use was **not** measured.

## Q4 Footprint

- Models (5-bit): tiny 30 to 32 MB, base 55 to 60 MB, small 175 to 190 MB. All within the 250 MB limit.
- Native libraries: about 33 MB for `arm64-v8a` in the unoptimised-for-size debug build (six `.so` files); a release build with stripping would be smaller (not measured).
- *Later (2026-12-13), measured on the real build*: the release APK holds the native libraries for `arm64-v8a` only, **4.5 MB** uncompressed in all (six `.so` files, of which `libwhisper` is 0.4 MB), and the whole APK is **8.0 MB**; the 33 MB above was the debug build. The models are not in the APK: they are downloaded after installation (spec 007).
- A Swedish model and an English model together (KB base + base.en, or KB small + tiny.en) would be about 115 to 220 MB. Delivery would be a download on first use with a hash check, or bundled in the app; not decided.

## Q5 Audio path

- The recordings the app makes (`audio/webm` Opus, `audio/mp4` AAC) decode on the device with `MediaExtractor` and `MediaCodec`: about 2.6 to 2.8 s for 40 s of Opus, about 2 s for AAC, 12 s for 3.4 minutes. Resampling to 16 kHz uses a simple box filter. *Later*: the product decodes in a stream, so a long recording is never held at its own rate (`MonoResampler`, spec 007 T045, with JUnit tests against the whole-array version).
- WER from `webm` and `m4a` was within about 2 points of the lossless `wav` of the same recording.

## Q6 Integration (not built in the spike)

*Later*: the plugin was built and checked on both devices in spec 007 (`TranscribePlugin`, run in a separate process so that a crash does not take the app down). The paragraph below is the estimate made in the spike.

A Capacitor plugin was **not** built in this spike; this is an estimate. The harness already has the two parts a plugin would call (`AudioDecoder` and `WhisperContext`), the app already has one small local plugin (`AppSettings`) as a pattern, and the work is: the NDK and CMake in the app's Gradle build for `arm64-v8a`, a plugin method that takes an audio file and a language and returns text on a worker thread, passing large audio by file path instead of through the JSON bridge, and model download and checking. I would expect a few days of work plus a change to the build. Not verified.

## Not verified

*Where it stands after spec 007 (2026-12-13):* the phone was measured (below); the plugin was built (Q6); the dropped "eh" and "um" and a transcript through the composer were checked end to end only by use; **still not measured**: battery drain, a five-minute recording by the owner, a noisy room, the licence of the KBLab training data, and the production `TRANSCRIBE_MODEL` against the baseline. The word error rate **through the app** (spec 007 SC-005) was closed by the owner as not measured, so this spike's numbers remain the only ones. **Language detection was not a question of this spike** (the language was fixed to `sv` or `en`); it is measured in spec 007 research R4, which was amended on 2026-12-13 after a Swedish dictation with a spoken date was taken for English.

- **Only the tablet was measured**, and only one speaker (the owner), in nine short recordings: about 175 Swedish and 165 English words in all. One wrong word on the 42 s recording moves its WER by 0.8 points, so differences of about 3 points are within the noise.
- The phone (A56, a faster processor) was not measured. It may run KB small near the speed limit; that is a guess.
- Battery drain, longer recordings by the owner (5 minutes was only checked with text-to-speech), a noisy room, and a second cloud run were not measured.
- Whether the dropped "eh" and "um" matter, and how the composer treats a wrong word, was not tested end to end.
- The licence of KBLab's training data was not reviewed; only the model licence (Apache-2.0).
- The plugin (Q6) was not built.
- The production `TRANSCRIBE_MODEL` setting was not checked against the one used for the baseline.

## Second device: the Galaxy A56 (phone), measured the same day

`SM-A566B`, Android 16, Exynos 1580, 8 cores, about 7.6 GB RAM, `arm64-v8a`. Same app build, same models, the owner's recordings (webm), 6 threads unless stated.

| Model | The 42 s or 48 s recording | Real-time factor | Peak memory | Tablet for comparison |
|---|---|---|---|---|
| KB-Whisper base (Swedish) | 5.5 to 5.7 s | 0.13 | 417 MB | 10 to 11 s |
| **KB-Whisper small (Swedish)** | **15.7 to 17.4 s** | **0.38 to 0.42** | 600 MB | **41 to 42 s** |
| `base.en` (English) | 5.3 s | 0.11 | | 10 s |
| `tiny.en` (English) | 2.7 s | 0.06 | | 5 s |

- The phone is about 2.5 times faster than the tablet. **KB-Whisper small now meets the speed criterion** (a 60 s recording is two windows, about 16 to 25 s) with 4, 6 or 8 threads (15.7, 17.3 and 16.7 s).
- **Word error is the same as on the tablet**, as it should be (the same models, the same audio): KB small 3.4% to 4.2% on the 42 s recording (cloud 0.8%), KB base 8.4%, `base.en` and `tiny.en` 5.1% on the 48 s recording (cloud 2.9%). The small differences between thread counts are numerical, one word at most.
- **Language detection** gave the same probabilities as on the tablet in all 20 recordings and took about 0.77 s (1.4 s on the tablet).
- Not measured on the phone: the five-minute recording, battery drain and heat.

**Reading it against the criteria:** on the phone, Swedish passes with KB-Whisper small (quality +2.6 to +3.4 points, speed, memory under 1 GB, size 175 MB), and English passes with `tiny.en` or `base.en`. On the tablet, Swedish passes on quality only with small, and it is too slow there. KB-Whisper base is the safe default on both devices.

## Owner decision (2026-12-12): go

The owner judged this enough for a go: the cloud stays as the fallback, and the models are downloaded after installation rather than shipped in the app. The decision and its design are in `specs/007-on-device-transcription/`. The recommendation below is the assistant's reading of the measurements against the criteria that were set before the spike; the owner chose to go despite the Swedish speed result, with KB-Whisper base as the default.

## Recommendation: conditional

Against the criteria the owner confirmed (quality within 5 points of the cloud for both languages, a 60 s recording in 30 s or less, under 1 GB, model 250 MB or less):

- **English passes** with `tiny.en` or `base.en`: 4.8% overall and 5.1% on the long recording (cloud 3.0% and 2.9%), 5 to 10 s per minute, 32 to 60 MB.
- **Swedish does not pass on this tablet with any single model.** KB small has the quality (+3.1 points; +2.6 on the long recording) but takes 42 s per minute, over the speed limit. KB base is fast (10 s per minute) but 5.2 points worse overall and 7.6 on the long recording, just over the quality limit.

So it is not a go, and it is not a no-go: the quality is there for Swedish, but the speed is not, on this device.

**A second, short spike would settle it** (about a day):
1. KB small on the A56 phone, which has the faster processor.
2. Speed-ups for KB small on the tablet: a shorter audio context for short clips, a more aggressive quantisation (for example 4-bit), pinning the threads to the fast cores, and a GPU backend.
3. More Swedish recordings (five more passages of about a minute) to tighten the estimate, since the current set is small.
4. Deciding whether dropped fillers count as errors, and checking a transcript through the composer end to end.

**If a second spike does not get KB small to 30 s per minute on a device the owner uses**, the cloud transcriber stays and the privacy question goes to US-0007 (provider settings).

**If it does**, a "go" still needs its own specification: language routing (a Swedish model and an English model, and what "auto" means), changing the API and pending-item flow so the phone uploads text and not audio, what is kept and for how long, model delivery, offline behaviour, battery, and the plugin.
