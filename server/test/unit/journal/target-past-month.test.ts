import { describe, it, expect } from 'vitest';
import { resolveTarget } from '../../../src/journal/target';
import { bootstrapJournal } from '../../../src/journal/bootstrap';
import { createFakeJournalStore } from '../../../src/google/fake-store';
import { loadManifest } from '../../../src/journal/manifest';

async function journal() {
  const store = createFakeJournalStore();
  const { rootFolderId } = await bootstrapJournal(store, { timezone: 'Europe/Stockholm' });
  return { store, rootFolderId };
}

describe('the month for a past date (spec 009 FR-D06)', () => {
  it('creates an earlier year\'s folder and the month\'s document, once, and leaves the current month current', async () => {
    const { store, rootFolderId } = await journal();
    const current = await resolveTarget(store, rootFolderId, '2026-12-11');
    const a = await resolveTarget(store, rootFolderId, '2024-10-14');
    const b = await resolveTarget(store, rootFolderId, '2024-10-02');
    expect(b.documentId).toBe(a.documentId);
    const m = await loadManifest(store, rootFolderId);
    expect(m.years.map((y) => y.year)).toEqual([2024, 2026]);
    expect(m.years[0]!.months).toMatchObject([{ month: 10, documentId: a.documentId }]);
    expect(m.activeDocumentId).toBe(current.documentId); // creating an old month does not make it the current one
  });

  it('creates an earlier month of the same year without moving the current pointer', async () => {
    const { store, rootFolderId } = await journal();
    const dec = await resolveTarget(store, rootFolderId, '2026-12-11');
    await resolveTarget(store, rootFolderId, '2026-03-05');
    const m = await loadManifest(store, rootFolderId);
    expect(m.years[0]!.months.map((x) => x.month)).toEqual([3, 12]);
    expect(m.activeDocumentId).toBe(dec.documentId);
  });

  it('still makes a new, later month the current one', async () => {
    const { store, rootFolderId } = await journal();
    await resolveTarget(store, rootFolderId, '2026-12-11');
    const jan = await resolveTarget(store, rootFolderId, '2027-01-01');
    expect((await loadManifest(store, rootFolderId)).activeDocumentId).toBe(jan.documentId);
  });

  it('makes the first month of an empty journal the current one, whatever its date', async () => {
    const { store, rootFolderId } = await journal();
    const first = await resolveTarget(store, rootFolderId, '2024-10-14');
    expect((await loadManifest(store, rootFolderId)).activeDocumentId).toBe(first.documentId);
  });

  it('names the document and the year folder the same way as for the current month', async () => {
    const { store, rootFolderId } = await journal();
    const { documentId } = await resolveTarget(store, rootFolderId, '2019-02-03');
    const m = await loadManifest(store, rootFolderId);
    expect(m.years[0]).toMatchObject({ year: 2019 });
    expect((await store.listChildren(m.years[0]!.folderId)).map((c) => c.name)).toEqual(['2019-02 February']);
    expect(documentId).toBe(m.years[0]!.months[0]!.documentId);
  });
});
