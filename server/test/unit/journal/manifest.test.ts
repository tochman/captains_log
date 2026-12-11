import { describe, it, expect } from 'vitest';
import { Manifest, newManifest, saveManifest, loadManifest, withMonth } from '../../../src/journal/manifest';
import { createFakeJournalStore } from '../../../src/google/fake-store';

const base = () => newManifest({ projectId: '66666666-6666-4666-8666-666666666666', rootFolderId: 'root-1', timezone: 'Europe/Stockholm', now: new Date('2026-12-11T10:00:00Z') });

describe('manifest (FR-029, FR-030)', () => {
  it('creates a valid v1 manifest with conventions and defaults', () => {
    const m = base();
    expect(m).toMatchObject({
      schemaVersion: 1,
      rootFolderId: 'root-1',
      timezone: 'Europe/Stockholm',
      dateLocales: ['sv-SE', 'en-GB', 'en-US'],
      conventions: { introductionBoundary: 'first-date-marker', newMarkerForm: 'smart-chip', markerChip: { dateFormat: 'DATE_FORMAT_MONTH_DAY_YEAR_ABBREVIATED', locale: 'en' }, entryOrder: 'newest-first' },
      years: [],
      activeDocumentId: null,
    });
    expect(Manifest.safeParse(m).success).toBe(true);
  });

  it('rejects content fields and unknown properties', () => {
    expect(Manifest.safeParse({ ...base(), entries: ['fictional text'] }).success).toBe(false);
    expect(Manifest.safeParse({ ...base(), years: [{ year: 2026, folderId: 'f', months: [{ month: 12, documentId: 'd', lastTrustedRevisionId: null, text: 'x' }] }] }).success).toBe(false);
    expect(Manifest.safeParse({ ...base(), schemaVersion: 2 }).success).toBe(false);
  });

  it('withMonth appends months sorted and keeps document ids unique', () => {
    let m = withMonth(base(), { year: 2026, folderId: 'f26', month: 12, documentId: 'd12', revisionId: 'r1' });
    m = withMonth(m, { year: 2026, folderId: 'f26', month: 11, documentId: 'd11', revisionId: 'r1' });
    expect(m.years[0]!.months.map((x) => x.month)).toEqual([11, 12]);
    expect(() => withMonth(m, { year: 2027, folderId: 'f27', month: 1, documentId: 'd12', revisionId: 'r' })).toThrow(/unique/);
  });

  it('saves with read-back verification and refuses invalid manifests on load', async () => {
    const store = createFakeJournalStore();
    await saveManifest(store, 'root-1', base());
    expect((await loadManifest(store, 'root-1')).rootFolderId).toBe('root-1');
    await store.writeManifest('root-2', { schemaVersion: 1 });
    await expect(loadManifest(store, 'root-2')).rejects.toThrow(/manifest/i);
    await expect(loadManifest(store, 'missing')).rejects.toThrow(/manifest/i);
    const lying = { ...store, readManifest: async () => ({ ...base(), rootFolderId: 'other' }) };
    await expect(saveManifest(lying, 'root-1', base())).rejects.toThrow(/verify/);
  });
});

it('withTrustedRevision updates only the named document', async () => {
  const { withTrustedRevision } = await import('../../../src/journal/manifest');
  let m = withMonth(base(), { year: 2026, folderId: 'f', month: 11, documentId: 'd11', revisionId: 'r1' });
  m = withMonth(m, { year: 2026, folderId: 'f', month: 12, documentId: 'd12', revisionId: 'r1' });
  const t = withTrustedRevision(m, 'd12', 'r9');
  expect(t.years[0]!.months.map((x) => x.lastTrustedRevisionId)).toEqual(['r1', 'r9']);
});
