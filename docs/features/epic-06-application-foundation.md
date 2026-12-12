# EPIC-06: Application Foundation

> Epic file — for an overview of all epics see [FEATURES.md](../FEATURES.md).

---

> Provide a small, dependable hybrid application for Android phones. The application should remain deliberately simple: voice capture is the primary interaction and the initial workflow should not require navigating a complex interface. The Android app packages a mobile-first interface and integrates with the device's required capabilities. A standalone browser app and iOS app are outside the MVP.

**Stories:** US-0601, US-0602, US-0603, US-0604, US-0605

**Status (2026-12-12):** 🚧 US-0601 in progress, for v0.0.1. ✅ US-0602 released in v0.0.1. 📋 US-0603 planned. ✅ US-0604 released in v0.0.1. 🚧 US-0605 in progress, for v0.0.1.

## Accepted Platform Scope

- The MVP client is a hybrid application that runs on Android phones.
- A standalone browser application and an iOS application are not required for the MVP.
- The hybrid framework, minimum supported Android version and app distribution method remain to be selected and documented in EPIC-00.

## User Stories

**US-0601: Provide the Android hybrid application** 🚧 In progress, for v0.0.1
- As a **journal user**, in order to **record entries from my Android phone**, I would like to **use a simple hybrid application designed for Android**.
- **Epic:** EPIC-06
- **Priority:** High
- **Complexity:** Medium
- **Acceptance Criteria:**
  - [ ] The application runs on the Android versions defined as supported for the MVP. *(Not done: minimum is API 24 (Android 7.0), but the app has only been run on Android 15 and 16; no device or emulator at API 24 was used.)*
  - [x] The user can complete the core journal flow in the installed app without opening a separate browser.
  - [x] The app's interface adapts to common Android phone screen sizes and integrates the device capabilities required by the accepted stories.
  - [x] The primary recording action is visible without navigating through menus.
  - [ ] Text, controls and status messages remain readable and accessible. *(Not done: contrast, labels and the accessibility tree are tested, but listening with TalkBack was never run (D-2).)*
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


**US-0605: Provide a mobile-first LCARS-inspired interface** 🚧 In progress, for v0.0.1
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
  - [ ] Interactive controls have comfortable touch areas and remain usable with keyboard navigation and assistive technology. *(Not done: touch sizes and focus are tested, but use with assistive technology was never checked by listening with TalkBack (D-2).)*
  - [x] Text and interface elements meet accessible contrast requirements, with visible focus states.
  - [x] Decorative motion is restrained, never interferes with the journal workflow and respects the device's reduced-motion preference.
  - [ ] The visual identity is strongly recognisable as part of the same internal application family as Thadeus; this is a deliberate continuation of the established Thadeus LCARS design language, not a loosely inspired or independently reinterpreted theme. *(Not verified: the Thadeus app is not in this repo, and no side-by-side check against it has been recorded.)*
  - [x] Core visual characteristics from Thadeus are retained consistently, including its dark near-black canvas, slate panel hierarchy, steel-blue accents, segmented structural bars, characteristic LCARS framing and condensed display typography.
  - [ ] Mobile adaptations change layout, density and interaction patterns only where required by the phone form factor; they must not dilute or replace the established visual identity. *(Not verified: no comparison with Thadeus has been recorded to show that phone adaptations change only what the form factor requires.)*
  - [x] Captain's Log has its own maintainable responsive design tokens and reusable components; the existing Thadeus desktop stylesheet is not copied as an unadapted dependency.
- **Dependencies:** US-0601, US-0602
