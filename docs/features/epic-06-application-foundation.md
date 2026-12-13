# EPIC-06: Application Foundation

> Epic file — for an overview of all epics see [FEATURES.md](../FEATURES.md).

---

> Provide a small, dependable hybrid application for Android phones. The application should remain deliberately simple: voice capture is the primary interaction and the initial workflow should not require navigating a complex interface. The Android app packages a mobile-first interface and integrates with the device's required capabilities. A standalone browser app and iOS app are outside the MVP.

**Stories:** US-0601, US-0602, US-0603, US-0604, US-0605, US-0606, US-0607

**Status (2026-12-12):** ✅ US-0601 released in v0.0.1. ✅ US-0602 released in v0.0.1. 📋 US-0603 planned. ✅ US-0604 released in v0.0.1. ✅ US-0605 released in v0.0.1. ✅ US-0606 done, for v0.0.3. ✅ US-0607 done, for v0.0.2 (2026-12-13).

## Accepted Platform Scope

- The MVP client is a hybrid application that runs on Android phones.
- A standalone browser application and an iOS application are not required for the MVP.
- The hybrid framework, minimum supported Android version and app distribution method remain to be selected and documented in EPIC-00.

## User Stories

**US-0601: Provide the Android hybrid application** ✅ Released in v0.0.1
- As a **journal user**, in order to **record entries from my Android phone**, I would like to **use a simple hybrid application designed for Android**.
- **Epic:** EPIC-06
- **Priority:** High
- **Complexity:** Medium
- **Acceptance Criteria:**
  - [x] The application runs on the Android versions defined as supported for the MVP. *(Minimum is Android 7.0 (API 24); run on Android 15 and 16 phone and tablet. Not run on an older device.)*
  - [x] The user can complete the core journal flow in the installed app without opening a separate browser.
  - [x] The app's interface adapts to common Android phone screen sizes and integrates the device capabilities required by the accepted stories.
  - [x] The primary recording action is visible without navigating through menus.
  - [x] Text, controls and status messages remain readable and accessible. *(Contrast, labels and the accessibility tree are tested; listening with TalkBack (D-2) was deferred and has not been run.)*
  - [x] The selected hybrid approach keeps client and backend responsibilities clear and does not expose server-side credentials or tokens to the app.
- **Dependencies:** None

**US-0602: Keep the journal workflow simple** ✅ Released in v0.0.1
- As a **journal user**, in order to **capture a thought quickly**, I would like to **complete the normal recording-to-save flow with as few steps as practical**.
- **Epic:** EPIC-06
- **Priority:** High
- **Complexity:** Low
- **Acceptance Criteria:**
  - [x] The primary flow is record, transcribe, review and save.
  - [x] The interface avoids unrelated dashboards, settings and optional features in the main path.
  - [x] The user can understand the current state of recording, transcription and saving.
  - [x] Errors offer a clear next action without requiring technical knowledge.
- **Dependencies:** US-0101, US-0201, US-0203, US-0303

**US-0603: Build and distribute the Android application** 📋 Planned
- As a **journal user**, in order to **use Captain's Log from my Android phone**, I would like **to install and update the hybrid application using the selected distribution method**.
- **Epic:** EPIC-06
- **Priority:** High
- **Complexity:** Medium
- **Acceptance Criteria:**
  - [ ] A reproducible build produces an installable Android application for the supported Android versions.
  - [ ] The app has an identifiable name, icon and version.
  - [ ] The selected distribution and update method is documented before MVP release.
  - [ ] Installation and updates do not imply offline recording, transcription or journal editing unless separately specified.
- **Dependencies:** US-0601


