import { describe, it, expect } from 'vitest';
import { parseStructure } from '../../../src/journal/structure';
import { planInsert } from '../../../src/journal/insertion-planner';
import { blocksFromBody, bodyFromBlocks, type Block, type DocsBody } from '../../../src/journal/docs-model';
import { createFakeJournalStore } from '../../../src/google/fake-store';
import { bodyEndingInText, loadFixture } from '../../helpers/fixtures';

const chip = { dateFormat: 'DATE_FORMAT_MONTH_DAY_YEAR_ABBREVIATED', locale: 'en' };
const show = (bs: Block[]) => bs.map((b) => (b.kind === 'text' ? b.text : b.kind === 'date' ? `[${b.date}]` : '·'));

async function insert(body: DocsBody, saveDate: string, text: string) {
  const store = createFakeJournalStore();
  store.seedDocument('d', body);
  const doc = await store.readDocument('d');
  const plan = planInsert(parseStructure(doc.body), { saveDate, text, operationId: 'op-1', chip });
  await store.applyInsert('d', doc.revisionId, plan);
  return { plan, after: await store.readDocument('d') };
}

describe('insertion planner (FR-022, FR-023)', () => {
  it('appends to the end of an existing marker for today, after earlier entries', async () => {
    const { after, plan } = await insert(loadFixture('two-days'), '2026-12-10', 'Newest thought.');
    const blocks = show(blocksFromBody(after.body));
    expect(blocks.slice(0, 8)).toEqual([
      '[2026-12-10]',
      '·',
      'Fictional: the ferry was late again, so I read on the pier.',
      '·',
      'Later the fog lifted.',
      '·',
      'Newest thought.',
      '·',
    ]);
    expect(blocks[8]).toBe('[2026-12-09]');
    expect(blocks.filter((x) => x === '[2026-12-10]')).toHaveLength(1);
    expect(plan.operationRange).toEqual({ name: 'cl-op-op-1', fromBlock: 0, toBlock: 2 });
  });

  it('appends after the last paragraph when today is the only day', async () => {
    const body = bodyFromBlocks([
      { kind: 'date', date: '2026-12-11', chip },
      { kind: 'blank' },
      { kind: 'text', text: 'Morning.' },
      { kind: 'blank' },
      { kind: 'text', text: 'Noon.' },
      { kind: 'blank' },
    ]);
    const { after } = await insert(body, '2026-12-11', 'Evening.');
    expect(show(blocksFromBody(after.body))).toEqual(['[2026-12-11]', '·', 'Morning.', '·', 'Noon.', '·', 'Evening.', '·']);
  });

  it('inserts only the same-day entry and its separating blank', async () => {
    const before = blocksFromBody(loadFixture('two-days'));
    const { after } = await insert(loadFixture('two-days'), '2026-12-10', 'Appended.');
    const inserted: Block[] = [{ kind: 'text', text: 'Appended.' }, { kind: 'blank' }];
    expect(blocksFromBody(after.body)).toEqual([...before.slice(0, 6), ...inserted, ...before.slice(6)]);
  });

  it('creates a chip marker above the newest marker when today has none', async () => {
    const { after, plan } = await insert(loadFixture('two-days'), '2026-12-11', 'First line.\n\nSecond paragraph.');
    expect(show(blocksFromBody(after.body)).slice(0, 7)).toEqual(['[2026-12-11]', '·', 'First line.', '·', 'Second paragraph.', '·', '[2026-12-10]']);
    expect(plan.blocks[0]).toEqual({ kind: 'date', date: '2026-12-11', chip });
    expect(plan.operationRange).toEqual({ name: 'cl-op-op-1', fromBlock: 2, toBlock: 6 });
    expect(after.namedRanges).toContain('cl-op-op-1');
  });

  it('keeps the introduction above a new marker', async () => {
    const { after } = await insert(loadFixture('with-introduction'), '2026-12-11', 'Entry.');
    expect(show(blocksFromBody(after.body)).slice(0, 4)).toEqual(['Welcome to this fictional journal.', '·', '[2026-12-11]', '·']);
  });

  it('writes into an empty document and adds no time or labels', async () => {
    const { after } = await insert(loadFixture('empty'), '2026-12-11', 'Only entry.');
    expect(show(blocksFromBody(after.body))).toEqual(['[2026-12-11]', '·', 'Only entry.', '·']);
  });

  it('adds a separating blank when an intro ends without one or a day ends without one', async () => {
    const intro = await insert(bodyFromBlocks([{ kind: 'text', text: 'Intro without gap.' }]), '2026-12-11', 'E.');
    expect(show(blocksFromBody(intro.after.body))).toEqual(['Intro without gap.', '·', '[2026-12-11]', '·', 'E.', '·']);
    const tight = await insert(bodyFromBlocks([{ kind: 'date', date: '2026-12-11', chip }, { kind: 'text', text: 'Old.' }]), '2026-12-11', 'New.');
    expect(show(blocksFromBody(tight.after.body))).toEqual(['[2026-12-11]', 'Old.', '·', 'New.', '·']);
    const bare = await insert(bodyFromBlocks([{ kind: 'date', date: '2026-12-11', chip }]), '2026-12-11', 'New.');
    expect(show(blocksFromBody(bare.after.body))).toEqual(['[2026-12-11]', '·', 'New.', '·']);
  });

  it('adds a separating blank before an appended entry above the next day marker', async () => {
    const body = bodyFromBlocks([
      { kind: 'date', date: '2026-12-11', chip },
      { kind: 'text', text: 'Earlier.' },
      { kind: 'date', date: '2026-12-10', chip },
      { kind: 'blank' },
      { kind: 'text', text: 'Yesterday.' },
      { kind: 'blank' },
    ]);
    const { after, plan } = await insert(body, '2026-12-11', 'Later.');
    expect(show(blocksFromBody(after.body))).toEqual([
      '[2026-12-11]',
      'Earlier.',
      '·',
      'Later.',
      '·',
      '[2026-12-10]',
      '·',
      'Yesterday.',
      '·',
    ]);
    expect(plan.operationRange).toEqual({ name: 'cl-op-op-1', fromBlock: 1, toBlock: 3 });
  });

  it('leaves everything outside the inserted range untouched', async () => {
    const before = loadFixture('two-days');
    const { after } = await insert(before, '2026-12-11', 'New.');
    expect(blocksFromBody(after.body).slice(4)).toEqual(blocksFromBody(before));
  });

  it('refuses empty text', () => {
    expect(() => planInsert(parseStructure(loadFixture('empty')), { saveDate: '2026-12-11', text: ' \n ', operationId: 'x', chip })).toThrow();
  });

  describe('a document whose last paragraph has text', () => {
    it('appends after the last entry of today, not before it', async () => {
      const body = bodyEndingInText([
        { kind: 'date', date: '2026-12-11', chip },
        { kind: 'blank' },
        { kind: 'text', text: 'Morning.' },
        { kind: 'blank' },
        { kind: 'text', text: 'Noon.' },
      ]);
      const { after, plan } = await insert(body, '2026-12-11', 'Evening.');
      expect(show(blocksFromBody(after.body))).toEqual(['[2026-12-11]', '·', 'Morning.', '·', 'Noon.', '·', 'Evening.', '·']);
      // The first block is the newline that ends "Noon.", then a blank separator, then the entry.
      expect(plan.afterText).toBe(true);
      expect(plan.operationRange).toEqual({ name: 'cl-op-op-1', fromBlock: 2, toBlock: 4 });
    });

    it('puts a new day below the introduction, not above it', async () => {
      const { after } = await insert(bodyEndingInText([{ kind: 'text', text: 'Welcome intro.' }]), '2026-12-11', 'First entry.');
      expect(show(blocksFromBody(after.body))).toEqual(['Welcome intro.', '·', '[2026-12-11]', '·', 'First entry.', '·']);
    });

    it('appends below a date marker that is the last thing in the document', async () => {
      const { after } = await insert(bodyEndingInText([{ kind: 'date', date: '2026-12-11', chip }]), '2026-12-11', 'Entry.');
      expect(show(blocksFromBody(after.body))).toEqual(['[2026-12-11]', '·', 'Entry.', '·']);
    });

    it('leaves a newer day that sits below it, and the text before it, untouched', async () => {
      const body = bodyEndingInText([
        { kind: 'date', date: '2026-12-10', chip },
        { kind: 'blank' },
        { kind: 'text', text: 'Yesterday.' },
      ]);
      const { after } = await insert(body, '2026-12-11', 'Today.');
      expect(show(blocksFromBody(after.body))).toEqual(['[2026-12-11]', '·', 'Today.', '·', '[2026-12-10]', '·', 'Yesterday.']);
    });

    it('does not need the mid-paragraph insert when the document ends in a blank paragraph', async () => {
      const { plan } = await insert(loadFixture('two-days'), '2026-12-10', 'Newest thought.');
      expect(plan.afterText).toBeUndefined();
    });
  });
});
