# Deploying the app to Android devices

This guide covers building the Captain's Log Android app and installing it on a tablet or phone. The server side (Hetzner, Caddy, secrets) is in [SETUP-GUIDE.md](SETUP-GUIDE.md) and [README.md](README.md). Do that first: the app is a thin client and does nothing useful without the server.

The app is a Capacitor wrapper around the web UI (`app/`). It is installed by sideloading an APK. It is not on Google Play.

**Where commands run**

- **BUILD COMPUTER** is the computer with the project checkout, JDK 21, the Android SDK and Node.js.
- **DEVICE** is the tablet or phone, using its own screen and settings.

Placeholders: `log.yourdomain.se` is the server domain, the same value as `PUBLIC_URL` in the server's `server.env`, without `https://`.

---

## 1. What you need

**On the BUILD COMPUTER**

| Tool | Version | Notes |
|---|---|---|
| Node.js | 22 (see `.nvmrc`) | Capacitor 8's CLI works with Node 22. Capacitor 9 needs Node 24, so do not upgrade `@capacitor/*` casually. |
| JDK | 21 | `JAVA_HOME` must point at it. |
| Android SDK | platform 36, build-tools 35 and 36 | `ANDROID_HOME` must point at it, e.g. `~/Library/Android/sdk` on macOS. |
| `adb` | any recent | Part of `platform-tools` in the SDK. Add it to `PATH`. |
| Release keystore | n/a | Kept outside the repository, see section 2. |

**Set up the shell (BUILD COMPUTER).** `adb` is inside the Android SDK and is not on `PATH` by default, so `adb: command not found` is the usual first failure. In every new terminal, run this on macOS (the SDK path is the Android Studio default; check yours under Android Studio › Settings › Android SDK):

```sh
export JAVA_HOME=$(/usr/libexec/java_home -v 21)
export ANDROID_HOME=$HOME/Library/Android/sdk
export PATH="$PATH:$ANDROID_HOME/platform-tools"
adb version        # should print a version
```

To make it permanent, add those three lines to `~/.zshrc` (or `~/.bash_profile` if you use bash). If `java_home` reports no JDK 21, install one (for example `brew install --cask temurin@21`). Without `adb` on `PATH` you can still call it by its full path: `~/Library/Android/sdk/platform-tools/adb`.

**On the server:** it must be running and reachable over HTTPS (`curl -I https://log.yourdomain.se/api/privacy` returns `401`), and `ANDROID_CERT_SHA256` in `server.env` must match the release key.

**On the DEVICE:** Android 7.0 (API 24) or newer. Android 12 or newer is recommended, because it verifies App Links itself (see section 6). The app has been run on a Galaxy Tab A9+ (Android 15) and a Galaxy A56 (Android 16).

## 2. Release signing

Release builds are signed with a key kept outside the repository. Gradle reads it from `~/.config/captains-log/release-signing.properties`, or from the file named by the `CAPTAINS_LOG_SIGNING` environment variable:

```properties
storeFile=/Users/you/.config/captains-log/release.jks
storePassword=...
keyAlias=...
keyPassword=...
```

- Without this file, `assembleRelease` still builds, but the APK is **unsigned** and Android will not install it.
- **Keep an offline copy of the keystore and its passwords** (a password manager plus a USB stick, for example). An installed app can only be updated with an APK signed by the same key. If the key is lost, every device has to uninstall and reinstall, and the server's `ANDROID_CERT_SHA256` has to change.
- Every device must receive APKs signed with this one key. The server's `assetlinks.json` lists one fingerprint, and App Link verification fails for any APK signed with another key.

Show the fingerprint of the key and compare it with `ANDROID_CERT_SHA256` on the server:

```sh
keytool -list -v -keystore ~/.config/captains-log/release.jks | grep SHA256
```

## 3. Build the release APK (BUILD COMPUTER)

