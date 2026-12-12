import { UNSUPPORTED_KINDS, type ArchiveRead } from './read-archive';
import type { Plan } from './plan';

export interface Report {
  lines: string[];
  /** Reasons `--apply` must refuse. Empty when it may go ahead. */
  blockers: string[];
}

/** The dry-run report: counts, dates, month names and element kinds only, never entry text, headings or link addresses (FR-A03). */
export function buildReport(read: ArchiveRead, plan: Plan, o: { drop: string[]; tabCount: number }): Report {
  const lines: string[] = [];
  const blockers: string[] = [];
  const kinds = UNSUPPORTED_KINDS.filter((k) => read.unsupported[k]);

  lines.push(`Tabs: ${o.tabCount}${o.tabCount > 1 ? ' (only the chosen one is read)' : ''}`);
  lines.push(`Introduction: ${read.introduction} paragraphs (not copied)`);
  lines.push(`Days: ${plan.months.reduce((n, m) => n + m.dayCount, 0)} in ${plan.months.length} months`);
  for (const m of plan.months) lines.push(`  ${m.title}: ${m.dayCount} days, ${m.writtenParagraphs} paragraphs`);
  lines.push(`Merged repeated dates: ${plan.merged.length ? plan.merged.join(', ') : 'none'}`);
  lines.push(`Put in order: ${plan.reordered.length ? plan.reordered.join(', ') : 'none'}`);
  lines.push(`Inline date chips: ${read.inlineDateChips} (copied as their displayed text)`);
  lines.push(`Unsupported elements: ${kinds.length ? '' : 'none'}`);
  for (const k of kinds) lines.push(`  ${k}: ${read.unsupported[k]}${o.drop.includes(k) ? ' (will be left out)' : ''}`);
  if (read.ambiguous.length) lines.push(`Unreadable markers: ${read.ambiguous.map((n) => `marker no. ${n}`).join(', ')}`);

  if (!plan.months.length) blockers.push('no dated days were found');
  if (read.ambiguous.length) blockers.push(`${read.ambiguous.length} marker${read.ambiguous.length > 1 ? 's' : ''} cannot be read to one date: ${read.ambiguous.map((n) => `marker no. ${n}`).join(', ')}`);
  const unknown = o.drop.filter((d) => !(UNSUPPORTED_KINDS as readonly string[]).includes(d));
  if (unknown.length) blockers.push(`unknown kind in --drop: ${unknown.join(', ')}`);
  const undropped = kinds.filter((k) => !o.drop.includes(k));
  if (undropped.length) blockers.push(`unsupported elements need --drop=${[...undropped].sort().join(',')}`);
  return { lines, blockers };
}
