# Data Model: Transcribe on the phone, with the cloud as fallback

## Server

`pending_items.transcribed_by` (new column): `'PHONE' | 'CLOUD'`, default `'CLOUD'`; added by a small startup migration like `sessions.display_name`. Set to `PHONE` when the entry starts from `PUT /api/items/{id}/transcript`, to `CLOUD` when it starts from `PUT /api/items/{id}/audio`. Returned in `GET /api/items/{id}` and the review payload so the app can label the entry. No new blob kinds (the transcript is the existing `TRANSCRIPT` blob), no change to retention (spec 001 FR-037).

## Shared (`shared/src/api.ts`)

- `TranscribedBy = 'PHONE' | 'CLOUD'`.
- `TranscriptRequest = { text: string (trimmed, 1 to 20,000 characters), language: 'sv' | 'en' }`.
- `ItemStatus` and the review payload gain `transcribedBy`.

## Phone

**Model catalogue** (in `app/src/transcribe/catalogue.ts`, fixed in the app): for each model `{ id, role: 'detect' | 'sv' | 'sv-better' | 'en', file, url, bytes, sha256, license }`.

**Model state** (per model, kept by the plugin in a small JSON file in the app's private directory): `missing | downloading(progress) | paused | verifying | ready | failed(reason)`.

**Settings** (app preferences, local only): `localTranscription: 'on' | 'cloud-only'` (default `on`), `mobileData: boolean` (default false), `betterSwedish: boolean` (default false, only if that model is ready).

**Waiting-to-transcribe entry**: the existing queued recording (`pending-audio/<id>.webm`) plus a state `to-transcribe | transcribing | transcribed-pending-upload | upload-audio` kept beside it. Cleaned up exactly as recordings are today.

## Router decision (pure function in `app/src/transcribe/router.ts`)

Input: settings, model states, device capability, detected language. Output: `{ route: 'phone', models: {detect, transcribe} } | { route: 'cloud', reason }`. `reason` is one of `cloud-only`, `unsupported-device`, `no-model`, `model-damaged`, `engine-failed`, `language`, `low-memory`.

## Fallback state machine (app)

```text
submitted ─▶ route? ─ cloud ─────────────────────────────────▶ upload audio ─▶ (server: AWAITING_TRANSCRIPTION)
              │ phone
              ▼
       transcribing ── engine ok ─▶ upload transcript ─▶ (server: AWAITING_COMPOSITION)
              │ engine failed / language / low memory
              ▼
        upload audio (reason shown to the owner)
```
Upload failures keep the existing retry and queue behaviour for both kinds.
