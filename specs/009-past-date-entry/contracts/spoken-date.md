# Contract: the spoken date reader

`readSpokenDate(transcript, { today })` → `none | date | question`, pure and deterministic.

## Examples that MUST read as stated (today = Saturday 2026-12-12)

| Start of the transcript | Result | Rest begins with |
|---|---|---|
| `Create a journal entry for 14 October 2024. We walked by the lake.` | date 2024-10-14 | `We walked by the lake.` |
| `Captain's log, 14 October 2024. We walked…` | date 2024-10-14 | `We walked…` |
| `Journal entry for October 14, 2024: we walked…` | date 2024-10-14 | `we walked…` |
| `Diary entry for the 14th of October 2024. We…` | date 2024-10-14 | `We…` |
| `14 October 2024. We walked…` | date 2024-10-14 | `We walked…` |
| `Skapa ett journalinlägg för den 14 oktober 2024. Vi gick…` | date 2024-10-14 | `Vi gick…` |
| `Kaptenens loggbok, den 14:e oktober 2024. Vi…` | date 2024-10-14 | `Vi…` |
| `Dagboksinlägg för den fjortonde oktober 2024. Vi…` | date 2024-10-14 | `Vi…` |
| `Den 14 oktober 2024. Vi gick…` | date 2024-10-14 | `Vi gick…` |
| `Entry for 2024-10-14. We…` | date 2024-10-14 | `We…` |
| `Entry for 14/10/2024. We…` | date 2024-10-14 | `We…` |
| `Create a journal entry for yesterday. We…` | date 2026-12-11 | `We…` |
| `Igår. Vi gick…` | date 2026-12-11 | `Vi gick…` |
| `Skapa ett journalinlägg för i förrgår. Vi…` | date 2026-12-10 | `Vi…` |
| `Journal entry for 3 days ago. We…` | date 2026-12-09 | `We…` |
| `Create a journal entry for today. We…` | date 2026-12-12 | `We…` |
| `Create a journal entry for 14 October. We…` | question: most recent 14 October not in the future, and the one before: 2026-10-14, 2025-10-14 | `We…` |
| `Entry for 3/4/2024. We…` | question: 2024-04-03, 2024-03-04 | `We…` |
| `Create a journal entry for last Tuesday. We…` | question: 2026-12-08, 2026-12-01 | `We…` |
| `Skapa ett journalinlägg för förra tisdagen. Vi…` | question: 2026-12-08, 2026-12-01 | `Vi…` |
| `Create a journal entry for 14 October 2030. We…` | question, future, no candidates | `We…` |

## Examples that MUST be left alone (none, text unchanged)

`On 14 October we walked by the lake.` · `Yesterday we walked by the lake.` · `Monday. It was a slow day.` (a weekday alone is never a date sentence) · `Today. It was a slow day.` · `We walked on 14 October 2024.` · `Create a journal entry. We walked.` · `Create a journal entry for the lake. We…` · `14 October, we walked…` (a comma, no introduction) · `Entry for 14/10/24. We…` (two-digit year) · an empty or whitespace transcript.

## Rules

- Only the start of the transcript is read; everything after the first sentence is returned unchanged as `rest`.
- A sentence with an introduction but no readable date is `none`.
- Weekdays, "today" and "N days ago" are read only after an introduction or lead-in; a bare sentence is read only when it is an explicit date or "yesterday" / "igår" / "i förrgår".
- When two candidates are offered they are in order newest first. Candidates in the future are dropped.
- Today and the weekday are computed from `today` (a calendar date already in the journal's time zone); the reader never reads a clock.
- The reader never throws and never logs.

## Grammar added after the first version (tasks T019 to T021)

- After an introduction or lead-in, a **complete** date (day, month and year) also ends the sentence at a dash, or at nothing at all, because a recogniser does not always write the full stop; the words after it stay as `rest`. So "Captain's log. On 14 October 2024 we walked by the lake." is the date 14 October 2024 and the draft "we walked by the lake."
- Lead-ins: "Captain's log", "Kaptenens logg", "Kaptens logg", "Kaptens loggbok".
- Introductions: "create an entry", "journal entry", "journalinlägg" and "journal inlägg" (two words), "dagboksinlägg".
- Forms: "October the 14th", "i dag" and "i går" (two words), as well as "idag" and "igår".
- A year spoken in words ("tjugo tjugofyra") is **not** read: the sentence is left alone.
- A weekday after a lead-in or an introduction ("Kaptenens logg, söndag.") is a question with the last two such days as candidates, today's own weekday not among them; **except** a bare weekday that is today's weekday, which is today (owner decision, 2026-12-13). "last", "förra", "i söndags" and the definite form ("söndagen") are still asked about.
