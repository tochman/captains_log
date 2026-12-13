import { describe, it, expect } from 'vitest';
import { bodyFromBlocks, paragraphs, type Block } from '../../../src/journal/docs-model';
import { verifyEntry } from '../../../src/journal/verify-entry';
import type { ReadDocument } from '../../../src/journal/store';

// Read-back after a write: the entry must be in the document, as written, under the day it was saved for.
const chip = { dateFormat: 'DATE_FORMAT_MONTH_DAY_YEAR_ABBREVIATED', locale: 'en' };
const day = (date: string): Block => ({ kind: 'date', date, chip });
const text = (t: string): Block => ({ kind: 'text', text: t });
const blank: Block = { kind: 'blank' };

/** A document and the span of paragraphs [from, to) as Docs reports the named range of an entry. */
function doc(blocks: Block[], span: [number, number] | null, name = 'cl-op-op-1'): ReadDocument {
  const body = bodyFromBlocks(blocks);
  const ps = paragraphs(bodyFromBlocks([...blocks, blank])); // the same paragraphs, with the final one kept
  const spans = span && ps[span[0]] && ps[span[1] - 1] ? { [name]: [{ startIndex: ps[span[0]]!.startIndex, endIndex: ps[span[1] - 1]!.endIndex }] } : {};
  return { revisionId: 'rev-1', body, namedRanges: Object.keys(spans), namedRangeSpans: spans };
}
const input = { operationId: 'op-1', saveDate: '2026-03-29', text: 'Fictional line.' };

describe('verifyEntry: the entry is where the save said it put it', () => {
  it('accepts an entry under its own day', () => {
    const d = doc([day('2026-03-29'), blank, text('Fictional line.'), blank], [2, 4]);
    expect(verifyEntry(d, input)).toEqual({ ok: true });
  });

  it('accepts an entry added after earlier ones of the same day', () => {
    const d = doc([day('2026-03-29'), blank, text('Earlier fictional entry.'), blank, text('Fictional line.'), blank, day('2026-03-28'), blank, text('Older.'), blank], [4, 6]);
    expect(verifyEntry(d, input)).toEqual({ ok: true });
  });

  it('accepts several paragraphs, in order, and ignores blank lines and extra spaces', () => {
    const d = doc([day('2026-03-29'), blank, text('First  fictional paragraph.'), blank, text('Second one.'), blank], [2, 6]);
    expect(verifyEntry(d, { ...input, text: 'First fictional paragraph.\n\n  Second one.  ' })).toEqual({ ok: true });
  });

  it('says the entry is missing when the document has no range for the operation', () => {
    const d = doc([day('2026-03-29'), blank, text('Fictional line.'), blank], null);
    expect(verifyEntry(d, input)).toEqual({ ok: false, reason: 'RANGE_MISSING' });
  });

  it('says the entry is missing when the range is there but covers no text', () => {
    const d = doc([day('2026-03-29'), blank, blank, blank], [2, 4]);
    expect(verifyEntry(d, input)).toEqual({ ok: false, reason: 'TEXT_DIFFERS' });
  });

  it('says the text differs when what is in the range is not what was approved', () => {
    const d = doc([day('2026-03-29'), blank, text('Something else entirely.'), blank], [2, 4]);
    expect(verifyEntry(d, input)).toEqual({ ok: false, reason: 'TEXT_DIFFERS' });
  });

  it('says the text differs when only part of a longer entry is there', () => {
    const d = doc([day('2026-03-29'), blank, text('First.'), blank], [2, 4]);
    expect(verifyEntry(d, { ...input, text: 'First.\nSecond.' })).toEqual({ ok: false, reason: 'TEXT_DIFFERS' });
  });

  it('says the day is wrong when the entry sits under another day', () => {
    const d = doc([day('2026-03-30'), blank, text('Fictional line.'), blank], [2, 4]);
    expect(verifyEntry(d, input)).toEqual({ ok: false, reason: 'WRONG_DAY' });
  });

  it('says the day is wrong when the entry has no day heading above it at all', () => {
    const d = doc([text('Fictional line.'), blank], [0, 2]);
    expect(verifyEntry(d, input)).toEqual({ ok: false, reason: 'WRONG_DAY' });
  });

  it('reads a day written as text as well as a day chip', () => {
    const d = doc([text('29 March 2026'), blank, text('Fictional line.'), blank], [2, 4]);
    expect(verifyEntry(d, input)).toEqual({ ok: true });
  });

  it('judges the closest heading above, not an older or newer one elsewhere', () => {
    const d = doc([day('2026-03-29'), blank, text('Fictional line.'), blank, day('2026-03-29'), blank, text('Other.'), blank], [2, 4]);
    expect(verifyEntry(d, input)).toEqual({ ok: true });
    const wrong = doc([day('2026-03-28'), blank, text('Fictional line.'), blank, day('2026-03-29'), blank, text('Other.'), blank], [2, 4]);
    expect(verifyEntry(wrong, input)).toEqual({ ok: false, reason: 'WRONG_DAY' });
  });

  it('never puts the text it compared into its answer', () => {
    const d = doc([day('2026-03-29'), blank, text('Private fictional words.'), blank], [2, 4]);
    expect(JSON.stringify(verifyEntry(d, input))).not.toMatch(/Private|fictional/i);
  });
});
