# Quickstart: validating Software bill of materials

## Automated (no network at run time, no secrets)

```sh
npx vitest run --root tools           # the generator against fixtures
npx vitest run --root app test/software # the Settings section and its reader
npm test && npm run coverage && npm run lint && npm run typecheck
```

Expected: the merge keeps components from all sources once each; the schema accepts the output and rejects a broken one; each missing required item fails with its name; planted secrets are absent; the model entries equal the app's catalogue; the section shows every state and has no axe violations.

## On the build computer

1. `VITE_API_BASE_URL=… npm run android -w app` then `cd app/android && ./gradlew assembleRelease -PappLinkHost=…`.
2. `ls app/android/app/build/outputs/apk/release/`: `app-release.apk` and `app-release.cdx.json` are both there.
3. `shasum -a 256 app-release.apk` equals the application hash in the file.
4. Break something on purpose (rename the vendored engine folder, or make the file invalid) and rebuild: the build fails, names the check, and leaves no `.cdx.json` beside the APK.
5. Open the file: version name and code match `build.gradle`; the time is UTC; the revision is `git rev-parse HEAD`; no vite, vitest or typescript among the components; the models are listed as optional.

## On a device (by hand; reported as run or not run)

1. Install the APK. Settings > Software information shows the version, code, time and revision of that build.
2. The checksum shown equals `shasum -a 256` of the APK (and `adb shell sha256sum $(adb shell pm path org.captainslog.app | cut -d: -f2)`).
3. The component list equals the file's, grouped, scrollable; a value can be copied.
4. Largest system text size: legible, nothing cut off. TalkBack reads the headings and values.
5. Airplane mode: the section works identically.
6. An older build (without a built-in copy) shows "not available".
