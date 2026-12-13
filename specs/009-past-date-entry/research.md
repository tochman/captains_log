# Research: Create a journal entry for a past date

## R1. Where the spoken date is read

**Decision**: in the `AWAITING_COMPOSITION` step, the one place both transcript paths (cloud, phone) pass through, before the composer is called. The reading is computed once from the stored transcript and kept in `pending_items.date_reading`; a retry of composition reuses it, so "yesterday" does not shift if the retry crosses midnight. The composer receives the transcript **minus** the date sentence; the review still returns the original transcript untouched.

**Empty remainder**: when nothing is left after the sentence the item goes to `COMPOSITION_NEEDS_ACTION` with `EMPTY_TRANSCRIPT` ("Nothing was heard in this recording. You can discard it."), an existing, legal transition and message.

## R2. What counts as a date sentence

**Decision**: a regular-expression grammar over the first 400 characters, anchored at the start:

`[lead-in] [introduction] [preposition] DATE [terminator]`

- *Lead-in*: "Captain's log", "Kaptenens loggbok", "Kaptenens logg", optionally followed by `, . : ;`.
- *Introduction*: create/make/new/add a (new) journal/diary/log entry; journal entry; diary entry; entry; skapa/lägg till/gör ett (nytt) journalinlägg/dagboksinlägg/inlägg; journalinlägg; dagboksinlägg; inlägg.
- *Preposition*: for, on, the; för, den, på.
- *Terminator*: `. ! ? : ;` or a newline or the end of the text; a comma is accepted as a terminator **only when an introduction or lead-in was present**, because "14 October, we walked…" without one reads as diary prose.
- A bare date sentence (no lead-in, no introduction) is accepted only when it is the whole sentence (a terminator right after it), so "On 14 October we walked…" and "Yesterday we walked…" are left alone.

**Why**: the owner's phrasing varies; the grammar must be strict enough that an entry that merely starts with a date is not cut, and loose enough for dictation. Whisper puts full stops after short sentences.

**A date mentioned later** is never read (FR-D09). A sentence that has the shape but no readable date is left in the text (FR-D13).

## R3. What a DATE is, and what is a question

| Said | Result |
|---|---|
| day + month name + 4-digit year ("14 October 2024", "14 oktober 2024", "October 14, 2024", "14th of October 2024", "den fjortonde oktober 2024") | date |
| ISO `2024-10-14` | date |
| numeric `d/m/y` or `d.m.y` with a 4-digit year where only one reading is a calendar date (day > 12) | date |
| numeric where both readings are calendar dates ("3/4/2024") | question: both readings |
| day + month name, no year | question: most recent such date not in the future, and the one before |
| "yesterday", "igår", "the day before yesterday", "i förrgår", "N days ago", "för N dagar sedan", "today", "idag" | date, relative to today in the journal's time zone |
| any weekday phrase ("last Tuesday", "Tuesday", "förra tisdagen", "i tisdags", "på tisdag") | question: the most recent such weekday before today, and the one a week before it |
| two-digit years, spelled-out years, "next …", anything else | not a date (the sentence is left in the text) |

**Future**: a date later than today (journal time zone) is not a candidate and not accepted; a sentence that names one yields a question that says so, with no candidates beyond the owner's own choice (the date input is capped at today). **Before 2000**: not plausible, handled the same way.

**Why weekdays are asked** (except one case, below): "last Tuesday" means the most recent Tuesday to many English speakers and the Tuesday of last week to others, and Swedish "förra tisdagen" means the latter. The spec forbids silently choosing.

**The one exception (owner decision, 2026-12-13):** a bare weekday word that is today's weekday, after a lead-in or an introduction ("Kaptenens logg, söndag." said on a Sunday), is today: the question's candidates exclude today, so its answers could only have been wrong, and the sentence is far more likely to say which day it is than to mean the Sunday a week ago. Anything that points back ("last", "förra", "i söndags", "söndagen") is still asked about.

## R4. Languages

