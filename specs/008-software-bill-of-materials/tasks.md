---
description: "Task list for the software bill of materials"
---

# Tasks: Software bill of materials for each Android build

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: REQUIRED (constitution I). Tests first and seen failing, in every phase. Coverage stays at 85% or more on all four metrics in every workspace, the new `tools` one included. The Gradle wiring and the Java plugin are checked by a real build and by device checks, reported as run or not run.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel
- **[Story]**: US1 (the file), US2 (the app), US3 (a bad file is never good) from spec.md

---

## Phase 0: Decision gate

- [x] T001 Time-boxed check of the two open points in research.md: (a) the CycloneDX Gradle plugin resolves `releaseRuntimeClasspath` with AGP 8.13 and Gradle 8.14 and reports licences (else the fallback task of R1); (b) Vite 8 exposes the bundled modules per chunk (else the sourcemap or module-id route of R2). Record the outcome in research.md; the rest of the plan does not change.

## Phase 1: The generator (`tools`, fixtures only)

- [x] T002 New workspace `tools` (package, tsconfig, Vitest config with the 85% gate, added to the root workspaces and to `npm test` / `npm run coverage` / `typecheck` / lint); dependency `@cyclonedx/cyclonedx-library` with its validator packages as dev dependencies
- [x] T003 [US1] Tests first, then `build-info.ts`: version name and code read from `build.gradle`; UTC time; revision and clean/not (the submodule included); `unknown` with a warning when there is no git; signed flag from the existence of the signing file only; the environment is not read
- [x] T004 [P] [US1] Tests first, then the sources: `web` (the bundler's package list), `android` (the Gradle plugin's output, local `project :capacitor-*` entries reported once under their npm names), `native` (whisper.cpp and ggml at the pinned commit), `fonts` (attributed to their npm package, not listed twice), `models` (from `app/src/transcribe/catalogue.ts`; a test that it equals the catalogue and the Android copy `ModelCatalogue.java`)
- [x] T005 [US1][US3] Tests first, then `bom.ts`: assemble the CycloneDX 1.6 document (embedded and final variants from one inventory), strict schema validation (a valid fixture passes, a corrupted one fails), the required items one by one (version name, code, time, revision, non-empty components, APK hash in the final file), build/test-only packages never present, unknown licences written as `unknown` and counted
- [x] T006 [US3] Test first: plant secret environment variables, a fake signing file and fake `.env`, journal-like text in unrelated files; the output contains none of them; the generator never reads them
- [x] T007 [US1][US3] Tests first, then the CLI `generate.ts`: `embedded` and `final` modes, a non-zero exit with the failed check's name, a stale `.cdx.json` beside the APK removed on failure, the final step recomputes the APK's SHA-256 and compares

## Phase 2: Build wiring (automatic)

- [x] T008 [P] [US1] Vite plugin writing `app/build/sbom-web.json` (name, version, licence, purl of every package in the bundle); tested against a small fake bundle, then against the real build
- [x] T009 [US1][US3] `app/android/app/build.gradle`: the CycloneDX plugin for the release and debug runtime classpaths; a build-info task; a task that generates the embedded copy into a generated assets folder before the assets are merged; a finalising task after the APK is signed that writes `app-release.cdx.json` beside it and fails the build on any error
- [x] T010 [US1][US3] Build for real: both files beside the APK, the checksum equals `shasum -a 256`; then break it on purpose (rename the engine folder, corrupt the Gradle output) and see the failure and no stale file; record in docs/testing.md

## Phase 3: In the app (US2)

- [x] T011 [US2] Tests first for the TS adapter, then the `BuildInfo` plugin (Java, `apkSha256`, off the main thread, nothing logged) registered in `MainActivity`; extend `app/test/android/manifest.test.ts` for the registration
- [x] T012 [US2] Tests first, then `app/src/software/`: reader of the built-in copy (absent, damaged, valid), grouping by source, rows with `unknown` licences
- [x] T013 [US2] Tests first, then `SettingsSoftware`: every state (loading, ready, not available, checksum unavailable), grouped and scrollable list, collapsed by default, Copy for the checksum and the revision, text follows the system size, every control named, axe with no violations, nothing sent, nothing logged
- [x] T014 [US2] Wire it into Settings in `app/src/main.tsx`, with the reader and the plugin; on a browser the section says "not available"

## Phase 4: Documentation and checks

- [x] T015 [P] Update `docs/features/epic-06-…` (US-0606), `docs/FEATURES.md`, the release plan (US-0606 into v0.0.3), `CHANGELOG.md`, `docs/testing.md`, `deploy/DEVICE-GUIDE.md` (where the file is, how to match it to an APK, the NDK/CMake and `git submodule` notes already there)
- [x] T016 (DONE 2026-12-12 on the A56, except TalkBack, the tablet, airplane mode and the old-build case; see docs/testing.md) Device checks in quickstart.md on the phone (and the tablet if attached): the section, the checksum compare against the file and `adb shell sha256sum`, text scaling, TalkBack if available, airplane mode, an old build; record run or not run in `docs/testing.md`
- [x] T017 Run the full suite, `npm run coverage` (85% or more in every workspace), `npm run lint` and `npm run typecheck`; report exactly what was and was not verified

---

## Dependencies

- T001 first (it can change T004's android source and T008). T002 before T003 to T007.
- T003 to T007 before T009; T008 before T010; T009 before T010.
- T011 to T014 can start once T005's document shape is fixed (the embedded copy is what the app reads); T014 needs T009 to show real data.
- T015 to T017 last.

## MVP

Phase 1 and 2 give the file beside every APK (US1 and US3). Phase 3 gives the in-app view (US2).
