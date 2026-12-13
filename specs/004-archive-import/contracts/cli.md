# Contract: the `import-archive` command

```sh
npm run import-archive -w server -- [--env-file <path>] --doc <document id> [options]
npm run import-archive -w server -- [--env-file <path>] --undo YYYY-MM [--force] [--root <folder id>]
```

## Settings

`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `OWNER_GOOGLE_SUB` (the server's own values) from the environment or from `--env-file`. `OWNER_TIMEZONE` is optional (default `Europe/Stockholm`). A missing setting is reported by name and the run ends with code 1.

## Options

| Option | Meaning | Spec |
|---|---|---|
| `--doc <id>` | The archive document. Required unless `--undo`. | FR-A01 |
| `--apply` | Write. Without it the command is a dry run. | FR-A02 |
| `--drop=<kind,…>` | Name each unsupported kind to leave out. | FR-A06 |
| `--only <YYYY-MM,…>` | Limit the run to these months; a month the archive lacks stops the run before any write. | FR-A13 |
| `--undo <YYYY-MM>` | Remove one month the tool made. | FR-A14 |
| `--force` | With `--undo`: remove even if the document changed since, holds entries the app saved, or was already in Drive when the import ran. | FR-A14 |
| `--tab <n>` | The archive tab to read (0-based, default 0). | FR-A15 |
| `--root <id>` | The journal root folder; default is the folder named "Captain's Log" in My Drive. | FR-A04 |
| `--report <path>` | Also write the report lines to a file. | FR-A16 |
| `--port <n>` | Local port for the sign-in redirect (default 8765). | FR-A16 |
| `--env-file <path>` | Read the settings from a file. It is taken out of the arguments before they are parsed (`extractEnvFile`) and the file is loaded by `scripts/import-archive.ts`, so `parseArgs` itself does not accept it. | FR-A16 |

Unknown options, `--only` or `--undo` values that are not `YYYY-MM`, and non-numeric `--tab` or `--port` are refused with a message.

Before writing or undoing, the command makes sure the root folder holds a valid manifest, rebuilding a missing one as the app does (FR-A17).

## Sign-in

Opens the browser to Google with PKCE and a random `state`; Google redirects to `http://127.0.0.1:<port>/callback`. Scopes: `openid`, `https://www.googleapis.com/auth/documents.readonly`, plus `https://www.googleapis.com/auth/drive.file` for `--apply` and `--undo`. Refused if the account is not `OWNER_GOOGLE_SUB` or a scope was not granted (FR-A11). Times out after 5 minutes.

## Output

Lines of counts, dates, month names and element kinds only (FR-A03):

```text
Tabs: <n>
Introduction: <n> paragraphs (not copied)
Days: <n> in <n> months
  <YYYY-MM Month>: <n> days, <n> paragraphs        (one per month)
Merged repeated dates: <dates | none>
Put in order: <dates | none>
Inline date chips: <n> (copied as their displayed text)
Unsupported elements: <none | kinds with counts>
Unreadable markers: marker no. <n>, …              (only if any)
Dry run: nothing was written. …                     (dry run)
<YYYY-MM Month>: <created | completed | adopted | skipped | failed (reason)>   (apply)
```

## Exit codes

`0`: done (dry run complete, or all requested months handled). `1`: an error, a blocker under `--apply`, an unknown `--only` month, a failed month, or a refused undo.

## Google calls made

| Call | Used for | Scope |
|---|---|---|
| `GET docs/v1/documents/{id}?includeTabsContent=true` | read the archive (the only call made to it) | documents.readonly |
| Drive `files` list, create, get; `PATCH files/{id} {trashed:true}` | find the root and year folders, make documents, read the manifest, trash a failed or undone month | drive.file |
| `POST docs/v1/documents/{id}:batchUpdate` | write a month, pinned to `requiredRevisionId` | drive.file |
| `GET docs/v1/documents/{id}` | read a month back | drive.file |

Retries: 429 and 5xx with backoff (honouring `Retry-After`), at most 6 tries. 400, 403 and 404 are not retried.
