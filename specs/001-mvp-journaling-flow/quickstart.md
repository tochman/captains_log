# Quickstart & Validation: MVP Core Journaling Flow

> These commands work against the code as built (checked 2026-12-13 against the test suite and `compose.ts`). Real Google, a real phone or tablet and real providers are covered in `docs/testing.md` and `deploy/`.

## Prerequisites

- Node.js 22 LTS, npm 10
- For device checks: Android Studio with an emulator (API 24 and latest), JDK 21
- **No** real Google account, provider keys or journal data is needed for automated tests (CLAUDE.md §3, §7)

## Setup and checks

```bash
npm install
npm test                 # all workspaces, fakes only
npm run coverage         # fails below 85% statements/branches/functions/lines in any workspace
npm run lint && npm run typecheck
```

## Run locally with fakes

```bash
PUBLIC_URL=http://localhost:5173 PROVIDERS=fake JOURNAL_STORE=fake npm run dev -w server   # fake Google (consent page asks for an account sub), STT, LLM; synthetic data
npm run dev -w app                                        # browser at http://localhost:5173
```

`JOURNAL_STORE=fake` starts with an empty in-memory journal (`server/src/google/fake-store.ts`); the tests build their documents from synthetic fixtures such as `server/test/fixtures/docs/two-days.json`. Fixtures copy the **shape** of the owner's journal (chip properties, blank-paragraph layout, a duplicate marker deep in the document) using fictional text only (CLAUDE.md §3).

## Validation scenarios

| # | Story | Steps | Expected |
|---|---|---|---|
| V1 | US1 | Record → stop → submit → approve | Entry appears at the end of today's date section, as plain paragraphs separated by blank paragraphs, no time; other content byte-identical (fake store diff) |
| V2 | US1 | Approve with no marker for today | New chip marker below introduction, above latest marker |
| V3 | US2 | Call `GET /api/items` without cookie | `401` |
| V4 | US2 | Sign in with fake non-owner `sub` | Refused |
| V5 | US3 | `FAKE_FAIL=stt:transient:2` then submit | Two automatic retries, then `READY_FOR_REVIEW`; audio deleted afterwards |
| V6 | US3 | `FAKE_FAIL=docs:lost-confirmation` then approve | Exactly one entry in document after retry (named range reconcile) |
| V7 | US3 | Restart server mid-`AWAITING_SAVE` | Item still listed; saves once |
| V8 | US3 | Advance fake clock 23 d / 30 d / 37 d | Reminder → deletion notice → item and blobs deleted |
| V9 | US4 | Fixture `duplicate-newest-marker.json`; then fixture `old-disorder.json` | First: save stops with `STRUCTURE_AMBIGUOUS`, document unchanged. Second: save succeeds (disorder deep in the doc is ignored) |
| V10 | US5 | `FAKE_FAIL=docs:changed-by-other` | Flag shown; save blocked; "I've reviewed this" unblocks |
| V11 | all | `npm test` with log capture | No synthetic content markers in captured logs (SC-005) |

## Manual emulator checklist (Android-only behaviour)

1. First tap on record shows the microphone permission prompt; denying it shows an explanation and a link to settings.
2. Pressing Home during recording, then returning: no "captured" state is shown for the partial recording.
3. Airplane mode after stop → submit fails, recording kept → back online → Retry uploads without re-recording.
4. Sign-in opens Custom Tabs and returns to the app (App Link) signed in.
5. *(Deferred, out of MVP scope: tasks.md D-1.)* Set the device clock 23 and then 30 days ahead with the app closed: a content-free notification appears each time. With notifications denied, the main screen says reminders are off.
6. TalkBack: every control in the record → review → save path is announced and reachable; the reduced-motion setting removes animations. *(Reduced motion and the accessibility tree: done. Listening with TalkBack on is deferred, out of MVP scope: tasks.md D-2.)*
