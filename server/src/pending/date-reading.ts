import type { SpokenDate } from '../processing/spoken-date';
import { EARLIEST_DATE } from '../processing/spoken-date';

/**
 * What the start of a transcript said about the entry's date, as kept with the pending entry (spec 009,
 * data-model.md): only dates and fixed words, never the sentence that was said.
 */
export type DateReading = { kind: 'NONE' } | { kind: 'DATE'; date: string } | { kind: 'QUESTION'; question: string; candidates: string[] };

export function toReading(r: SpokenDate): DateReading {
  if (r.kind === 'date') return { kind: 'DATE', date: r.date };
  if (r.kind === 'question') return { kind: 'QUESTION', question: r.question, candidates: r.candidates };
  return { kind: 'NONE' };
}

export const serializeReading = (r: DateReading) => JSON.stringify(r);

/** Null for an entry whose transcript has not been read yet (or whose stored reading cannot be understood). */
export function parseReading(json: string | null): DateReading | null {
  if (!json) return null;
  try {
    const r = JSON.parse(json) as DateReading;
    return r.kind === 'NONE' || r.kind === 'DATE' || r.kind === 'QUESTION' ? r : null;
  } catch {
    return null;
  }
}

/**
 * Whether `date` can be the date of an entry whose journal's today is `today`: a real calendar date, not in the
 * future, not before 2000 (spec 009 FR-D04). Returns the plain message to give, or null when it is fine.
 */
export function refuseDate(date: string, today: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return 'That is not a valid date.';
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(Date.UTC(y, mo - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) return 'That is not a valid date.';
  if (date > today) return 'A journal entry cannot be dated in the future.';
  if (date < EARLIEST_DATE) return 'That date is too far back for this journal.';
  return null;
}
