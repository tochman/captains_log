import { alternation, COUNT_WORDS, MONTHS, ORDINAL_WORDS, WEEKDAYS } from './date-words';

/**
 * What the start of a transcript says about the entry's date (spec 009, contracts/spoken-date.md). Ordinary code,
 * no provider: the same text gives the same answer. Only a short sentence at the very start is read; a date that is
 * incomplete, can be read two ways or depends on the weekday is a question with its candidates, never a guess.
 */
export type SpokenDate =
  | { kind: 'none' }
  | { kind: 'date'; date: string; rest: string }
  | { kind: 'question'; question: string; candidates: string[]; rest: string };

export const EARLIEST_DATE = '2000-01-01';

const Q = {
  year: 'Which year was that?',
  date: 'Which date did you mean?',
  day: 'Which day did you mean?',
  future: 'A journal entry cannot be dated in the future. Which date did you mean?',
  old: 'That date is too far back for this journal. Which date did you mean?',
} as const;

// --- calendar arithmetic on YYYY-MM-DD strings (never a clock, never a time zone) ---
const pad = (n: number, w = 2) => String(n).padStart(w, '0');
const fmt = (y: number, m: number, d: number) => `${pad(y, 4)}-${pad(m)}-${pad(d)}`;
const valid = (y: number, m: number, d: number) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return y >= 1 && m >= 1 && m <= 12 && d >= 1 && t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
};
const toUtc = (date: string) => Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)));
const addDays = (date: string, days: number) => {
  const t = new Date(toUtc(date) + days * 86_400_000);
  return fmt(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
};
const weekdayOf = (date: string) => new Date(toUtc(date)).getUTCDay();

// --- the grammar (research R2) ---
const L = '(?![\\p{L}\\p{N}])'; // not followed by another letter or digit
const monthRe = alternation(Object.keys(MONTHS));
const ordRe = alternation(Object.keys(ORDINAL_WORDS));
const weekdayRe = alternation(Object.keys(WEEKDAYS));
const countRe = `\\d{1,3}|${alternation(Object.keys(COUNT_WORDS))}`;
const day = `(?:(\\d{1,2})(?:st|nd|rd|th|:e|:a|:de|:nde|\\s?\\.)?${L}|(${ordRe})${L})`;

const re = (source: string) => new RegExp(`^(?:${source})`, 'iu');
const LEAD = re("(?:captain[’']?s\\s+log|kapten(?:ens|s)\\s+logg(?:bok)?)\\s*[,.:;\\-–—]?\\s*");
const INTRO = re(
  `(?:(?:create|make|add|start|write)\\s+(?:an?\\s+)?(?:new\\s+)?(?:(?:journal|diary|log)\\s+)?entry|(?:new\\s+)?(?:journal|diary|log)\\s+entry|entry` +
    `|(?:skapa|lägg\\s+till|gör|skriv)\\s+(?:ett\\s+)?(?:nytt\\s+)?(?:(?:journal|dagboks)\\s?)?inlägg|(?:journal|dagboks)\\s?inlägg|inlägg)${L}\\s*`,
);
const PREP_ANY = re(`(?:for|on|the|för|den|på|från)${L}\\s*`);
const PREP_BARE = re(`(?:the|den)${L}\\s*`);

/** `complete`: day, month and year all said, so nothing is left to ask; such a date is enough on its own after an introduction. */
type Part = { len: number; complete?: true; reading: (today: string) => Reading };
type Reading = { date: string } | { question: string; candidates: string[] };

const classify = (date: string, today: string): Reading =>
  date > today ? { question: Q.future, candidates: [] } : date < EARLIEST_DATE ? { question: Q.old, candidates: [] } : { date };

function missingYear(m: number, d: number, today: string): Reading | null {
  const found: string[] = [];
  for (let y = Number(today.slice(0, 4)); y >= 2000 && found.length < 2; y--) if (valid(y, m, d) && fmt(y, m, d) <= today) found.push(fmt(y, m, d));
  return found.length ? { question: Q.year, candidates: found } : null;
}

function numeric(a: number, b: number, y: number, today: string): Reading | null {
  const dm = valid(y, b, a) ? fmt(y, b, a) : null; // a = day, b = month
  const md = valid(y, a, b) ? fmt(y, a, b) : null; // a = month, b = day
  const both = [...new Set([dm, md].filter((x): x is string => !!x))];
  if (both.length === 0) return null;
  if (both.length === 1) return classify(both[0]!, today);
  const open = both.filter((x) => x <= today && x >= EARLIEST_DATE).sort().reverse();
  return open.length ? { question: Q.date, candidates: open } : { question: both.some((x) => x < EARLIEST_DATE) ? Q.old : Q.future, candidates: [] };
}

function weekdayReading(wd: number, today: string): Reading {
  let last = addDays(today, -1);
  while (weekdayOf(last) !== wd) last = addDays(last, -1);
  return { question: Q.day, candidates: [last, addDays(last, -7)] };
}

const num = (s: string | undefined) => (s === undefined ? undefined : Number(s));
const word = <T>(table: Record<string, T>, s: string) => table[s.toLowerCase().replace(/\s+/g, ' ')] ?? table[s.toLowerCase().replace(/[-\s]+/g, '-')] ?? table[s.toLowerCase().replace(/[-\s]+/g, ' ')];

/** One date expression at the start of `s`, or null: a named or numeric date, or "yesterday" and its kin, which may stand alone as a sentence. */
function dateAt(s: string): Part | null {
  let m: RegExpExecArray | null;

  if ((m = re(`(\\d{4})-(\\d{2})-(\\d{2})(?!\\d)`).exec(s))) {
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    return valid(y, mo, d) ? { len: m[0].length, complete: true, reading: (t) => classify(fmt(y, mo, d), t) } : null;
  }
  if ((m = re(`(\\d{1,2})([/.])(\\d{1,2})\\2(\\d{4})(?!\\d)`).exec(s))) {
    const [a, b, y] = [Number(m[1]), Number(m[3]), Number(m[4])];
    if (!valid(y, b, a) && !valid(y, a, b)) return null; // neither reading is a calendar date: not a date
    return { len: m[0].length, ...(valid(y, b, a) !== valid(y, a, b) || a === b ? { complete: true as const } : {}), reading: (t) => numeric(a, b, y, t)! };
  }
  // 14 October 2024, 14th of October, den fjortonde oktober 2024
  if ((m = re(`(?:the\\s+|den\\s+)?${day}(?:\\s+of)?\\s+(${monthRe})${L}(?:\\.(?=\\s*\\d{4}))?(?:\\s*,?\\s*(\\d{4})(?!\\d))?`).exec(s))) {
    const d = num(m[1]) ?? word(ORDINAL_WORDS, m[2]!)!;
    const mo = word(MONTHS, m[3]!)!;
    const y = num(m[4]);
    return named(m[0].length, d, mo, y);
  }
  // October 14, 2024
  if ((m = re(`(${monthRe})${L}(?:\\.(?=\\s*\\d{1,2}))?\\s+(?:the\\s+)?${day}(?:\\s*,?\\s*(\\d{4})(?!\\d))?`).exec(s))) {
    const mo = word(MONTHS, m[1]!)!;
    const d = num(m[2]) ?? word(ORDINAL_WORDS, m[3]!)!;
    return named(m[0].length, d, mo, num(m[4]));
  }
  // yesterday, igår, i förrgår, the day before yesterday
  if ((m = re(`(?:(?:the\\s+)?day\\s+before\\s+yesterday|i\\s+förrgår|förrgår)${L}`).exec(s))) return { len: m[0].length, reading: (t) => ({ date: addDays(t, -2) }) };
  if ((m = re(`(?:yesterday|i\\s?går|igår)${L}`).exec(s))) return { len: m[0].length, reading: (t) => ({ date: addDays(t, -1) }) };
  return null;
}

function named(len: number, d: number, mo: number, y: number | undefined): Part | null {
  if (y === undefined) return valid(2024, mo, d) || (mo === 2 && d === 29) ? { len, reading: (t) => missingYear(mo, d, t) ?? { question: Q.year, candidates: [] } } : null;
  return valid(y, mo, d) ? { len, complete: true, reading: (t) => classify(fmt(y, mo, d), t) } : null;
}

/** Forms that are only a date when something introduced them ("create a journal entry for …"): today, N days ago, weekdays. */
function introducedDateAt(s: string): Part | null {
  let m: RegExpExecArray | null;
  if ((m = re(`(?:today|idag|i\\s?dag)${L}`).exec(s))) return { len: m[0].length, reading: (t) => ({ date: t }) };
  if ((m = re(`(${countRe})\\s+(?:days?|dag(?:ar)?)\\s+(?:ago|sedan)${L}`).exec(s))) {
    const n = /^\d+$/.test(m[1]!) ? Number(m[1]) : COUNT_WORDS[m[1]!.toLowerCase()];
    if (n === undefined || !Number.isFinite(n)) return null; // not a count the grammar knows
    return { len: m[0].length, reading: (t) => ({ date: addDays(t, -n) }) };
  }
  if ((m = re(`(?:(last|förra|i|på)\\s+)?(${weekdayRe})(en|s)?${L}`).exec(s))) {
    const wd = word(WEEKDAYS, m[2]!)!;
    // A bare weekday that is today's weekday means today (owner decision 2026-12-13: "Kaptenens logg, söndag." on a Sunday).
    // "last", "förra", "i …s", "på …" and the definite form point at another day, so they are still asked about.
    const bare = !m[1] && !m[3];
    return { len: m[0].length, reading: (t) => (bare && weekdayOf(t) === wd ? { date: t } : weekdayReading(wd, t)) };
  }
  return null;
}

/**
 * Reads the first sentence of `transcript`. `today` is the journal's date today (YYYY-MM-DD, already in the
 * journal's time zone): the reader never looks at a clock. Never throws.
 */
export function readSpokenDate(transcript: string, o: { today: string }): SpokenDate {
  try {
    const text = transcript.slice(0, 400);
    const start = /^\s*/.exec(text)![0].length;
    let pos = start;
    const eat = (r: RegExp) => {
      const m = r.exec(text.slice(pos));
      if (m) pos += m[0].length;
      return !!m;
    };
    const lead = eat(LEAD);
    const intro = eat(INTRO);
    const introduced = lead || intro;
    for (let i = 0; i < 3 && eat(introduced ? PREP_ANY : PREP_BARE); i++);

    const here = text.slice(pos);
    const part = dateAt(here) ?? (introduced ? introducedDateAt(here) : null);
    if (!part) return { kind: 'none' };
    // The sentence must end here: a full stop, colon, line break or the end of the text; a comma only after an introduction.
    // After an introduction a date that is complete (day, month and year) also ends the sentence at a dash, or at nothing
    // at all: a recogniser does not always write the full stop.
    const after = here.slice(part.len);
    let end = /^[ \t]*(?:([.!?:;…]+)|(,)|(\r?\n)|$)/.exec(after) ?? (introduced ? /^[ \t]*[-–—][ \t]*/.exec(after) : null);
    if (!end && introduced && part.complete && /^[ \t]+\p{L}/u.test(after)) end = /^[ \t]*/.exec(after);
    if (!end || (end[2] !== undefined && !introduced)) return { kind: 'none' };
    // The part of the original transcript after the sentence, kept exactly (only the gap before it is dropped).
    const consumed = pos + part.len + end[0].length;
    const rest = transcript.slice(consumed).replace(/^\s+/, '');
    const r = part.reading(o.today);
    return 'date' in r ? { kind: 'date', date: r.date, rest } : { kind: 'question', question: r.question, candidates: r.candidates, rest };
  } catch {
    return { kind: 'none' };
  }
}
