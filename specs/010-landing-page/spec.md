# Feature Specification: Public landing page for the project

**Feature Branch**: `010-landing-page`

**Created**: 2026-12-13

**Status**: Implemented, converged and live (2026-12-13). Checked by the suite; the Chromium pass at 320–1920 px and 200% zoom, the keyboard pass, axe, the contrast measurement and reduced motion are recorded in `docs/testing.md`. The owner deployed it, and `https://log.auctum.se/` answered 200 with the same HTML as the repository; a screen-reader pass is not run.

**Input**: User description: "would it be possible to create a landing page for https://log.auctum.se/ (the server) there we show off the product and link to the open source repository? it can be a static html page. Add a spec for that."

**Source requirements**: no epic story yet. The owner asked for this directly on 2026-12-13. The site is the owner's own server and the repository is public (`https://github.com/tochman/captains_log`). The page states facts that come from spec 001 (the privacy page, owner-only sign-in), 007 (on-device transcription with the cloud as fallback) and 008 (which build is which), but it adds no journal function. Constitution: VII (privacy and security by default), IX (mobile-first accessibility and the project's visual language), and "Planned functionality MUST NOT be described as implemented".

**Context**: today the root of the site, `https://log.auctum.se/`, answers 404 (checked 2026-12-13); only the API, the sign-in flow and `/.well-known/assetlinks.json` answer. Anyone who hears about the project and opens the address sees nothing, and there is nowhere to send someone who asks what it is. The journal itself is owner-only and stays that way: the page is a public description of the project, not a second way in.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - A visitor understands the product and reaches the code (Priority: P1)

Someone hears about Captain's Log and opens the site on a phone or a laptop. Without signing in, from the first screen, they learn that it is a voice-first journal that keeps entries in the owner's own Google Docs, that it is open source, and they can reach the repository in one tap. Nothing suggests they can create an account or use this instance.

**Why this priority**: this is the whole reason for the page. Without it the site is a 404, and the project cannot be explained in one link.

**Independent Test**: open the root URL in a private window at phone size, and from the first screen (before scrolling) name what the product does and open the repository.

**Acceptance Scenarios**:

1. **Given** no session, **When** a visitor opens the site root, **Then** the page is served with status 200 and `text/html`, with no sign-in prompt, no redirect to the sign-in flow and no cookie set.
2. **Given** a 360 × 640 viewport, **When** the page has loaded, **Then** the name of the product, one sentence describing it, and a visible link to the repository are all on the first screen.
3. **Given** the page, **When** every link is followed, **Then** each one resolves: the repository, the licence, the contributing guide, the code of conduct, the security policy, and the specification folder.
4. **Given** the page, **When** it is read, **Then** there is no sign-up form, no e-mail capture, no "create an account" or "try it now" call to action, and no promise that the app can be installed from the site.

---

### User Story 2 - The page is honest about what works (Priority: P1)

A visitor can see what exists today, what has been added since the release, and what is not built yet, with the released version named. Nothing that is planned is presented as available, and nothing is invented to impress.

**Why this priority**: the project's credibility rests on it saying exactly what it does; the repository's own documents already work that way, and a page that overstates would contradict them.

**Independent Test**: read the status part of the page beside `CHANGELOG.md`, `docs/releases/` and `docs/FEATURES.md`, and check that every claim about availability is true on that day.

**Acceptance Scenarios**:

1. **Given** the page, **When** its status is read, **Then** it names the newest released version and date, says what has been added since, and says what is not built yet.
2. **Given** a release is tagged in the repository, **When** the checks run, **Then** a check fails if the version or date the page states is no longer the newest release, so the page cannot silently drift.
3. **Given** the page, **When** it is searched for praise, **Then** there are no testimonials, user numbers, ratings, awards, customer logos, star counts or "best" claims.
4. **Given** the page, **When** it describes who may use the live site, **Then** it says plainly that this is the owner's own instance, that the journal is owner-only, and that anyone else can run their own from the source.
5. **Given** the page, **When** a feature is mentioned, **Then** it is either in the released set or labelled as in progress, done but unreleased, or planned.

---

### User Story 3 - A visitor can judge what happens to a journal (Priority: P2)

Before considering a journal app, a visitor can see where the text goes: the journal lives in the user's own Google Docs, sign-in is required, a recording is normally turned into text on the device and only the text leaves it, the cloud fallback uploads the recording, and the providers are listed where that list is kept.

**Why this priority**: a personal journal is sensitive, and the project's promise about it is the reason many would look at the code at all.

**Independent Test**: read the privacy part alone and say, for each transcription path, what leaves the device and where the journal is stored.

**Acceptance Scenarios**:

