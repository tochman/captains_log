import { describe, it, expect } from 'vitest';
import { saveEntry } from '../../../src/journal/save';
import { bootstrapJournal } from '../../../src/journal/bootstrap';
import { resolveTarget } from '../../../src/journal/target';
import { createFakeJournalStore } from '../../../src/google/fake-store';
import { blocksFromBody } from '../../../src/journal/docs-model';
import { loadFixture } from '../../helpers/fixtures';

async function saveInto(fixture: string, saveDate = '2026-12-11') {
  const store = createFakeJournalStore();
  const { rootFolderId } = await bootstrapJournal(store, { timezone: 'Europe/Stockholm' });
  const { documentId } = await resolveTarget(store, rootFolderId, saveDate);
  store.seedDocument(documentId, loadFixture(fixture));
  const before = blocksFromBody((await store.readDocument(documentId)).body);
  const result = await saveEntry(store, { rootFolderId, documentId, saveDate, text: 'Fictional new entry.', operationId: 'op-amb' }).then(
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
