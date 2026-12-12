# Splitting the old diary into monthly documents

A one-off job, run on your own computer. It reads your old diary (one long Google Doc) and makes the year folders and monthly documents inside the **Captain's Log** folder in Drive, so older entries sit beside the ones the app writes. Your diary is read only: nothing in it is changed, moved or deleted.

Your entries go from Google to your computer and back to Google. They do not pass through the Captain's Log server, and the script prints no entry text. It prints counts, dates, month names and kinds of element.

## Before you start

1. **Connect Google in the app once** (Settings) and save one entry, so the *Captain's Log* folder exists in your Drive. The script finds it by name, or you can pass `--root <folder id>`.
2. **Add a redirect address to the Google client.** In the Google Cloud console, open the OAuth client the app uses (type *Web application*) and add this under *Authorized redirect URIs*:

   `http://127.0.0.1:8765/callback`

   (If you pass `--port 9000`, use that port instead.) Google can take a few minutes to accept it.
3. **Allow reading Docs.** If the consent screen asks for scopes ahead of time, add `…/auth/documents.readonly` under *Data access*. The script never asks for full Drive or full Docs access.
4. **Settings.** The script needs the same `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `OWNER_GOOGLE_SUB` as the server. Put them in a file (for example `import.env`, outside the repository) or export them in your terminal, and pass the file with `--env-file import.env`. `OWNER_TIMEZONE` is optional.
5. **Do not record entries while the import runs.** The journal's manifest has one writer at a time.
6. Find the diary's document ID: it is the long part of its address between `/d/` and `/edit`.

The script must be run with the app's own Google client. Documents made by any other tool would be invisible to the app.

## 1. Dry run (writes nothing)

```sh
npm install
npm run import-archive -w server -- --env-file import.env --doc <document id>
```

A browser opens for Google sign-in (read-only access to your Docs). Sign in as yourself: any other account is refused. The report lists:

- months and how many days and paragraphs each has;
- dates that appear twice and were merged, and dates that were out of order and were put in order;
- date chips that sat in the middle of a sentence (copied as their displayed text);
- things the copy cannot carry (tables, images, page breaks, footnotes, and so on), by kind;
- dates it could not read to one day, such as `03/12/2026`, by their order among the dates;
- how many paragraphs came before the first date (the introduction, which is not copied).

Add `--report report.txt` to keep the report. It holds no entry text.

## 2. Fix what the report asks for

- **Unreadable dates** stop `--apply`. Open the diary, find the marker by its number (count the dates from the top), write it unambiguously, such as `2026-12-03`, and run the dry run again.
- **Unsupported elements** stop `--apply` until you name each kind to leave out: `--drop=table,image`. Anything you do not want to lose, copy by hand afterwards.

## 3. Try one month

```sh
npm run import-archive -w server -- --env-file import.env --doc <document id> --apply --only 2021-08
```

Sign-in now also asks for the app's normal file access. Open that month in Drive and look it over: date chip, a blank line, the text, a blank line, newest day first. If it is wrong, remove it and nothing is left behind:

```sh
npm run import-archive -w server -- --env-file import.env --undo 2021-08
```

(`--undo` refuses if the document was edited after the import. `--force` removes it anyway.)

## 4. The full import

```sh
npm run import-archive -w server -- --env-file import.env --doc <document id> --apply [--drop=...]
```

It goes oldest month first. Each month is read back and compared with the plan before it is recorded. A month that does not match is moved to the Drive trash and the run stops. Run the same command again to carry on: months already done are skipped, and the script never makes a second document for a month.

It does not touch months the app already has, and it does not change which document the app is writing to.

## If something stops

| Message | What to do |
|---|---|
| `redirect_uri_mismatch` | The address in step 2 of "Before you start" is missing or the port differs. |
| `access_denied` or "permissions were not granted" | Run again and leave every box ticked on Google's consent screen. |
| "not the owner" | You signed in with another Google account. |
| "folder was not found" | Open the app, connect Google and save an entry, or pass `--root`. |
| "holds something else" | A document with that month's name already exists with other content. Look at it in Drive. |
| "does not match the plan" | Run again. If it repeats, send the dry-run report (it holds no entries). |
