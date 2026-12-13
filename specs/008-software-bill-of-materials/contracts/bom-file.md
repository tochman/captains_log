# Contract: the bill of materials file

**Name and place**: `app/android/app/build/outputs/apk/release/app-release.cdx.json`, beside `app-release.apk`; `app-release-unsigned.cdx.json` beside an unsigned release APK; `app-debug.cdx.json` beside the debug APK. Each variant has its own file and its own built-in copy, so a debug build is never described as signed with the release key. Produced by `assembleRelease`, not by a separate command.

**Format**: CycloneDX JSON, `specVersion` 1.6, validated against the library's bundled schema in strict mode on every build.

## Must pass (the build fails, naming the check, if any does not)

1. Schema validation.
2. `metadata.component` has a version name and `captainslog:versionCode` that equal the values in `build.gradle`. (This is made when the in-app copy is generated, from the build information that was read from `build.gradle`; the final step rebuilds that information from the copy it embeds, so there it checks the document and the package against each other, not against `build.gradle` again.)
3. `metadata.timestamp` is UTC (`...Z`).
4. `captainslog:revision` is a 40-hex commit, or `unknown` (a warning is printed, the build continues).
5. `components` is not empty and contains at least: the Android libraries, the bundled web packages, `whisper.cpp`, `ggml`, `libc++_shared`, `libomp`, and one entry per catalogue model (scope optional).
6. No component with only a build or test purpose: none of `vite`, `vitest`, `typescript`, `@types/*`, `@capacitor/cli`, `eslint` appears as included.
7. Final file only: the application has a `SHA-256` hash equal to the SHA-256 of the APK beside it, recomputed by the final step.
8. The inventory against the package it describes (`tools/sbom/apk-check.ts`, final step): every native library in the APK is in the inventory and every native component listed is in the APK; the APK's built-in copy is byte for byte the document the file was made from; the web files in the APK are the ones the web list was made from, both ways; and font files in the APK and fonts in the inventory imply each other.
9. No value from the environment or secrets files appears (checked by a test with planted values; at build time by construction, R8).

If generation fails, any file already beside the APK from an earlier build is deleted, so a stale file is never mistaken for this build's.

## Matching an APK to a file

`shasum -a 256 app-release.apk` equals `metadata.component.hashes[SHA-256]` in `app-release.cdx.json`. The same value is shown in the app under Settings > Software information.
