import { describe, it, expect } from 'vitest';
import { newManifest, withMonth, type Manifest } from '../../../src/journal/manifest';
import { buildJournalIndex } from '../../../src/journal/index-view';
import { JournalIndex } from '@captains-log/shared';

const base = () => newManifest({ projectId: '77777777-7777-4777-8777-777777777777', rootFolderId: 'root-1', timezone: 'Europe/Stockholm', now: new Date('2026-12-12T10:00:00Z') });
const add = (m: Manifest, year: number, month: number) => withMonth(m, { year, folderId: `folder-${year}`, month, documentId: `doc-${year}-${month}`, revisionId: null });
const everything = (m: Manifest) => Object.fromEntries(m.years.map((y) => [y.folderId, new Set(y.months.map((x) => x.documentId))]));
const url = (year: number, month: number) => `https://docs.google.com/document/d/doc-${year}-${month}/edit`;

describe('the journal index (FR-J01, FR-J04, FR-J05, FR-J07, FR-J09)', () => {
  it('lists years newest first and the months of each year newest first, whatever order the manifest holds', () => {
    let m = base();
    for (const [y, mo] of [[2024, 3], [2026, 1], [2025, 11], [2026, 9], [2024, 12], [2026, 12]] as const) m = add(m, y, mo);
    const index = buildJournalIndex(m, everything(m), '2026-12-12');
    expect(index.years.map((y) => [y.year, y.months.map((x) => x.month)])).toEqual([
      [2026, [12, 9, 1]],
      [2025, [11]],
      [2024, [12, 3]],
    ]);
    expect(JournalIndex.safeParse(index).success).toBe(true);
  });

  it('gives an available month a link built from its stable id, and nothing else about the document', () => {
    const m = add(base(), 2026, 9);
    expect(buildJournalIndex(m, everything(m), '2026-12-12').years[0]!.months[0]).toEqual({ month: 9, available: true, current: false, url: url(2026, 9) });
  });

  it('marks a month as unavailable, with no link, when its document is not in its year folder (deleted, trashed or moved)', () => {
    let m = add(base(), 2026, 9);
    m = add(m, 2026, 10);
    const listed = { 'folder-2026': new Set(['doc-2026-10']) };
    const [oct, sep] = buildJournalIndex(m, listed, '2026-12-12').years[0]!.months;
    expect(oct).toMatchObject({ month: 10, available: true });
    expect(sep).toEqual({ month: 9, available: false, current: false });
    expect('url' in sep!).toBe(false);
  });

  it('treats every month of a year as unavailable when its whole folder is gone', () => {
    const m = add(add(base(), 2025, 1), 2025, 2);
    expect(buildJournalIndex(m, {}, '2026-12-12').years[0]!.months.every((x) => !x.available && x.url === undefined)).toBe(true);
  });

  it('marks only the current month, taken from the date in the journal\'s own time zone', () => {
    let m = add(base(), 2026, 11);
    m = add(m, 2026, 12);
    m = add(m, 2025, 12);
    const flags = (today: string) => buildJournalIndex(m, everything(m), today).years.flatMap((y) => y.months.filter((x) => x.current).map((x) => `${y.year}-${x.month}`));
    expect(flags('2026-12-31')).toEqual(['2026-12']);
    expect(flags('2026-11-01')).toEqual(['2026-11']);
    expect(flags('2027-01-01')).toEqual([]); // that month has no document yet
  });

  it('leaves out a year that has no months, and gives no years for an empty journal', () => {
    const empty = { ...base(), years: [{ year: 2025, folderId: 'folder-2025', months: [] }] };
    expect(buildJournalIndex(empty, {}, '2026-12-12')).toEqual({ years: [] });
    expect(buildJournalIndex(base(), {}, '2026-12-12')).toEqual({ years: [] });
  });

  it('carries no text, document names or separate ids: only year, month, two flags and a link', () => {
    const m = add(base(), 2026, 9);
    const json = JSON.stringify(buildJournalIndex(m, everything(m), '2026-12-12'));
    expect(json).not.toMatch(/folder-|revision|2026-09 September/);
    expect(Object.keys(JSON.parse(json).years[0].months[0]).sort()).toEqual(['available', 'current', 'month', 'url']);
  });
});