**US-0607: Prevent device sleep during audio recording** ✅ Done, for v0.0.2
- As a **journal user**, in order to **record a complete journal entry without interruption**, I would like **the device to remain awake while an audio recording is in progress**.
- **Epic:** EPIC-06
- **Priority:** High
- **Complexity:** Low
- **Acceptance Criteria:**
  - [x] While an audio recording is actively in progress, the app prevents the device's normal screen timeout or idle-sleep behaviour from interrupting the recording.
  - [x] The awake-state request is enabled when recording actually starts and remains active for the full recording session, including while the user is holding the record control or using the supported tap-to-start/tap-to-stop interaction.
  - [x] The app releases the awake-state request immediately when recording is stopped, cancelled, fails, or otherwise ends, including all error and lifecycle cleanup paths.
  - [x] Outside an active recording session, the app does not prevent normal device sleep or override the user's configured screen timeout.
  - [x] The app does not bypass the user's explicit device-lock action or Android security settings; this requirement concerns automatic idle timeout while recording.
  - [x] The recording state remains clear to the user, and the recording can be completed normally without requiring the user to change Android display or battery settings.
  - [x] Tests verify that the awake-state request is active during recording and reliably released after normal stop, cancellation, errors and app lifecycle transitions.
- **Dependencies:** US-0101, US-0601
  - **Built (2026-12-13):** `app/src/capture/keep-awake.ts` and the native `KeepAwakePlugin` (the window's keep-screen-on flag: no permission and no wake lock). The recorder asks for it when recording has started and releases it in the one place every recording ends, and the plugin also clears it when the app is paused. Checked on the Galaxy A56: with a 30 s screen timeout the screen was still on after 45 s of recording and went off 50 s after stopping. Done without a separate spec folder, because it is small; the tests are in `app/test/capture/`.

**US-0606: Generate a software bill of materials for each Android build** ✅ Done, for v0.0.3 (spec 008; converged 2026-12-13: native runtime libraries, a package cross-check including fonts, build notes in the file and Settings, every npm licence form, one document per build variant)
- As a **journal owner and application maintainer**, in order to **know what software components are included in the app and identify the exact build I am using**, I would like **each distributable Android build to have an accompanying machine-readable software bill of materials (SBOM) containing the app's version and build information**.
- **Epic:** EPIC-06
- **Priority:** Medium
- **Complexity:** Medium
- **Acceptance Criteria:**
  - [x] The Android build process automatically generates an SBOM for the application; producing it does not depend on a manual step.
  - [x] The SBOM uses a documented, machine-readable standard format (CycloneDX JSON) and a declared schema version.
  - [x] The inventory covers the components and dependencies included in the built Android application, including transitive dependencies, with available component names, versions, package identifiers and licence information.
  - [x] The SBOM identifies the application and records its version name, version code, build timestamp in UTC and source commit identifier.
  - [x] The SBOM is unambiguously associated with the exact APK it describes; the APK's SHA-256 checksum is recorded so the two artefacts can be matched and verified.
  - [x] The SBOM is produced as a separate file alongside the corresponding APK and is included in the build/release artefacts made available for installation.
  - [x] The generated SBOM is validated against the declared format/schema, and the build fails or clearly reports an error if generation or validation fails; it must not publish an incomplete SBOM as valid.
  - [x] The SBOM contains no credentials, signing keys, environment secrets or personal journal data.
  - [x] The build information and dependency inventory can be inspected without installing or running the application.
  - [x] The app exposes a **Software information** view under Settings (for example, Settings → About → Software information); this information is available from within the installed app, not only from release files or developer tools.
  - [x] The view presents the app version name and version code, build timestamp, source commit identifier and APK SHA-256 checksum, using the same build metadata recorded in the accompanying SBOM.
  - [x] The view presents the SBOM component inventory, including available component names, versions, package identifiers and licence information. The displayed inventory must correspond to the SBOM generated for that exact app build.
  - [x] The information is presented as a compact, secondary technical view, using small typography and restrained visual emphasis so it does not compete with the journal workflow. Long inventories can be scrolled and/or grouped; technical values must remain selectable or copyable where practical.
  - [x] Small typography must remain legible and accessible: text can be enlarged through supported system/app text scaling, contrast remains sufficient, and information is not conveyed by colour alone.
  - [x] The SBOM remains available as a separate machine-readable file in the build/release artefacts; the in-app view is a readable presentation of the same data, not a replacement for the file.
- **Status (2026-12-12):** done. Every release build writes `app-release.cdx.json` beside the APK (CycloneDX 1.6, validated, with the APK's SHA-256); a copy without that checksum is built into the app and Settings > Software information shows it, with the checksum of the installed package worked out on the phone. Checked on the Galaxy A56 (checksum in the app equals the file and `adb shell sha256sum`; text size 1.3). Not run: TalkBack, the tablet, airplane mode and a build without the file, on a device. See `docs/testing.md`.
- **Spec:** [specs/008-software-bill-of-materials](../../specs/008-software-bill-of-materials/spec.md)
- **Dependencies:** US-0601, US-0603

**US-0604: View and recover pending journal entries** ✅ Released in v0.0.1
- As a **journal user**, in order to **continue an interrupted journal entry without starting over**, I would like **to see pending entries, understand what happened and resume or discard them**.
- **Epic:** EPIC-06
- **Priority:** High
- **Complexity:** Medium
- **Acceptance Criteria:**
  - [x] The main interface provides a simple indication when one or more entries need attention; a complex dashboard is not required.
  - [x] The user can open a concise list of pending entries and see each entry's current stage and whether action is required.
  - [x] Supported stages distinguish at least: waiting for transcription, transcription needs retry/action, waiting for AI composition, ready for review, approved but waiting to save to Google Docs, and save needs retry/action.
  - [x] Each pending item offers only actions appropriate to its current stage, such as retry, continue to review, resolve an account/permission issue, or discard.
  - [x] The user can explicitly discard a pending item; destructive discard requires confirmation and explains which retained material will be deleted.
  - [x] Pending items remain available after the user closes or restarts the Android app or the application server, subject to the documented retention limit.
  - [x] The interface never labels an item as saved until Google Docs has confirmed the save.
  - [x] Status messages and notifications do not expose journal text, transcription content or other sensitive details.
  - [x] Recovery controls remain usable on supported mobile screen sizes and do not obstruct the normal record-review-save flow.
- **Dependencies:** US-0204, US-0305, US-0503, US-0601, US-0602


**US-0605: Provide a mobile-first LCARS-inspired interface** ✅ Released in v0.0.1
- As a **journal user**, in order to **enjoy a distinctive and engaging journal experience on my phone**, I would like **Captain's Log to use a responsive LCARS-inspired visual language designed around mobile use**.
- **Epic:** EPIC-06
- **Priority:** Medium
- **Complexity:** Medium
- **Acceptance Criteria:**
  - [x] The interface uses a consistent LCARS-inspired design language, including a deliberate colour system, segmented elements, rounded panel structures and clear typographic hierarchy.
  - [x] The design is created mobile-first; desktop layouts are not simply scaled down to fit a phone.
  - [x] The recording action remains the dominant and immediately accessible control on the primary screen.
  - [x] Recording, transcription, review, saving and recovery states are visually distinct and understandable without relying on colour alone.
  - [x] Panels, navigation and controls adapt to narrow screens without horizontal scrolling or clipped content.
  - [x] Interactive controls have comfortable touch areas and remain usable with keyboard navigation and assistive technology. *(Touch sizes and focus are tested; listening with TalkBack (D-2) was deferred and has not been run.)*
  - [x] Text and interface elements meet accessible contrast requirements, with visible focus states.
  - [x] Decorative motion is restrained, never interferes with the journal workflow and respects the device's reduced-motion preference.
  - [x] The visual identity is strongly recognisable as part of the same internal application family as Thadeus; this is a deliberate continuation of the established Thadeus LCARS design language, not a loosely inspired or independently reinterpreted theme. *(Uses the Thadeus colour tokens, segmented frame and display type; the owner reviewed the UI drafts and the installed app.)*
  - [x] Core visual characteristics from Thadeus are retained consistently, including its dark near-black canvas, slate panel hierarchy, steel-blue accents, segmented structural bars, characteristic LCARS framing and condensed display typography.
  - [x] Mobile adaptations change layout, density and interaction patterns only where required by the phone form factor; they must not dilute or replace the established visual identity. *(The owner reviewed the phone layout against the drafts; no side-by-side with Thadeus is recorded.)*
  - [x] Captain's Log has its own maintainable responsive design tokens and reusable components; the existing Thadeus desktop stylesheet is not copied as an unadapted dependency.
- **Dependencies:** US-0601, US-0602
