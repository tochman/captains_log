import type { Paragraph } from './docs-model';

// Manifest.dateLocales: sv-SE, en-GB, en-US (research.md §R5). Explicit lists, no locale guessing.
const MONTHS: Record<string, number> = {};
const add = (names: string, offset = 1) => names.split(' ').forEach((n, i) => (MONTHS[n] = i + offset));
add('januari februari mars april maj juni juli augusti september oktober november december');
add('january february march april may june july august september october november december');
add('jan feb mar apr maj jun jul aug sep okt nov dec');
add('jan feb mar apr may jun jul aug sep oct nov dec');
MONTHS.sept = 9;
const WEEKDAYS = 'måndag|tisdag|onsdag|torsdag|fredag|lördag|söndag|monday|tuesday|wednesday|thursday|friday|saturday|sunday';

const PREFIX = `^(?:(?:${WEEKDAYS}),?\\s+)?`;
const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MONTH_YEAR = new RegExp(`${PREFIX}(\\d{1,2})\\.?\\s+([a-zåäö]+)\\.?\\s+(\\d{4})$`);
const MONTH_DAY_YEAR = new RegExp(`${PREFIX}([a-z]+)\\.?\\s+(\\d{1,2}),?\\s+(\\d{4})$`);
const NUMERIC = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/;

export type TypedDate = { date: string } | { ambiguous: true } | null;

function iso(y: number, m: number, d: number): { date: string } | null {
  const t = new Date(Date.UTC(y, m - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return null;
  return { date: t.toISOString().slice(0, 10) };
}

/** A paragraph whose whole text is a date, in one of the supported forms; never guesses. */
export function parseTypedDate(text: string): TypedDate {
  const s = text.trim().toLowerCase().replace(/[.!]+$/, '');
  let m: RegExpExecArray | null;
  if ((m = ISO.exec(s))) return iso(+m[1]!, +m[2]!, +m[3]!);
  if ((m = DAY_MONTH_YEAR.exec(s))) return MONTHS[m[2]!] ? iso(+m[3]!, MONTHS[m[2]!]!, +m[1]!) : null;
  if ((m = MONTH_DAY_YEAR.exec(s))) return MONTHS[m[1]!] ? iso(+m[3]!, MONTHS[m[1]!]!, +m[2]!) : null;
  if ((m = NUMERIC.exec(s))) {
    const [a, b, y] = [+m[1]!, +m[2]!, +m[3]!];
    if (a === b || (a > 12 && b <= 12)) return iso(y, b, a); // day first (sv-SE, en-GB)
    if (b > 12 && a <= 12) return iso(y, a, b); // month first (en-US)
    return a <= 12 && b <= 12 ? { ambiguous: true } : null; // dd/MM vs MM/dd: do not guess
  }
  return null;
}

/**
 * The date a paragraph marks, if it is a marker. A date chip wins over displayed text (US4
 * scenario 3); a chip sharing its paragraph counts only next to punctuation or whitespace.
 */
export function markerFor(p: Paragraph): TypedDate {
  const text = p.block.kind === 'text' ? p.block.text : '';
  if (p.chipDate) return /^[\s\p{P}]*$/u.test(text) ? { date: p.chipDate } : null;
  return text ? parseTypedDate(text) : null;
}
