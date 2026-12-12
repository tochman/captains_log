# Quickstart: validating Create a journal entry for a past date

## Automated (fake store, fake providers, no real data)

```sh
npx vitest run --root server   # reader table, planner, save, pipeline, routes
npx vitest run --root shared   # schemas
npx vitest run --root app      # the review date control
npm test && npm run coverage && npm run lint && npm run typecheck
```

Expected: every row of contracts/spoken-date.md reads as stated; the planner writes the right blocks at the right index for each document shape in research R9 and refuses the unsafe ones without writing; a stale write is re-planned; the same entry saved twice appears once; an approval without a date is saved as before; the date control has no axe violations.

## By hand, server and app against the fake Google (`docs/testing.md` § Testing on a device)

1. Submit a transcript (the phone path, `PUT /api/items/{id}/transcript`) starting "Create a journal entry for 14 October 2024." and an entry. Review shows 14 October 2024, "heard in the recording", the draft without the sentence, and the original transcription with it.
2. Change the date to a date in an earlier year with no document. Approve. The fake journal has the new folder and document, the entry under the right heading.
3. Submit one that starts "Create a journal entry for last Tuesday.". Review asks which Tuesday and offers two; Approve is disabled until one is chosen.
4. Approve with no date sent (older client): saved under today.

## On a device (by hand; reported as run or not run)

1. On the phone, dictate "Skapa ett journalinlägg för den 14 oktober 2024." and a sentence of fictional diary text. Review shows the date and the draft without the sentence. Change the date by touch, with the largest system text size and with TalkBack if available.
2. Approve against a **test journal folder** only; open the Google Doc and check the heading, the position, and that nothing else changed. Never run this against the real journal.
3. Say a date without a year; check the question and the candidates.
