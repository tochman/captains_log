import type { Block, Chip } from './docs-model';
import type { InsertPlan } from './store';
import { assertSafeToInsert, type Structure } from './structure';

const BLANK: Block = { kind: 'blank' };

/** Approved text → entry paragraphs, each followed by a blank paragraph (owner's layout, research.md §R5). */
function entryBlocks(text: string): Block[] {
  const paras = text.split(/\n+/).map((p) => p.trim()).filter(Boolean);
  if (!paras.length) throw new Error('approved text is empty');
  return paras.flatMap((p) => [{ kind: 'text', text: p } as Block, BLANK]);
}

/**
 * Where and what to insert so the new entry lands at the end of the save date's section (FR-022).
 * A later recording the same day is appended after the earlier entries, in recorded order.
 * Only the inserted range changes (FR-023). No time is added (spec Clarifications).
 */
export function planInsert(
  s: Structure,
  input: { saveDate: string; text: string; operationId: string; chip: Chip },
): InsertPlan {
  assertSafeToInsert(s, input.saveDate);
  const entry = entryBlocks(input.text);
  const name = `cl-op-${input.operationId}`;
  const top = s.markers[0];

  if (top?.date === input.saveDate) {
    const next = s.markers[1];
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

  const before = s.paragraphs[(top?.position ?? s.paragraphs.length) - 1];
  const lead = before && before.block.kind !== 'blank' ? [BLANK] : [];
  const ends = !top && s.endsWithText ? [BLANK] : [];
  const blocks: Block[] = [...ends, ...lead, { kind: 'date', date: input.saveDate, chip: input.chip }, BLANK, ...entry];
  return {
    index: top ? top.startIndex : s.endIndex,
    blocks,
    ...(ends.length ? { afterText: true as const } : {}),
    operationRange: { name, fromBlock: ends.length + lead.length + 2, toBlock: blocks.length },
  };
}
