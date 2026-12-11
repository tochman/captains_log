import { describe, it, expect } from 'vitest';
import { parseStructure } from '../../../src/journal/structure';
import { planInsert } from '../../../src/journal/insertion-planner';
import { blocksFromBody, bodyFromBlocks, type Block, type DocsBody } from '../../../src/journal/docs-model';
import { createFakeJournalStore } from '../../../src/google/fake-store';
import { loadFixture } from '../../helpers/fixtures';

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
  it('inserts directly below an existing marker for today, before earlier entries', async () => {
    const { after } = await insert(loadFixture('two-days'), '2026-12-10', 'Newest thought.');
    expect(show(blocksFromBody(after.body)).slice(0, 5)).toEqual(['[2026-12-10]', '·', 'Newest thought.', '·', 'Fictional: the ferry was late again, so I read on the pier.']);
    expect(show(blocksFromBody(after.body)).filter((x) => x === '[2026-12-10]')).toHaveLength(1);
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

  it('adds a separating blank when an intro ends without one or a marker has no blank after it', async () => {
    const intro = await insert(bodyFromBlocks([{ kind: 'text', text: 'Intro without gap.' }]), '2026-12-11', 'E.');
    expect(show(blocksFromBody(intro.after.body))).toEqual(['Intro without gap.', '·', '[2026-12-11]', '·', 'E.', '·']);
    const tight = await insert(bodyFromBlocks([{ kind: 'date', date: '2026-12-11', chip }, { kind: 'text', text: 'Old.' }]), '2026-12-11', 'New.');
    expect(show(blocksFromBody(tight.after.body))).toEqual(['[2026-12-11]', '·', 'New.', '·', 'Old.']);
    const bare = await insert(bodyFromBlocks([{ kind: 'date', date: '2026-12-11', chip }]), '2026-12-11', 'New.');
    expect(show(blocksFromBody(bare.after.body))).toEqual(['[2026-12-11]', '·', 'New.', '·']);
  });

  it('leaves everything outside the inserted range untouched', async () => {
    const before = loadFixture('two-days');
    const { after } = await insert(before, '2026-12-11', 'New.');
    expect(blocksFromBody(after.body).slice(4)).toEqual(blocksFromBody(before));
  });

  it('refuses empty text', () => {
    expect(() => planInsert(parseStructure(loadFixture('empty')), { saveDate: '2026-12-11', text: ' \n ', operationId: 'x', chip })).toThrow();
  });
});
