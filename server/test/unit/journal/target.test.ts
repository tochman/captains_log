import { describe, it, expect } from 'vitest';
import { saveDateFor, monthlyDocumentTitle, resolveTarget } from '../../../src/journal/target';
import { bootstrapJournal } from '../../../src/journal/bootstrap';
import { createFakeJournalStore } from '../../../src/google/fake-store';
import { loadManifest } from '../../../src/journal/manifest';

describe('target resolution', () => {
  it('computes PendingItem.saveDate in Owner.timezone at the day boundary', () => {
    expect(saveDateFor(new Date('2026-12-11T22:58:00Z'), 'Europe/Stockholm')).toBe('2026-12-11');
    expect(saveDateFor(new Date('2026-12-11T23:03:00Z'), 'Europe/Stockholm')).toBe('2026-12-12');
    expect(saveDateFor(new Date('2026-12-11T23:03:00Z'), 'Europe/London')).toBe('2026-12-11');
  });

  it('names monthly documents per data-model.md § Drive naming', () => {
    expect(monthlyDocumentTitle('2026-12-11')).toBe('2026-12 December');
    expect(monthlyDocumentTitle('2027-01-01')).toBe('2027-01 January');
  });

  it('creates year folder 2026 and doc 2026-12 December exactly once and records them', async () => {
    const store = createFakeJournalStore();
    const { rootFolderId } = await bootstrapJournal(store, { timezone: 'Europe/Stockholm', projectId: '55555555-5555-4555-8555-555555555555' });
    const a = await resolveTarget(store, rootFolderId, '2026-12-11');
    const b = await resolveTarget(store, rootFolderId, '2026-12-28');
    expect(b.documentId).toBe(a.documentId);
    const m = await loadManifest(store, rootFolderId);
    expect(m.years).toHaveLength(1);
    expect(m.years[0]).toMatchObject({ year: 2026, months: [{ month: 12, documentId: a.documentId, lastTrustedRevisionId: 'rev-1' }] });
    expect(m.activeDocumentId).toBe(a.documentId);
    expect((await store.ensureFolder(rootFolderId, '2026')).created).toBe(false);
  });

  it('adds a new month and year without touching earlier ones', async () => {
    const store = createFakeJournalStore();
    const { rootFolderId } = await bootstrapJournal(store, { timezone: 'Europe/Stockholm', projectId: '55555555-5555-4555-8555-555555555555' });
    const dec = await resolveTarget(store, rootFolderId, '2026-12-31');
    const jan = await resolveTarget(store, rootFolderId, '2027-01-01');
    const m = await loadManifest(store, rootFolderId);
    expect(m.years.map((y) => y.year)).toEqual([2026, 2027]);
    expect(m.activeDocumentId).toBe(jan.documentId);
    expect(m.years[0]!.months[0]!.documentId).toBe(dec.documentId);
  });
});

describe('bootstrap', () => {
  it('reuses the root folder and existing manifest on a second run', async () => {
    const store = createFakeJournalStore();
    const a = await bootstrapJournal(store, { timezone: 'Europe/Stockholm', projectId: '55555555-5555-4555-8555-555555555555' });
    const before = await loadManifest(store, a.rootFolderId);
    const b = await bootstrapJournal(store, { timezone: 'Europe/London', projectId: '55555555-5555-4555-8555-555555555556', now: new Date('2027-01-01T00:00:00Z') });
    expect(b.rootFolderId).toBe(a.rootFolderId);
    expect(await loadManifest(store, a.rootFolderId)).toEqual(before);
  });
});
