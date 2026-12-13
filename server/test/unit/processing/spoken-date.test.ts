import { describe, it, expect } from 'vitest';
import { readSpokenDate } from '../../../src/processing/spoken-date';

// Today is Saturday 2026-12-12, in the journal's time zone. Every text here is made up.
const TODAY = '2026-12-12';
const read = (t: string, today = TODAY) => readSpokenDate(t, { today });

describe('a date said at the start of the recording (spec 009 FR-D09, FR-D11; contracts/spoken-date.md)', () => {
  const dates: [string, string, string][] = [
    ['Create a journal entry for 14 October 2024. We walked by the lake.', '2024-10-14', 'We walked by the lake.'],
    ["Captain's log, 14 October 2024. We walked by the lake.", '2024-10-14', 'We walked by the lake.'],
    ['Captain’s log: 14 October 2024. We walked.', '2024-10-14', 'We walked.'],
    ['Journal entry for October 14, 2024: we walked by the lake.', '2024-10-14', 'we walked by the lake.'],
    ['Diary entry for the 14th of October 2024. We walked.', '2024-10-14', 'We walked.'],
    ['Make a new journal entry on the 14th of October, 2024. We walked.', '2024-10-14', 'We walked.'],
    ['14 October 2024. We walked by the lake.', '2024-10-14', 'We walked by the lake.'],
    ['The 14th of October 2024. We walked.', '2024-10-14', 'We walked.'],
    ['Skapa ett journalinlägg för den 14 oktober 2024. Vi gick vid sjön.', '2024-10-14', 'Vi gick vid sjön.'],
    // After a lead-in a complete date is a command even when the sentence goes on (a recogniser does not always write the full stop); the date words are cut from the draft, the rest is kept (converge 2026-12-13).
    ["Captain's log. On 14 October 2024 we walked by the lake.", '2024-10-14', 'we walked by the lake.'],
    ['Kaptenens loggbok, den 14:e oktober 2024. Vi gick.', '2024-10-14', 'Vi gick.'],
    ['Dagboksinlägg för den fjortonde oktober 2024. Vi gick.', '2024-10-14', 'Vi gick.'],
    ['Lägg till ett nytt inlägg för den 14. oktober 2024. Vi gick.', '2024-10-14', 'Vi gick.'],
    ['Den 14 oktober 2024. Vi gick vid sjön.', '2024-10-14', 'Vi gick vid sjön.'],
    ['Inlägg för 1 mars 2025. Vi gick.', '2025-03-01', 'Vi gick.'],
    ['Entry for 2024-10-14. We walked.', '2024-10-14', 'We walked.'],
    ['Entry for 14/10/2024. We walked.', '2024-10-14', 'We walked.'],
    ['Entry for 14.10.2024. We walked.', '2024-10-14', 'We walked.'],
    ['Entry for 10/14/2024. We walked.', '2024-10-14', 'We walked.'],
    ['Entry for 5/5/2024. We walked.', '2024-05-05', 'We walked.'],
    ['Journal entry for the 29th of February 2024. We walked.', '2024-02-29', 'We walked.'],
    ['Create a journal entry for yesterday. We walked.', '2026-12-11', 'We walked.'],
    ['Igår. Vi gick vid sjön.', '2026-12-11', 'Vi gick vid sjön.'],
    ['Yesterday. We walked.', '2026-12-11', 'We walked.'],
    ['Skapa ett journalinlägg för i förrgår. Vi gick.', '2026-12-10', 'Vi gick.'],
    ['Journal entry for the day before yesterday. We walked.', '2026-12-10', 'We walked.'],
    ['Journal entry for 3 days ago. We walked.', '2026-12-09', 'We walked.'],
    ['Skapa ett journalinlägg för för 3 dagar sedan. Vi gick.', '2026-12-09', 'Vi gick.'],
    ['Create a journal entry for today. We walked.', '2026-12-12', 'We walked.'],
    ['Skapa ett journalinlägg för idag. Vi gick.', '2026-12-12', 'Vi gick.'],
    ['Create a journal entry for 14 OCTOBER 2024! We walked.', '2024-10-14', 'We walked.'],
    ['Create a journal entry for 14 Oct 2024. We walked.', '2024-10-14', 'We walked.'],
    ['Skapa ett journalinlägg för 14 okt 2024. Vi gick.', '2024-10-14', 'Vi gick.'],
    ['Skapa ett journalinlägg för 3 mars 2024. Vi åt på kafé i Örebro.', '2024-03-03', 'Vi åt på kafé i Örebro.'],
    ['Captain\'s log, journal entry for 14 October 2024, we walked by the lake.', '2024-10-14', 'we walked by the lake.'],
    // Spelled-out counts, and what a speech recogniser writes (convergence of spec 009)
    ['Create a journal entry for three days ago. We walked.', '2026-12-09', 'We walked.'],
    ['Skapa ett journalinlägg för tre dagar sedan. Vi gick.', '2026-12-09', 'Vi gick.'],
    ['Skapa ett journalinlägg för för en dag sedan. Vi gick.', '2026-12-11', 'Vi gick.'],
    ['Create a journal entry for one day ago. We walked.', '2026-12-11', 'We walked.'],
    ['Skapa ett journalinlägg för 14 okt. 2024. Vi gick vid sjön.', '2024-10-14', 'Vi gick vid sjön.'],
    ['Journal entry for Oct. 14, 2024. We walked.', '2024-10-14', 'We walked.'],
    ['Captain\'s log, October the 14th, 2024. We walked.', '2024-10-14', 'We walked.'],
    ['Kaptens logg, den 14 oktober 2024. Vi gick.', '2024-10-14', 'Vi gick.'],
    ['Kaptens loggbok den 14 oktober 2024. Vi gick.', '2024-10-14', 'Vi gick.'],
    ['Create an entry for 14 October 2024. We walked.', '2024-10-14', 'We walked.'],
    ['Skapa ett journal inlägg för den 14 oktober 2024. Vi gick.', '2024-10-14', 'Vi gick.'],
    ['Create a diary entry for 14 october 2024 we walked by the lake', '2024-10-14', 'we walked by the lake'],
    ['Skapa ett journalinlägg för den 14 oktober 2024 vi gick vid sjön', '2024-10-14', 'vi gick vid sjön'],
    ['Create a journal entry for 14 October 2024 - we walked.', '2024-10-14', 'we walked.'],
    ['Skapa ett journalinlägg för den 14 oktober 2024 – vi gick.', '2024-10-14', 'vi gick.'],
  ];
  it.each(dates)('%s', (text, date, rest) => {
    expect(read(text)).toEqual({ kind: 'date', date, rest });
  });

  it('keeps everything after the first sentence exactly as it was, line breaks included', () => {
    const r = read('Entry for 14 October 2024.\n\nWe walked.\nIt was cold.  Then we left.');
    expect(r).toEqual({ kind: 'date', date: '2024-10-14', rest: 'We walked.\nIt was cold.  Then we left.' });
  });

  it('gives an empty rest when the date sentence is the whole recording', () => {
    expect(read('Create a journal entry for 14 October 2024.')).toEqual({ kind: 'date', date: '2024-10-14', rest: '' });
    expect(read('Create a journal entry for 14 October 2024')).toEqual({ kind: 'date', date: '2024-10-14', rest: '' });
  });

  it('takes the date from "today" that it is given, at a day boundary and across a month and a year', () => {
    expect(read('Igår. Vi gick.', '2026-03-01')).toMatchObject({ date: '2026-02-28' });
    expect(read('Igår. Vi gick.', '2027-01-01')).toMatchObject({ date: '2026-12-31' });
    expect(read('Igår. Vi gick.', '2024-03-01')).toMatchObject({ date: '2024-02-29' });
    expect(read('Journal entry for 3 days ago. We.', '2026-01-02')).toMatchObject({ date: '2025-12-30' });
  });
});

