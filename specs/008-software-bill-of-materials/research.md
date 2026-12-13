# Research: Software bill of materials

## R1. How the Android dependency list is obtained

**Decision**: the CycloneDX Gradle plugin (`org.cyclonedx.bom`, 3.x supports Gradle 8.4+; the project uses 8.14.3) configured for the `:app` module's `releaseRuntimeClasspath`, JSON output only, schema 1.6, with licences taken from each component's POM. A fallback if the plugin does not cooperate with AGP 8.13: a small Gradle task that writes the resolved artifacts of `releaseRuntimeClasspath` (group, name, version, file) and the generator reads POM licences itself.

**Why**: Gradle's own resolution is the only source that knows the transitive set after conflict resolution; the plugin reads it and the POM metadata.

**Checked now**: `releaseRuntimeClasspath` resolves (about 300 lines of dependency tree, from `appcompat`, `coordinatorlayout`, `core-splashscreen` and the five Capacitor modules). Capacitor's modules appear as `project :capacitor-*`, local projects whose Java code is in `node_modules`; they are reported once, with the npm package version, not twice.

## R2. The web libraries that ended up in the bundle

**Decision**: a Vite plugin that, at `generateBundle`, walks every chunk's `modules`, maps each module id under `node_modules/` to its package (the closest `package.json`), and writes `app/build/sbom-web.json` (name, version, licence from that `package.json`, and the `purl`). Packages that appear only in tests or in the build tool are never in the module graph, so "used only to build or test" is excluded by construction (FR-S04).

