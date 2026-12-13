---
description: "Task list for the on-device transcription spike"
---

# Tasks: On-device transcription spike

**Input**: [spec.md](spec.md), [plan.md](plan.md). A spike: time-boxed, nothing ships. The owner confirms the go/no-go criteria in spec.md before T001.

- [x] T000 Owner confirms or changes the go/no-go thresholds in spec.md
- [x] T001 Install the Android NDK and CMake with `sdkmanager`; record the versions in `spikes/whisper-android/NOTES.md`
- [x] T002 Clone `whisper.cpp` at the newest stable tag; create `spikes/whisper-android/` from its Android example for `arm64-v8a`; build and install on the tablet; record the revision
- [x] T003 [P] Choose and download models (`tiny`, `base`, `small`, quantised variants, any Swedish fine-tune that works with `whisper.cpp`); record size, SHA-256 and licence; skip any without a clear permissive licence (Q4)
- [x] T004 [P] Write the longer fictional scripts (about 150 and 750 words, Swedish and English) with ground truth in `server/test/eval/spike-scripts.json`, reusing the existing short dictations; no real content
- [x] T005 Produce the audio: macOS `say` (Alva, Daniel) in webm/Opus and mp4/AAC; and the owner's own readings recorded on the tablet in both containers
- [x] T006 Decode webm/Opus and mp4/AAC to 16 kHz mono PCM on the device and time it (Q5)
- [x] T007 Spike harness: pick model and recording and thread count; write a JSON result (text, decode, load and transcribe times, audio length) to app files; pull with `adb`
- [x] T008 (scoring functions and unit test; the CLI is exercised in T010) Test first, then implement `server/test/eval/transcribe-eval.ts`: text normalisation, WER, comparison with the cloud transcriber on the same fictional audio; the WER unit test is in `server/test/eval/transcribe-eval.test.ts` and runs in `npm test`
- [x] T009 (phases B to E run: TTS audio, the owner's recordings, English-only models) Run the matrix (model × threads 2/4/6 × 6 s / 60 s / 5 min × cold/warm); collect peak memory, crashes and thermal notes; pull results (Q1, Q2, Q3)
- [x] T010 Score every result with T008 for Swedish and English, TTS and owner-read audio, and the cloud baseline
- [x] T011 (SUPERSEDED 2026-12-13: assessed on paper in results.md Q6; the real plugin was built and device-checked in spec 007) Minimal Capacitor plugin sketch in a scratch copy: call a transcribe method from the WebView and get text back; note what it costs (Q6); do not merge
- [x] T012 Fill in `results.md`: tables, what was and was not verified, the recommendation (go, conditional or no-go) against the criteria, and the outline of the follow-up spec if go or conditional
- [x] T013 (DONE 2026-12-12: US-0205 closed in EPIC-02; `spikes/` kept, since specs 006 and 007 refer to its scripts and notes) Update US-0205 in EPIC-02 with the outcome and close or re-plan it; remove or archive `spikes/` as agreed
