# Contract: the build-info plugin and the in-app section

## Plugin `BuildInfo` (Capacitor, Android, Java)

| Method | Result |
|---|---|
| `apkSha256()` | `{ sha256: string }`, lower-case hex, of the file of the running package (`getApplicationInfo().sourceDir`); rejects with `{ code: 'unavailable' }` if it cannot be read. Runs off the main thread. Logs nothing. |

No path is returned, and no argument is accepted.

## The built-in copy

`sbom.json` in the app's web assets (served from the app's own origin, read with `fetch('/sbom.json')`; no network). Absent in a browser or an old build.

## Settings > Software information (`SettingsSoftware`)

States: **loading**; **ready** (build information, then the inventory grouped by source: Android libraries, Web libraries, Speech engine, Fonts, Downloadable speech models); **not available** (no built-in copy: says so, shows nothing else); **checksum unavailable** (the rest is shown, the checksum line says it could not be worked out).

Rows: label and value, values selectable, a Copy button for the checksum and the revision. Components: name, version, identifier, licence (`unknown` when so). The section is collapsed by default behind a heading button, small text using the system text size, no colour-only meaning, every control named.

Nothing leaves the device; nothing is logged.
