import { describe, it, expect } from 'vitest';
import { buildTestServer } from '../helpers/test-server';
import { blocksFromBody, bodyFromBlocks, type Block } from '../../src/journal/docs-model';
import { loadManifest } from '../../src/journal/manifest';
import { resolveTarget } from '../../src/journal/target';

// The test server's clock is 2026-12-11 10:00 UTC: the journal's today is 11 December 2026 (Europe/Stockholm).
const ID = (n: number) => `d0d0d0d0-d0d0-4d0d-8d0d-${String(n).padStart(12, '0')}`;
type S = Awaited<ReturnType<typeof buildTestServer>>;

const record = async (s: S, id: string, speech: string) => {
  await s.app.inject({ method: 'PUT', url: `/api/items/${id}/audio`, headers: { cookie: s.cookie, 'content-type': 'audio/webm' }, payload: Buffer.from(speech) });
  await s.pipeline.drain();
};
const review = async (s: S, id: string) => (await s.app.inject({ method: 'GET', url: `/api/items/${id}/review`, headers: { cookie: s.cookie } })).json();
const approve = (s: S, id: string, body: object) => s.app.inject({ method: 'POST', url: `/api/items/${id}/approve`, headers: { cookie: s.cookie }, payload: body });
const texts = (bs: Block[]) => bs.map((b) => (b.kind === 'text' ? b.text : b.kind === 'date' ? `[${b.date}]` : '·'));
async function documentFor(s: S, month: string) {
  const { documentId } = await resolveTarget(s.journal, s.rootFolderId, `${month}-01`);
  return { documentId, blocks: async () => blocksFromBody((await s.journal.readDocument(documentId)).body) };
}

describe('the review says which date an entry is for (spec 009 FR-D03, FR-D10)', () => {
  it('is today\'s date when nothing was said, and the text is as it was', async () => {
    const s = await buildTestServer();
    await record(s, ID(1), 'We walked by the fictional lake.');
    expect(await review(s, ID(1))).toMatchObject({ transcript: 'We walked by the fictional lake.', composed: 'We walked by the fictional lake.', journalDate: { today: '2026-12-11', date: '2026-12-11', source: 'TODAY' } });
  });

  it('reads a date said at the start, takes the sentence out of the draft, and keeps the transcript whole', async () => {
    const s = await buildTestServer();
    const said = 'Create a journal entry for 14 October 2024. We walked by the fictional lake.';
    await record(s, ID(2), said);
    const r = await review(s, ID(2));
    expect(r.journalDate).toEqual({ today: '2026-12-11', date: '2024-10-14', source: 'HEARD' });
    expect(r.composed).toBe('We walked by the fictional lake.');
    expect(r.transcript).toBe(said);
  });

  it('does the same for a transcript the phone made', async () => {
    const s = await buildTestServer();
    const put = await s.app.inject({ method: 'PUT', url: `/api/items/${ID(3)}/transcript`, headers: { cookie: s.cookie }, payload: { text: 'Skapa ett journalinlägg för den 14 oktober 2024. Vi gick vid sjön.', language: 'sv' } });
    expect(put.statusCode).toBe(202);
    await s.pipeline.drain();
    const r = await review(s, ID(3));
    expect(r.journalDate).toMatchObject({ date: '2024-10-14', source: 'HEARD' });
    expect(r.composed).toBe('Vi gick vid sjön.');
    expect(r.transcript).toContain('Skapa ett journalinlägg');
  });

  it('asks, offering the candidates, and has no date until one is chosen', async () => {
    const s = await buildTestServer();
    await record(s, ID(4), 'Create a journal entry for 14 October. We walked.');
    expect((await review(s, ID(4))).journalDate).toEqual({ today: '2026-12-11', date: null, source: 'QUESTION', question: 'Which year was that?', candidates: ['2026-10-14', '2025-10-14'] });
  });

  it('keeps what it read, so a later day does not change "yesterday"', async () => {
    const s = await buildTestServer();
    await record(s, ID(5), 'Igår. Vi gick vid sjön.');
    s.clock.advance(24 * 3600 * 1000);
    expect((await review(s, ID(5))).journalDate).toEqual({ today: '2026-12-12', date: '2026-12-10', source: 'HEARD' });
  });

  it('keeps only dates and fixed words with the entry, never the sentence that was said', async () => {
    const s = await buildTestServer();
    await record(s, ID(6), 'Create a journal entry for 14 October 2024. We walked by the fictional lake.');
    const stored = s.pending.get(ID(6))!.dateReading!;
    expect(stored).not.toMatch(/walked|lake|Create a journal/);
    expect(JSON.parse(stored)).toMatchObject({ kind: 'DATE', date: '2024-10-14' });
  });

  it('is nothing heard when the date sentence was all there was', async () => {
    const s = await buildTestServer();
    await record(s, ID(7), 'Create a journal entry for 14 October 2024.');
    expect(s.pending.get(ID(7))).toMatchObject({ stage: 'COMPOSITION_NEEDS_ACTION', lastFailure: 'EMPTY_TRANSCRIPT' });
  });
});