1. **Given** the page, **When** the privacy part is read, **Then** it says that entries are written into the reader's own Google Docs journal, that access requires sign-in and is owner-only, and that credentials stay on the server.
2. **Given** the two transcription paths, **When** the page describes them, **Then** it says that on a device with the speech models only the text is sent, and that the cloud fallback uploads the recording.
3. **Given** a claim about a provider's retention or training, **When** it is not verified for the exact product and plan, **Then** the page makes no such claim and points to where the provider list and its status are kept.
4. **Given** the page, **When** its network traffic is observed, **Then** there are no cookies, no analytics, no trackers and no requests to any other origin, so no consent banner is needed.

---

### User Story 4 - A developer can pick the work up (Priority: P2)

A developer who likes the idea finds how the project is built, how to run it, and what is open to work on.

**Why this priority**: the page's other audience is contributors, and the repository already documents this; the page should hand them over with the right pointers.

**Independent Test**: from the page alone, reach the contributing guide and the specification folder, and name one piece of work that is open.

**Acceptance Scenarios**:

1. **Given** the page, **When** its open-source part is read, **Then** it links to the repository, the contributing guide, the code of conduct, the security policy and the MIT licence.
2. **Given** the page, **When** the way of working is described, **Then** it says the project is built with SpecKit, links to the specification folder, and links to the list of open work rather than promising dates.
3. **Given** the page, **When** the live instance is described, **Then** it does not suggest contributions are deployed to the owner's instance, and it does not ask for access to it.

---

### User Story 5 - It reads well on a phone and with a screen reader (Priority: P3)

A visitor reads the page one-handed on a phone, or with a screen reader, or with large text, and loses nothing.

**Why this priority**: the product is mobile-first and the project holds itself to accessibility; a page about it must meet the same bar, and most visitors will arrive from a phone.

**Independent Test**: read the page at 320 px width, at 200% text zoom, with a keyboard only, and with a screen reader, and complete the first story's task each time.

**Acceptance Scenarios**:

1. **Given** a 320 px viewport, **When** the page is read from top to bottom, **Then** there is no horizontal scrolling and no clipped or overlapping text.
2. **Given** 200% text zoom, **When** the page is read, **Then** no content is lost and every link can still be reached and used.
3. **Given** a keyboard, **When** the visitor tabs from the top, **Then** a skip link comes first, every link is reachable in reading order, and focus is always visible.
4. **Given** a screen reader, **When** the page is read, **Then** there is one page heading, one main landmark, headings in order, meaningful link text out of context, and every image has a description.
5. **Given** the page, **When** it is viewed with reduced motion requested, **Then** nothing moves; if the page has any motion at all, it is absent in that mode.
6. **Given** the page, **When** it is checked for contrast, **Then** body text is at least 4.5:1, large text and focus rings at least 3:1, and no information is carried by colour alone.
7. **Given** JavaScript is off, **When** the page is opened, **Then** everything above still works.

---

### Edge Cases

