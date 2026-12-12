import type { Block, Chip } from './docs-model';
import type { InsertPlan } from './store';
import { ProviderError } from '../errors';
import { assertSafeToInsert, type Marker, type Structure } from './structure';

const BLANK: Block = { kind: 'blank' };

/** Approved text → entry paragraphs, each followed by a blank paragraph (owner's layout, research.md §R5). */
function entryBlocks(text: string): Block[] {
  const paras = text.split(/\n+/).map((p) => p.trim()).filter(Boolean);
  if (!paras.length) throw new Error('approved text is empty');
  return paras.flatMap((p) => [{ kind: 'text', text: p } as Block, BLANK]);
}

type Input = { saveDate: string; text: string; operationId: string; chip: Chip };

/** Append to the end of a day's section: before the next heading, or at the end of the document. */
function appendToSection(s: Structure, next: Marker | undefined, entry: Block[], name: string): InsertPlan {
  const last = s.paragraphs[(next?.position ?? s.paragraphs.length) - 1];
  const lead = last && last.block.kind !== 'blank' ? [BLANK] : [];
  // At the very end of a document whose last paragraph has text, the first newline ends that paragraph.
  const ends = !next && s.endsWithText ? [BLANK] : [];
  const blocks = [...ends, ...lead, ...entry];
  return {
    index: next ? next.startIndex : s.endIndex,
    blocks,
    ...(ends.length ? { afterText: true as const } : {}),
    operationRange: { name, fromBlock: ends.length + lead.length, toBlock: blocks.length },
  };
}

/** A new day heading, then the entry, before `spot` (a heading), or at the end of the document when there is none. */
function newSection(s: Structure, spot: Marker | undefined, input: Input, entry: Block[], name: string): InsertPlan {
  const before = s.paragraphs[(spot?.position ?? s.paragraphs.length) - 1];
  const lead = before && before.block.kind !== 'blank' ? [BLANK] : [];
  const ends = !spot && s.endsWithText ? [BLANK] : [];
  const blocks: Block[] = [...ends, ...lead, { kind: 'date', date: input.saveDate, chip: input.chip }, BLANK, ...entry];
  return {
    index: spot ? spot.startIndex : s.endIndex,
    blocks,
    ...(ends.length ? { afterText: true as const } : {}),
    operationRange: { name, fromBlock: ends.length + lead.length + 2, toBlock: blocks.length },
  };
}

/**
 * An entry for any date, in a journal that is newest day first (spec 009, research R5): after the entries already
 * under that date, or under a new heading before the first older day, or at the end when none is older. Refuses
 * (STRUCTURE_AMBIGUOUS) when the place is not certain: the date's heading twice, or an unreadable heading above the
 * place. Hand-kept disorder below the place is ignored, as it is for today's entries.
 */
function planDated(s: Structure, input: Input): InsertPlan {
  const entry = entryBlocks(input.text);
  const name = `cl-op-${input.operationId}`;
  const same = s.markers.filter((m) => !m.ambiguous && m.date === input.saveDate);
  if (same.length > 1) throw new ProviderError('STRUCTURE_AMBIGUOUS');
  if (same.length === 1) return appendToSection(s, s.markers[s.markers.indexOf(same[0]!) + 1], entry, name);

  const at = s.markers.findIndex((m) => !m.ambiguous && m.date < input.saveDate);
  const spot = at < 0 ? undefined : s.markers[at];
  // Every heading above the place must be a readable, newer day; an unreadable one could belong on either side of it.
  if ((at < 0 ? s.markers : s.markers.slice(0, at)).some((m) => m.ambiguous)) throw new ProviderError('STRUCTURE_AMBIGUOUS');
  return newSection(s, spot, input, entry, name);
}

/**
 * Where and what to insert so the new entry lands at the end of the save date's section (FR-022).
 * A later recording the same day is appended after the earlier entries, in recorded order.
 * Only the inserted range changes (FR-023). No time is added (spec Clarifications).
 *
 * `mode: 'latest'` (the default) is today's entry: at the top of the document, with the strict checks of
 * `assertSafeToInsert`. `mode: 'dated'` is an entry for any other date (spec 009).
 */
export function planInsert(s: Structure, input: Input & { mode?: 'latest' | 'dated' }): InsertPlan {
  if (input.mode === 'dated') return planDated(s, input);
  assertSafeToInsert(s, input.saveDate);
  const entry = entryBlocks(input.text);
  const name = `cl-op-${input.operationId}`;
  const top = s.markers[0];
  return top?.date === input.saveDate ? appendToSection(s, s.markers[1], entry, name) : newSection(s, top, input, entry, name);
}
