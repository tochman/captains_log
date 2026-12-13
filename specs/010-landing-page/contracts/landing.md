# Contract: the public landing page

**Feature**: 010-landing-page | **Spec**: [spec.md](../spec.md) | **Plan**: [plan.md](../plan.md)

All three routes are public: they answer without an owner session, set no cookie, and create no session. No other route changes. `/.well-known/assetlinks.json` keeps its current behaviour.

## `GET /`

**Response**: `200`, `content-type: text/html; charset=utf-8`.

**Headers**

| Header | Value |
|---|---|
| `cache-control` | `no-cache` |
| `content-security-policy` | `default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'` |
| `x-content-type-options` | `nosniff` |
| `referrer-policy` | `no-referrer` |

**Body invariants** (checked by `server/test/integration/landing.test.ts`)

- One `<html lang="en">` document, one `<h1>`, one `<main id="main">`; the first focusable element is a skip link to `#main`.
- A `<title>`, a `<meta name="description">`, `<link rel="canonical" href="{PUBLIC_URL}/">`, and Open Graph `og:title`, `og:description`, `og:url`, `og:image` and `og:image:alt` all naming this project. No `noindex` or `robots` instruction.
- `data-release="x.y.z"` and `data-release-date="YYYY-MM-DD"` on the status block. Both equal the newest release heading in `CHANGELOG.md`; the test fails otherwise.
- Three `<img>` elements whose `src` starts with `/screenshots/`; each has a non-empty `alt`, `width`, `height` and `loading="lazy"`. No real journal text appears in them or in their descriptions.
- Text that states: entries live in the reader's own Google Docs; sign-in is required and owner-only; the live site is the owner's instance; anyone else can run their own from the source; Google credentials stay on the server; a device with the speech models sends only the text; the cloud fallback uploads the recording; the text in the screenshots is invented.
- Links to the repository, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, `LICENSE`, `specs/`, the open-work section, and the provider list in the source. All external links are `<a href>` without `target` or `rel="opener"`.
- No `<script>`, `<form>`, `<input>`, `mailto:` or app-store link; no APK file link. Links to another origin are anchors only.
- The HTML plus its inline styles is at most 60 KB; the page with all three images and both fonts is at most 600 KB.

## `GET /screenshots/{file}`

Permitted names, and only these:

| Name | Served from | `content-type` |
|---|---|---|
| `record-ready.png` | `docs/screenshots/record-ready.png` | `image/png` |
| `record-recording.png` | `docs/screenshots/record-recording.png` | `image/png` |
| `review.png` | `docs/screenshots/review.png` | `image/png` |

**Response**: `200` with the file's bytes, `x-content-type-options: nosniff`, `cache-control: public, max-age=86400`. Any other name, including traversal spellings and names with a slash, answers `404` and never the page or a repository file.

## `GET /fonts/{file}`

Permitted names, and only these:

| Name | `content-type` |
|---|---|
| `antonio-400.woff2` | `font/woff2` |
| `antonio-700.woff2` | `font/woff2` |

**Response**: `200` with the file's bytes, `nosniff`, `cache-control: public, max-age=86400`. Any other name answers `404`.

## Route table

`isPublicRoute(route)` is true for the existing public entries plus exactly:

- `/`
- `/screenshots/:file`
- `/fonts/:file`

The composition-root test lists the resulting public routes, so an accidental new public route fails a test.

## Failure behaviour

- A missing image file on disk: that asset answers `404`; the page itself still answers `200` and reads as complete, and the image description carries the meaning.
- Any other method on these routes: `404`/`405` from Fastify as today; no session prompt.
- The page never reads or logs the owner's identity, a journal, an entry, a recording or a token.
