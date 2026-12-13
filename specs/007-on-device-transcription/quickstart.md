# Quickstart: validating on-device transcription

## Automated (no real network, models or journal data)

```sh
npx vitest run --root shared
npx vitest run --root server test/integration/transcript-upload.test.ts
npx vitest run --root app test/transcribe test/screens
npm run coverage        # all four metrics at least 85% in every workspace
```

| # | Scenario | Spec |
|---|---|---|
| V1 | The router chooses phone or cloud, with the reason, for every case (cloud only, unsupported device, no model, damaged model, engine failure, other language, low memory) | FR-L07, FR-L14 |
| V2 | Local path: the submit step shows "Transcribing on this device", sends only the transcript, never the audio (every request is recorded and checked), and the review says "Transcribed on this device" | FR-L01, FR-L05, FR-L08, SC-002 |
| V3 | Each failure ends in the cloud path with a plain notice and no crash; a slow transcription does not hand over | FR-L07, SC-003 |
| V4 | One recording at a time, in order; a restart resumes the waiting recording | FR-L05, FR-L15 |
| V5 | Download: progress, cancel, resume, wrong checksum deleted and never used, not enough space, Wi-Fi only, removal | FR-L03, FR-L04, SC-004 |
| V6 | Settings section: state in words, controls, cloud only, better Swedish; axe, keyboard | FR-L04, FR-L14 |
| V7 | Server: `PUT /transcript` creates the entry at waiting-for-composition, is idempotent, refuses a conflict, empty or oversize text and an unauthenticated call; `transcribedBy` is returned; no text in logs | FR-L10, SC-007 |
| V8 | Privacy information says what goes where | FR-L13 |
| V9 | The package contains no model; the catalogue holds a size and SHA-256 for every file | FR-L02, FR-L03, SC-006 |

## On a device (by hand; reported as run or not run)

Done 2026-12-12 and 2026-12-13 with a build installed on the tablet and the phone; what was and was not run is in `docs/testing.md` (not run: model download from scratch on the tablet, pause and resume, Wi-Fi loss, killing the engine, a 60 s dictation on the phone).

1. **Language detection** (T001): the small model's answer for the twenty spike recordings (nine of the owner's, eleven text-to-speech).
2. **Download**: from Settings with Wi-Fi; interrupt and resume; confirm the three default files verify.
3. **Local path**: record a 60 s Swedish and a 60 s English dictation; time to review (at most 30 s); the label says phone; check with the network off that transcribing still works and the transcript waits to be sent.
4. **Fallback**: delete a model and submit (cloud, with the notice); kill the engine process while transcribing (`adb shell am kill`/`pkill`), the app survives and the cloud is used.
5. **Quality**: run the spike scripts through the app and score them (`server/test/eval/transcribe-eval.ts`): Swedish at most 8.5% and English at most 5.5% (SC-005). **Closed by the owner on 2026-12-13 as not measured through the app.**
6. **Phone vs tablet**: the same dictation on both; note the speed, and whether KB-Whisper small is worth offering.