```sh
cd /path/to/captains_log
git pull origin main
git submodule update --init   # whisper.cpp, the speech engine (third_party/whisper.cpp)
npm ci

# 1. Build the web app against the server and sync it into the Android project
VITE_API_BASE_URL=https://log.yourdomain.se npm run android -w app

# 2. Build the signed APK
cd app/android
./gradlew assembleRelease -PappLinkHost=log.yourdomain.se
```

The result is `app/android/app/build/outputs/apk/release/app-release.apk`.

Beside the APK the build writes a software bill of materials, `app-release.cdx.json` (CycloneDX JSON; `app-release-unsigned.cdx.json` beside an unsigned APK, `app-debug.cdx.json` beside a debug one): the version, the build time, the source revision, the APK's SHA-256 and everything inside the app. Hand it out with the APK. To match the two, `shasum -a 256 app-release.apk` must equal the SHA-256 in the file's `metadata.component.hashes`; the same value is shown in the installed app under **Settings › Software information**. The build fails, and leaves no `.cdx.json`, if the file cannot be made or does not validate. It needs `node` on the PATH (the generator runs from `node_modules`, so `npm ci` first) and, the first time, network access to the Gradle Plugin Portal for the CycloneDX plugin.

The first build also compiles the speech engine (whisper.cpp) for 64-bit ARM, so it needs the Android NDK (r29, `29.0.14206865`) and CMake 3.22.1 from the SDK Manager, and takes a few minutes longer. The speech models are not in the APK (it is about 8 MB); they are downloaded from the app, see section 5.

Two values are baked into the APK, so each must be given at build time:

| Value | Set with | If wrong |
|---|---|---|
| API server | `VITE_API_BASE_URL=https://…` | Without it the app calls its own origin (`https://localhost`) and every request fails. |
| App Link host | `-PappLinkHost=…` | Without it the host is `captainslog.invalid`, and Google sign-in never returns to the app. |

Check the APK before distributing it:

```sh
"$ANDROID_HOME"/build-tools/36.0.0/apksigner verify --print-certs app/android/app/build/outputs/apk/release/app-release.apk | grep "SHA-256"
```

Adjust the build-tools folder name to the version you have installed (`ls "$ANDROID_HOME"/build-tools`). The output must show a signer, and its SHA-256 must equal `ANDROID_CERT_SHA256` on the server, written in lower case without colons.

### Before updating an already installed app: bump the version

In `app/android/app/build.gradle`, raise `versionCode` (a whole number, currently `1`) and, if you like, `versionName` for every build you hand out. Android refuses to install an APK with a lower `versionCode` than the installed one, and a new number makes it clear which build a device has.

## 4. Install on a device

Use one of the three routes. Route A is the easiest to repeat.

### Route A: USB cable with adb

1. **DEVICE:** open **Settings › About tablet** (or **About phone › Software information**) and tap **Build number** seven times to turn on developer options.
2. **DEVICE:** open **Settings › Developer options** and turn on **USB debugging**.
3. Connect the cable. On the device, accept **Allow USB debugging?** (tick *Always allow from this computer*).
4. **BUILD COMPUTER:**
   ```sh
   adb devices                      # the device should be listed as "device", not "unauthorized"
   adb install -r app/android/app/build/outputs/apk/release/app-release.apk
   ```
   `-r` keeps the app's data when updating.
5. With several devices attached, name one: `adb -s <serial> install -r …` (serials are in `adb devices`).

### Route B: wireless adb (Android 11 or newer, no cable)

1. **DEVICE:** **Developer options › Wireless debugging** on. The device and the computer must be on the same Wi-Fi network.
2. **DEVICE:** tap **Pair device with pairing code**. It shows an IP address, a port and a six-digit code.
3. **BUILD COMPUTER:**
   ```sh
   adb pair <ip>:<pairing-port>          # enter the six-digit code
   adb connect <ip>:<connect-port>       # the port on the main Wireless debugging screen
   adb install -r app/android/app/build/outputs/apk/release/app-release.apk
   ```

### Route C: copy the APK file (no computer tools on the device side)

Use this for a device you cannot connect to the build computer, such as someone else's phone.

