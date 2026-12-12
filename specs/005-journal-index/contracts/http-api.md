# Contract: `GET /api/journal/index`

Owner session required (the same guard as every `/api` route). Read-only: it creates or changes no month, folder or document. As for every Google-backed route, a missing or damaged manifest is rebuilt from the folders first. No request body or parameters.

## 200

```json
{
  "years": [
    { "year": 2026, "months": [
      { "month": 12, "available": true,  "current": true,  "url": "https://docs.google.com/document/d/<id>/edit" },
      { "month": 9,  "available": false, "current": false }
    ] },
    { "year": 2025, "months": [ … ] }
  ]
}
```

- Years newest first, months newest first, years without months omitted.
- `url` is present only when `available` is true.
- An empty journal gives `{ "years": [] }`.
- No entry text, document names or document IDs outside the `url`.

## Errors (existing shape)

| Status | `code` | `action` | When |
|---|---|---|---|
| 401 | `UNAUTHENTICATED` | `SIGN_IN` | no owner session |
| 409 | `AUTH_REVOKED` or `PERMISSION_DENIED` | `RECONNECT_GOOGLE` | Google not connected, expired or revoked |
| 503 | `TRANSIENT` | `RETRY` | a temporary Google failure |
| 503 | `QUOTA_EXHAUSTED` | `RETRY_LATER` | Google's limit reached |
| 500 | `INTERNAL` | `RETRY` | anything else |

Messages are fixed texts (the shared `FAILURE_MESSAGES` for reconnect and quota, and "The journal could not be loaded just now. Please try again." for a temporary failure); nothing from Google is passed through.

## Logging

Nothing about the response is logged. The request log carries the usual allow-listed fields only.
