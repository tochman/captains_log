# Quickstart: the public landing page

## Run it locally

```sh
# from the repository root
OWNER_GOOGLE_SUB=owner-sub-fictional-1 \
BLOB_KEY=$(node -e "console.log(Buffer.alloc(32, 1).toString('base64'))") \
DATA_DIR=$(mktemp -d) \
npm run dev -w server
```

Open `http://localhost:8787/`. The fake Google flow and the fake journal are enough; no provider keys are needed. The page uses `PUBLIC_URL` (default `http://localhost:8787`) for its canonical and preview tags.

What to look at:

- The first screen at 360 × 640 carries the name, one sentence and the repository link.
- The status block names `v0.0.1`, 12 December 2026, then what is done but unreleased and what is planned.
- The privacy part names the two transcription paths and links to the provider list in the source.
- Turn JavaScript off, resize to 320 px, zoom the text to 200%, and tab from the top: the content and every link remain.

## Run the checks

```sh
npx vitest run server/test/integration/landing.test.ts
npx vitest run server/test/integration/auth-guard.test.ts server/test/integration/composition-root.test.ts
npm run typecheck -w server
npm run lint
```

The landing suite checks the content, the headers, the asset allow-list and the `CHANGELOG.md` drift. If it fails on `data-release`, update the status block in `server/src/http/landing/page.html` in the same change that tags the release.

## Build the image

```sh
docker compose -f deploy/compose.yaml build server
```

The Dockerfile copies `docs/screenshots` to `/srv/docs/screenshots`; `server/src/http/landing/fonts` travels with `server/src`. If an image or font is missing from the image, the page still answers, and that asset answers 404.

## Publish

On the server, after the change is merged:

```sh
git pull --ff-only
docker compose -f deploy/compose.yaml up -d --build
curl -I https://log.auctum.se/
```

The owner runs this; the assistant does not deploy. Check that `/.well-known/assetlinks.json` still answers as before.

## Update the status block

When a release is tagged, change all of:

1. `data-release` and `data-release-date` in `server/src/http/landing/page.html`.
2. The visible release sentence and lists in the same block.
3. `CHANGELOG.md` (the source of truth the test reads).

A release that ships a feature also moves it from "done but unreleased" or "planned" to "released in this version" in the same change (FR-W19).