describe('a date that is not one date is asked about, never guessed (FR-D11, FR-D12)', () => {
  it('asks which year for a day and month without one, offering the latest not in the future, and the one before', () => {
    expect(read('Create a journal entry for 14 October. We walked.')).toEqual({
      kind: 'question',
      question: 'Which year was that?',
      candidates: ['2026-10-14', '2025-10-14'],
      rest: 'We walked.',
    });
  });
  it('uses this year when the day and month have already passed, and last year when they have not', () => {
    expect(read('Entry for 3 March. We.')).toMatchObject({ candidates: ['2026-03-03', '2025-03-03'] });
    expect(read('Entry for 12 December. We.')).toMatchObject({ candidates: ['2026-12-12', '2025-12-12'] }); // today itself is not in the future
    expect(read('Entry for 13 December. We.')).toMatchObject({ candidates: ['2025-12-13', '2024-12-13'] });
  });
  it('offers the leap days that exist', () => {
    expect(read('Entry for 29 February. We.')).toMatchObject({ candidates: ['2024-02-29', '2020-02-29'] });
  });
  it('keeps the full stop after a month that has no year as the end of the sentence', () => {
    expect(read('Skapa ett journalinlägg för 14 okt. Vi gick.')).toMatchObject({ kind: 'question', candidates: ['2026-10-14', '2025-10-14'], rest: 'Vi gick.' });
  });
  it('asks the same in Swedish', () => {
    expect(read('Skapa ett journalinlägg för den 14 oktober. Vi gick.')).toMatchObject({ kind: 'question', candidates: ['2026-10-14', '2025-10-14'], rest: 'Vi gick.' });
  });
  it('offers both readings of a numeric date that can be read two ways, newest first', () => {
    expect(read('Entry for 3/4/2024. We walked.')).toEqual({ kind: 'question', question: 'Which date did you mean?', candidates: ['2024-04-03', '2024-03-04'], rest: 'We walked.' });
    expect(read('Entry for 03.04.2024. We.')).toMatchObject({ candidates: ['2024-04-03', '2024-03-04'] });
  });
  it('drops a reading that is in the future', () => {
    expect(read('Entry for 11/12/2026. We.')).toMatchObject({ kind: 'question', candidates: ['2026-12-11', '2026-11-12'] });
    expect(read('Entry for 1/2/2027. We.')).toMatchObject({ kind: 'question', candidates: [] });
  });
  it('asks which weekday, offering the most recent one before today and the one a week before, whatever the language or wording', () => {
    for (const t of ['Create a journal entry for last Tuesday. We walked.', 'Create a journal entry for Tuesday. We walked.', 'Journal entry for on Tuesday. We walked.', 'Skapa ett journalinlägg för förra tisdagen. We walked.', 'Skapa ett journalinlägg för i tisdags. We walked.', 'Skapa ett journalinlägg för på tisdag. We walked.']) {
      expect(read(t), t).toEqual({ kind: 'question', question: 'Which day did you mean?', candidates: ['2026-12-08', '2026-12-01'], rest: 'We walked.' });
    }
  });
  // Owner decision 2026-12-13: a bare weekday that is today's weekday means today ("Kaptenens logg, söndag." on a Sunday).
  describe('a bare weekday that is today\'s weekday is today, with no question (owner decision 2026-12-13)', () => {
    it.each([
      ['Create a journal entry for Saturday. We walked.', 'We walked.'],
      ["Captain's log, Saturday. We walked.", 'We walked.'],
      ['Kaptenens logg, lördag. Vi gick.', 'Vi gick.'],
      ['Skapa ett journalinlägg för lördag. Vi gick.', 'Vi gick.'],
      ['Skapa ett journalinlägg på lördag. Vi gick.', 'Vi gick.'], // "på" is a preposition here, like "on"; a coming Saturday cannot be an entry's date
    ])('reads %j as today and cuts the words', (t, rest) => {
      expect(read(t)).toEqual({ kind: 'date', date: TODAY, rest });
    });
    it('still asks for the other weekdays, with today not among the candidates', () => {
      expect(read("Captain's log, Friday. We walked.")).toEqual({ kind: 'question', question: 'Which day did you mean?', candidates: ['2026-12-11', '2026-12-04'], rest: 'We walked.' });
      expect(read('Kaptenens logg, söndag. Vi gick.')).toMatchObject({ kind: 'question', candidates: ['2026-12-06', '2026-11-29'] });
    });
    it('still asks when the wording points at an earlier day: last, förra, i ...s, the definite form', () => {
      for (const t of ['Journal entry for last Saturday. We.', 'Skapa ett journalinlägg för förra lördagen. Vi.', 'Kaptenens logg, i lördags. Vi.', 'Kaptenens logg, lördagen. Vi.']) {
        expect(read(t), t).toMatchObject({ kind: 'question', candidates: ['2026-12-05', '2026-11-28'] });
      }
    });
    it('leaves a weekday alone when nothing introduced it', () => {
      expect(read('Saturday. It was a slow day.')).toEqual({ kind: 'none' });
    });
  });
  it('counts only earlier days as candidates: on a Saturday, last Saturday is the Saturday before', () => {
    expect(read('Journal entry for last Saturday. We.')).toMatchObject({ candidates: ['2026-12-05', '2026-11-28'] });
    expect(read('Journal entry for fredag. We.')).toMatchObject({ candidates: ['2026-12-11', '2026-12-04'] });
  });
  it('knows every weekday in both languages', () => {
    const days = ['monday', 'måndag', 'tuesday', 'tisdag', 'wednesday', 'onsdag', 'thursday', 'torsdag', 'friday', 'fredag', 'saturday', 'lördag', 'sunday', 'söndag'];
    // Saturday is today in these tests, and a bare weekday that is today's weekday is today (see above).
    for (const d of days) expect(read(`Journal entry for ${d}. We.`).kind, d).toBe(['saturday', 'lördag'].includes(d) ? 'date' : 'question');
  });
  it('refuses a date in the future, and one before the year 2000, with the reason in the question and no candidates', () => {
    expect(read('Create a journal entry for 14 October 2030. We walked.')).toEqual({ kind: 'question', question: 'A journal entry cannot be dated in the future. Which date did you mean?', candidates: [], rest: 'We walked.' });
    expect(read('Create a journal entry for 13 December 2026. We.')).toMatchObject({ kind: 'question', candidates: [] });
    expect(read('Create a journal entry for 14 October 1999. We.')).toEqual({ kind: 'question', question: 'That date is too far back for this journal. Which date did you mean?', candidates: [], rest: 'We.' });
  });
  it('treats the first day of the allowed range as allowed', () => {
    expect(read('Create a journal entry for 1 January 2000. We.')).toMatchObject({ kind: 'date', date: '2000-01-01' });
  });
});