- **The owner opens the site root**: the page is the same for everyone and does not pretend to be the app, offer a PIN, or link to a journal the visitor cannot open; it points at the Android app as the way in.
- **A crawler or link preview fetches the page**: it gets the same page, sets no cookie, creates no session and sees nothing about the owner or any entry.
- **An image is missing from a deployment**: the page still reads as complete (the description carries the meaning, dimensions are declared so the layout does not jump), and the broken image is not the only content of a section.
- **A slow connection**: the text is complete before any image arrives, and nothing on the page waits for another origin.
- **An old browser without modern CSS features**: the content is complete and readable; the page degrades without losing text.
- **A visitor expected the app**: the page says plainly that the journal is an Android app and that this instance is not open for sign-up.
- **The site's App Links**: `/.well-known/assetlinks.json` keeps working exactly as before and is not shadowed by the page.
- **A public release is published later**: the page may then offer it; until then it must not offer a download, an app-store badge or an installable file.
- **The version in the repository moves**: a check fails rather than letting the page state an old release.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-W01**: The site root MUST serve the page with status 200 and `text/html` over HTTPS, to anyone, without a session and without redirecting to sign-in.
- **FR-W02**: Serving the page MUST set no cookie, create no session, and read, show or log nothing about the owner, any journal, any entry, any recording or any token. The only facts it may use are the project's own public documents.
- **FR-W03**: The page MUST be self-contained: one HTML document carrying its own styles, with images as the only other requests, all from the same origin. It MUST NOT load or embed anything from another origin: no scripts, styles, fonts, images, frames, analytics or trackers.
- **FR-W04**: The page MUST work completely without JavaScript, and MUST NOT require a script for its content or its links.
- **FR-W05**: The first screen at 360 × 640 MUST carry the product name, one sentence saying what it is, and a visible link to the public repository.
- **FR-W06**: The page MUST have these parts, in a readable order: what it is; how it works (record, review, save into your own Google Docs); what works today with the released version; what is done but unreleased; what is planned and not built; privacy; open source and how to contribute; licence.
- **FR-W07**: Every statement of availability MUST be true on the day it is published: released work may be described as working, work merged but unreleased MUST be labelled as such, and planned work MUST NOT be described as available. The newest release named on the page MUST match the newest release recorded in the repository, and the automated checks MUST fail when they differ.
- **FR-W08**: The page MUST NOT invent social proof or praise: no testimonials, user or download numbers, ratings, awards, customer logos, or superlatives about quality.
- **FR-W09**: The page MUST say plainly that the live site is the owner's own instance, that the journal is owner-only, and that anyone else can run their own from the source; it MUST NOT offer sign-up, a waitlist, an account, or a way to request access to this instance.
- **FR-W10**: The privacy part MUST state that entries live in the reader's own Google Docs journal, that sign-in is required and access is owner-only, that Google credentials stay on the server, that a device with the speech models sends only the text, and that the cloud fallback uploads the recording. It MUST link to the place where the providers are listed and MUST NOT make a retention, training or deletion claim that has not been verified for the exact product, plan and settings.
- **FR-W11**: The page MUST link to the repository, the contributing guide, the code of conduct, the security policy, the MIT licence, the specification folder, and the list of open work, and every link MUST resolve when published. External links MUST open in the same tab and MUST NOT use an opener-unsafe new window.
- **FR-W12**: The page MUST be readable at any width from 320 to 1920 pixels without horizontal scrolling, and at 200% text zoom without losing content or function.
- **FR-W13**: The page MUST meet the accessibility bar the product holds itself to: one page heading, correct heading order, one main landmark, a skip link first, visible focus, meaningful link text out of context, contrast of at least 4.5:1 for body text and 3:1 for large text and focus, no meaning carried by colour alone, and no motion when reduced motion is requested.
- **FR-W14**: Images MUST be real screenshots of the app with invented text only, never a real journal; each MUST have a description, declared dimensions and lazy loading below the first screen; the page MUST state that the text in them is invented.
- **FR-W15**: Responses for the page MUST carry a restrictive security policy: no content from another origin, no framing by another site, no base-URI or form submissions. The page MUST NOT weaken the API's authentication, add a route that reaches journal data, or change how App Links behave.
- **FR-W16**: The page MUST weigh no more than 600 KB in total, with the HTML and its styles no more than 60 KB, so that it opens quickly on a phone; its text MUST be complete before any image is fetched.
- **FR-W17**: The document MUST declare English as its language and carry a descriptive title, a description, a canonical address and social-preview tags (title, description and one image from the same origin) that describe the project honestly.
- **FR-W18**: The page MUST be indexable by search engines, with no instruction to the contrary, and its title and description MUST be specific to this project.
- **FR-W19**: The page's text and its status block MUST be maintained like code: a change that ships or un-ships a feature updates the page in the same change, and the check from FR-W07 guards it.
- **FR-W20**: The page MUST use the project's own visual language (the dark, LCARS-inspired identity of the app) and a font already accounted for in the build's inventory, served from the same origin, rather than an unfamiliar house style or an outside font service.

### Key Entities

- **Published claim**: one statement of what works today, done-but-unreleased, or planned, with the release it belongs to. Verified against the repository's release record, never set by the page alone.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Three people unfamiliar with the project, each given the URL and thirty seconds on a phone, can all say what the product does and find the repository.
- **SC-002**: The root URL answers with the page and no cookie, and the complete text is present in the HTML, so a visitor with scripts disabled reads all of it.
- **SC-003**: Opening the page makes zero requests to any origin other than the site itself, and sets no cookie.
- **SC-004**: At 320 px width and at 200% text zoom, there is no horizontal scrolling and no lost content; an automated accessibility check reports no violations, and a keyboard-only pass reaches every link with visible focus.
- **SC-005**: The newest release the page names equals the newest release in the repository, and the page contains no claim that contradicts the release notes; the drift check passes.
- **SC-006**: The total transfer for a first visit is at most 600 KB and the HTML with its styles at most 60 KB.
- **SC-007**: The page is the only new public address; the authentication tests still pass and no journal function is reachable through it.

## Assumptions

- **English only.** The project's documents and interface strings are in English; a Swedish version is out of scope.
- **Published from this repository, on the existing site.** No separate host, domain or deployment is added; the page is served by the same deployment that serves the API.
- **The live instance is the owner's.** It is not a service for other people; the invitation is to run the project, not to sign up.
- **The screenshots already in the repository are used** (`docs/screenshots/`, taken on the owner's phone with invented text).
- **The repository is public** at `https://github.com/tochman/captains_log`, with `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md` and the MIT licence.
- **No analytics, consent manager, comments, blog, content system, contact form or e-mail address.** Contact happens through the repository.
- **No download of the app** while there is no public release; when one exists, the page may offer it and this spec is amended.
- **Search indexing is wanted**, and a sitemap or robots file is out of scope.
- **Tone is the project's own**: precise and plain, with no marketing superlatives, matching the README.

### Out of scope

Sign-up or waitlist; a public journal, demo or sample journal; account pages; pricing; a documentation site; a blog or changelog page; Swedish; e-mail capture; analytics or advertising; app-store presence; a downloadable APK before a public release; and any use of a real journal or recording on the page.
