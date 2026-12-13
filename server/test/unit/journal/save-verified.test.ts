import { describe, it, expect } from 'vitest';
import { saveEntry } from '../../../src/journal/save';
import { bootstrapJournal } from '../../../src/journal/bootstrap';
import { resolveTarget } from '../../../src/journal/target';
import { createFakeJournalStore } from '../../../src/google/fake-store';
import { loadManifest } from '../../../src/journal/manifest';
import { blocksFromBody, bodyFromBlocks, type Block } from '../../../src/journal/docs-model';
import { newTrust } from '../../helpers/trust';

const chip = { dateFormat: 'DATE_FORMAT_MONTH_DAY_YEAR_ABBREVIATED', locale: 'en' };
const day = (date: string): Block => ({ kind: 'date', date, chip });
const text = (t: string): Block => ({ kind: 'text', text: t });
const blank: Block = { kind: 'blank' };

async function setup(faults: string[] = [], saveDate = '2026-03-29', seed: Block[] = []) {
  const store = createFakeJournalStore({ faults });
  const { rootFolderId } = await bootstrapJournal(store, { timezone: 'Europe/Stockholm' });
  const { documentId } = await resolveTarget(store, rootFolderId, saveDate);
  if (seed.length) store.ownerWrite(documentId, bodyFromBlocks(seed));
  const now = () => new Date('2026-12-11T10:00:00Z');
  return { store, rootFolderId, o: { rootFolderId, documentId, saveDate, text: 'Fictional line.', operationId: 'op-1', trust: newTrust(), now } };
}

describe('a save is confirmed only after the document has been read back (spec 001 FR-028; owner report 2026-12-13)', () => {
  it('reads the document again after writing, and is confirmed when the entry is there', async () => {
    const { store, o } = await setup();
    const before = store.readCount(o.documentId);
    const result = await saveEntry(store, o);
    expect(result.reconciled).toBe(false);
    expect(store.readCount(o.documentId) - before).toBe(2); // before the write, and after it
  });

  it('adds to a day that already has an entry, and is confirmed', async () => {
    const { store, o } = await setup([], '2026-03-29', [day('2026-03-29'), blank, text('Earlier fictional entry.'), blank, day('2026-03-28'), blank, text('Older.'), blank]);
    await saveEntry(store, o);
    const blocks = blocksFromBody((await store.readDocument(o.documentId)).body);
    const texts = blocks.filter((b) => b.kind === 'text').map((b) => (b as { text: string }).text);
    expect(texts).toEqual(['Earlier fictional entry.', 'Fictional line.', 'Older.']);
  });

  it('is NOT confirmed when Google says yes but the entry is not in the document', async () => {
    const { store, o } = await setup(['docs:drops-write']);
    await expect(saveEntry(store, o)).rejects.toMatchObject({ kind: 'STRUCTURE_AMBIGUOUS', reason: 'RANGE_MISSING' });
    expect((await store.readDocument(o.documentId)).namedRanges).toEqual([]);
  });

  it('does not record the unconfirmed revision as trusted', async () => {
    const { store, o, rootFolderId } = await setup(['docs:drops-write']);
    const before = (await loadManifest(store, rootFolderId)).updatedAt;
    await expect(saveEntry(store, o)).rejects.toBeDefined();
    expect((await loadManifest(store, rootFolderId)).updatedAt).toBe(before);
  });

  it('is NOT confirmed when the entry landed under a different day than it was saved for', async () => {
    const { store, o } = await setup(['docs:wrong-day']);
    await expect(saveEntry(store, o)).rejects.toMatchObject({ kind: 'STRUCTURE_AMBIGUOUS', reason: 'WRONG_DAY' });
  });

  it('also checks an entry found by reconciliation: a range that is there but whose text is gone is not a save', async () => {
    const { store, o } = await setup();
    await saveEntry(store, o);
    // The owner removes the text but a range of the same name is reported: Docs drops ranges with their text, this is the defensive case.
    const real = store.readDocument.bind(store);
    store.readDocument = async (id) => {
      const d = await real(id);
      return { ...d, body: bodyFromBlocks([day('2026-03-29'), blank]), namedRangeSpans: { 'cl-op-op-1': [{ startIndex: 4, endIndex: 5 }] } };
    };
    await expect(saveEntry(store, o)).rejects.toMatchObject({ kind: 'STRUCTURE_AMBIGUOUS', reason: 'TEXT_DIFFERS' });
  });

  it('never writes twice for one operation: a retry after an unconfirmed save finds nothing to reconcile and may write again, once', async () => {
    const { store, o } = await setup(['docs:drops-write']);
    await expect(saveEntry(store, o)).rejects.toBeDefined(); // the fault is spent
    await saveEntry(store, o);
    const texts = blocksFromBody((await store.readDocument(o.documentId)).body).filter((b) => b.kind === 'text');
    expect(texts).toHaveLength(1);
  });
});
