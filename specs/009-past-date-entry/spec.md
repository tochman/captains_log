# Feature Specification: Create a journal entry for a past date

**Feature Branch**: `009-past-date-entry`

**Created**: 2026-12-12

**Status**: Implemented and converged (2026-12-13); checked on a device and against the live journal

**Input**: User description: "Implement US-0406: Create a journal entry for a specified past date." Decided by the owner on 2026-12-12: the date can be said at the start of the recording and is then recognised and filled in; the review step always shows the date and lets the owner change it; Swedish and English; the date is read by ordinary code, not by an AI, so every reading can be tested and nothing is guessed.

**Source requirements**: `docs/features/epic-04-entry-management-and-voice-commands.md` (US-0406; US-0401 is not built, so this story reads only the one command it needs, a date), `docs/features/epic-03-google-docs-integration.md` (US-0302, US-0303, US-0304 are released). Builds on spec 001 (the pending item, review, approval and save), spec 005 (the journal layout and manifest). Constitution: Principle V (Google Docs is the journal), VI (recovery without silent loss), VII (privacy), IX (accessibility), I and II (tests first, coverage).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Save an entry under an earlier date, chosen in the review (Priority: P1)

The owner has recorded something that happened on an earlier day: last week, or in October two years ago. On the review screen, above the draft, the entry's date is shown plainly ("This entry will be saved under Monday 14 October 2024") with a **Change date** control. The owner picks the date, approves, and the entry is written into the journal under that date, in the right month's document, in the right place among the days that are already there, however old the date is.

**Why this priority**: it is the whole point of the story, and it works without anything being said or recognised: it is the safe baseline the spoken date builds on.

**Independent Test**: record an entry, choose a past date on the review screen, approve, and open the journal: the entry is under that date's heading in the right monthly document, after any entries already under that date, with the days around it unchanged.

**Acceptance Scenarios**:

1. **Given** an entry ready for review, **When** it is opened, **Then** the target date is shown before the draft, and it is today's date unless a date was recognised or chosen.
2. **Given** the owner chooses 14 October 2024 and approves, **When** the save completes, **Then** the entry is under the heading for 14 October 2024 in the 2024-10 document, not under the recording or save date, and the app says it was saved only after Google Docs has confirmed it.
3. **Given** the 2024-10 document already has a heading for 14 October 2024, **When** a new entry for that date is saved, **Then** it goes after the entries already under that heading.
4. **Given** the document has headings for 20 and 10 October but none for 14 October, **When** the entry is saved, **Then** a new heading for 14 October is placed between them, so the document stays newest day first.
5. **Given** the document has no older heading than the chosen date, **When** the entry is saved, **Then** the new heading goes after the last day, at the end.
6. **Given** there is no document yet for that year or month, **When** the entry is saved, **Then** the year folder and monthly document are created once, in the established journal organisation, without duplicates, and the entry is written into it.
7. **Given** the owner approves without changing the date, **When** the entry is saved, **Then** it is saved under today's date in the journal's time zone, exactly as before this story.

---

### User Story 2 - Say the date at the start of the recording (Priority: P1)

The owner starts the recording with a short sentence that names the date: "Create a journal entry for 14 October 2024", "Captain's log, 14 October 2024", "Skapa ett journalinlägg för den 14 oktober 2024", or just "Den 14 oktober 2024". The app recognises it, takes it out of the entry's text (it is a command, not diary text), and fills in the date on the review screen, marked as the date that was heard, so it can be checked and changed. Swedish and English, with or without "the".

**Why this priority**: this is how the story is meant to be used (an entry for a past day is dictated, not typed), and it is the part of the voice-command idea this release delivers.

**Independent Test**: dictate (or supply as a transcript) a recording that starts with a date sentence and then the entry; review shows the date, and the draft does not contain the sentence.

**Acceptance Scenarios**:

