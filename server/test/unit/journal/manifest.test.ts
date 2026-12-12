import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { Manifest, newManifest, saveManifest, loadManifest, withMonth, withoutMonth } from '../../../src/journal/manifest';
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

describe('manifest validation matches the contract and the data model (FR-029, FR-031)', () => {
  const month = (m: number, documentId: string) => ({ month: m, documentId, lastTrustedRevisionId: null });
  const withYears = (years: unknown, over: object = {}) => Manifest.safeParse({ ...base(), years, ...over }).success;
  const schema = JSON.parse(readFileSync(join(__dirname, '../../../../specs/001-mvp-journaling-flow/contracts/manifest.schema.json'), 'utf8'));

  it('rejects a timezone that is not an IANA zone (it would break the save date later)', () => {
    expect(Manifest.safeParse({ ...base(), timezone: 'Mars/Olympus' }).success).toBe(false);
    expect(Manifest.safeParse({ ...base(), timezone: 'America/New_York' }).success).toBe(true);
  });

  it('rejects repeated date locales (uniqueItems in the schema)', () => {
    expect(Manifest.safeParse({ ...base(), dateLocales: ['sv-SE', 'sv-SE'] }).success).toBe(false);
  });

  it('keeps document ids unique, and each year and month once', () => {
    expect(withYears([{ year: 2026, folderId: 'f', months: [month(11, 'd1'), month(12, 'd1')] }])).toBe(false);
    expect(withYears([{ year: 2026, folderId: 'f', months: [month(12, 'd1')] }, { year: 2027, folderId: 'g', months: [month(1, 'd1')] }])).toBe(false);
    expect(withYears([{ year: 2026, folderId: 'f', months: [month(12, 'd1'), month(12, 'd2')] }])).toBe(false);
    expect(withYears([{ year: 2026, folderId: 'f', months: [] }, { year: 2026, folderId: 'g', months: [] }])).toBe(false);
  });

  it('lets the active document point only at a document the manifest lists', () => {
    const years = [{ year: 2026, folderId: 'f', months: [month(12, 'd1')] }];
    expect(withYears(years, { activeDocumentId: 'd1' })).toBe(true);
    expect(withYears(years, { activeDocumentId: 'elsewhere' })).toBe(false);
    expect(withYears([], { activeDocumentId: 'd1' })).toBe(false);
    expect(withYears([], { activeDocumentId: null })).toBe(true);
  });

  it('accepts any RFC 3339 date-time for updatedAt, as the schema does, including an offset', () => {
    expect(Manifest.safeParse({ ...base(), updatedAt: '2026-12-11T10:00:00+01:00' }).success).toBe(true);
    expect(Manifest.safeParse({ ...base(), updatedAt: 'yesterday' }).success).toBe(false);
  });

  it('agrees with contracts/manifest.schema.json: same properties, enums, ranges and closed objects', () => {
    expect(Object.keys(Manifest.shape).sort()).toEqual(Object.keys(schema.properties).sort());
    expect([...schema.required].sort()).toEqual(Object.keys(schema.properties).sort());
    expect(Manifest.shape.dateLocales.element.options).toEqual(schema.properties.dateLocales.items.enum);

    const yearSchema = schema.properties.years.items;
    const monthSchema = yearSchema.properties.months.items;
    const okYear = (year: number) => withYears([{ year, folderId: 'f', months: [] }]);
    expect([okYear(yearSchema.properties.year.minimum - 1), okYear(yearSchema.properties.year.minimum), okYear(yearSchema.properties.year.maximum), okYear(yearSchema.properties.year.maximum + 1)]).toEqual([false, true, true, false]);
    const okMonth = (m: number) => withYears([{ year: 2026, folderId: 'f', months: [month(m, 'd1')] }]);
    expect([okMonth(monthSchema.properties.month.minimum - 1), okMonth(monthSchema.properties.month.minimum), okMonth(monthSchema.properties.month.maximum), okMonth(monthSchema.properties.month.maximum + 1)]).toEqual([false, true, true, false]);

    // Every object in the schema forbids extra properties, so none can carry journal content (FR-030).
    for (const closed of [schema, schema.properties.conventions, schema.properties.conventions.properties.markerChip, yearSchema, monthSchema]) {
      expect(closed.additionalProperties).toBe(false);
    }
    const m = base();
    expect(Manifest.safeParse({ ...m, conventions: { ...m.conventions, extra: 1 } }).success).toBe(false);
    expect(Manifest.safeParse({ ...m, conventions: { ...m.conventions, markerChip: { ...m.conventions.markerChip, extra: 1 } } }).success).toBe(false);
    expect(withYears([{ year: 2026, folderId: 'f', months: [], extra: 1 }])).toBe(false);
  });
});

describe('removing a month from the manifest (spec 004 undo)', () => {
  it('drops that month only, keeps its year folder and the other months, and clears the active pointer if it pointed there', () => {
    let m = withMonth(base(), { year: 2026, folderId: 'f26', month: 11, documentId: 'd11', revisionId: 'r1' });
    m = withMonth(m, { year: 2026, folderId: 'f26', month: 12, documentId: 'd12', revisionId: 'r1' });
    m = { ...m, activeDocumentId: 'd12' };
    const without = withoutMonth(m, 2026, 12);
    expect(without.years[0]!.months.map((x) => x.documentId)).toEqual(['d11']);
    expect(without.years[0]!.folderId).toBe('f26');
    expect(without.activeDocumentId).toBeNull();
    expect(withoutMonth(m, 2026, 11).activeDocumentId).toBe('d12'); // untouched when it pointed elsewhere
    expect(Manifest.safeParse(without).success).toBe(true);
    expect(withoutMonth(m, 2030, 1)).toEqual(m); // nothing to remove
  });
});
