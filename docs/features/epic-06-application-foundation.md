# EPIC-06: Application Foundation

> Epic file — for an overview of all epics see [FEATURES.md](../FEATURES.md).

---

> Provide a small, dependable, mobile-first web application that can be opened from a phone browser. The application should remain deliberately simple: voice capture is the primary interaction and the initial workflow should not require navigating a complex interface. A progressive web app installation option may make access more convenient, but it must not be a prerequisite for using the web application.

**Stories:** US-0601, US-0602, US-0603, US-0604

**Status:** 📋 Planned

## User Stories

**US-0601: Provide a mobile-first web interface** 📋 Planned
- As a **journal user**, in order to **record entries from my phone**, I would like to **use a simple responsive web application in my mobile browser**.
- **Epic:** EPIC-06
- **Priority:** High
- **Complexity:** Medium
- **Acceptance Criteria:**
  - [ ] The application works in current supported mobile browsers.
  - [ ] The primary recording action is visible without navigating through menus.
  - [ ] Layout and controls adapt to common phone screen sizes.
  - [ ] Text, controls and status messages remain readable and accessible.
  - [ ] The core journal flow does not require installing a native mobile application.
- **Dependencies:** None

**US-0602: Keep the journal workflow simple** 📋 Planned
- As a **journal user**, in order to **capture a thought quickly**, I would like to **complete the normal recording-to-save flow with as few steps as practical**.
- **Epic:** EPIC-06
- **Priority:** High
- **Complexity:** Low
- **Acceptance Criteria:**
  - [ ] The primary flow is record, transcribe, review and save.
  - [ ] The interface avoids unrelated dashboards, settings and optional features in the main path.
  - [ ] The user can understand the current state of recording, transcription and saving.
  - [ ] Errors offer a clear next action without requiring technical knowledge.
- **Dependencies:** US-0101, US-0201, US-0203, US-0303

**US-0604: View and recover pending journal entries** 📋 Planned
- As a **journal user**, in order to **continue an interrupted journal entry without starting over**, I would like **to see pending entries, understand what happened and resume or discard them**.
- **Epic:** EPIC-06
- **Priority:** High
- **Complexity:** Medium
- **Acceptance Criteria:**
  - [ ] The main interface provides a simple indication when one or more entries need attention; a complex dashboard is not required.
  - [ ] The user can open a concise list of pending entries and see each entry's current stage and whether action is required.
  - [ ] Supported stages distinguish at least: waiting for transcription, transcription needs retry/action, waiting for AI composition, ready for review, approved but waiting to save to Google Docs, and save needs retry/action.
  - [ ] Each pending item offers only actions appropriate to its current stage, such as retry, continue to review, resolve an account/permission issue, or discard.
  - [ ] The user can explicitly discard a pending item; destructive discard requires confirmation and explains which retained material will be deleted.
  - [ ] Pending items remain available after the user closes the browser or the application/server restarts, subject to the documented retention limit.
  - [ ] The interface never labels an item as saved until Google Docs has confirmed the save.
  - [ ] Status messages and notifications do not expose journal text, transcription content or other sensitive details.
  - [ ] Recovery controls remain usable on supported mobile screen sizes and do not obstruct the normal record-review-save flow.
- **Dependencies:** US-0204, US-0305, US-0503, US-0601, US-0602

**US-0603: Support installation as a progressive web app** 📋 Planned
- As a **journal user**, in order to **open the journal quickly from my phone**, I would like to **be able to install the web application on my device when the browser supports it**.
- **Epic:** EPIC-06
- **Priority:** Low
- **Complexity:** Medium
- **Acceptance Criteria:**
  - [ ] The application provides the required web app manifest and icons.
  - [ ] Supported browsers can offer an install or add-to-home-screen experience.
  - [ ] The installed application opens the same authenticated web experience.
  - [ ] Offline recording or offline journal editing is not implied unless separately specified.
- **Dependencies:** US-0601