describe('what is left alone, and the text kept whole (FR-D09, FR-D13)', () => {
  const alone = [
    'On 14 October we walked by the lake.',
    'On 14 October 2024 we walked by the lake.',
    'Yesterday we walked by the lake.',
    'Igår gick vi vid sjön.',
    'We walked on 14 October 2024. It was lovely.',
    'Create a journal entry. We walked.',
    'Create a journal entry for the lake. We walked.',
    'Skapa ett journalinlägg om sjön. Vi gick.',
    '14 October, we walked by the lake.',
    'Entry for 14/10/24. We walked.',
    'Entry for 31 April 2024. We walked.',
    'Entry for 30 February 2024. We walked.',
    'Entry for 14 Octember 2024. We walked.',
    'Fjortonde oktober tjugo tjugofyra.', // a year spoken in words is not read
    'Skapa ett journalinlägg för fjortonde oktober tjugo tjugofyra. Vi gick.',
    "Captain's log, we walked by the lake.",
    'Monday. It was a slow day.',
    'Tisdag. Det var en lugn dag.',
    'Today. It was a slow day.',
    'Next Tuesday we meet.',
    'Create a journal entry for next Tuesday. We walked.',
    'Entry for 14 October we walked by the lake.', // no year, no full stop: not enough to cut anything
    'Journal entry for yesterday we walked by the lake.',
    '14 October 2024 we walked by the lake.', // a bare date still needs its full stop
    'Create a journal entry for seventy days ago. We walked.', // not a count the grammar knows
    'Create a journal entry for some days ago. We walked.',
    'Vi gick vid sjön den 14 oktober 2024.',
    '',
    '   ',
    '\n\n',
  ];
  it.each(alone)('leaves %j alone', (text) => {
    expect(read(text)).toEqual({ kind: 'none' });
  });

  it('never throws and never changes what it is not sure of, whatever it is given', () => {
    const odd = ['.', '...', ',', 'Entry for', 'Entry for .', 'Entry for 0 October 2024.', 'Entry for 99/99/2024.', 'Entry for 14 October 99999.', '14', '2024-13-45', 'För', '\u0000', 'å ä ö', 'Entry for 14 oktober 2024 \u202e.', 'x'.repeat(100_000), 'Entry for ' + '9'.repeat(5000)];
    for (const t of odd) expect(() => read(t), t.slice(0, 30)).not.toThrow();
    expect(read('Entry for 99/99/2024. We.')).toEqual({ kind: 'none' });
  });

  it('reads only the very start: a date sentence after other words is not read', () => {
    expect(read('We went home. Create a journal entry for 14 October 2024. Then we slept.')).toEqual({ kind: 'none' });
  });

  it('is the same every time for the same text', () => {
    const t = 'Skapa ett journalinlägg för den 14 oktober 2024. Vi gick.';
    expect(read(t)).toEqual(read(t));
  });
});
