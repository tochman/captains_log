# Contract: transcript from the phone

## `PUT /api/items/{id}/transcript`

Owner session required. `id` is the entry's stable UUID (the same one the audio would use).

Body: `{ "text": "…", "language": "sv" | "en" }`; `text` trimmed, 1 to 20,000 characters.

| Result | Meaning |
|---|---|
| `202 { id, stage: "AWAITING_COMPOSITION" }` | the entry starts at "waiting for composition" with `transcribedBy = PHONE`; composition proceeds as today |
| the same `202` again | repeat with the same `id`: no second entry, no change (idempotent) |
| `409 CONFLICT` | the entry already exists from audio, or is past composition with a different source; the phone must not overwrite it |
| `400 VALIDATION` | empty text, too long, or an unknown language |
| `401` | no session |

An empty transcript is refused with `400`; the phone then falls back to the cloud, which reports "nothing was heard" in the existing way.

The text is stored only as the existing `TRANSCRIPT` blob, subject to the existing retention and deletion (spec 001 FR-034, FR-037), and is never logged.

## Changed responses

`GET /api/items/{id}` and the review payload carry `transcribedBy: "PHONE" | "CLOUD"` (the pending list does not; it shows stage only). An older server that says nothing is read as `CLOUD`. `PUT /api/items/{id}/audio` is unchanged and sets `transcribedBy = CLOUD` when composition completes through it.

## Privacy information (`GET /api/privacy`)

Adds a `SPEECH_MODELS` entry (Hugging Face) and rewords the transcription entry: audio stays on the phone when the local path is used; the transcription provider receives audio only when the cloud path is used; the composition provider receives the transcript as before; downloading a model contacts Hugging Face and sends no journal data.
