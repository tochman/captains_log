import { describe, it, expect } from 'vitest';
import { saveEntry } from '../../../src/journal/save';
import { bootstrapJournal } from '../../../src/journal/bootstrap';
import { resolveTarget } from '../../../src/journal/target';
import { createFakeJournalStore } from '../../../src/google/fake-store';
import { RevisionConflict } from '../../../src/errors';

async function setup(faults: string[] = []) {
  const store = createFakeJournalStore({ faults });
  const { rootFolderId } = await bootstrapJournal(store, { timezone: 'Europe/Stockholm' });
  const { documentId } = await resolveTarget(store, rootFolderId, '2026-12-11');
  return { store, o: { rootFolderId, documentId, saveDate: '2026-12-11', text: 'Fictional line.', operationId: 'op-7' } };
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
    const real = store.applyInsert;
    let conflicts = 2;
    store.applyInsert = async (...a) => {
      if (conflicts-- > 0) throw new RevisionConflict();
      return real(...a);
    };
    expect((await saveEntry(store, o)).reconciled).toBe(false);
    store.applyInsert = async () => {
      throw new RevisionConflict();
    };
    await expect(saveEntry(store, { ...o, operationId: 'op-8' })).rejects.toBeInstanceOf(RevisionConflict);
  });
});
