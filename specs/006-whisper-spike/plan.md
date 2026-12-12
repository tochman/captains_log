# Spike Plan: On-device transcription with whisper.cpp

**Spec**: [spec.md](spec.md) | **Date**: 2026-12-12 | **Device**: Galaxy Tab A9+ (`SM-X216B`, Snapdragon 695, 8 cores, about 3.4 GB RAM, Android 15, arm64-v8a), attached as `R92Y504KR0J`.

## Method

1. **Environment** (`T001`): add the Android NDK and CMake to the SDK with `sdkmanager` (not installed now: `~/Library/Android/sdk` has no `ndk/` or `cmake/`), JDK 21 for Gradle. Record the exact versions.
2. **Library** (`T002`): clone `ggml-org/whisper.cpp` at the newest stable release tag and record it. Use its Android example (`examples/whisper.android`: a Kotlin app with a `lib` module that calls the C code through JNI) as the base of a throwaway Gradle project under `spikes/whisper-android/`, building `arm64-v8a` only. Keep what we change small and listed.
3. **Models** (`T003`): download the multilingual `tiny`, `base` and `small` models, and the quantised variants where offered (for example `q5_1`), from the official `ggerganov/whisper.cpp` Hugging Face repository; look for Swedish fine-tuned Whisper models (for example from the Swedish National Library's KBLab) in a form `whisper.cpp` accepts. Record each file's size, SHA-256 and **licence** before use; skip any without a clear permissive licence.
4. **Audio** (`T004`, `T005`):
   - **Scripts**: the eight fictional dictations in `server/test/eval/dictations.json` (about 6 seconds each, Swedish and English) plus two longer fictional scripts per language written for the spike: about 150 words (one minute) and about 750 words (five minutes). Ground-truth text sits next to each script.
   - **Clean baseline**: generate audio with macOS `say` (voice Alva for Swedish, Daniel for English), convert to the two container formats the app records.
   - **Realistic**: the owner reads the same scripts aloud on the tablet. The spike app records with Android `MediaRecorder` into `audio/webm` (Opus) and `audio/mp4` (AAC), the two containers the app's WebView recorder produces.
5. **Decoder** (`T006`): decode both containers to 16 kHz mono PCM with `MediaExtractor` and `MediaCodec` on the device, plus resampling. Time it (Q5).
6. **Harness** (`T007`): a spike screen that picks a model and a recording, runs `whisper.cpp` with a chosen thread count, and writes a JSON result (text, decode time, load time, transcribe time, audio length, model, threads) to the app's files, pulled with `adb`. No UI beyond that.
7. **Scoring** (`T008`, test-first): `server/test/eval/transcribe-eval.ts`, next to the existing composer evaluation and outside `npm test`. It normalises text (case, punctuation, whitespace), computes WER against the ground truth, and compares each on-device result file with the cloud transcriber's result on the same audio, using the existing OpenAI adapter. The WER function has a unit test, written first.
8. **Measurements** (`T009`, `T010`): run each candidate model at 2, 4 and 6 threads on the 6-second, one-minute and five-minute scripts, cold (first load) and warm. Read peak memory with `adb shell dumpsys meminfo` during the run, note any kill or crash, and note the tablet's temperature feel and any throttling after the five-minute run (`dumpsys thermalservice`).
9. **Plugin sketch** (`T011`): wrap the transcription call as a minimal Capacitor plugin method in a scratch copy of the app and call it from the WebView with a recording; enough to show Q6 is feasible and what it costs. Not kept.
10. **Report** (`T012`): fill in `results.md` and give the recommendation against the criteria in the spec.

## Constitution check

| Principle | Result |
|---|---|
| I Test-first | Applies to the scoring code (WER), which is tested first. The Android harness is throwaway measurement code and is not shipped; the spec says so. |
| II Coverage gate | The scoring script is in `server/test/eval/` (outside `src/`, like the existing composer eval) and is documented as not part of `npm test`. Spike code in `spikes/` is outside every workspace and not counted; nothing in it ships. |
| V, VI | No journal data is touched. |
| VII Privacy | Only fictional audio. The cloud baseline sends fictional audio only. No real recording or entry leaves the owner's devices for this spike. Licences checked. |
| VIII Simple architecture | No dependency is added to the product. The decision, if go, will need its own spec because the API and pending flow change. |
| Product constraints | "Planned functionality MUST NOT be described as implemented": the results file says what was measured, on which device, and nothing about the product. |

## Risks

- The NDK, CMake and a first build can take an hour or more of setup.
- 3.4 GB of RAM may force small models only. That is a finding, not a failure of the spike.
- TTS audio is cleaner than speech, so it can flatter every model. The owner-read set decides.
- Speed on the tablet may differ from the phone (Exynos 1580). The report says it was one device.
- Thermal throttling can make later runs slower than earlier ones; runs are ordered and the order is recorded.

## Source layout (throwaway)

```text
spikes/whisper-android/        # Gradle project from the whisper.cpp Android example, arm64-v8a only
spikes/whisper-android/NOTES.md# what was changed, versions, hashes
server/test/eval/transcribe-eval.ts   # WER scoring and cloud comparison (not part of npm test)
server/test/eval/transcribe-eval.test.ts   # unit test of the WER function (runs in npm test)
server/test/eval/spike-scripts.json   # fictional scripts and ground truth for the spike
specs/006-whisper-spike/results.md
```
