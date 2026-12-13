# Data model: Software bill of materials

No server data and nothing stored at run time. Two JSON documents and one native value.

## The bill of materials (CycloneDX 1.6 JSON)

| Part | Content |
|---|---|
| `bomFormat`, `specVersion`, `serialNumber`, `version` | `CycloneDX`, `1.6`, a UUID derived from the revision, the version code and the build time (so the same build gives the same one: `bom.ts:serialOf`), `1` |
| `metadata.timestamp` | the build's UTC time (from build-info, identical in both documents) |
| `metadata.component` | the application: `type: application`, name `Captain's Log`, `bom-ref` `app`, version name, `purl pkg:generic/org.captainslog.app@<versionName>?versionCode=<code>`, properties `captainslog:versionCode`, `captainslog:revision`, `captainslog:treeClean`, `captainslog:signed` (true only for the release variant with the release key), `captainslog:notes` (what the build said about itself, such as an unknown revision, joined with ` | `, only when there is something) and `captainslog:webBundle` (the web files the package holds, comma-joined) |
| application `hashes` | `SHA-256` of the APK (final only) |
| `components[]` | Android libraries (`purl pkg:maven/...`), bundled web packages (`pkg:npm/...`), `whisper.cpp` and `ggml` (`pkg:generic/whisper.cpp@<version>`, the commit in `captainslog:commit` and the source in a `vcs` reference), each with `name`, `version`, `licenses`, and a property `captainslog:source`, one or more of `android`, `web`, `native`, `font` or `model` joined with commas (a library that is both an Android library and an npm package says `android,web`). The native components are `whisper.cpp`, `ggml` and the two runtime libraries `libc++_shared` and `libomp` (`pkg:generic/android-ndk/…`, licence `Apache-2.0 WITH LLVM-exception`). |
| downloadable models | `type: machine-learning-model`, `scope: optional`, SHA-256, size, source address, licence, `captainslog:installedWithApp = false` |
| `dependencies[]` | one entry per component, without edges: the file lists what is inside the app, not which library pulled in which (the transitive libraries are all listed) |

Required for a valid build (beyond the schema): version name, version code, time, revision (or `unknown` with a warning), a non-empty component list, and in the final file the APK hash.

## Build information (what the Settings section shows)

Derived from the embedded document: version name, version code, build time, source revision, tree clean or not, and the component list as `{ name, version, identifier, licence, source }` rows grouped by source. Plus one value from the device: the SHA-256 of the installed package.

## Rules

- The embedded and the final document come from the same build-info file and the same inventory; they differ only in the application's SHA-256 hash (the signed flag is in both, because the build knows it).
- A component without a licence is listed with `unknown`.
- No environment values, paths on the maintainer's computer, account details or journal text appear anywhere.
