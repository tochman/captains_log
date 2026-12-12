# Quickstart: validating the archive import

## Automated (no Google, no real data)

```sh
npx vitest run --root server test/archive      # the archive tests
npm run coverage                                # all four metrics at least 85%
```

| # | What it proves | Where |
|---|---|---|
| V1 | The reader finds days, markers (chips and typed dates), formatting, headings, bullets, inline chips; counts unsupported kinds by kind only inside the days; lists unreadable markers | `read-archive.test.ts` |
| V2 | Months, merged and reordered dates, blank trimming, counts | `plan.test.ts` |
| V3 | The built requests, applied to the simulator, give exactly the planned month (layout, formatting that does not bleed, headings, nested and numbered lists, UTF-16, long months in batches, bullets last to first) | `requests.test.ts` |
| V4 | The Docs client is GET-only for the archive, classifies by status, retries and gives up, never reads an error body | `docs-api.test.ts` |
| V5 | Import: create, skip, adopt, complete, stop on foreign content, trash on failure or mismatch, `--only`, re-run writes nothing, undo and its refusal, log without entries | `import.test.ts` |
| V6 | The report holds no entry text; blockers | `report.test.ts` |
| V7 | Sign-in: scopes, state, owner, missing refresh token, refusal, timeout | `login.test.ts` |
| V8 | The command: options, dry run by default, apply, refusal on blockers, trial and undo, exit codes, report file | `cli.test.ts` |

## By the owner on the real archive (done 2026-12-12)

Steps are in `deploy/ARCHIVE-IMPORT.md`.

1. **Dry run**: 1,127 days in 59 months; 5 merged dates; 1 reordered date; 2 inline chips; no unsupported elements; no blockers. Nothing written.
2. **Trial month** (`--only 2021-08`): created, read-back passed, the owner opened it in Drive and found it right.
3. **Full import**: the other 58 months created, each read back and recorded; 2021-08 skipped.

**Not verified**: a month-by-month visual comparison with the archive beyond the trial month and the owner's look at Drive. The merged and reordered dates were not each inspected by the assistant (it never sees the text).
