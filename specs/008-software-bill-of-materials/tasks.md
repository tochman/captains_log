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

---

## Phase 6: Convergence (2026-12-13)

Found by assessing the code against spec, plan and tasks (speckit converge) and by looking inside the built APK.

- [x] T018 HIGH: `libc++_shared.so` and `libomp.so` were in the APK but not in the inventory (SC-004 did not hold); list both as native components at the NDK version with their licence, require them in the check, and pass the NDK version from the Android build per FR-S04, SC-004 (missing)
- [x] T019 HIGH: the only check of "included vs build-only" was a deny-list over fixtures; open the APK in the final step and check native libraries, web files and the built-in copy against the inventory, in both directions, with a test per failure per SC-004, FR-S12 (partial)
- [x] T020 The web list could come from another web build than the one in the APK; record the bundle's file names in it and in the document and fail on a mismatch per research R2 (partial)
- [x] T021 The final step compared the file with itself and could describe a stale APK; require the package's built-in copy to equal the embedded document per FR-S06 (partial)
- [x] T022 A debug build with the release key on the machine said "Signed with the release key"; say signed only for a release build per the edge case "debug or unsigned" (contradicts)
- [x] T023 Metadata-only `type=pom` entries were listed as components; leave them out per FR-S04 (partial)
- [x] T024 Only the first licence was shown, and the second source's licences were dropped in a merge; keep and show every licence per the spec's licence assumption (partial)
- [x] T025 A screen reader could be given a list item's label instead of its licence and identifier; drop the label per FR-S13 (partial)
- [x] T026 The plan promised a test of the Gradle wiring; add one per plan, constitution I (missing)
- [x] T027 Document the unsigned and debug file names, the real source layout, the flat `dependencies[]` and the debug classpath note per FR-S09, plan, data-model (partial)
- [x] T028 (DONE 2026-12-13: the build's warnings are written as `captainslog:notes` and shown in Settings) A note in the file for an unknown revision, not only in the build log, per the edge case "no source history" (partial, low, deferred)
- [x] T029 (DONE 2026-12-13) Take the engine's commit only when `third_party/whisper.cpp` is a repository of its own, with a dirty-submodule test, per R6 (partial, low, deferred)
- [x] T030 (DONE 2026-12-13: `tools/sbom/licence.ts`) Read npm `licenses` array and object forms per the licence assumption (partial, low, deferred)
- [x] T031 (DONE 2026-12-13: contrast computed from the tokens in `app/test/ui/contrast.test.ts`, muted text on both panels is above 4.5:1; the Settings screen's open time is not timed, since the section is closed by default and does no work until it is opened) Check muted-text contrast against the token values by computation, and time the Settings screen, per SC-006, FR-S13 (partial)

## Phase: Convergence (2026-12-13)

Assessed again after later changes (a read-only audit, each finding checked). T007 above names the command `generate.ts`; the files are `tools/sbom/main.ts` and `run.ts` (left as written, this file is append-only). The audit found the KeepAwake plugin correctly outside the inventory: it is the app's own code, adds no library and no dependency.

- [x] T032 Tests first, then `tools/sbom/apk-check.ts`: font files in the package and fonts in the inventory must imply each other (SC-004, FR-S04, R3); before, eight `antonio` font files were in the APK with nothing tying them to the inventory.
- [x] T033 Tests first, then `app/android/app/build.gradle`: one build information file, one in-app copy and one final file **per variant** (`sbomBuildInfoRelease`, `sbomEmbeddedDebug`, and so on); `signed` is true only for the release variant with the release key. Before, asking for both variants in one run gave the debug build `signed: true`, which was found by running it. Checked on a clean build of both variants (see `docs/testing.md`).
- [x] T034 `contracts/bom-file.md` says that check 2 is made when the in-app copy is generated and what the final step checks, lists the package cross-checks and the three file names; `data-model.md` has `captainslog:notes`, `captainslog:webBundle`, the source values (comma-joined, `model`), the runtime libraries and a serial number that follows the build; `plan.md` counts four native components; "phone" is "device" in the spec, plan, contracts and two code comments.
- [x] T035 `docs/testing.md` and the epic say what was run (the debug variant, both variants in one run), and that the counts have moved (72 components, more tests).
- [x] T036 (DONE 2026-12-13 on the Galaxy Tab A9+: Software information, airplane mode, a build without the file, and the accessibility tree; **TalkBack itself was not run** and three Settings switches show no name in the tree, left for US-0005; real-build break tests of the convergence checks were **not** run and stay covered by the unit tests only; results in `docs/testing.md`) **Owner decision (device):** Software information on the Galaxy Tab A9+, with TalkBack, with airplane mode, and from an older build without the file ("not available"). Not run (T016 above says so). Real-build break tests of the convergence checks (a native library missing, a stale web list, a stale built-in copy) were not run either. Offered to the owner as a decision.

