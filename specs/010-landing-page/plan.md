# Implementation Plan: Public landing page for the project

**Branch**: `010-landing-page` | **Date**: 2026-12-13 | **Spec**: [spec.md](spec.md)

## Summary

The site root, `https://log.auctum.se/`, serves one static HTML page to anyone, with no session and no cookie. It says what Captain's Log is, how it works, what is released, what is done but untagged and what is planned, what happens to a journal, and where the source is. Every image and font comes from the same origin, and the page works with JavaScript off.

Four parts:

1. **One route, one document** (`server/src/http/landing/`): `GET /` returns `page.html` with the public URL substituted into the canonical and social-preview tags. The styles are inside the document; there is no build step and no template engine.
2. **Two asset routes with an allow-list**: `GET /screenshots/{file}` serves the three existing screenshots from `docs/screenshots/`, and `GET /fonts/{file}` serves the two vendored Antonio WOFF2 files. Any other name is a plain 404, so the page cannot be turned into a file server or a traversal.
3. **A public-route decision** (`server/src/http/app.ts`): `/`, `/screenshots/*` and `/fonts/*` join the existing public list. Everything else stays deny-by-default, and `/.well-known/assetlinks.json` is untouched.
4. **A drift check** (`server/test/integration/landing.test.ts`): the version and date in the page's status block must equal the newest release heading in `CHANGELOG.md`; the same suite checks the size budget, the headers, the absence of cookies and external subresources, the markup, and the asset allow-list.

## Technical Context

**Language/Version**: TypeScript 5, Node 22 (the server's existing runtime), Fastify 5.

**Primary Dependencies**: none added. `node:fs` and Fastify's existing route and reply APIs. The two WOFF2 files are copied from the already-installed `@fontsource/antonio` package and committed with its OFL licence text.

**Storage**: none. The page reads three images and two font files from disk; it touches no database, session, vault, journal or log.

**Testing**: Vitest in `server/test/integration/landing.test.ts`, using `buildTestApp` and Fastify `inject`; the composition-root suite asserts the real route table. No browser automation is required for the promises that can be checked in the HTML; the viewport, zoom and screen-reader passes are reported in `docs/testing.md` as run or not run.

**Target Platform**: the existing Docker image behind Caddy. `deploy/Dockerfile` gains one `COPY docs/screenshots docs/screenshots` line; `server/src` already carries the page and the fonts.

**Project Type**: small web service (existing `server` workspace).

**Performance Goals**: HTML with its styles ≤ 60 KB; the whole page with all screenshots and fonts ≤ 600 KB; text complete before images are fetched; no request to another origin.

**Constraints**: no JavaScript; no cookie; no session; no external font or analytics; English only; owner's instance and owner-only journal stated plainly; no download offer; no invented claims or social proof.

**Scale/Scope**: one page, three screenshots, two font files, three public routes.

## Constitution Check

*GATE: passes before research. Re-checked after design.*

| Principle | Result |
|---|---|
| I Test-first | Pass: the integration suite is written first and covers every checkable requirement, including the release drift check. Visual and screen-reader checks are recorded as run or not run, never claimed. |
| II Coverage gate | Pass: the landing module is ordinary server TypeScript and is covered by the suite; the HTML is data. |
| III Author's voice | Not affected; the page quotes no journal text. |
| IV Explicit approval | Not affected; the page writes nothing. |
| V Google Docs is the journal | Not affected; the page says so. |
| VI Recovery without silent loss | Not affected. |
| VII Privacy & security | Pass and improved: no cookie, no session, no logging of visitor data, a strict CSP, no external requests, an asset allow-list, and no route to journal data. |
| VIII Replaceable providers & simple architecture | Pass: no new dependency, one module and one HTML document, assets served by the server that already exists. |
| IX LCARS & accessibility | Pass by design: the app's dark LCARS palette, Antonio (already in the SBOM inventory), one `h1`, one `main`, a skip link, visible focus, declarative image dimensions, no motion. |

**Re-check after design**: no change. No violation is needed.

## Project Structure

### Documentation (this feature)

```text
specs/010-landing-page/
├── plan.md  research.md  quickstart.md  tasks.md
├── contracts/landing.md     # the three responses, their headers and body invariants
└── checklists/requirements.md
```

### Source Code (repository root)

```text
server/src/http/
├── app.ts                       # isPublicRoute gains /, /screenshots/*, /fonts/*
├── landing/
│   ├── index.ts                 # registerLandingRoutes: GET /, assets, headers
│   ├── page.html                # the document; styles inline; __PUBLIC_URL__ token
│   └── fonts/
│       ├── antonio-400.woff2  antonio-700.woff2
│       └── OFL.txt              # the font's licence, as the OFL requires
└── routes/
    └── (unchanged)
server/src/compose.ts            # registers the landing routes
server/test/integration/
├── landing.test.ts              # new: content, headers, assets, drift, size
├── auth-guard.test.ts           # uses isPublicRoute for its filter
└── composition-root.test.ts     # public route list updated
deploy/Dockerfile                # COPY docs/screenshots docs/screenshots
docs/testing.md                  # what was checked, and what was not
CHANGELOG.md                     # the page itself under Unreleased
```

**Structure Decision**: the page is a static document with a single token, so it needs no view layer. The module that serves it sits beside the other HTTP concerns, reads its files relative to `import.meta.url`, and uses explicit allow-lists rather than deriving paths from a request.
