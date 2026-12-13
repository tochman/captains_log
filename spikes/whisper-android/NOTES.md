# whisper.cpp on the tablet: spike notes (spec 006)

Throwaway. Not part of the product, not built by CI. Results are in `specs/006-whisper-spike/results.md`.

## Environment (2026-12-12)

| Item | Value |
|---|---|
| Device | Galaxy Tab A9+ `SM-X216B`, Android 15, `arm64-v8a`, 8 cores, about 3.4 GB RAM, platform `holi` (Snapdragon 695) |
| Host | macOS, JDK 21 (Temurin-compatible, `JAVA_HOME` from `java_home -v 21`) |
| Android NDK / CMake | `ndk;29.0.14206865` (r29), `cmake;3.22.1`, installed with `sdkmanager` |
| Gradle / AGP / Kotlin | Gradle 8.14.3, AGP 8.13.0, Kotlin 1.9.0 (the example's Compose compiler 1.5.0 needs Kotlin 1.9.0) |
| `whisper.cpp` | tag `v1.9.6`, commit `96ec4d9823e9d0211944172da35f9f29134af990` (cloned outside the repo, `~/Projects/whispercpp-spike/whisper.cpp`) |
| Base | `examples/whisper.android` (Kotlin app with a `lib` module and JNI), `arm64-v8a` only |

## What was changed from the example (`whisper-android-spike.patch`)

- Gradle wrapper, AGP and NDK versions raised to what is installed here; ABI limited to `arm64-v8a`.
- **`lib/build.gradle`: forced `-DCMAKE_BUILD_TYPE=Release` for the native code.** The example sets it only in the `app` module; the `lib` module's debug variant built the C code unoptimised, which made transcription about 25 times too slow (base model, 5 s clip: 142 s before, 5 s after). Anyone starting from this example hits it.
- `jni.c` and `LibWhisper.kt`: the language and the thread count are parameters (the example hard-codes `"en"` and a fixed thread count); real-time printing off.
- New `AudioDecoder.kt`: wav, webm/Opus and mp4/AAC to 16 kHz mono floats with `MediaExtractor` and `MediaCodec`, box-filter resampling.
- New `BenchActivity.kt`: started with `adb shell am start`; loads a model, decodes a recording, transcribes it N times, and writes one JSON file per run to the app's private `files/results` (model, threads, script id, audio length, load, decode and transcribe times, peak resident memory, text).
- Driver scripts in this folder: `run-bench.sh` (one run, waits for it) and `matrix-b.sh` (the model sweep).

## Models (checksums verified against the Hugging Face LFS hashes)

| File used | Source | Size | SHA-256 | Licence |
|---|---|---|---|---|
| `openai-tiny-q5_1.bin` | `ggerganov/whisper.cpp` `ggml-tiny-q5_1.bin` | 32,152,673 | `818710568da3ca15689e31a743197b520007872ff9576237bda97bd1b469c3d7` | MIT (OpenAI Whisper weights; repo MIT) |
| `openai-base-q5_1.bin` | `ggerganov/whisper.cpp` `ggml-base-q5_1.bin` | 59,707,625 | `422f1ae452ade6f30a004d7e5c6a43195e4433bc370bf23fac9cc591f01a8898` | MIT |
| `openai-small-q5_1.bin` | `ggerganov/whisper.cpp` `ggml-small-q5_1.bin` | 190,085,487 | `ae85e4a935d7a567bd102fe55afc16bb595bdb618e11b2fc7591bc08120411bb` | MIT |
| `kb-tiny-q5_0.bin` | `KBLab/kb-whisper-tiny` `ggml-model-q5_0.bin` | 29,875,738 | `98d46b7d23e5528d006e8a42e29eb0cb39b44bed94e1329f10f57d1fd15c658b` | Apache-2.0 (model card tag `license:apache-2.0`) |
| `kb-base-q5_0.bin` | `KBLab/kb-whisper-base` `ggml-model-q5_0.bin` | 55,295,450 | `aead29b356bca8840e72a8dc2286e2d69e6702639751a1e60cb3c8eacefec546` | Apache-2.0 |
| `kb-small-q5_0.bin` | `KBLab/kb-whisper-small` `ggml-model-q5_0.bin` | 175,209,680 | `6768836a51abc902e420c613153e6d418c90ea2774e913274d02ab23170225b7` | Apache-2.0 |

The KB models are Swedish fine-tunes of Whisper (trained on Swedish only; not scored on English). The licence of the training data was not reviewed.

## How to reproduce

The patch applies cleanly to `whisper.cpp` at `v1.9.6` (checked with `git apply --check`, 2026-12-13). The repository's own `third_party/whisper.cpp` submodule is at that same commit, but apply the patch to a **separate clone**, as below, and not to the submodule, which the app's build uses unmodified.

```sh
export JAVA_HOME=$(/usr/libexec/java_home -v 21)
cd ~/Projects/whispercpp-spike/whisper.cpp && git apply <repo>/spikes/whisper-android/whisper-android-spike.patch
cd examples/whisper.android && echo "sdk.dir=$HOME/Library/Android/sdk" > local.properties
./gradlew :app:assembleDebug && adb install -r app/build/outputs/apk/debug/app-debug.apk
spikes/whisper-android/run-bench.sh openai-base-q5_1.bin 6 <audio.wav> <script id> sv tts 2
```

## Runs (raw result files are outside the repo, in `~/Projects/whispercpp-spike/results/`)

| Phase | Script | What |
|---|---|---|
| A | by hand | thread sweep on the base model, one 42 s clip |
| B | `matrix-b.sh` | every model, the short and one-minute TTS clips |
| C | `matrix-c.sh` | container formats, peak memory in a fresh process, five-minute clips |
| D | `matrix-d.sh` | the owner's own recordings (made with `record/`) |
| E | `matrix-e.sh` | English-only models on the owner's English recordings |

A second fix was needed in the example: the JNI function that returns segment text aborts the VM when a segment ends inside a multi-byte character (Swedish å, ä, ö), so it now returns raw bytes that are joined and decoded once.

`record/` serves a page that records like the app does and saves each take on the host (`python3 serve.py`, then `adb reverse tcp:8765 tcp:8765`).

