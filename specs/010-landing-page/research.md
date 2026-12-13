# Research: Public landing page

**Date**: 2026-12-13 | **Spec**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md)

## R1 — Serve the page from Fastify, not from Caddy

**Decision**: the existing Fastify server serves the page and its assets; Caddy keeps reverse-proxying everything.

**Why**: the page must be reachable on the same deployment without adding a host, and the server already owns the public URL, the security headers and the route table. A file on the Caddy container would need a second source of truth for the canonical address, would bypass the tests, and would make the public-route decision invisible. Serving from Fastify also lets the automated checks exercise the exact bytes the visitor receives.

**Rejected**: a `file_server` block in the Caddyfile (a second deployment path, no tests, duplicated URL); a separate static host (the spec rules out a new host).

## R2 — One HTML document, styles inline, no build step

**Decision**: `page.html` carries its `<style>`; the server substitutes `__PUBLIC_URL__` in the canonical and preview tags at registration.

**Why**: FR-W03 and FR-W04 ask for one self-contained document that works without JavaScript, and FR-W16 gives HTML plus styles a 60 KB budget. A bundler or template engine would add a build step for one file. The only dynamic fact is the site's own address, and one explicit token is enough; escaping is not a concern because the value is the configured `PUBLIC_URL`.

**Rejected**: shipping the page through the Vite app (a second build and an unrelated dependency graph); a runtime template library (unnecessary).

## R3 — Vendor Antonio from the installed package

**Decision**: copy `antonio-latin-400-normal.woff2` and `antonio-latin-700-normal.woff2` from `node_modules/@fontsource/antonio/files/` into `server/src/http/landing/fonts/`, with the package's `LICENSE` as `OFL.txt`.

**Why**: FR-W20 asks for a font already in the build inventory and served from the same origin. Antonio is the app's display face and already appears in the software bill of materials. Vendoring the two files keeps the server image independent of the app workspace (the image installs only `server` and `shared` dependencies), and the OFL requires the licence to travel with the font.

**Rejected**: Google Fonts or another font service (forbidden by FR-W03/FR-W20); adding `@fontsource` to the server workspace (a dependency for two static files); copying from `node_modules` in the Dockerfile (the package is not installed in the image).

## R4 — Paths from `import.meta.url`, assets behind allow-lists

**Decision**: resolve `docs/screenshots/` relative to the module (`../../../../docs/screenshots/` from `server/src/http/landing/`) and map the three permitted names to fixed paths. Fonts are read from `./fonts/`. A request name that is not a key of the map is a 404; no request string ever becomes a path.

**Why**: the working directory differs between `tsx` on a laptop, Vitest and the container, so `process.cwd()` is not reliable. An allow-list is both simpler and safer than sanitising a path: traversal spellings (`..`, `%2e%2e`, backslashes, extra slashes) cannot name a file that is not in the map. In Docker, `/srv/server/src/...` resolves four levels up to `/srv/docs/screenshots`, which the Dockerfile creates.

**Rejected**: a generic static-file plugin (a broader API than three files need, and a traversal surface to reason about); resolving from the working directory (breaks in the image and under Vitest).

## R5 — The release drift check reads `CHANGELOG.md`

**Decision**: the page marks its status block with `data-release="0.0.1"` and `data-release-date="2026-12-12"`. The integration test parses the newest `## [x.y.z] - YYYY-MM-DD` heading in `CHANGELOG.md` (skipping `[Unreleased]`) and requires both values to match.

**Why**: FR-W07 and SC-005 require the automated checks to fail when the page names an old release. The changelog is the repository's release record and is already kept by hand for every release; a second machine-readable file would be another thing to drift. The test fails with the page value and the changelog value in the message, so the fix is obvious.

**Rejected**: reading `package.json` (it says `0.0.2-dev`, which is not a release); a generated page (the prose still needs a human, and the spec wants the status block maintained like code).

## R6 — Headers

**Decision**: `GET /` sends `text/html; charset=utf-8`, `cache-control: no-cache`, `content-security-policy: default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`, `x-content-type-options: nosniff`, and `referrer-policy: no-referrer`. Assets send `nosniff` and a one-day public cache.

**Why**: FR-W15 asks for no other origin, no framing, no base URI and no forms. `style-src 'unsafe-inline'` is required by the self-contained document; there is no script source at all, so no script can run even if one were injected. `no-cache` on the HTML keeps the status block fresh. The API's authentication and the App Links route are unchanged.

**Rejected**: a nonce or hash for the inline style (a hash would have to be updated by hand on every CSS edit; the page has no script or user input, so the inline style is the only relaxation); HSTS here (the app already sends it in production).

## R7 — Size budget measured from the responses

**Decision**: the test sums the bytes of `/`, the three screenshots and the two fonts and requires ≤ 600 × 1024; the HTML alone must be ≤ 60 × 1024.

**Why**: SC-006 is about transfer, and the actual files are what transfer. Today the screenshots total about 460 KB and the fonts about 22 KB, leaving room. Measuring the served bodies also catches an accidentally embedded image.

**Rejected**: checking the repository files only (it would miss a change in what the route sends); a build-time budget (the suite already runs on every change).
