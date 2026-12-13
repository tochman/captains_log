import { describe, it, expect } from 'vitest';
import { parseStructure } from '../../../src/journal/structure';
import { planInsert } from '../../../src/journal/insertion-planner';
import { blocksFromBody, bodyFromBlocks, type Block, type DocsBody } from '../../../src/journal/docs-model';
import { createFakeJournalStore } from '../../../src/google/fake-store';
import { bodyEndingInText } from '../../helpers/fixtures';

const chip = { dateFormat: 'DATE_FORMAT_MONTH_DAY_YEAR_ABBREVIATED', locale: 'en' };
const show = (bs: Block[]) => bs.map((b) => (b.kind === 'text' ? b.text : b.kind === 'date' ? `[${b.date}]` : '·'));
const heading = (date: string): Block[] => [{ kind: 'date', date, chip }, { kind: 'blank' }];
const entry = (...texts: string[]): Block[] => texts.flatMap((t) => [{ kind: 'text', text: t } as Block, { kind: 'blank' } as Block]);
const day = (date: string, ...texts: string[]): Block[] => [...heading(date), ...entry(...texts)];

async function insertDated(body: DocsBody, saveDate: string, text = 'New entry.') {
  const store = createFakeJournalStore();
  store.seedDocument('d', body);
  const doc = await store.readDocument('d');
  const plan = planInsert(parseStructure(doc.body), { saveDate, text, operationId: 'op-d', chip, mode: 'dated' });
  await store.applyInsert('d', doc.revisionId, plan);
  return { plan, before: blocksFromBody(doc.body), after: blocksFromBody((await store.readDocument('d')).body) };
}
const refused = (body: DocsBody, saveDate: string) => {
  try {
    planInsert(parseStructure(body), { saveDate, text: 'x', operationId: 'op-d', chip, mode: 'dated' });
    return 'planned';
  } catch (e) {
    return (e as { kind?: string }).kind;
  }
};