1. **Given** a transcript that begins "Create a journal entry for 14 October 2024. We walked by the lake…", **When** it reaches review, **Then** the date is 14 October 2024 (shown without a label: saying it is what put it there), and the draft begins with the entry, not with the command.
2. **Given** a transcript that begins "Skapa ett journalinlägg för den 14 oktober 2024." in Swedish, **When** it reaches review, **Then** the same.
3. **Given** a transcript that begins "Yesterday" or "Igår" as a date sentence, **When** it reaches review, **Then** the date is the day before today in the journal's time zone.
4. **Given** the review screen shows a date that was heard, **When** the owner changes it, **Then** the changed date is used, and the original transcription still shows exactly what was said.
5. **Given** a transcript that mentions a date inside the entry ("On 14 October we walked…") and has no date sentence at the start, **When** it reaches review, **Then** no date is taken from it: the target date is today's.
6. **Given** the date sentence was recognised, **When** the entry is shown or saved, **Then** nothing of the sentence is left in the draft, and the original transcription is unchanged.

---

### User Story 3 - An unclear date is asked about, never guessed (Priority: P2)

If what was said does not settle one calendar date, the review screen says so in one short question and offers the candidates: "Which date: 14 October 2025 or 14 October 2024?", "Which Tuesday: 8 December or 1 December?". The entry cannot be approved until the owner has chosen. A date in the future is refused with a plain message. Nothing is assumed: not a year, not the order of day and month, not which "last Tuesday".

**Why this priority**: the story requires it, and a wrong date in a journal is a quiet, lasting error. It comes after the two stories above because they give it something to guard.

**Independent Test**: supply transcripts with an incomplete, an ambiguous and a relative date; review asks the right question, offers the right candidates, and approval stays unavailable until one is chosen.

**Acceptance Scenarios**:

1. **Given** "Create a journal entry for 14 October" (no year), **When** it reaches review, **Then** the screen asks which year and offers the most recent 14 October that is not in the future, and the one before it; approval waits for a choice.
2. **Given** a numeric date such as "3/4/2024" that can be read two ways, **When** it reaches review, **Then** both readings are offered; an unambiguous one ("2024-10-14", or "14/10/2024" where only one reading is a date) is accepted as is.
3. **Given** "last Tuesday" or "förra tisdagen", **When** it reaches review, **Then** the screen asks which Tuesday and offers the candidates, because the phrase means different days to different people; "yesterday", "the day before yesterday", "3 days ago" and their Swedish forms are accepted directly.
4. **Given** a date later than today in the journal's time zone, **When** it is spoken or chosen, **Then** it is refused with a plain message and the owner chooses another.
5. **Given** the question is shown, **When** the owner picks a candidate or any other date, **Then** the question disappears and approval is possible.
6. **Given** a sentence that looks like a date command but contains no date the app can read, **When** it reaches review, **Then** nothing is removed from the text and the date stays today's, so no words are lost.

---

### User Story 4 - A document that cannot be placed into safely is left alone (Priority: P2)

The journal is also edited by hand and was imported from an older diary. If the right place for the new day cannot be found with certainty (a heading for the same date twice, an unreadable heading where the new one belongs, days out of order around the spot), nothing is written. The entry stays pending, says it needs attention in the existing way, and can be retried after the document is fixed. If the document changed while the entry was being written, the app reads it again and places the entry again, up to the existing limit, and never writes over text it has not read.

**Why this priority**: the constitution's recovery principle. It protects the journal, which is why it is a story of its own, but it is the exception path of the first story.

**Independent Test**: save into documents that are deliberately awkward (duplicate headings for the date, an unreadable heading at the insertion point, out-of-order days) and see that nothing is changed and the entry is kept; change the document between the read and the write and see it handled.

**Acceptance Scenarios**:

1. **Given** two headings for the chosen date, **When** the entry is approved, **Then** nothing is written, the entry needs attention, and the text is kept.
2. **Given** an unreadable heading exactly where the new heading belongs, **When** the entry is approved, **Then** the same.
3. **Given** the document is changed by hand while the entry is being saved, **When** the write is refused, **Then** the document is read again, the place is found again, and the entry is written once, or the entry needs attention after the existing number of attempts.
4. **Given** the same entry is saved twice (a retry after a lost answer), **When** the second save runs, **Then** the entry appears once.
5. **Given** manual text under other days, between them or around the insertion point, **When** the entry is saved, **Then** all of it is exactly as it was.

### Edge Cases