describe('approving with a date (spec 009 FR-D04; contracts/http-api.md)', () => {
  it('saves a heard date into that month\'s document, creating the year and month, under the right heading', async () => {
    const s = await buildTestServer();
    await record(s, ID(10), 'Create a journal entry for 14 October 2024. We walked by the fictional lake.');
    const res = await approve(s, ID(10), { text: 'We walked by the fictional lake.' });
    expect(res.statusCode).toBe(202);
    await s.pipeline.drain();
    expect(s.pending.get(ID(10))).toMatchObject({ stage: 'SAVED', saveDate: '2024-10-14' });
    const m = await loadManifest(s.journal, s.rootFolderId);
    expect(m.years.map((y) => [y.year, y.months.map((x) => x.month)])).toEqual([[2024, [10]]]);
    expect(texts(await (await documentFor(s, '2024-10')).blocks())).toEqual(['[2024-10-14]', '·', 'We walked by the fictional lake.', '·']);
  });

  it('uses the date the owner chose over the one that was heard, and leaves the recording time out of it', async () => {
    const s = await buildTestServer();
    await record(s, ID(11), 'Create a journal entry for 14 October 2024. We walked.');
    await approve(s, ID(11), { text: 'We walked.', journalDate: '2024-10-15' });
    await s.pipeline.drain();
    expect(s.pending.get(ID(11))).toMatchObject({ saveDate: '2024-10-15' });
    expect(s.pending.get(ID(11))!.approvedAt).toBe('2026-12-11T10:00:00.000Z'); // the technical timestamp is separate
    expect(texts(await (await documentFor(s, '2024-10')).blocks()).slice(0, 1)).toEqual(['[2024-10-15]']);
  });

  it('saves under the date heard when none is sent (an older app), and under today when none was said', async () => {
    const s = await buildTestServer();
    await record(s, ID(12), 'Entry for 2025-03-02. We walked.');
    await record(s, ID(13), 'We stayed in.');
    await approve(s, ID(12), { text: 'We walked.' });
    await approve(s, ID(13), { text: 'We stayed in.' });
    await s.pipeline.drain();
    expect(s.pending.get(ID(12))!.saveDate).toBe('2025-03-02');
    expect(s.pending.get(ID(13))!.saveDate).toBe('2026-12-11');
  });

  it('places it among the days already there, and today\'s entry after it still goes to the top', async () => {
    const s = await buildTestServer();
    await record(s, ID(14), 'We stayed in.');
    await approve(s, ID(14), { text: 'We stayed in.' });
    await s.pipeline.drain();
    await record(s, ID(15), 'Entry for 2026-12-05. A week ago.');
    await approve(s, ID(15), { text: 'A week ago.' });
    await s.pipeline.drain();
    await record(s, ID(16), 'Entry for 2026-12-08. Three days ago.');
    await approve(s, ID(16), { text: 'Three days ago.' });
    await s.pipeline.drain();
    expect(texts(await (await documentFor(s, '2026-12')).blocks())).toEqual(['[2026-12-11]', '·', 'We stayed in.', '·', '[2026-12-08]', '·', 'Three days ago.', '·', '[2026-12-05]', '·', 'A week ago.', '·']);
    const m = await loadManifest(s.journal, s.rootFolderId);
    expect(m.activeDocumentId).toBe((await documentFor(s, '2026-12')).documentId);
  });

  it('does not let an open question be approved, and then accepts a chosen candidate', async () => {
    const s = await buildTestServer();
    await record(s, ID(17), 'Create a journal entry for last Tuesday. We walked.');
    const refused = await approve(s, ID(17), { text: 'We walked.' });
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error.message).toBe('Choose a date for this entry first.');
    expect(s.pending.get(ID(17))!.stage).toBe('READY_FOR_REVIEW');
    const chosen = await approve(s, ID(17), { text: 'We walked.', journalDate: '2026-12-01' });
    expect(chosen.statusCode).toBe(202);
    await s.pipeline.drain();
    expect(s.pending.get(ID(17))).toMatchObject({ stage: 'SAVED', saveDate: '2026-12-01' });
  });

  it.each([
    ['not a date', '2024-13-45', 'That is not a valid date.'],
    ['not even close', 'yesterday', 'That is not a valid date.'],
    ['a day that does not exist', '2025-02-29', 'That is not a valid date.'],
    ['tomorrow', '2026-12-12', 'A journal entry cannot be dated in the future.'],
    ['far ahead', '2031-01-01', 'A journal entry cannot be dated in the future.'],
    ['before 2000', '1999-12-31', 'That date is too far back for this journal.'],
  ])('refuses %s with a plain message, and keeps the entry ready for review', async (_why, date, message) => {
    const s = await buildTestServer();
    await record(s, ID(18), 'We walked.');
    const res = await approve(s, ID(18), { text: 'We walked.', journalDate: date });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toMatchObject({ code: 'VALIDATION', message });
    expect(s.pending.get(ID(18))!.stage).toBe('READY_FOR_REVIEW');
  });

  it('judges "the future" in the journal\'s time zone, not the server\'s: just after midnight in Stockholm, the new day is today', async () => {
    const s = await buildTestServer({ now: '2026-12-11T23:30:00Z' }); // 00:30 on the 12th in Stockholm
    await record(s, ID(19), 'We walked.');
    expect((await approve(s, ID(19), { text: 'We walked.', journalDate: '2026-12-13' })).statusCode).toBe(400); // tomorrow, there
    expect((await approve(s, ID(19), { text: 'We walked.', journalDate: '2026-12-12' })).statusCode).toBe(202); // today, there
    await s.pipeline.drain();
    expect(s.pending.get(ID(19))).toMatchObject({ stage: 'SAVED', saveDate: '2026-12-12' });
  });

  it('repeats the same approval as one: the first date and text win', async () => {
    const s = await buildTestServer();
    await record(s, ID(20), 'We walked.');
    const [a, b] = await Promise.all([approve(s, ID(20), { text: 'We walked.', journalDate: '2025-05-05' }), approve(s, ID(20), { text: 'Other.', journalDate: '2025-06-06' })]);
    expect([a.statusCode, b.statusCode]).toEqual([202, 202]);
    await s.pipeline.drain();
    expect(s.pending.get(ID(20))!.saveDate).toBe('2025-05-05');
  });
});