**Decision**: fixed tables in `date-words.ts`: month names and common abbreviations (en: jan, feb, mar, apr, jun, jul, aug, sep, sept, oct, nov, dec; sv: jan, feb, mars, apr, juni, juli, aug, sep, sept, okt, nov, dec) plus the full names; weekdays; ordinals one to thirty-one as words and as `14th`, `14:e`, `14:de`, `1:a`, `2:a`; relative words. Matching is case-insensitive and Unicode-aware (å, ä, ö), tolerant of a comma after the day ("October 14, 2024") and of a trailing "the". The language is not detected: both tables are tried, and a sentence can match only one grammar because the words differ.

## R5. Placement in the document (the core of the story)

The structure parser already gives the day headings in document order with their positions and marks an unreadable heading `ambiguous`.

**Decision**: the planner gets `mode: 'latest' | 'dated'`. `saveEntry` computes the journal's today (`saveDateFor(now, manifest.timezone)`) and uses `latest` when the save date is today (exactly today's rules, so every existing test still holds) and `dated` otherwise.

`dated` mode:

1. Exactly one heading for the date: append at the end of its section (before the next heading, or at the end of the document). More than one: refuse.
2. No heading for the date: find the first readable heading in document order whose date is **older** than the target. Every heading before it must be readable and newer than the target; an unreadable heading before the spot means the place is not certain: refuse. Hand-kept disorder after the spot is ignored, as for today's entries (research R5 of spec 001). Insert the new heading, a blank paragraph and the entry before that heading. If there is no older heading: insert at the end of the document.
3. Blank-line conventions, the date chip, the named range for idempotence (`cl-op-<id>`), and the "end of a document whose last paragraph has text" handling are shared with the existing mode, so both modes write identical blocks.

Refusal is the existing `STRUCTURE_AMBIGUOUS` (the entry needs attention, nothing written).

**Alternative rejected**: one algorithm for all dates. It would let an entry for today go below a hand-written future heading, which the existing tests and the owner's expectation treat as unsafe.

## R6. The month's document and the "current month" pointer

`resolveTarget` finds or creates the year folder and monthly document (serialised by the journal lock; creating is idempotent by name). It also sets `activeDocumentId` to the document it just created, which is right for the current month and wrong for a past one.

**Decision**: move the pointer only when the month created is the newest month in the manifest. A past month never moves it. Existing behaviour for new current months is unchanged.

## R7. Approval and validation

`ApproveRequest` gains optional `journalDate` (`YYYY-MM-DD`). At approval the server judges it in the manifest's time zone (falling back to the configured one, as today): a real calendar date, not after today, not before 2000-01-01, else HTTP 400 `VALIDATION` with a plain message. The journal date used is, in order: the one sent; the date heard when the reading is a date; today's; an open question without a sent date is refused (HTTP 409 with a plain message). It is stored in `save_date` with the approval, so a restart or a retry never recomputes it.

**"Today" is judged at approval** (convergence 2026-12-13): a review that shows today's date and is approved after midnight is saved under the new day, because the app sends no date for an entry that is simply today's. A date the owner chose, or that was heard, is sent and kept.

**What a recogniser writes**: after an introduction, a date that names day, month and year (or an ISO or unambiguous numeric date) ends the sentence even with no full stop, or at a dash; a bare date, a date without a year and any relative date still need their full stop. A full stop after a month abbreviation that is followed by the year ("14 okt. 2024") belongs to the date.

## R8. Review payload and the app

`ReviewPayload.journalDate`: `{ today: 'YYYY-MM-DD', date: 'YYYY-MM-DD' | null, source: 'TODAY' | 'HEARD' | 'QUESTION', question?: string, candidates?: string[] }`. An older client ignores it (zod default); a newer client against an older server reads it as absent and shows today without a control (the approval then carries no date).

The review shows the date in words (weekday, day, month, year; the app's locale formatting is English like the rest of the UI), a line for the source only when it is today's or chosen by the owner (a heard date carries no label), a **Change date** button that reveals a date input (max = `today`, min = 2000-01-01) and, for a question, the question and the candidates as buttons. Approve is disabled while a question is open; the reason is stated beside it.

## R9. Testing the planner without Google

The existing fake store applies `InsertPlan`s to an in-memory document model, so the planner and `saveEntry` are tested through it with documents built from fixtures: headings present, between, oldest, newest, missing month, duplicates, an unreadable heading, hand text between days, introductions, and a concurrent edit (the fake can refuse a write against a stale revision, as the existing save tests do).