**Why**: reading `package.json` dependencies would list `@types/*`, Vite, Vitest and the Capacitor CLI, which are not in the app, and would miss hoisted production libraries that are declared elsewhere (React is bundled but not declared in `app/package.json`'s `dependencies`).

**Open until implemented**: confirm that Vite 8 (Rolldown) exposes `modules` on output chunks; if it does not, read the sourcemap or `moduleIds` instead. The test fixture covers either shape.

## R3. The speech engine and the fonts

**Decision**: whisper.cpp is a component with the version `1.9.6`, the commit from `git -C third_party/whisper.cpp rev-parse HEAD` (as a `pedigree`/`externalReference` and in the `version` text), licence MIT, `type: library`; ggml (inside it) is a second component with the same commit and MIT, since it is compiled into the same libraries. `@fontsource/antonio` is already an npm component from R2 when its CSS and fonts are bundled, with OFL-1.1; font files are checked to be attributed to it, not listed twice.

**Why**: both are compiled or copied into the package; neither shows up in Gradle or in npm's module graph.

## R4. The speech models

**Decision**: listed under `components` with `type: machine-learning-model` (a component type in CycloneDX 1.6), with `scope: optional`, hashes (SHA-256), licence, the source address as an external reference, and a property `captainslog:installedWithApp = false`. They are generated from `app/src/transcribe/catalogue.ts` (imported by the generator), the same list the app and the Android catalogue use, and a test fails if they differ.

**Why**: spec 007 says the models are not in the app; the inventory must match what the owner is told, and a vulnerable or relicensed model is as much a supply-chain concern as a library.

## R5. The package cannot contain its own checksum

**Decision**: two documents from one generator. **Embedded**: everything except the package checksum and the signed flag, written into a generated assets folder before packaging. **Final**: the same document plus the APK's SHA-256 (as a component hash of the application), written beside the APK after signing (the signed flag is in both: the build knows it). The app hashes the file of the running package (`getApplicationInfo().sourceDir`, `base.apk`) and shows that value.

**Why this is sound**: a sideloaded, single-APK install stores the APK file unchanged, so its SHA-256 equals that of `app-release.apk` as signed. Verified on the A56 (2026-12-12): `adb shell sha256sum` of the installed `base.apk` equals the file's value, and equals what the app shows. The check is
the comparison of `adb shell sha256sum $(adb shell pm path org.captainslog.app | cut -d: -f2)` with the file's value (quickstart step 4). A split install (an app bundle from a store) would differ; this project does not make one, and the section says "installed package" rather than "the APK you built".

## R6. One source for the build's identity

**Decision**: `tools/sbom/build-info.ts` runs once per Gradle build (a task both generation steps depend on) and writes `app/android/app/build/sbom/build-info.json`: version name and code (read from `build.gradle`'s `defaultConfig`, not retyped), UTC time (`new Date().toISOString()`), `git rev-parse HEAD`, whether `git status --porcelain` is empty (the submodule included), and whether the build is signed (the release signing properties exist). With no git, the revision is `unknown` and a warning is printed. The environment is never read for anything else.

## R7. Validation

**Decision**: build the document with `@cyclonedx/cyclonedx-library`'s model and serialiser, then validate the serialised text against the library's bundled CycloneDX 1.6 JSON schema (strict validation, so unknown fields fail). Beyond the schema, the generator checks the spec's own required items (version name, version code, time, revision, component list not empty, APK hash in the final file) and exits non-zero with the name of the failed check. The final step also recomputes the SHA-256 of the APK and compares.

**Why**: schema-valid is not the same as complete; the spec calls an incomplete file an error.

## R8. Secrets and journal text

**Decision**: the generator takes its inputs from files and `git` only, never from `process.env` (except `PATH` for `git`), never reads `~/.config/captains-log/release-signing.properties`, `.env` or the keystore, and only the signed flag (a boolean) is derived from whether the signing properties exist. A test sets known-secret environment variables and files, runs the generator and asserts that none of their values, and nothing from `server/` data, appears in the output.

## R9. Licences

**Decision**: take each component's declared licence (POM `<licenses>`, npm `license`, vendored `LICENSE`); normalise SPDX ids where the declaration is one; keep free-text names as `name`; and when absent write the component's licence as `unknown` (never omitted, FR-S spec edge case) and print a count of unknowns. The Settings section shows "unknown" the same way.

## Convergence decisions (2026-12-13)

- **The inventory is checked against the package it describes** (SC-004). The final step opens the signed APK with a small zip reader and checks that every native library in it is accounted for (whisper.cpp, ggml, and the two LLVM runtimes the NDK adds: libc++_shared and libomp, both listed at the NDK version with the licence `Apache-2.0 WITH LLVM-exception`), that every native component listed is in it, that the package's `assets/public/sbom.json` is exactly the document the file was made from, and that the web files in it are exactly the bundle the web list was made from (the list now records the bundle's file names, `captainslog:webBundle`). A stale web list, a stale APK or a native library the inventory forgot fails the build.
- **`signed` is true only for a release build made with the release key**; a debug build on a machine that has the key says not signed. The embedded copy of a debug build still describes the release classpath (one Gradle dependency report); the file says `signed=false` and the guide says so.
- Metadata-only entries (`type=pom`: BOMs and parent POMs) are left out, since they carry no code in the package. Every licence a component declares is kept and shown.
- **Done later the same day**: the build's warnings are written into the file as `captainslog:notes` and shown in Settings; the engine's commit is taken only when the folder is a repository of its own; every npm licence form is read; the contrast of the muted text is computed from the tokens.
- **Not done**: carrying the Gradle dependency edges into `dependencies[]` (the data model says the file lists what is inside, not who pulled it in).

## T001 outcome (2026-12-12)

- **R1 holds, with a repository change.** `org.cyclonedx.bom` 3.6.1 is published on the Gradle Plugin Portal, not Maven Central, so the root `build.gradle` adds `gradlePluginPortal()` to its buildscript repositories. `:app:cyclonedxDirectBom` with `includeConfigs = ['releaseRuntimeClasspath']` resolves with AGP 8.13 and Gradle 8.14.3 and writes CycloneDX 1.6 JSON: 62 components, licences present for all of them except the six local Capacitor Gradle projects, which carry the version `unspecified` and no licence. The generator maps `capacitor-android|app|browser|filesystem|local-notifications` to their npm packages (version and licence from `node_modules/@capacitor/*/package.json`), merging with the same package's web part into one component; `capacitor-cordova-android-plugins` is generated by `cap sync` and has no code of its own, so it is not listed.
- **R2 holds as designed.** Vite 8 (Rolldown) gives `modules` on each output chunk. The real bundle contains: react, scheduler, react-dom, zod, @fontsource/antonio, and @capacitor/{core, app, browser, filesystem, local-notifications, synapse}. Nothing from the test or build tools. `@captains-log/shared` is our own code, part of the application, not a component.
