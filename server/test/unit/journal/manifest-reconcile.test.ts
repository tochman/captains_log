import { describe, it, expect } from 'vitest';
import { bootstrapJournal, ROOT_FOLDER_NAME } from '../../../src/journal/bootstrap';
import { resolveTarget, monthlyDocumentTitle } from '../../../src/journal/target';
import { loadManifest } from '../../../src/journal/manifest';
import { createFakeJournalStore } from '../../../src/google/fake-store';

async function journalWithTwoMonths() {
  const store = createFakeJournalStore();
  const { rootFolderId } = await bootstrapJournal(store, { timezone: 'Europe/Stockholm' });
  const nov = await resolveTarget(store, rootFolderId, '2026-11-30');
  const dec = await resolveTarget(store, rootFolderId, '2026-12-11');
  return { store, rootFolderId, nov: nov.documentId, dec: dec.documentId };
}

describe('manifest reconcile (FR-031)', () => {
  it.each([
    ['missing', (s: ReturnType<typeof createFakeJournalStore>, root: string) => s.deleteManifest(root)],
    ['malformed', (s: ReturnType<typeof createFakeJournalStore>, root: string) => s.seedManifestRaw(root, '{ not json')],
    ['invalid', (s: ReturnType<typeof createFakeJournalStore>, root: string) => s.seedManifestRaw(root, '{"schemaVersion":1}')],
  ])('a %s manifest is rebuilt from app-created IDs, without duplicates', async (_n, damage) => {
    const { store, rootFolderId, nov, dec } = await journalWithTwoMonths();
    damage(store, rootFolderId);
    const r = await bootstrapJournal(store, { timezone: 'Europe/Stockholm', knownRootFolderId: rootFolderId });
    expect(r.rootFolderId).toBe(rootFolderId);
    const m = await loadManifest(store, rootFolderId);
    expect(m.years).toEqual([{ year: 2026, folderId: expect.any(String), months: [
      { month: 11, documentId: nov, lastTrustedRevisionId: null },
      { month: 12, documentId: dec, lastTrustedRevisionId: null },
    ] }]);
    expect(m.activeDocumentId).toBe(dec);
    expect((await store.listChildren(rootFolderId)).filter((c) => c.kind === 'folder')).toHaveLength(1);
    expect((await store.ensureFolder('root', ROOT_FOLDER_NAME)).id).toBe(rootFolderId);
  });

  it('a stale manifest missing a month reuses the existing document instead of creating another', async () => {
    const { store, rootFolderId } = await journalWithTwoMonths();
    const realWrite = store.writeManifest;
    store.writeManifest = async () => {
      throw new Error('interrupted');
    };
    await expect(resolveTarget(store, rootFolderId, '2027-01-02')).rejects.toThrow('interrupted');
    store.writeManifest = realWrite;
    const m = await loadManifest(store, rootFolderId);
    expect(m.years.map((y) => y.year)).toEqual([2026]); // interrupted: active pointer still on a verified doc
    expect(m.activeDocumentId).not.toBeNull();
    await expect(store.readDocument(m.activeDocumentId!)).resolves.toBeDefined();
    const jan = await resolveTarget(store, rootFolderId, '2027-01-02');
    const yearFolder = (await store.listChildren(rootFolderId)).find((c) => c.name === '2027')!;
    expect((await store.listChildren(yearFolder.id)).map((c) => c.id)).toEqual([jan.documentId]);
    expect((await loadManifest(store, rootFolderId)).activeDocumentId).toBe(jan.documentId);
  });

  it('points a rebuilt manifest only at a document that can be read, falling back to the newest one that can', async () => {
    const { store, rootFolderId, nov, dec } = await journalWithTwoMonths();
    store.denyAccess(dec); // the newest document is in its folder but unreadable
    store.deleteManifest(rootFolderId);
    await bootstrapJournal(store, { timezone: 'Europe/Stockholm', knownRootFolderId: rootFolderId });
    expect((await loadManifest(store, rootFolderId)).activeDocumentId).toBe(nov);

    store.denyAccess(nov);
    store.deleteManifest(rootFolderId);
    await bootstrapJournal(store, { timezone: 'Europe/Stockholm', knownRootFolderId: rootFolderId });
    expect((await loadManifest(store, rootFolderId)).activeDocumentId).toBeNull(); // nothing verified: no pointer
  });

  it('stops with STRUCTURE_AMBIGUOUS when two documents claim the same month', async () => {
    const { store, rootFolderId } = await journalWithTwoMonths();
    const year = (await store.listChildren(rootFolderId)).find((c) => c.name === '2026')!;
    store.seedChild(year.id, { id: 'doc-dupe', name: monthlyDocumentTitle('2026-12-01'), kind: 'document' });
    store.deleteManifest(rootFolderId);
    await expect(bootstrapJournal(store, { timezone: 'Europe/Stockholm', knownRootFolderId: rootFolderId })).rejects.toMatchObject({ kind: 'STRUCTURE_AMBIGUOUS' });
  });

  it('ignores files that do not follow the naming convention', async () => {
    const { store, rootFolderId } = await journalWithTwoMonths();
    const year = (await store.listChildren(rootFolderId)).find((c) => c.name === '2026')!;
    store.seedChild(year.id, { id: 'doc-notes', name: 'Fictional notes', kind: 'document' });
    store.seedChild(rootFolderId, { id: 'folder-misc', name: 'misc', kind: 'folder' });
    store.deleteManifest(rootFolderId);
    await bootstrapJournal(store, { timezone: 'Europe/Stockholm', knownRootFolderId: rootFolderId });
    expect((await loadManifest(store, rootFolderId)).years[0]!.months).toHaveLength(2);
  });
});