1. Send `app-release.apk` to the device with a USB cable (file transfer mode), a cloud drive, or a link from your own server. Only use a channel you trust. Anyone who can replace the file can replace the app.
2. **DEVICE:** open the file in the **Files** (or **My Files**) app and tap it.
3. Android asks to allow installs from this source (**Install unknown apps**). Turn on **Allow from this source** for the app you opened the file with, then go back and tap **Install**.
4. If Google Play Protect says it cannot scan the app, choose **Install anyway**. The app is not published on Play, so this is expected.
5. Afterwards, turn **Install unknown apps** off again for that source.

### If installation fails

| Message | Cause and fix |
|---|---|
| `INSTALL_FAILED_UPDATE_INCOMPATIBLE` / "signatures do not match" | The installed copy was signed with a different key, usually a debug build. Uninstall it first: `adb uninstall org.captainslog.app`. This removes only the app's local data (recordings not yet uploaded), not the journal. |
| `INSTALL_FAILED_VERSION_DOWNGRADE` | The installed `versionCode` is higher. Raise `versionCode` and rebuild. |
| "App not installed" or "There was a problem parsing the package" | The APK is unsigned or a download was cut short. Run `apksigner verify` (section 3) and copy the file again. |
| `INSTALL_PARSE_FAILED_NO_CERTIFICATES` | The APK is unsigned. Check `release-signing.properties` and rebuild. |
| `adb devices` shows `unauthorized` | Unlock the device and accept the USB debugging prompt. If it does not appear: **Developer options › Revoke USB debugging authorisations**, then reconnect. |
| `adb devices` shows nothing | Try another cable (some are charge-only), set the USB mode to **File transfer**, or run `adb kill-server && adb start-server`. |

## 5. First run on each device

1. Open **Captain's Log**.
2. Tap **Sign in with Google** and use the owner account. The server only accepts the account whose ID is `OWNER_GOOGLE_SUB`.
3. The app opens the browser for Google's consent screen and then returns to the app. If you are left in the browser, see section 6.
4. Open **Settings** in the app. If Google Docs does not show as connected, tap **Connect Google** (or **Reconnect Google**) and approve access to Docs and Drive.
5. Tap record. Android asks for the **microphone** on the first tap. Choose **While using the app**. If it was denied, the app shows an **Open app settings** button that goes to **Settings › Apps › Captain's Log › Permissions**.
6. If Android asks to allow notifications, allow them. They are the day-23 and day-30 reminders. If the tablet is a shared device, check that the lock-screen notification setting hides content.

7. **Transcribing on the device (optional, recommended).** After sign-in the app offers to download the speech models (about 147 MB: language detection, Swedish and English). Tap **Download** on Wi-Fi, or later **Settings › Transcription › Download speech models**. Each file is checked against a fixed checksum, and a file that does not match is deleted. Until the models are there, and whenever the phone cannot transcribe, the cloud does it as before. In Settings you can also remove models, switch to **Use the cloud only**, allow downloads over mobile data, and download **Better Swedish** (KB-Whisper small, 175 MB; worth it on a fast phone). This needs the server updated to a version with `PUT /api/items/{id}/transcript`, otherwise the text made on the phone cannot be saved.

Record a short test entry, approve it, and check that it reaches the Google Doc.

## 6. Verify the App Link (needed for sign-in to return to the app)

Google sign-in finishes at `https://log.yourdomain.se/app/oauth-return`. Android must open that address in the app and not in the browser. This is the **verified App Link**.

**BUILD COMPUTER, device attached:**

```sh
adb shell pm verify-app-links --re-verify org.captainslog.app
adb shell pm get-app-links org.captainslog.app
```

The output should include `log.yourdomain.se: verified`.

If it says `none`, `1024` or `legacy_failure`:

