import { describe, it, expect } from 'vitest';
import { saveEntry } from '../../../src/journal/save';
import { bootstrapJournal } from '../../../src/journal/bootstrap';
import { resolveTarget } from '../../../src/journal/target';
import { loadManifest } from '../../../src/journal/manifest';
import { createFakeJournalStore } from '../../../src/google/fake-store';
import { blocksFromBody, bodyFromBlocks, type Block, type DocsBody } from '../../../src/journal/docs-model';
import { parseStructure } from '../../../src/journal/structure';
import { planInsert } from '../../../src/journal/insertion-planner';
import { RevisionConflict } from '../../../src/errors';
import { loadFixture } from '../../helpers/fixtures';
import { newTrust } from '../../helpers/trust';

const chip = { dateFormat: 'DATE_FORMAT_MONTH_DAY_YEAR_ABBREVIATED', locale: 'en' };
const heading = (date: string): Block[] => [{ kind: 'date', date, chip }, { kind: 'blank' }];
const day = (date: string, ...texts: string[]): Block[] => [...heading(date), ...texts.flatMap((t) => [{ kind: 'text', text: t } as Block, { kind: 'blank' } as Block])];
const show = (bs: Block[]) => bs.map((b) => (b.kind === 'text' ? b.text : b.kind === 'date' ? `[${b.date}]` : '·'));
// 2026-12-12 12:00 in Stockholm: the journal's today is 12 December.
const now = () => new Date('2026-12-12T11:00:00Z');

async function setup(body: DocsBody | string, month = '2026-12-05') {
  const store = createFakeJournalStore();
  const { rootFolderId } = await bootstrapJournal(store, { timezone: 'Europe/Stockholm' });
  const { documentId } = await resolveTarget(store, rootFolderId, month);
  store.seedDocument(documentId, typeof body === 'string' ? loadFixture(body) : body);
  const read = async () => blocksFromBody((await store.readDocument(documentId)).body);
  const save = (saveDate: string, text = 'Fictional past entry.', operationId = 'op-past', withNow = true) =>
    saveEntry(store, { rootFolderId, documentId, saveDate, text, operationId, trust: newTrust(), ...(withNow ? { now } : {}) });
  return { store, rootFolderId, documentId, read, save };
}
const journal = () => bodyFromBlocks([...day('2026-12-10', 'Ten.'), ...day('2026-12-05', 'Five.'), ...day('2026-12-01', 'One.')]);

