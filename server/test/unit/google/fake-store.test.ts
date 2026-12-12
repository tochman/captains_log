import { describe, it, expect } from 'vitest';
import { createFakeJournalStore } from '../../../src/google/fake-store';
import { bodyFromBlocks, blocksFromBody } from '../../../src/journal/docs-model';
import { bodyEndingInText } from '../../helpers/fixtures';
import { ProviderError, RevisionConflict } from '../../../src/errors';
import type { InsertPlan } from '../../../src/journal/store';

const chip = { dateFormat: 'DATE_FORMAT_MONTH_DAY_YEAR_ABBREVIATED', locale: 'en' };
const seedBody = () =>
  bodyFromBlocks([
    { kind: 'date', date: '2026-12-10', chip },
    { kind: 'blank' },
    { kind: 'text', text: 'Fictional: walked to the harbour.' },
    { kind: 'blank' },
  ]);

const planAtTop = (index: number): InsertPlan => ({
  index,
  blocks: [{ kind: 'date', date: '2026-12-11', chip }, { kind: 'blank' }, { kind: 'text', text: 'New entry.' }, { kind: 'blank' }],
  operationRange: { name: 'cl-op-1', fromBlock: 2, toBlock: 4 },
});

describe('fake journal store', () => {
  it('applies an insert at a paragraph boundary and bumps the revision', async () => {
    const store = createFakeJournalStore();
    store.seedDocument('doc1', seedBody());
    const before = await store.readDocument('doc1');
    const res = await store.applyInsert('doc1', before.revisionId, planAtTop(1));
    const after = await store.readDocument('doc1');
    expect(res.revisionId).not.toBe(before.revisionId);
    expect(after.revisionId).toBe(res.revisionId);
    expect(after.namedRanges).toContain('cl-op-1');
    expect(blocksFromBody(after.body).map((b) => (b.kind === 'text' ? b.text : b.kind === 'date' ? b.date : '-'))).toEqual(
      ['2026-12-11', '-', 'New entry.', '-', '2026-12-10', '-', 'Fictional: walked to the harbour.', '-'],
    );
  });

  it('appends after the text of a final paragraph the way Docs does: the first block ends that paragraph, the original final newline stays last', async () => {
    const store = createFakeJournalStore();
    const body = bodyEndingInText([{ kind: 'text', text: 'Noon.' }]);
    store.seedDocument('doc1', body);
    const before = await store.readDocument('doc1');
    const endOfText = body.content.at(-1)!.endIndex - 1;
    await store.applyInsert('doc1', before.revisionId, {
      index: endOfText,
      afterText: true,
      blocks: [{ kind: 'blank' }, { kind: 'blank' }, { kind: 'text', text: 'Evening.' }, { kind: 'blank' }],
      operationRange: { name: 'cl-op-9', fromBlock: 2, toBlock: 4 },
    });
    const after = await store.readDocument('doc1');
    expect(blocksFromBody(after.body).map((b) => (b.kind === 'text' ? b.text : '-'))).toEqual(['Noon.', '-', 'Evening.', '-']);
    expect(after.namedRanges).toContain('cl-op-9');
  });

  it('refuses an after-text insert anywhere but the end of the final paragraph', async () => {
    const store = createFakeJournalStore();
    store.seedDocument('doc1', bodyEndingInText([{ kind: 'text', text: 'Noon.' }]));
    const before = await store.readDocument('doc1');
    const plan = { index: 2, afterText: true as const, blocks: [{ kind: 'blank' as const }, { kind: 'text' as const, text: 'x' }], operationRange: { name: 'n', fromBlock: 1, toBlock: 2 } };
    await expect(store.applyInsert('doc1', before.revisionId, plan)).rejects.toThrow(/end of the final paragraph/);
  });

  it('rejects a stale requiredRevisionId and an index inside a paragraph', async () => {
    const store = createFakeJournalStore();
    store.seedDocument('doc1', seedBody());
    await expect(store.applyInsert('doc1', 'stale', planAtTop(1))).rejects.toBeInstanceOf(RevisionConflict);
    const { revisionId } = await store.readDocument('doc1');
    await expect(store.applyInsert('doc1', revisionId, planAtTop(5))).rejects.toThrow(/boundary/);
  });

  it('docs:lost-confirmation applies the write once but reports a transient failure', async () => {
    const store = createFakeJournalStore({ faults: ['docs:lost-confirmation'] });
    store.seedDocument('doc1', seedBody());
    const { revisionId } = await store.readDocument('doc1');
    await expect(store.applyInsert('doc1', revisionId, planAtTop(1))).rejects.toMatchObject({ kind: 'TRANSIENT' });
    expect((await store.readDocument('doc1')).namedRanges).toContain('cl-op-1');
    expect(store.writeCount('doc1')).toBe(1);
  });

  it('docs:changed-by-other: after the app has written once, another account edits the document', async () => {
    const store = createFakeJournalStore({ faults: ['docs:changed-by-other'] });
    store.seedDocument('doc1', seedBody());
    const before = await store.readDocument('doc1');
    expect(before.revisionId).toBe(store.peekRevision('doc1')); // nothing trusted yet: no edit
    const { revisionId } = await store.applyInsert('doc1', before.revisionId, { index: 1, blocks: [{ kind: 'blank' }], operationRange: { name: 'cl-op-x', fromBlock: 0, toBlock: 1 } });
    expect((await store.readDocument('doc1')).revisionId).not.toBe(revisionId);
    expect(await store.getRevisionMetadata('doc1')).toMatchObject({ modifiedByOwner: false });
    const again = await store.readDocument('doc1');
    expect((await store.readDocument('doc1')).revisionId).toBe(again.revisionId); // once only
  });

  it('ensureFolder and ensureMonthlyDocument never duplicate', async () => {
    const store = createFakeJournalStore();
    const a = await store.ensureFolder('root', '2026');
    const b = await store.ensureFolder('root', '2026');
    expect(a).toEqual({ id: a.id, created: true });
    expect(b).toEqual({ id: a.id, created: false });
    const d1 = await store.ensureMonthlyDocument(a.id, '2026-12 December');
    const d2 = await store.ensureMonthlyDocument(a.id, '2026-12 December');
    expect(d2).toEqual({ id: d1.id, created: false });
    expect(blocksFromBody((await store.readDocument(d1.id)).body)).toEqual([]);
  });

  it('stores the manifest as JSON text and reports unknown documents', async () => {
    const store = createFakeJournalStore();
    expect(await store.readManifest('root')).toBeNull();
    await store.writeManifest('root', { schemaVersion: 1 });
    expect(await store.readManifest('root')).toEqual({ schemaVersion: 1 });
    await expect(store.readDocument('missing')).rejects.toBeInstanceOf(ProviderError);
  });

  it('lets a test play the owner (or the import) writing a whole new body, and says which revision that made', async () => {
    const store = createFakeJournalStore();
    store.seedDocument('doc1', seedBody());
    const before = await store.readDocument('doc1');
    const revision = store.ownerWrite('doc1', bodyFromBlocks([{ kind: 'text', text: 'Replaced.' }]));
    expect(revision).not.toBe(before.revisionId);
    expect((await store.readDocument('doc1')).revisionId).toBe(revision);
    expect(await store.getRevisionMetadata('doc1')).toMatchObject({ modifiedByOwner: true });
  });
});
