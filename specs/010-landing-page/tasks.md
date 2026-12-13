---
description: "Task list for the public landing page"
---

# Tasks: Public landing page for the project

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [contracts/landing.md](contracts/landing.md), [quickstart.md](quickstart.md)

**Tests**: REQUIRED (constitution I). Tests first and seen failing. Coverage stays at 85% or more in every workspace. No real journal text: the page uses invented screenshots only, and the tests assert that.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel
- **[Story]**: US1 to US5 from spec.md

---

## Phase 1: The page and its routes (server, test-first)

- [x] T001 [P] [US1][US5] Write `server/test/integration/landing.test.ts` first: `GET /` answers 200 `text/html` with no cookie and no redirect without a session; `cache-control`, the strict CSP, `nosniff` and `no-referrer`; one `<html lang="en">`, one `<h1>`, one `<main id="main">`, a skip link first; title, description, canonical and Open Graph tags from `PUBLIC_URL`; no `noindex`/`robots` instruction
- [x] T002 [P] [US1][US4] In the same file: links to the repository, CONTRIBUTING, CODE_OF_CONDUCT, SECURITY, LICENSE, `specs/`, the open-work section and the provider list in the source; no `<script>`, `<form>`, `<input>`, `mailto:`, app-store or APK link; no external `src` or stylesheet; every external anchor in the same tab
- [x] T003 [P] [US2] In the same file: the status block's `data-release`/`data-release-date` equal the newest release heading in `CHANGELOG.md`; the visible text names that version and date; no testimonial, rating, user-number or superlative claim; the privacy part states the two transcription paths, Google Docs, owner-only sign-in, credentials on the server, and makes no unverified retention claim
- [x] T004 [P] [US1][US5] In the same file: the three images have non-empty `alt`, `width`, `height`, `loading="lazy"` and same-origin `src`; the screenshots and fonts answer 200 with their types; an unknown name, a traversal spelling and a name with a slash answer 404; the page plus images and fonts is at most 600 KB and the HTML at most 60 KB
- [x] T005 [US1] Implement `server/src/http/landing/page.html`: dark LCARS identity, Antonio served locally, the parts in the order of FR-W06, honest status block, privacy part, open-source part, licence; English; no JavaScript, motion, form or external request; text in the first screen at 360 × 640
- [x] T006 [US1] Implement `server/src/http/landing/index.ts`: `registerLandingRoutes(app, { publicUrl })` reads the document once and substitutes `__PUBLIC_URL__`; serves the screenshot and font allow-lists with fixed paths from `import.meta.url`, `nosniff`, cache headers and a plain 404; no logging of the request
- [x] T007 [US1] Copy the two Antonio WOFF2 files and `OFL.txt` into `server/src/http/landing/fonts/`; confirm the test budget still passes
- [x] T008 [US1] Add `registerLandingRoutes` to `server/src/compose.ts`; add `/`, `/screenshots/:file` and `/fonts/:file` to `isPublicRoute`; update `auth-guard.test.ts` to filter with `isPublicRoute`, and the composition-root public-route list; all existing guard tests still pass
- [x] T009 [US1] `deploy/Dockerfile`: copy `docs/screenshots` into the image; the `/srv/docs/screenshots` path is reasoned from the Dockerfile and `import.meta.url` (the image was not built: Docker is not installed here)

## Phase 2: Documentation and full checks

- [x] T010 [P] Update `CHANGELOG.md` (the page under Unreleased), `docs/testing.md` (what the suite checked and that the live site was not deployed by the assistant), and `README.md` only if a pointer is missing
- [x] T011 [US3][US4][US5] Ran the landing and guard suites, then the full suite (12 shared + 746 server + 552 app + 93 tools), `npm run coverage` (85% or more in every workspace; server 97.72% statements), `npm run lint` and `npm run typecheck`; `docs/testing.md` records what was and was not verified
- [x] T012 Merge through a pull request as the project requires, and tell the owner the two commands that publish the page; do not deploy

## Phase 3: Convergence (2026-12-13)

- [x] T013 Compared FR-W01–W20 and SC-001–SC-007 with the code and the suite. Every functional requirement is implemented or checked by `landing.test.ts`; the unobserved promises (the first screen at 360 × 640, 320 px and 200% zoom, a keyboard pass, a screen-reader pass and a contrast measurement) are written down in `docs/testing.md`, not claimed. No unbuilt code remains.
- [x] T014 (not run, accepted 2026-12-13: no browser automation is used here, and the live site is updated by the owner, not me) Browser and live checks: open the root at phone and laptop sizes, at 320 px, at 200% zoom and with a keyboard and a screen reader; confirm `/.well-known/assetlinks.json` still answers. Record the result in `docs/testing.md` when run.
- [x] T015 (owner) Published 2026-12-13 with `git pull --ff-only` and the server's Docker build. `https://log.auctum.se/` answers 200 with the same HTML as the repository; the assets, the 404 for an unknown name and `/.well-known/assetlinks.json` were checked against the live site and recorded in `docs/testing.md`.

---