describe('saving an entry under an earlier date (spec 009 FR-D05, FR-D08)', () => {
  it('writes it between the days it belongs between, once, and keeps everything else', async () => {
    const t = await setup(journal());
    const before = await t.read();
    await t.save('2026-12-07');
    const after = await t.read();
    expect(show(after)).toEqual(['[2026-12-10]', '·', 'Ten.', '·', '[2026-12-07]', '·', 'Fictional past entry.', '·', '[2026-12-05]', '·', 'Five.', '·', '[2026-12-01]', '·', 'One.', '·']);
    expect([...after.slice(0, 4), ...after.slice(8)]).toEqual(before); // only the four inserted blocks are new
    expect(t.store.writeCount(t.documentId)).toBe(1);
  });

  it('appends after the entries already under that date', async () => {
    const t = await setup(journal());
    await t.save('2026-12-05');
    expect(show(await t.read()).slice(4, 10)).toEqual(['[2026-12-05]', '·', 'Five.', '·', 'Fictional past entry.', '·']);
  });

  it('records the saved revision as trusted, so the next save is not mistaken for a hand edit', async () => {
    const t = await setup(journal());
    const { revisionId } = await t.save('2026-12-07');
    const m = await loadManifest(t.store, t.rootFolderId);
    expect(m.years[0]!.months[0]!.lastTrustedRevisionId).toBe(revisionId);
    await expect(t.save('2026-12-06', 'Second.', 'op-two')).resolves.toBeTruthy();
  });

  it('saves the same entry twice as one: the repeat finds its own range and writes nothing', async () => {
    const t = await setup(journal());
    await t.save('2026-12-07');
    const once = await t.read();
    const again = await t.save('2026-12-07');
    expect(again.reconciled).toBe(true);
    expect(await t.read()).toEqual(once);
    expect(t.store.writeCount(t.documentId)).toBe(1);
  });

  it('re-reads and places it again when the document changed under it, and writes it once', async () => {
    const t = await setup(journal());
    const original = t.store.applyInsert.bind(t.store);
    let interfered = false;
    t.store.applyInsert = async (id, revisionId, plan) => {
      if (!interfered) {
        interfered = true;
        // The owner adds a note under 5 December while the entry is on its way.
        const doc = await t.store.readDocument(id);
        const manifest = await loadManifest(t.store, t.rootFolderId);
        await original(id, doc.revisionId, planInsert(parseStructure(doc.body), { saveDate: '2026-12-05', text: 'Added by hand meanwhile.', operationId: 'hand', chip: manifest.conventions.markerChip, mode: 'dated' }));
        throw new RevisionConflict();
      }
      return original(id, revisionId, plan);
    };
    await t.save('2026-12-07');
    const after = show(await t.read());
    expect(after.filter((x) => x === 'Fictional past entry.')).toHaveLength(1);
    expect(after).toContain('Added by hand meanwhile.');
    expect(after.indexOf('[2026-12-07]')).toBeLessThan(after.indexOf('[2026-12-05]'));
  });

  it.each([
    ['the date has two headings', bodyFromBlocks([...day('2026-12-10', 'a'), ...day('2026-12-07', 'b'), ...day('2026-12-07', 'c')])],
    ['an unreadable heading is above the place', bodyFromBlocks([...day('2026-12-10', 'a'), { kind: 'text', text: '3/4/2026' } as Block, { kind: 'blank' } as Block, ...day('2026-12-01', 'c')])],
  ])('writes nothing when %s, and leaves the document as it was', async (_why, body) => {
    const t = await setup(body);
    const before = await t.read();
    await expect(t.save('2026-12-07')).rejects.toMatchObject({ kind: 'STRUCTURE_AMBIGUOUS' });
    expect(await t.read()).toEqual(before);
    expect(t.store.writeCount(t.documentId)).toBe(0);
  });

  it('still treats today\'s date as before: it goes at the top, and a newer day above it is still refused', async () => {
    const t = await setup('future-newest-marker');
    await expect(t.save('2026-12-12')).rejects.toMatchObject({ kind: 'STRUCTURE_AMBIGUOUS' });
    const u = await setup(journal());
    await u.save('2026-12-12');
    expect(show(await u.read()).slice(0, 4)).toEqual(['[2026-12-12]', '·', 'Fictional past entry.', '·']);
  });

  it('judges "today" in the journal\'s time zone, so an entry for the evening\'s date at the day boundary is today\'s', async () => {
    const t = await setup(journal());
    // 2026-12-11 23:30 UTC is already 12 December in Stockholm.
    await saveEntry(t.store, { rootFolderId: t.rootFolderId, documentId: t.documentId, saveDate: '2026-12-12', text: 'Late.', operationId: 'late', trust: newTrust(), now: () => new Date('2026-12-11T23:30:00Z') });
    expect(show(await t.read()).slice(0, 4)).toEqual(['[2026-12-12]', '·', 'Late.', '·']);
  });

  it('without a clock it behaves exactly as before this feature', async () => {
    const t = await setup(journal());
    await t.save('2026-12-11', 'Eleven.', 'op-old', false);
    expect(show(await t.read()).slice(0, 4)).toEqual(['[2026-12-11]', '·', 'Eleven.', '·']);
  });
});

describe('a day whose heading is typed text, not a chip: placed, read back and confirmed (converge 2026-12-13)', () => {
  const typed = (text: string): Block[] => [{ kind: 'text', text }, { kind: 'blank' }];
  const entries = (...texts: string[]): Block[] => texts.flatMap((t) => [{ kind: 'text', text: t } as Block, { kind: 'blank' } as Block]);

  it('appends to a day whose heading is typed, after its entries', async () => {
    const s = await setup(bodyFromBlocks([...typed('10 December 2026'), ...entries('Ten.'), ...typed('5 December 2026'), ...entries('Five.'), ...typed('30 November 2026'), ...entries('Thirty.')]));
    await s.save('2026-12-05', 'Fictional later entry.');
    expect(show(await s.read())).toEqual(['10 December 2026', '·', 'Ten.', '·', '5 December 2026', '·', 'Five.', '·', 'Fictional later entry.', '·', '30 November 2026', '·', 'Thirty.', '·']);
  });

  it('adds a chip heading between typed ones for a day that is not there, and confirms it', async () => {
    const s = await setup(bodyFromBlocks([...typed('10 December 2026'), ...entries('Ten.'), ...typed('30 November 2026'), ...entries('Thirty.')]));
    await s.save('2026-12-05', 'Fictional new day.');
    expect(show(await s.read())).toEqual(['10 December 2026', '·', 'Ten.', '·', '[2026-12-05]', '·', 'Fictional new day.', '·', '30 November 2026', '·', 'Thirty.', '·']);
  });
});