describe('when the document cannot be placed into safely (spec 009 US4)', () => {
  it('writes nothing, keeps the entry, and saves it after the document is fixed and the entry retried', async () => {
    const s = await buildTestServer();
    const target = await documentFor(s, '2024-10');
    const heading = (date: string): Block[] => [{ kind: 'date', date, chip: { dateFormat: 'DATE_FORMAT_MONTH_DAY_YEAR_ABBREVIATED', locale: 'en' } }, { kind: 'blank' }];
    const text = (t: string): Block[] => [{ kind: 'text', text: t }, { kind: 'blank' }];
    s.journal.seedDocument(target.documentId, bodyFromBlocks([...heading('2024-10-20'), ...text('a'), ...heading('2024-10-14'), ...text('b'), ...heading('2024-10-14'), ...text('c')]));
    const before = await target.blocks();
    await record(s, ID(30), 'Entry for 2024-10-14. We walked.');
    await approve(s, ID(30), { text: 'We walked.' });
    await s.pipeline.drain();
    expect(s.pending.get(ID(30))).toMatchObject({ stage: 'SAVE_NEEDS_ACTION', lastFailure: 'STRUCTURE_AMBIGUOUS' });
    expect(await target.blocks()).toEqual(before);
    expect(s.journal.writeCount(target.documentId)).toBe(0);

    s.journal.seedDocument(target.documentId, bodyFromBlocks([...heading('2024-10-20'), ...text('a'), ...heading('2024-10-14'), ...text('b')]));
    const retry = await s.app.inject({ method: 'POST', url: `/api/items/${ID(30)}/retry`, headers: { cookie: s.cookie } });
    expect(retry.statusCode).toBe(202);
    await s.pipeline.drain();
    expect(s.pending.get(ID(30))!.stage).toBe('SAVED');
    expect(texts(await target.blocks())).toEqual(['[2024-10-20]', '·', 'a', '·', '[2024-10-14]', '·', 'b', '·', 'We walked.', '·']);
  });

  it('creates a month once when two entries for it are approved at the same time, and writes both into it', async () => {
    const s = await buildTestServer();
    await record(s, ID(31), 'Entry for 2023-05-10. First.');
    await record(s, ID(32), 'Entry for 2023-05-04. Second.');
    await Promise.all([approve(s, ID(31), { text: 'First.' }), approve(s, ID(32), { text: 'Second.' })]);
    await s.pipeline.drain();
    const m = await loadManifest(s.journal, s.rootFolderId);
    expect(m.years.find((y) => y.year === 2023)!.months).toHaveLength(1);
    const folder = m.years.find((y) => y.year === 2023)!.folderId;
    expect(await s.journal.listChildren(folder)).toHaveLength(1);
    expect(texts(await (await documentFor(s, '2023-05')).blocks()).filter((t) => t.startsWith('['))).toEqual(['[2023-05-10]', '[2023-05-04]']);
  });
});
