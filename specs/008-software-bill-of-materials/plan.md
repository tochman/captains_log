# Implementation Plan: Software bill of materials for each Android build

**Branch**: `039-sbom` | **Date**: 2026-12-12 | **Spec**: [spec.md](spec.md)

## Summary

Every release build writes `app-release.cdx.json` beside `app-release.apk`: a CycloneDX 1.6 JSON file that names the build (version name and code, UTC build time, source revision, clean or not, signed or not), carries the APK's SHA-256, and lists what is inside the app. The same inventory, minus the one thing a package cannot contain (its own checksum), is built into the app, and **Settings > Software information** shows it, with the checksum of the installed package worked out on the device so it can be compared with the file.

Three parts:

1. **A generator** (Node, TypeScript, `tools/sbom/`): merges four sources into one CycloneDX document and validates it. Sources: the Android libraries (resolved by Gradle), the web libraries that actually ended up in the bundle (listed by the web build), the vendored engine (`third_party/whisper.cpp` at its pinned commit, with its numerical library) and the fonts, and the speech-model catalogue as separate downloadable data. Metadata (version, time, revision) comes from one file written once per build so the in-app copy and the file beside the APK always agree.
2. **Gradle wiring** (automatic, no manual step): the Android dependency list is produced inside the build, the generator writes the in-app copy into a generated assets folder before the assets are merged, and after the APK is signed a finalising task writes the file beside it with the APK's checksum, validates it, and fails the build if anything is wrong.
3. **The app**: a small Capacitor plugin that returns the SHA-256 of the installed package (the running APK file), a `SoftwareInformation` section in Settings that reads the built-in copy and shows build information and a grouped, scrollable inventory, and the "not available" state for builds without it.

## Technical Context

**Language/Version**: TypeScript for the generator (a new small workspace `tools`, with its own Vitest config, so its tests and coverage run in `npm test` and `npm run coverage` like the others), the web bundle plugin and the Settings section; Groovy (Gradle) for the wiring; Java for the one-method plugin. Node 22, run with `tsx` like `server/scripts/import-archive.ts`.

**Primary Dependencies**: `@cyclonedx/cyclonedx-library` (build the model, serialise to JSON, validate against the bundled CycloneDX 1.6 schemas; MIT/Apache-2.0; dev dependency only) with its optional validators (`ajv`, `ajv-formats`, `ajv-formats-draft2019`, `spdx-expression-parse`, `packageurl-js`); the CycloneDX Gradle plugin (`org.cyclonedx.bom`, Apache-2.0, build-time only) for the Android dependency graph and its licences. Nothing new is shipped in the app.

**Storage**: none at run time beyond one read-only JSON asset in the app.

**Testing**: Vitest for the generator (fixtures of the four sources: merge, de-duplication, schema validation, required fields, secrets planted in the environment, unknown licences, dirty or missing revision, catalogue equality with `app/src/transcribe/catalogue.ts`), for the Settings section (states, grouping, copy, text scaling classes, axe) and for the plugin adapter. The Gradle wiring and the plugin's native method are checked by a real build, the checksum compare on a device, and the checks in `quickstart.md`.

**Target Platform**: the Android build on the maintainer's computer (macOS, JDK 21, Gradle 8.14, AGP 8.13); the installed app on API 24+.

**Project Type**: mobile app + build tooling.

**Performance Goals**: generation adds seconds, not minutes, to a release build. Hashing an 8 MB APK on the phone when the section opens takes well under a second; it runs off the main thread and only when the section is opened.

**Constraints**: no manual step; no network at generation time beyond what the build already needs; no secrets or journal text in the file; the in-app copy is exactly the file beside the APK except for the package checksum and the "signed" flag, which cannot be known inside it; failing generation fails the build.

**Scale/Scope**: a few hundred components (Android libraries with transitive dependencies, about 25 web modules' packages, 4 native (whisper.cpp, ggml and the two runtime libraries), 1 font family, 4 downloadable models).

## Constitution Check

*GATE: passes before research. Re-checked after design.*

| Principle | Result |
|---|---|
| I Test-first | Pass for the generator and the Settings section (fixtures, fakes). The Gradle wiring and the plugin method cannot run in Vitest; they are covered by the real build, a test that the generator is the only thing the wiring calls, and device checks reported as run or not run. |
| II Coverage gate | Pass: `tools/sbom` and `app/src` are measured; Gradle and Java are outside Vitest coverage as today. |
| III Author's voice | Not affected. |
| IV Explicit approval | Not affected; the section is read-only and sends nothing. |
| V Google Docs is the journal | Not affected. |
| VI Recovery without silent loss | Not affected. |
| VII Privacy & security | Pass and improved: a planted-secret test; the generator reads only build metadata and dependency records, never the environment wholesale, the signing properties or `.env`; no network at run time; no logging of the inventory or checksum. |
| VIII Replaceable providers & simple architecture | Pass. Two build-time dependencies, nothing in the shipped app. The generator is one small program with explicit inputs, not a framework. |
| IX Thadeus LCARS & accessibility | Pass by design: a quiet Settings section built from existing components, system text scaling, axe, copyable values. |

**Re-check after design**: no change. One justified exception below.

## Project Structure

### Documentation (this feature)

```text
specs/008-software-bill-of-materials/
├── plan.md  research.md  data-model.md  quickstart.md  tasks.md
├── contracts/
│   ├── bom-file.md       # what the file contains, and the checks it must pass
│   └── build-info-plugin.md   # the one native method, and the in-app section's data
└── checklists/requirements.md
```

### Source Code (repository root)

```text
tools/sbom/
├── main.ts + run.ts     # CLI: build-info | embedded | final; reads the sources, writes, validates, exits non-zero on any failure
├── apk-check.ts + zip.ts # the final step opens the APK and checks the inventory against it
├── sources/{android,web,native,models}.ts  # fonts are web packages (@fontsource/*), filed as fonts by web.ts
├── build-info.ts        # one file per build: version name and code, UTC time, revision, clean or not
├── bom.ts               # assemble the CycloneDX model; validate; serialise
└── test/…               # Vitest, fixtures only
app/
├── vite.config.ts            # a small plugin writes the list of bundled npm packages (build/sbom-web.json)
├── src/software/             # SoftwareInformation section, reader of the built-in copy, grouping
├── src/screens/SettingsSoftware.tsx
├── src/main.tsx              # wires the reader and the plugin
└── android/app/
    ├── build.gradle                  # cyclonedx plugin; generate-embedded task before the assets are merged; finalise task after signing
    └── src/main/java/org/captainslog/app/BuildInfoPlugin.java   # apkSha256()
docs: epic-06 (US-0606), FEATURES, release plan 0.0.3, CHANGELOG, testing.md, deploy/DEVICE-GUIDE.md
```

**Structure Decision**: the logic that decides what goes in the file is ordinary TypeScript with explicit inputs so it can be tested with fixtures. Gradle only calls it at two points and fails on a non-zero exit. The app reads one asset and one native value.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| Build logic spread over Gradle, a Vite plugin and a Node program | The component list lives in three places (Gradle's resolution, the web bundler's module graph, the vendored engine), and only the build knows each | A hand-kept list would drift, which the spec forbids (FR-S12, assumptions) |
| A native method in the app for the package checksum | A file cannot hold the checksum of the package that contains it | Leaving the checksum out of the app view fails FR-S10 and the story |