- Check `https://log.yourdomain.se/.well-known/assetlinks.json` in a browser. It must list `org.captainslog.app` and the same SHA-256 as the APK's signer (section 3). The server builds it from `ANDROID_CERT_SHA256`.
- Check that the host baked into the APK is correct: `adb shell dumpsys package org.captainslog.app | grep -i -A3 "domain"`. If it shows `captainslog.invalid`, rebuild with `-PappLinkHost`.
- The device must be online. Verification runs against the server.
- On Android 11 or older, verification may be unreliable. On any version, you can enable the link by hand on the device: **Settings › Apps › Captain's Log › Open by default › Add link** and tick the domain. (Developers can do the same with `adb shell pm set-app-links-user-selection --user cur --package org.captainslog.app true log.yourdomain.se`.)

## 7. Updating the app on devices

1. Raise `versionCode` (section 3), then rebuild and sign as in section 3.
2. Install over the old version with `adb install -r …`, or by opening the new APK on the device (route C).
3. The app's data stays. Recordings not yet uploaded are still there.
4. Update the server first if the change touches the API, and keep `BLOB_KEY` the same as before.

Updating the server does not update the apps on devices, and the reverse. Install the new APK on every device that needs the change.

If the launcher icon or splash screen looks stale after a branding change, uninstall and reinstall once: some Samsung launchers cache icons across updates.

## 8. Removing the app

**Settings › Apps › Captain's Log › Uninstall**, or `adb uninstall org.captainslog.app`.

This deletes recordings kept on the device and any not yet uploaded. Entries already saved are in the owner's Google Doc and on the server's data volume, and are not touched. To revoke the app's access to Google, remove it at https://myaccount.google.com/permissions.

## 9. Testing builds against a local server (not for real journaling)

For development with fake providers, a debug build can talk to a server on the build computer over `adb reverse`. It allows plain HTTP to `localhost` only.

```sh
VITE_API_BASE_URL=http://localhost:8787 npm run android -w app
(cd app/android && ./gradlew assembleDebug)
adb install -r app/android/app/build/outputs/apk/debug/app-debug.apk
adb reverse tcp:8787 tcp:8787
adb shell pm set-app-links-user-selection --user cur --package org.captainslog.app true localhost
```

A debug build and a release build cannot be installed over each other: uninstall one before installing the other. Do not give a debug APK to anyone for real use. See [docs/testing.md](../docs/testing.md) for the full test procedure and the manual device checklist.

## 10. Troubleshooting

| Symptom | What to check |
|---|---|
| Every request fails, "No connection" on a working network | The APK was built without `VITE_API_BASE_URL`, or with the wrong domain. Rebuild (section 3). Confirm the server answers: `curl -I https://log.yourdomain.se/api/privacy` returns `401`. |
| Sign-in finishes in the browser and never returns | App Link not verified (section 6), or the APK was built without `-PappLinkHost`. |
| Google says `redirect_uri_mismatch` | The OAuth client in Google Cloud lacks `https://log.yourdomain.se/api/auth/signin/callback` or `…/api/auth/google/callback`, or `PUBLIC_URL` differs from the domain. |
| Google says the app is not verified, or access is blocked | The signing-in account is not listed as a test user on the consent screen (SETUP-GUIDE Part 8). |
| Sign-in works, then the app says the account is not allowed | The account's ID does not equal `OWNER_GOOGLE_SUB` on the server. |
| Google needs reconnecting about a week after setup | Google expires refresh tokens after 7 days for External apps that are still in **Testing** status on the consent screen. Reconnect in Settings, or move the consent screen to **In production** (an owner decision). |
| Recording never starts, no microphone prompt | Microphone permission was denied earlier. Use **Open app settings** in the app, or **Settings › Apps › Captain's Log › Permissions › Microphone**. |
| White or black screen at start | Check the logs: `adb logcat -s Capacitor Capacitor/Console chromium`. Make sure `npm run android -w app` ran before `assembleRelease`, so the APK contains the web build. |
| Changes to the UI do not appear after installing | The web build was not synced. Run `npm run android -w app` again before Gradle, and raise `versionCode`. |
| App Link status is fine but links open in the browser | **Settings › Apps › Captain's Log › Open by default**: make sure *Open supported links* is on. |

Never post `release-signing.properties`, the keystore, `server.env`, `BLOB_KEY`, OAuth secrets or API keys when asking for help. A redacted `adb logcat` is fine.