- **A date today**: said or chosen, it is an ordinary entry for today and behaves exactly as before.
- **A date in an earlier year with no folder**: the year folder and the monthly document are created once; saving two such entries quickly does not create two.
- **A date earlier than the journal's first entry**, or before the journal existed: allowed, the same way; it creates the month it needs. A date before the year 2000 is refused as not plausible.
- **The date sentence is the whole recording** ("Create a journal entry for 14 October 2024." and nothing else): the recording has no entry text, so it is reported as nothing heard, as an empty recording is today, and nothing is saved.
- **A date sentence at the start and a different date in the middle**: only the start is read.
- **The device and the cloud transcribe differently** ("14 October 2024" or "14 oktober 2024" or "fjortonde oktober tjugo tjugofyra"): digits and month names are read; spelled-out numbers up to the few that dates need (days one to thirty-one, years in digits) are read; anything else is treated as not a date.
- **An old app without a date control** approves without a date: the entry is saved under the date heard in the recording if there was one, otherwise under today's date as before; with a date question still open it is refused.
- **The owner changes the date after approving**: not possible once approved; the date is part of what is approved, like the text.
- **Saving to a past month** does not change which document the journal treats as the current one.
- **Time zone**: "today", "yesterday" and "in the future" are judged in the journal's time zone, not the device's or the server's.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-D01**: An entry MUST have a journal date, separate from its recording, processing, approval and save timestamps; none of those timestamps may change the journal date. When nothing says otherwise the journal date is today's date in the journal's time zone.
- **FR-D02**: The journal date, and no other date, MUST decide the date heading and the year and month document in which the entry is stored.
- **FR-D03**: The review step MUST show the target date, in words with the weekday, before the draft, and MUST let the owner change it to any date that is not in the future. It MUST say when the date is today's and when it was chosen by the owner; a date that was heard needs no label, since saying it is what put it there (owner, 2026-12-13).
- **FR-D04**: The approved date MUST be sent with the approval when it was heard or chosen by the owner; when the date shown is today's the app sends none, so that today is judged at approval (research R7, T026). An approval without a date MUST be taken as the date heard in the recording if there was one, otherwise as today's, so older clients keep working; if a question about the date is still open, it MUST be refused with a plain message. A date that is not a valid calendar date, is in the future in the journal's time zone, or is before the year 2000 MUST be refused with a plain message.
- **FR-D05**: The entry MUST be placed so the document stays newest day first: after the entries already under that date if the date has a heading; otherwise under a new heading placed before the first older day, or at the end of the days if there is no older one. Text outside the inserted range MUST NOT change, and the introduction and manual content MUST be preserved.
- **FR-D06**: If the document for the date's year and month does not exist, the established journal organisation MUST be used to find or create the year folder and the monthly document, once, without duplicates, also under concurrent saves. Saving to a past month MUST NOT change which document the journal treats as current.
- **FR-D07**: If the place for the entry cannot be determined with certainty (the date's heading twice, an unreadable heading above the place where the new one belongs; readable headings out of order, above or below it, are ignored, as they are for today's entries, and the new day goes before the first older one: amended 2026-12-13 to say what research R5 and the code have always done), the app MUST write nothing, keep the entry pending as needing attention, and keep its text. This reuses the existing structure-ambiguity handling.
- **FR-D08**: The document MUST be read again before writing, the write MUST be pinned to the revision read, and a refused write MUST lead to reading, placing and writing again, up to the existing limit. A repeated save of the same entry MUST NOT duplicate it. The app MUST report success only after Google Docs has confirmed the write.
- **FR-D09**: A short sentence at the start of the recording that names a date MUST be recognised, in Swedish and English, with or without an introduction such as "Captain's log", "create a journal entry for", "entry for", "journal entry for", "diary entry for", "Skapa ett journalinlägg för", "Kaptenens loggbok" or "Dagboksinlägg för", and with or without "the" or "den". A date mentioned anywhere else in the recording MUST NOT be read.
- **FR-D10**: A recognised date sentence MUST be removed from the text that goes to composition and appears in the draft. The original transcription MUST remain exactly what was said, and the removal MUST be visible to the owner (the review shows the date, and the original transcription shows what was said).
- **FR-D11**: A date MUST be accepted from a spoken sentence only when it names one calendar date: a day, a month name and a year; an ISO date; a numeric date where only one reading is a valid date; "today", "yesterday", "the day before yesterday" or "N days ago" and their Swedish forms ("idag", "igår", "i förrgår", "för N dagar sedan"), relative to today in the journal's time zone.
- **FR-D12**: When the sentence names a date that is incomplete (no year), ambiguous (two readings of a numeric date) or relative to a weekday ("last Tuesday", "förra tisdagen"), the review MUST ask one concise question and offer the candidate dates (for a missing year, the most recent matching date that is not in the future and the one before it; for a weekday, the most recent such day and the one a week before it; for a numeric date, both readings), and the entry MUST NOT be approvable until a date is chosen. Nothing in the sentence is assumed.
- **FR-D13**: A sentence that looks like a date command but contains no date that can be read MUST NOT be removed from the text, and the date MUST stay today's.
- **FR-D14**: Reading the date MUST be done by ordinary code, with fixed rules for the two languages, the same result for the same text every time, and no call to any provider. It MUST work on a transcript from the phone and on one from the cloud, and MUST NOT log the transcript or the date sentence.
- **FR-D15**: The date control and the question MUST be accessible: operable by touch with targets of at least 48 dp, every control named, the question announced, the candidates reachable without a date picker, the date in words, and no information conveyed by colour alone.

