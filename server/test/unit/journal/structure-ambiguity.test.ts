import { describe, it, expect } from 'vitest';
import { saveEntry } from '../../../src/journal/save';
import { bootstrapJournal } from '../../../src/journal/bootstrap';
import { resolveTarget } from '../../../src/journal/target';
import { createFakeJournalStore } from '../../../src/google/fake-store';
import { blocksFromBody, bodyFromBlocks, type Block, type DocsBody } from '../../../src/journal/docs-model';
import { loadFixture } from '../../helpers/fixtures';
import { newTrust } from '../../helpers/trust';

async function saveInto(fixture: string | DocsBody, saveDate = '2026-12-11') {
  const store = createFakeJournalStore();
  const { rootFolderId } = await bootstrapJournal(store, { timezone: 'Europe/Stockholm' });
  const { documentId } = await resolveTarget(store, rootFolderId, saveDate);
  store.seedDocument(documentId, typeof fixture === 'string' ? loadFixture(fixture) : fixture);
  const before = blocksFromBody((await store.readDocument(documentId)).body);
  const result = await saveEntry(store, { rootFolderId, documentId, saveDate, text: 'Fictional new entry.', operationId: 'op-amb', trust: newTrust() }).then(
    () => 'saved',
    (e) => e.kind as string,
  );
  return { result, before, after: blocksFromBody((await store.readDocument(documentId)).body), writes: store.writeCount(documentId) };
}

describe('scoped ambiguity check (FR-026, research.md §R5)', () => {
  it.each(['duplicate-newest-marker', 'future-newest-marker', 'ambiguous-numeric-date'])('%s → STRUCTURE_AMBIGUOUS, document unchanged', async (f) => {
    const r = await saveInto(f);
    expect(r.result).toBe('STRUCTURE_AMBIGUOUS');
    expect(r.writes).toBe(0);
    expect(r.after).toEqual(r.before);
  });

  it('today’s marker below a newer one, or twice, is ambiguous', async () => {
    expect((await saveInto('two-days', '2026-12-09')).result).toBe('STRUCTURE_AMBIGUOUS');
    expect((await saveInto('old-disorder', '2026-12-05')).result).toBe('STRUCTURE_AMBIGUOUS');
  });

  describe('the newest marker is the one with the latest date, wherever it sits (FR-026)', () => {
    const chip = { dateFormat: 'DATE_FORMAT_MONTH_DAY_YEAR_ABBREVIATED', locale: 'en' };
    const day = (date: string, text: string): Block[] => [{ kind: 'date', date, chip }, { kind: 'blank' }, { kind: 'text', text }, { kind: 'blank' }];
    // The first marker is Dec 8 but a Dec 10 sits below it: the top of the document is not the newest day.
    const newestNotFirst = () => bodyFromBlocks([...day('2026-12-08', 'Eighth.'), ...day('2026-12-10', 'Tenth.')]);

    it('stops when today falls between the first marker and a newer one below it', async () => {
      const r = await saveInto(newestNotFirst(), '2026-12-09');
      expect(r.result).toBe('STRUCTURE_AMBIGUOUS');
      expect(r.writes).toBe(0);
      expect(r.after).toEqual(r.before);
    });

    it('still saves a day newer than all of them, leaving that disorder alone', async () => {
      const r = await saveInto(newestNotFirst(), '2026-12-11');
      expect(r.result).toBe('saved');
      expect(r.after.slice(4)).toEqual(r.before);
    });

    it('stops when the newest date appears twice, even when neither is first', async () => {
      const body = bodyFromBlocks([...day('2026-12-08', 'Eighth.'), ...day('2026-12-10', 'Tenth.'), ...day('2026-12-10', 'Tenth again.')]);
      expect((await saveInto(body, '2026-12-11')).result).toBe('STRUCTURE_AMBIGUOUS');
    });
  });

  it('disorder further down is ignored: old-disorder saves at the top', async () => {
    const r = await saveInto('old-disorder');
    expect(r.result).toBe('saved');
    expect(r.after.slice(4)).toEqual(r.before);
  });

  it('typed markers work as today’s marker', async () => {
    const r = await saveInto('typed-dates-sv-en', '2026-12-10');
    expect(r.result).toBe('saved');
    expect(r.after).toEqual([
      { kind: 'text', text: '10 december 2026' },
      { kind: 'blank' },
      { kind: 'text', text: 'Fictional: Swedish typed marker.' },
      { kind: 'blank' },
      { kind: 'text', text: 'Fictional new entry.' },
      { kind: 'blank' },
      ...r.before.slice(4),
    ]);
  });
});
