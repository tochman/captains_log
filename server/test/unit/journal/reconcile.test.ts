import { describe, it, expect } from 'vitest';
import { saveEntry } from '../../../src/journal/save';
import { bootstrapJournal } from '../../../src/journal/bootstrap';
import { resolveTarget } from '../../../src/journal/target';
import { createFakeJournalStore } from '../../../src/google/fake-store';
import { RevisionConflict } from '../../../src/errors';
import { newTrust } from '../../helpers/trust';
import { parseStructure } from '../../../src/journal/structure';
import { planInsert } from '../../../src/journal/insertion-planner';
import { loadManifest } from '../../../src/journal/manifest';

async function setup(faults: string[] = []) {
  const store = createFakeJournalStore({ faults });
  const { rootFolderId } = await bootstrapJournal(store, { timezone: 'Europe/Stockholm' });
  const { documentId } = await resolveTarget(store, rootFolderId, '2026-12-11');
  return { store, o: { rootFolderId, documentId, saveDate: '2026-12-11', text: 'Fictional line.', operationId: 'op-7', trust: newTrust() } };
}

describe('save reconciliation (FR-036, research.md §R4)', () => {
  it('after a lost confirmation, the retry finds cl-op-<id> and does not insert again', async () => {
    const { store, o } = await setup(['docs:lost-confirmation']);
    await expect(saveEntry(store, o)).rejects.toMatchObject({ kind: 'TRANSIENT' });
    expect(store.writeCount(o.documentId)).toBe(1);
    const again = await saveEntry(store, o);
    expect(store.writeCount(o.documentId)).toBe(1);
    expect(again).toEqual({ revisionId: (await store.readDocument(o.documentId)).revisionId, reconciled: true });
  });

  it('re-reads and re-plans on a revision conflict, at most 3 times', async () => {
    const { store, o } = await setup();
    const real = store.applyInsert.bind(store);
    // A real conflict: someone else wrote to the document since we read it.
    let others = 0;
    const otherWriterWins = async () => {
      const doc = await store.readDocument(o.documentId);
      const chip = (await loadManifest(store, o.rootFolderId)).conventions.markerChip;
      await real(o.documentId, doc.revisionId, planInsert(parseStructure(doc.body), { saveDate: o.saveDate, text: `Other ${++others}.`, operationId: `other-${others}`, chip }));
      throw new RevisionConflict();
    };
    let conflicts = 2;
    store.applyInsert = async (...a) => {
      if (conflicts-- > 0) return otherWriterWins();
      return real(...a);
    };
    expect((await saveEntry(store, o)).reconciled).toBe(false);
    store.applyInsert = otherWriterWins;
    await expect(saveEntry(store, { ...o, operationId: 'op-8' })).rejects.toBeInstanceOf(RevisionConflict);
  });
});