describe('placing an entry under an earlier date (spec 009 FR-D05; research R5)', () => {
  const journal = () => bodyFromBlocks([...day('2026-12-10', 'Ten A.', 'Ten B.'), ...day('2026-12-05', 'Five.'), ...day('2026-11-30', 'Thirty.')]);

  it('appends after the entries already under that date, before the next day', async () => {
    const { after } = await insertDated(journal(), '2026-12-05', 'Five, later.');
    expect(show(after)).toEqual(['[2026-12-10]', '·', 'Ten A.', '·', 'Ten B.', '·', '[2026-12-05]', '·', 'Five.', '·', 'Five, later.', '·', '[2026-11-30]', '·', 'Thirty.', '·']);
  });
  it('appends at the end of the document when that date is the last day', async () => {
    const { after } = await insertDated(journal(), '2026-11-30', 'Thirty, later.');
    expect(show(after).slice(-6)).toEqual(['[2026-11-30]', '·', 'Thirty.', '·', 'Thirty, later.', '·']);
  });
  it('appends under the newest day, before the next, when it is that date', async () => {
    const { after } = await insertDated(journal(), '2026-12-10', 'Ten C.');
    expect(show(after).slice(0, 8)).toEqual(['[2026-12-10]', '·', 'Ten A.', '·', 'Ten B.', '·', 'Ten C.', '·']);
  });
  it('puts a new heading between two days, so the document stays newest day first', async () => {
    const { after, plan } = await insertDated(journal(), '2026-12-07', 'Seven.');
    expect(show(after)).toEqual(['[2026-12-10]', '·', 'Ten A.', '·', 'Ten B.', '·', '[2026-12-07]', '·', 'Seven.', '·', '[2026-12-05]', '·', 'Five.', '·', '[2026-11-30]', '·', 'Thirty.', '·']);
    expect(plan.blocks[0]).toEqual({ kind: 'date', date: '2026-12-07', chip });
    expect(plan.operationRange).toEqual({ name: 'cl-op-op-d', fromBlock: 0 + 2, toBlock: plan.blocks.length });
  });
  it('puts a new heading at the end when every day is newer', async () => {
    const { after } = await insertDated(journal(), '2026-11-02', 'Two.');
    expect(show(after).slice(-8)).toEqual(['[2026-11-30]', '·', 'Thirty.', '·', '[2026-11-02]', '·', 'Two.', '·']);
  });
  it('puts a new heading at the top when every day is older, still under any introduction', async () => {
    const body = bodyFromBlocks([{ kind: 'text', text: 'Welcome to this fictional journal.' }, { kind: 'blank' }, ...day('2026-12-05', 'Five.')]);
    const { after } = await insertDated(body, '2026-12-11', 'Eleven.');
    expect(show(after)).toEqual(['Welcome to this fictional journal.', '·', '[2026-12-11]', '·', 'Eleven.', '·', '[2026-12-05]', '·', 'Five.', '·']);
  });
  it('writes the first day of an empty document', async () => {
    const { after } = await insertDated(bodyFromBlocks([]), '2024-10-14', 'First.');
    expect(show(after)).toEqual(['[2024-10-14]', '·', 'First.', '·']);
  });
  it('puts a heading in a document whose last paragraph is text, ending that paragraph first', async () => {
    const body = bodyEndingInText([...day('2026-12-10', 'Ten.'), { kind: 'date', date: '2026-12-05', chip }, { kind: 'blank' }, { kind: 'text', text: 'Hand-written, no blank after.' }]);
    const { after } = await insertDated(body, '2026-12-01', 'One.');
    expect(show(after).slice(-6)).toEqual(['Hand-written, no blank after.', '·', '[2026-12-01]', '·', 'One.', '·']);
  });
  it('appends under the last day when its last paragraph is hand-written text with no blank after', async () => {
    const body = bodyEndingInText([...day('2026-12-10', 'Ten.'), { kind: 'date', date: '2026-12-05', chip }, { kind: 'blank' }, { kind: 'text', text: 'Hand-written, no blank after.' }]);
    const { after } = await insertDated(body, '2026-12-05', 'Five, later.');
    expect(show(after).slice(-4)).toEqual(['Hand-written, no blank after.', '·', 'Five, later.', '·']);
  });
  it('leaves hand-written text between and around the days exactly as it was', async () => {
    const body = bodyFromBlocks([
      { kind: 'text', text: 'Intro by hand.' },
      { kind: 'blank' },
      ...day('2026-12-10', 'Ten.'),
      { kind: 'text', text: 'A note I added under the tenth.' },
      ...day('2026-12-05', 'Five.'),
    ]);
    const { before, after } = await insertDated(body, '2026-12-08', 'Eight.');
    const added = 5; // a blank to set it off from the hand-written note above, then heading, blank, entry, blank
    // Everything before the new heading and after the new entry is what it was.
    const at = before.findIndex((b) => b.kind === 'date' && b.date === '2026-12-05');
    expect(after.slice(0, at)).toEqual(before.slice(0, at));
    expect(after.slice(at + added)).toEqual(before.slice(at));
  });
  it('plans only the inserted range, and names it so a repeat is recognised', async () => {
    const { plan, before, after } = await insertDated(journal(), '2026-12-07', 'Seven.');
    expect(plan.operationRange.name).toBe('cl-op-op-d');
    expect(after.length - before.length).toBe(plan.blocks.length);
  });
  it('splits the entry into paragraphs, each followed by a blank, as for today', async () => {
    const { after } = await insertDated(journal(), '2026-12-07', 'One.\n\nTwo.');
    expect(show(after).slice(6, 12)).toEqual(['[2026-12-07]', '·', 'One.', '·', 'Two.', '·']);
  });
  it('does not refuse readable headings that are out of order above the place: only unreadable ones make the place uncertain (FR-D07; converge 2026-12-13)', async () => {
    const body = bodyFromBlocks([...day('2026-12-10', 'Ten.'), ...day('2026-12-20', 'Twenty.'), ...day('2026-12-05', 'Five.')]);
    expect(refused(body, '2026-12-07')).toBe('planned');
    const { after } = await insertDated(body, '2026-12-07', 'Seven.');
    expect(show(after)).toEqual(['[2026-12-10]', '·', 'Ten.', '·', '[2026-12-20]', '·', 'Twenty.', '·', '[2026-12-07]', '·', 'Seven.', '·', '[2026-12-05]', '·', 'Five.', '·']);
  });

  it('ignores hand-kept disorder below the place', async () => {
    const body = bodyFromBlocks([...day('2026-12-10', 'Ten.'), ...day('2026-12-02', 'Two.'), ...day('2026-12-06', 'Six, out of order.')]);
    const { after } = await insertDated(body, '2026-12-07', 'Seven.');
    expect(show(after).slice(0, 10)).toEqual(['[2026-12-10]', '·', 'Ten.', '·', '[2026-12-07]', '·', 'Seven.', '·', '[2026-12-02]', '·']);
  });
  it('is not confused by an unreadable heading below the place', async () => {
    const body = bodyFromBlocks([...day('2026-12-10', 'Ten.'), ...day('2026-12-02', 'Two.'), { kind: 'text', text: '3/4/2026' }, { kind: 'blank' }, ...entry('Under the unreadable one.')]);
    expect(refused(body, '2026-12-07')).toBe('planned');
  });
});

describe('refusing when the place is not certain (FR-D07)', () => {
  it('refuses when the date has two headings', () => {
    expect(refused(bodyFromBlocks([...day('2026-12-10', 'a'), ...day('2026-12-05', 'b'), ...day('2026-12-05', 'c')]), '2026-12-05')).toBe('STRUCTURE_AMBIGUOUS');
  });
  it('refuses when an unreadable heading comes before the place', () => {
    const body = bodyFromBlocks([...day('2026-12-10', 'a'), { kind: 'text', text: '3/4/2026' }, { kind: 'blank' }, ...entry('b'), ...day('2026-12-01', 'c')]);
    expect(refused(body, '2026-12-05')).toBe('STRUCTURE_AMBIGUOUS');
  });
  it('refuses when the only headings are unreadable, so there is nothing to place it by', () => {
    expect(refused(bodyFromBlocks([{ kind: 'text', text: '3/4/2026' }, { kind: 'blank' }, ...entry('b')]), '2026-12-05')).toBe('STRUCTURE_AMBIGUOUS');
  });
});

describe('the latest mode is what it was (spec 009 SC-006)', () => {
  it('still refuses to put today below a newer day, and still writes today at the top', () => {
    const body = bodyFromBlocks([...day('2026-12-12', 'future'), ...day('2026-12-05', 'five')]);
    expect(() => planInsert(parseStructure(body), { saveDate: '2026-12-11', text: 'x', operationId: 'o', chip })).toThrow();
    expect(refused(body, '2026-12-11')).toBe('planned'); // the dated mode places it, the latest mode would not
  });
});
