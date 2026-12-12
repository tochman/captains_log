import { monthlyDocumentTitle } from '../journal/target';
import type { ArchiveRead, RichParagraph } from './read-archive';

export interface DayPlan {
  date: string;
  paragraphs: RichParagraph[];
}
export interface MonthPlan {
  year: number;
  month: number;
  /** `YYYY-MM Month`, as spec 001 FR-019 names monthly documents. */
  title: string;
  /** Newest day first. */
  days: DayPlan[];
  dayCount: number;
  /** Paragraphs with something written in them, over all the days: what the copy is checked against. */
  writtenParagraphs: number;
}
export interface Plan {
  /** Oldest month first. */
  months: MonthPlan[];
  /** Dates that appeared more than once and were joined into one day. */
  merged: string[];
  /** Dates that came after an older day in the archive and were put where they belong. */
  reordered: string[];
}

const isBlank = (p: RichParagraph) => !p.bullet && p.runs.every((r) => r.text.trim() === '');
const trimBlanks = (ps: RichParagraph[]) => {
  let a = 0;
  let b = ps.length;
  while (a < b && isBlank(ps[a]!)) a++;
  while (b > a && isBlank(ps[b - 1]!)) b--;
  return ps.slice(a, b);
};
const BLANK: RichParagraph = { runs: [], style: 'NORMAL_TEXT' };

/**
 * Turn the days of the archive into monthly documents (spec 004 FR-A05): repeated dates are joined
 * in the order their parts appear, each month is written newest day first, and every date that was
 * merged or put in order is listed so the owner can check it.
 */
export function planMonths(read: ArchiveRead): Plan {
  const byDate = new Map<string, RichParagraph[][]>();
  const merged: string[] = [];
  const reordered: string[] = [];
  let previous: string | null = null;
  for (const s of read.sections) {
    const parts = byDate.get(s.date);
    if (parts) {
      parts.push(trimBlanks(s.paragraphs));
      if (!merged.includes(s.date)) merged.push(s.date);
    } else {
      byDate.set(s.date, [trimBlanks(s.paragraphs)]);
      if (previous !== null && s.date > previous) reordered.push(s.date); // newer than the day above it
    }
    previous = s.date;
  }

  const days: DayPlan[] = [...byDate.entries()]
    .map(([date, parts]) => ({ date, paragraphs: parts.flatMap((part, i) => (i === 0 ? part : [BLANK, ...part])) }))
    .sort((a, b) => (a.date < b.date ? 1 : -1));

  const months = new Map<string, DayPlan[]>();
  for (const d of days) {
    const key = d.date.slice(0, 7);
    months.set(key, [...(months.get(key) ?? []), d]);
  }
  return {
    months: [...months.entries()]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([key, ds]) => ({
        year: Number(key.slice(0, 4)),
        month: Number(key.slice(5, 7)),
        title: monthlyDocumentTitle(`${key}-01`),
        days: ds,
        dayCount: ds.length,
        writtenParagraphs: ds.reduce((n, d) => n + d.paragraphs.filter((p) => !isBlank(p)).length, 0),
      })),
    merged,
    reordered,
  };
}
