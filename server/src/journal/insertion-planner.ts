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
 * Where and what to insert so the new entry is first under the save date's marker (FR-022).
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
  const indexAt = (position: number) => s.paragraphs[position]?.startIndex ?? s.endIndex;

  if (top?.date === input.saveDate) {
    const next = s.paragraphs[top.position + 1];
    const lead = next?.block.kind === 'blank' ? [] : [BLANK];
    const index = indexAt(top.position + (lead.length ? 1 : 2));
    const blocks = [...lead, ...entry];
    return { index, blocks, operationRange: { name, fromBlock: lead.length, toBlock: blocks.length } };
  }

  const before = s.paragraphs[(top?.position ?? s.paragraphs.length) - 1];
  const lead = before && before.block.kind !== 'blank' ? [BLANK] : [];
  const blocks: Block[] = [...lead, { kind: 'date', date: input.saveDate, chip: input.chip }, BLANK, ...entry];
  return {
    index: top ? top.startIndex : s.endIndex,
    blocks,
    operationRange: { name, fromBlock: lead.length + 2, toBlock: blocks.length },
  };
}