### Key Entities

- **Journal date**: the calendar date an entry belongs to (year, month, day, in the journal's time zone). Chosen by the owner or heard in the recording; today's by default; fixed at approval together with the text.
- **Date reading**: the result of reading the start of a transcript: none, a date (heard), or a question (with its candidate dates). Held with the pending entry until approval.
- **Pending entry**: as in spec 001, with its journal date and, until approval, any date reading and the text of the original transcription kept as it was.
- **Monthly document and date heading**: as in the journal layout (spec 001, 005): one document per month, newest day first.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A past-date entry for any date from 2000 to today is saved under the right heading in the right month's document in 100% of the documents of the test set (with the date's heading present, between two days, older than all, newer than all but today, and in a month that has no document), and the text outside the inserted range is unchanged in each.
- **SC-002**: Every example sentence in the specification, in both languages, is read to the stated result, and every sentence that does not name one date is either asked about or left alone: zero cases in which an incomplete, ambiguous or weekday-relative date is accepted without a question.
- **SC-003**: The entry's text never contains a recognised date sentence, and the original transcription is never altered: zero differences over the test set.
- **SC-004**: The owner can state a past date and reach review with it filled in without touching the keyboard, and can correct it to yesterday or to an offered candidate in one tap and to any other date with the date control.
- **SC-005**: In documents deliberately made unsafe, nothing is written and the entry is kept as needing attention in 100% of cases; saving the same entry twice never produces two entries.
- **SC-006**: Entries without a spoken date behave as before: every existing save test still passes, and an approval from an older client without a date is saved under today.
- **SC-007**: The review's date control and question raise no accessibility violations and work at the largest system text size.

## Assumptions

- The owner's decision (2026-12-12) stands: the spoken date is recognised at the start of the recording only, in Swedish and English, by ordinary code; the review always shows and can change the date. Reading other spoken commands is US-0401 and is not part of this.
- "Today" and "in the future" are judged in the journal's time zone, the one recorded with the journal.
- The earliest date accepted is 1 January 2000. Later years may be added if the journal needs it.
- Weekday-relative expressions are asked about, because "last Tuesday" is read differently in English and in Swedish; the unambiguous relative forms (yesterday, the day before yesterday, N days ago) are accepted. **One exception, owner decision 2026-12-13:** a bare weekday that is today's weekday ("Kaptenens logg, söndag." on a Sunday, "on Saturday" on a Saturday) means today and is not asked about; "last", "förra", "i söndags" and the definite form ("söndagen") still point at an earlier day and are asked about.
- The date heading and its form (a date chip) are the journal's existing convention; this story does not change it.
- The pending list and the attention badge are unchanged. A pending entry waiting for a date choice is a pending entry waiting for review, not a failure.
- Out of scope: reading any other spoken command (find, edit, delete, supplementary update), changing an entry's date after it is saved, moving an existing entry to another date, and recording several entries for different dates in one recording.
