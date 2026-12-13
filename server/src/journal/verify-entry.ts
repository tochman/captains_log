import { paragraphs } from './docs-model';
import { parseStructure } from './structure';
import type { ReadDocument } from './store';

export type Verification = { ok: true } | { ok: false; reason: 'RANGE_MISSING' | 'TEXT_DIFFERS' | 'WRONG_DAY' };

const squash = (s: string) => s.replace(/\s+/g, ' ').trim();

/**
 * Read-back after a write (spec 001 FR-028): is the entry really in the document, as approved, under the day it
 * was saved for? Google answering "done" to the write is not enough to tell the owner it is saved. The answer
 * carries a reason code only, never any of the text that was compared.
 */
export function verifyEntry(doc: ReadDocument, o: { operationId: string; saveDate: string; text: string }): Verification {
  const span = doc.namedRangeSpans[`cl-op-${o.operationId}`]?.[0];
  if (!span) return { ok: false, reason: 'RANGE_MISSING' };
  const got = paragraphs(doc.body)
    .filter((p) => p.block.kind === 'text' && p.startIndex >= span.startIndex && p.endIndex <= span.endIndex)
    .map((p) => squash(p.block.kind === 'text' ? p.block.text : ''));
  const want = o.text.split(/\n+/).map(squash).filter(Boolean);
  if (got.length !== want.length || got.some((g, i) => g !== want[i])) return { ok: false, reason: 'TEXT_DIFFERS' };
  // The closest heading above the entry decides which day it is under.
  const heading = parseStructure(doc.body).markers.filter((m) => m.startIndex < span.startIndex).at(-1);
  if (!heading || heading.ambiguous || heading.date !== o.saveDate) return { ok: false, reason: 'WRONG_DAY' };
  return { ok: true };
}
